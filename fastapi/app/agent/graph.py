"""图装配：挂载 5 位专家子图、连边、限流、懒编译。

结构：
    START -> supervisor
    supervisor --Command(goto=...)--> 5 位专家之一
    专家 --add_edge--> supervisor（干完统一回总控再判断）
    supervisor --Command(goto="respond")--> respond -> END

设计要点：
- 5 位专家全部用 create_agent(model + tools + system_prompt) 现搭，再作为节点挂进大图
- 每位只挂自己领域的工具（6 / 5 / 6 / 4 / 6 个），避免"拿收货工具去答询价问题"
- 不挂 checkpointer，历史自己管（session_store 三张表）
- get_graph() 第一次用到才 compile() 并缓存：没填 LLM key 时服务照常启动
"""
from __future__ import annotations

import logging
from typing import Any

from langchain_openai import ChatOpenAI
from langgraph.graph import END, START, StateGraph

from ..config import settings
from .nodes import respond_node, supervisor_node
from .prompts import (
    ACTION_PROMPT,
    ANALYSIS_PROMPT,
    FULFILLMENT_PROMPT,
    RESPOND_PROMPT,
    SOURCING_PROMPT,
    SUPPLIER_PROMPT,
    SUPERVISOR_PROMPT,
)
from .state import AgentState

logger = logging.getLogger(__name__)

# 一轮最多派几位专家
MAX_EXPERTS_PER_TURN = settings.max_experts_per_turn

_compiled_graph: Any = None
_model: Any = None


def get_model() -> Any:
    """构造主模型。DeepSeek 走 OpenAI 兼容协议，换供应商只改 .env。"""
    global _model
    if _model is None:
        if not settings.llm_api_key:
            raise RuntimeError(
                "未配置 LLM_API_KEY，无法运行 AI 图。请在 fastapi/.env 中填写 DeepSeek API Key。"
            )
        _model = ChatOpenAI(
            api_key=settings.llm_api_key,
            base_url=settings.llm_base_url,
            model=settings.llm_model,
            temperature=settings.llm_temperature,
        )
    return _model


def _build_expert(model: Any, tools: list, system_prompt: str) -> Any:
    """用 create_agent 现搭一个专家子图。"""
    from langchain.agents import create_agent

    return create_agent(model=model, tools=tools, system_prompt=system_prompt)


def build_graph(model: Any = None) -> Any:
    """组装整张 StateGraph。"""
    model = model or get_model()

    from .tools.action import (
        approve_contract,
        approve_purchase_order,
        approve_purchase_request,
        award_inquiry,
        cancel_purchase_order,
        close_purchase_order,
        convert_inquiry_to_order,
        convert_request_to_inquiry,
        publish_inquiry,
        reject_purchase_order,
        reject_purchase_request,
        sign_contract,
        submit_contract,
        submit_purchase_order,
        submit_purchase_request,
        terminate_contract,
    )
    from .tools.analysis import (
        inquiry_status_distribution,
        order_amount_summary,
        pending_approval_count,
        supplier_award_ranking,
    )
    from .tools.document import match_inquiry_document, understand_document
    from .tools.fulfillment import (
        get_contract,
        get_purchase_order,
        list_contracts,
        list_purchase_orders,
        list_receipts,
        list_receivable_orders,
    )
    from .tools.sourcing import (
        compare_inquiry,
        get_inquiry,
        get_purchase_request,
        list_inquiries,
        list_purchase_requests,
        list_quotes,
    )
    from .tools.supplier import (
        get_material_category_tree,
        get_supplier,
        list_materials,
        list_price_books,
        list_suppliers,
    )

    # 各专家只挂自己领域的工具
    sourcing_tools = [
        list_purchase_requests,
        get_purchase_request,
        list_inquiries,
        get_inquiry,
        list_quotes,
        compare_inquiry,
        # —— E3 文档理解 / E4 询价单据识别 ——
        understand_document,
        match_inquiry_document,
    ]
    supplier_tools = [
        list_suppliers,
        get_supplier,
        list_materials,
        get_material_category_tree,
        list_price_books,
    ]
    fulfillment_tools = [
        list_contracts,
        get_contract,
        list_purchase_orders,
        get_purchase_order,
        list_receipts,
        list_receivable_orders,
    ]
    analysis_tools = [
        inquiry_status_distribution,
        supplier_award_ranking,
        order_amount_summary,
        pending_approval_count,
    ]
    action_tools = [
        submit_purchase_request,
        convert_request_to_inquiry,
        publish_inquiry,
        award_inquiry,
        convert_inquiry_to_order,
        submit_purchase_order,
        # —— E1 写动作扩容 ——
        approve_purchase_request,
        reject_purchase_request,
        approve_purchase_order,
        reject_purchase_order,
        submit_contract,
        approve_contract,
        sign_contract,
        terminate_contract,
        close_purchase_order,
        cancel_purchase_order,
    ]

    graph = StateGraph(AgentState)

    # 5 位专家子图作为节点挂进大图
    graph.add_node(
        "sourcing", _build_expert(model, sourcing_tools, SOURCING_PROMPT)
    )
    graph.add_node(
        "supplier", _build_expert(model, supplier_tools, SUPPLIER_PROMPT)
    )
    graph.add_node(
        "fulfillment", _build_expert(model, fulfillment_tools, FULFILLMENT_PROMPT)
    )
    graph.add_node(
        "analysis", _build_expert(model, analysis_tools, ANALYSIS_PROMPT)
    )
    graph.add_node("action", _build_expert(model, action_tools, ACTION_PROMPT))

    # 两个手写节点
    graph.add_node(
        "supervisor",
        lambda state: supervisor_node(state, model, MAX_EXPERTS_PER_TURN),
    )
    graph.add_node(
        "respond",
        lambda state: respond_node(state, model),
    )

    graph.add_edge(START, "supervisor")

    # 专家干完统一回总控，由总控决定下一位派谁
    for expert in ("sourcing", "supplier", "fulfillment", "analysis", "action"):
        graph.add_edge(expert, "supervisor")

    graph.add_edge("respond", END)

    # 不挂 checkpointer：历史由 ai_session / ai_message / ai_pending_action 三张表自己管
    return graph.compile()


def get_graph() -> Any:
    """懒编译 + 缓存。第一次用到才 compile()。"""
    global _compiled_graph
    if _compiled_graph is None:
        _compiled_graph = build_graph()
        logger.info("LangGraph 已编译")
    return _compiled_graph


def reset_graph() -> None:
    """测试或热重载时清掉缓存。"""
    global _compiled_graph, _model
    _compiled_graph = None
    _model = None

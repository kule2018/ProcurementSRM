"""图状态与选路结构。

设计要点（对照设计文档第 2 节）：
1. 状态只有一块留言板 —— AgentState 只有 messages 与 visited 两个字段
2. messages 用 add_messages reducer 按条追加
3. visited 记录本轮派过哪些专家，每次新提问重置为空
"""
from typing import Annotated, Literal, Sequence

from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages
from pydantic import BaseModel, Field
from typing_extensions import TypedDict


class AgentState(TypedDict):
    """LangGraph 的图状态。"""

    messages: Annotated[Sequence[AnyMessage], add_messages]
    visited: Annotated[list[str], lambda old, new: (old or []) + (new or [])]


RouteTarget = Literal[
    "sourcing",
    "supplier",
    "fulfillment",
    "analysis",
    "action",
    "respond",
]


class RouteDecision(BaseModel):
    """总控的结构化选路结果。"""

    next: RouteTarget = Field(
        description=(
            "下一个要执行的节点。"
            "sourcing=寻源询价专家；supplier=供应商物料专家；"
            "fulfillment=履约交付专家；analysis=数据分析专家；"
            "action=流程办理专家；respond=汇总作答（不再派专家）"
        )
    )
    reason: str = Field(description="为什么派这位专家，一句话说明")


class RouteDecisionWithFallback(BaseModel):
    """带兜底的选路结果（部分模型不返回 next 时用 default 兜底）。"""

    next: RouteTarget = "respond"
    reason: str = ""


# 专家节点名清单
EXPERT_NODES = ["sourcing", "supplier", "fulfillment", "analysis", "action"]

# 专家中文名（推给前端事件用）
EXPERT_NAMES = {
    "sourcing": "寻源询价专家",
    "supplier": "供应商物料专家",
    "fulfillment": "履约交付专家",
    "analysis": "数据分析专家",
    "action": "流程办理专家",
}

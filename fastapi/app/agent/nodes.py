"""两个手写节点：supervisor_node（Command 选路）与 respond_node（汇总作答）。

关键设计：
- supervisor_node 不返回状态补丁，而是返回 Command(goto="sourcing", update={"visited": [...]})，
  下一步去哪、顺手记下派过谁，一次说完。
- 决策用 RouteDecision 配 with_structured_output 拿结构化结果；
  模型偶尔把 JSON Schema 原样吐回来时自动重试一次。
"""
from __future__ import annotations

import json
from typing import Any

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
try:
    from langgraph.graph import Command
except ImportError:  # 新版 langgraph 把 Command 移到 langgraph.types
    from langgraph.types import Command
from langgraph.config import get_stream_writer

from .prompts import RESPOND_PROMPT, SUPERVISOR_PROMPT
from .state import EXPERT_NAMES, AgentState, RouteDecision


def _push_route_event(target: str, reason: str) -> None:
    """把 route 事件推给前端（派了哪位专家与理由）。"""
    try:
        writer = get_stream_writer()
        if writer:
            writer(
                {
                    "type": "route",
                    "target": target,
                    "expertName": EXPERT_NAMES.get(target, target),
                    "reason": reason,
                }
            )
    except Exception:
        pass


def _parse_json_object(text: str) -> dict[str, Any] | None:
    """模型有时会把 JSON Schema 原样吐回来，这里尝试解析出可用的字段。"""
    if not text:
        return None
    candidate = text.strip()
    if candidate.startswith("```"):
        candidate = candidate.strip("`")
        if candidate.lower().startswith("json"):
            candidate = candidate[4:]
        candidate = candidate.strip()
    try:
        data = json.loads(candidate)
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    # 退而求其次：找第一对大括号
    start = candidate.find("{")
    end = candidate.rfind("}")
    if start >= 0 and end > start:
        try:
            data = json.loads(candidate[start : end + 1])
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return None


async def supervisor_node(state: AgentState, model: Any, max_experts: int = 4) -> Command:
    """总控：读对话，决定下一站。

    返回 Command 而不是状态补丁 —— 下一步去哪 + 顺手记下派过谁，一次说完。
    """
    messages = list(state.get("messages") or [])
    visited = list(state.get("visited") or [])

    # 已经派满 4 位专家，直接收尾，防止死循环也控成本
    if len(visited) >= max_experts:
        _push_route_event("respond", f"本轮已派 {len(visited)} 位专家，达到上限，汇总作答")
        return Command(goto="respond", update={"visited": visited})

    structured = model.with_structured_output(RouteDecision, include_raw=True)
    decision: RouteDecision | None = None
    raw_output: Any = None

    try:
        raw_output = await structured.ainvoke(
            [SystemMessage(content=SUPERVISOR_PROMPT), *messages]
        )
        parsed = raw_output.get("parsed") if isinstance(raw_output, dict) else None
        if parsed is None:
            # 模型把 JSON Schema 原样吐回来了，尝试自己解析
            raw_text = ""
            if isinstance(raw_output, dict):
                raw_msg = raw_output.get("raw")
                content = getattr(raw_msg, "content", None)
                if isinstance(content, str):
                    raw_text = content
            data = _parse_json_object(raw_text)
            if data:
                decision = _build_decision(data)
        else:
            decision = parsed
    except Exception:
        decision = None

    # 重试一次：换一种提示再问
    if decision is None:
        try:
            retry = await structured.ainvoke(
                [
                    SystemMessage(
                        content=SUPERVISOR_PROMPT
                        + "\n\n注意：上一次输出不符合格式，请只返回 next 与 reason 两个字段。"
                    ),
                    *messages,
                ]
            )
            parsed = retry.get("parsed") if isinstance(retry, dict) else None
            if parsed is not None:
                decision = parsed
            elif isinstance(retry, dict):
                raw_msg = retry.get("raw")
                content = getattr(raw_msg, "content", None)
                data = _parse_json_object(content if isinstance(content, str) else "")
                if data:
                    decision = _build_decision(data)
        except Exception:
            decision = None

    if decision is None:
        _push_route_event("respond", "无法判断下一步，直接汇总已有信息")
        return Command(goto="respond", update={"visited": visited})

    target = decision.next
    reason = decision.reason or ""

    # 已经派过的专家不再重复派，直接收尾
    if target in visited:
        _push_route_event("respond", f"{EXPERT_NAMES.get(target, target)}本轮已处理过，汇总作答")
        return Command(goto="respond", update={"visited": visited})

    if target == "respond":
        _push_route_event("respond", reason or "信息已足够，直接汇总作答")
        return Command(goto="respond", update={"visited": visited})

    _push_route_event(target, reason)
    return Command(goto=target, update={"visited": visited + [target]})


def _build_decision(data: dict[str, Any]) -> RouteDecision | None:
    """从松散 JSON 里拼出 RouteDecision。"""
    allowed = {"sourcing", "supplier", "fulfillment", "analysis", "action", "respond"}
    next_value = data.get("next") or data.get("node") or data.get("target") or "respond"
    if next_value not in allowed:
        next_value = "respond"
    reason = data.get("reason") or data.get("explanation") or ""
    try:
        return RouteDecision(next=next_value, reason=str(reason))
    except Exception:
        return None


async def respond_node(state: AgentState, model: Any) -> dict[str, Any]:
    """汇总节点：把本轮专家结论整合成一段用户看得懂的话。"""
    messages = list(state.get("messages") or [])
    visited = list(state.get("visited") or [])

    context_note = ""
    if visited:
        names = "、".join(EXPERT_NAMES.get(v, v) for v in visited)
        context_note = f"\n\n本轮已咨询：{names}。"

    response = await model.ainvoke(
        [
            SystemMessage(content=RESPOND_PROMPT + context_note),
            *messages,
        ]
    )

    content = response.content if isinstance(response, AIMessage) else str(response)
    if isinstance(content, list):
        content = "".join(
            part.get("text", "") if isinstance(part, dict) else str(part)
            for part in content
        )

    return {"messages": [AIMessage(content=content)]}

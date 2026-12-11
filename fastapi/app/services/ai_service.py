"""AI 服务层：graph.astream 三模式 → SSE 事件、轨迹落库。

LangGraph 输出 → 前端事件：
- messages（只放行 langgraph_node == "respond" 的片段）→ token → 逐字正文
- custom（节点或工具里 get_stream_writer() 推的 route / confirm）→ route / confirm
- updates（节点写回的 AIMessage.tool_calls 与 ToolMessage）→ tool_start / tool_end

两个容易踩的细节：
1. subgraphs=True 必须开 —— 确认卡片是专家小图里的写工具推的，不开收不到
2. updates 要按 tool_call_id 去重 —— 父图会把子图的消息再报一遍，不去重时间线会出现双份
"""
from __future__ import annotations

import json
import logging
from typing import Any, AsyncGenerator

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage

from ..agent.graph import get_graph
from ..agent.memory import (
    get_memory,
    memory_as_context,
    merge_memory,
    save_memory,
)
from ..agent.quality import evaluate_turn, save_turn_quality
from ..agent.session_store import add_message, get_history
from ..agent.tools.context import set_context
from ..config import settings

logger = logging.getLogger(__name__)


def _parse_trace(text: str) -> Any:
    """trace 字段可能是 JSON 字符串。"""
    if not text:
        return None
    if isinstance(text, (dict, list)):
        return text
    try:
        return json.loads(text)
    except Exception:
        return None


def history_to_messages(history: list[dict]) -> list[BaseMessage]:
    """把数据库里的历史消息转成 LangChain 消息列表。"""
    messages: list[BaseMessage] = []
    for row in history:
        role = row.get("role")
        content = row.get("content") or ""
        if role == "user":
            messages.append(HumanMessage(content=content))
        elif role == "assistant":
            messages.append(AIMessage(content=content))
        elif role == "system":
            from langchain_core.messages import SystemMessage

            messages.append(SystemMessage(content=content))
    return messages


async def run_graph_stream(
    session_id: int,
    user_id: int,
    token: str,
    question: str,
) -> AsyncGenerator[dict[str, Any], None]:
    """跑一遍图，把内部流转成前端要的 SSE 事件字典。

    事件类型：token / route / confirm / tool_start / tool_end / done / error
    """
    set_context(token=token, session_id=session_id, user_id=user_id)

    history = get_history(session_id, settings.history_limit)
    messages = history_to_messages(history)

    # E6：把会话记忆作为一条系统消息注入。
    # 记忆只是「此前口径」，不能覆盖系统规则，也不能盖过本轮提问。
    memory = get_memory(session_id)
    from langchain_core.messages import SystemMessage

    memory_context = memory_as_context(memory)
    if memory_context:
        messages.append(SystemMessage(content=memory_context))

    messages.append(HumanMessage(content=question))

    graph = get_graph()

    # 轨迹：用于刷新页面后原样回放
    trace: list[dict[str, Any]] = []
    final_text_parts: list[str] = []
    seen_tool_calls: set[str] = set()
    tool_calls: list[dict[str, Any]] = []
    tool_errors: list[str] = []

    try:
        async for mode, chunk in graph.astream(
            {"messages": messages, "visited": []},
            stream_mode=["messages", "updates", "custom"],
            subgraphs=True,
        ):
            if mode == "custom":
                # 节点或工具里 get_stream_writer() 推出来的事件
                payload = _extract_custom(chunk)
                if payload:
                    trace.append({"type": payload.get("type", "custom"), "payload": payload})
                    yield payload
                continue

            if mode == "messages":
                # 只放行 respond 节点的正文片段
                msg, meta = _extract_message(chunk)
                if msg is None:
                    continue
                node = (meta or {}).get("langgraph_node")
                if node != "respond":
                    continue
                text = _message_text(msg)
                if text:
                    final_text_parts.append(text)
                    yield {"type": "token", "content": text}
                continue

            if mode == "updates":
                for event in _extract_tool_events(chunk):
                    call_id = event.get("toolCallId") or ""
                    if call_id and call_id in seen_tool_calls:
                        # 父图会把子图的消息再报一遍，去重避免时间线出现双份
                        continue
                    if call_id:
                        seen_tool_calls.add(call_id)

                    # E5：收集工具调用结果与错误，供轮后质量评估
                    if event.get("type") == "tool_start":
                        tool_calls.append(event)
                    elif event.get("type") == "tool_end":
                        content = event.get("content") or ""
                        tool_calls.append(event)
                        if any(
                            kw in content
                            for kw in ("失败", "错误", "不存在", "无法", "未找到")
                        ):
                            tool_errors.append(
                                f"{event.get('toolName') or 'tool'}: {content[:200]}"
                            )

                    trace.append({"type": event["type"], "payload": event})
                    yield event

    except Exception as exc:
        logger.exception("图执行失败")
        error_msg = f"AI 执行失败：{exc}"
        yield {"type": "error", "content": error_msg}
        add_message(session_id, "assistant", error_msg, trace)
        return

    final_text = "".join(final_text_parts)
    message_id = add_message(session_id, "assistant", final_text, trace)

    # E5：轮后质量评估（纯规则，不额外烧 token）
    try:
        quality = evaluate_turn(question, final_text, tool_calls, tool_errors)
        save_turn_quality(session_id, message_id, user_id, quality)
    except Exception as exc:
        logger.warning("质量评估失败（不影响主流程）：%s", exc)

    # E6：规则式更新会话记忆（不调模型）
    try:
        from ..agent.memory import extract_memory_from_question

        updates = extract_memory_from_question(question)
        if updates:
            save_memory(session_id, merge_memory(memory, updates))
    except Exception as exc:
        logger.warning("会话记忆更新失败（不影响主流程）：%s", exc)

    # 把本轮生成的卡片挂到这条助手消息上，便于前端按消息回放
    from ..agent.session_store import pending_actions_of_message

    for card in pending_actions_of_message(message_id):
        trace.append(
            {
                "type": "confirm",
                "payload": {
                    "type": "confirm",
                    "actionId": card.get("id"),
                    "actionCode": card.get("actionCode"),
                    "title": card.get("title"),
                    "summary": card.get("summary"),
                    "status": card.get("status"),
                },
            }
        )

    yield {
        "type": "done",
        "messageId": message_id,
        "content": final_text,
    }


def _extract_custom(chunk: Any) -> dict[str, Any] | None:
    """custom 模式可能返回 dict，也可能返回 (namespace, data) 元组。"""
    if isinstance(chunk, dict):
        return chunk
    if isinstance(chunk, tuple) and len(chunk) == 2:
        data = chunk[1]
        if isinstance(data, dict):
            return data
    if isinstance(chunk, (list, tuple)):
        for item in chunk:
            if isinstance(item, dict):
                return item
    return None


def _extract_message(chunk: Any) -> tuple[Any, dict | None]:
    """messages 模式的 chunk 是 (message, metadata) 元组。"""
    if isinstance(chunk, tuple) and len(chunk) == 2:
        return chunk[0], chunk[1]
    if isinstance(chunk, BaseMessage):
        return chunk, None
    return None, None


def _message_text(msg: Any) -> str:
    content = getattr(msg, "content", None)
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for part in content:
            if isinstance(part, dict):
                if part.get("type") == "text":
                    parts.append(part.get("text", ""))
            elif isinstance(part, str):
                parts.append(part)
        return "".join(parts)
    return ""


def _extract_tool_events(chunk: Any) -> list[dict[str, Any]]:
    """从 updates 模式里提取工具调用开始与结束事件。

    chunk 形如 { node_name: { messages: [...] } }
    """
    events: list[dict[str, Any]] = []
    if not isinstance(chunk, dict):
        return events

    for node_name, update in chunk.items():
        if not isinstance(update, dict):
            continue
        node_messages = update.get("messages") or []
        for msg in node_messages:
            if isinstance(msg, AIMessage) and getattr(msg, "tool_calls", None):
                for call in msg.tool_calls:
                    events.append(
                        {
                            "type": "tool_start",
                            "node": node_name,
                            "toolCallId": call.get("id"),
                            "toolName": call.get("name"),
                            "args": call.get("args"),
                        }
                    )
            elif isinstance(msg, ToolMessage):
                events.append(
                    {
                        "type": "tool_end",
                        "node": node_name,
                        "toolCallId": getattr(msg, "tool_call_id", ""),
                        "toolName": getattr(msg, "name", ""),
                        "content": _message_text(msg),
                    }
                )
    return events

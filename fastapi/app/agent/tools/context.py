"""请求级上下文：当前用户 token、会话 id、用户 id。

设计理由：
- 模型永远不该看到真实 token，也不该有能力伪造它。
- 因此所有工具内部都通过本模块取 token，而不是相信模型传入的参数。
- 用 contextvar 实现，LangGraph 节点与工具在同一个 event loop 里执行时天然隔离。
"""
from __future__ import annotations

import contextvars
from dataclasses import dataclass
from typing import Optional

_current_token: contextvars.ContextVar[str] = contextvars.ContextVar(
    "srm_current_token", default=""
)
_current_session_id: contextvars.ContextVar[int] = contextvars.ContextVar(
    "srm_current_session_id", default=0
)
_current_user_id: contextvars.ContextVar[int] = contextvars.ContextVar(
    "srm_current_user_id", default=0
)


@dataclass
class RequestContext:
    token: str
    session_id: int
    user_id: int


def set_context(token: str, session_id: int, user_id: int) -> RequestContext:
    _current_token.set(token)
    _current_session_id.set(session_id)
    _current_user_id.set(user_id)
    return RequestContext(token=token, session_id=session_id, user_id=user_id)


def reset_context() -> None:
    _current_token.set("")
    _current_session_id.set(0)
    _current_user_id.set(0)


def current_token(fallback: str = "") -> str:
    """取当前请求的真实 token；模型传入的值仅在没有上下文时作为兜底。"""
    return _current_token.get() or fallback


def current_session_id() -> int:
    return _current_session_id.get()


def current_user_id() -> int:
    return _current_user_id.get()

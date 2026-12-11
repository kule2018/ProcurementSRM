"""AI 会话与 SSE 流路由。"""
from __future__ import annotations

import json
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..agent.action_executor import cancel_action, execute_action
from ..agent.quality import session_quality_summary
from ..agent.session_store import (
    add_message,
    create_session,
    delete_session,
    get_messages,
    list_pending_actions,
    list_sessions,
    rename_session,
)
from ..agent.tools.context import set_context
from ..config import settings
from ..database import get_session
from ..services.ai_service import run_graph_stream

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ai", tags=["AI 多 Agent"])


# ---------------------------------------------------------------- 请求体

class ChatRequest(BaseModel):
    sessionId: int = Field(default=0, description="会话 id，0 表示新建会话")
    question: str = Field(min_length=1, description="用户提问")


class ConfirmRequest(BaseModel):
    actionId: int
    token: str = Field(default="", description="用户登录令牌")


class RenameRequest(BaseModel):
    title: str


# ---------------------------------------------------------------- 辅助

def _require_user(token: str) -> int:
    """用 token 去业务后端换当前用户 id。"""
    from ..agent.tools.srm_client import SrmError, get

    try:
        profile = get("/auth/profile", token)
    except SrmError as exc:
        raise HTTPException(status_code=401, detail=str(exc))
    except Exception:
        raise HTTPException(status_code=401, detail="登录已失效，请重新登录")
    if not profile:
        raise HTTPException(status_code=401, detail="登录已失效，请重新登录")
    return int(profile.get("userId"))


# ---------------------------------------------------------------- 会话

@router.get("/sessions")
def get_sessions(token: str = Header(default="", alias="authorization")):
    """会话列表。"""
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)
    return {"code": 200, "message": "ok", "data": list_sessions(user_id)}


@router.post("/sessions")
def post_session(token: str = Header(default="", alias="authorization")):
    """新建会话。"""
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)
    session_id = create_session(user_id, title="新会话", model=settings.llm_model)
    return {"code": 200, "message": "ok", "data": {"id": session_id}}


@router.put("/sessions/{session_id}")
def put_session(
    session_id: int, body: RenameRequest, token: str = Header(default="", alias="authorization")
):
    """重命名会话。"""
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)
    ok = rename_session(session_id, user_id, body.title)
    return {"code": 200, "message": "ok" if ok else "会话不存在", "data": {"ok": ok}}


@router.delete("/sessions/{session_id}")
def delete_session_route(
    session_id: int, token: str = Header(default="", alias="authorization")
):
    """删除会话。"""
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)
    ok = delete_session(session_id, user_id)
    return {"code": 200, "message": "ok" if ok else "会话不存在", "data": {"ok": ok}}


@router.get("/sessions/{session_id}/messages")
def get_session_messages(
    session_id: int, token: str = Header(default="", alias="authorization")
):
    """回放会话的全部消息与轨迹。"""
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)
    messages = get_messages(session_id)
    for m in messages:
        if isinstance(m.get("trace"), str):
            try:
                m["trace"] = json.loads(m["trace"])
            except Exception:
                pass
    return {"code": 200, "message": "ok", "data": messages}


@router.get("/sessions/{session_id}/quality")
def get_session_quality(
    session_id: int, token: str = Header(default="", alias="authorization")
):
    """会话质量汇总（轮次、平均分、低分轮次、问题分布）。"""
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)
    from ..agent.session_store import get_session

    if not get_session(session_id, user_id):
        raise HTTPException(status_code=404, detail="会话不存在")
    return {
        "code": 200,
        "message": "ok",
        "data": session_quality_summary(session_id),
    }


# ---------------------------------------------------------------- 对话

@router.post("/chat")
async def chat(body: ChatRequest, request: Request, token: str = Header(default="", alias="authorization")):
    """SSE 流式对话。

    事件类型：token（逐字正文）/ route（派了哪位专家）/ confirm（待确认卡片）
    / tool_start / tool_end / done / error
    """
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)

    session_id = body.sessionId
    if not session_id:
        session_id = create_session(
            user_id, title=body.question[:30] or "新会话", model=settings.llm_model
        )
    else:
        from ..agent.session_store import get_session

        if not get_session(session_id, user_id):
            session_id = create_session(
                user_id, title=body.question[:30] or "新会话", model=settings.llm_model
            )

    # 落库本轮提问
    add_message(session_id, "user", body.question)

    async def event_stream():
        # 先把会话 id 告诉前端
        yield f"data: {json.dumps({'type': 'session', 'sessionId': session_id}, ensure_ascii=False)}\n\n"
        try:
            async for event in run_graph_stream(
                session_id=session_id,
                user_id=user_id,
                token=raw,
                question=body.question,
            ):
                yield f"data: {json.dumps(event, ensure_ascii=False, default=str)}\n\n"
        except Exception as exc:
            logger.exception("SSE 流异常")
            payload = {"type": "error", "content": f"AI 执行失败：{exc}"}
            yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# ---------------------------------------------------------------- 待确认卡片

@router.get("/actions")
def get_actions(
    sessionId: int = Query(default=0),
    status: int = Query(default=-1),
    token: str = Header(default="", alias="authorization"),
):
    """待确认卡片列表。"""
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)
    data = list_pending_actions(
        session_id=sessionId or None,
        user_id=user_id,
        status=status if status >= 0 else None,
    )
    return {"code": 200, "message": "ok", "data": data}


@router.post("/actions/{action_id}/confirm")
def confirm_action(
    action_id: int, body: ConfirmRequest, token: str = Header(default="", alias="authorization")
):
    """确认执行一张待确认卡片。

    这是图外的独立 HTTP 请求，所以 token 由参数传入。
    """
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)
    exec_token = body.token or raw
    result = execute_action(action_id, user_id, exec_token)
    return {"code": 200 if result.get("ok") else 400, "message": result.get("message"), "data": result}


@router.post("/actions/{action_id}/cancel")
def cancel_action_route(
    action_id: int, token: str = Header(default="", alias="authorization")
):
    """取消一张待确认卡片，业务数据一分不动。"""
    raw = token.replace("Bearer ", "").strip()
    user_id = _require_user(raw)
    result = cancel_action(action_id, user_id)
    return {"code": 200 if result.get("ok") else 400, "message": result.get("message"), "data": result}

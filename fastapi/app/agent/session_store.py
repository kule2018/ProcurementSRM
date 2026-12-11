"""AI 会话存储：用 ai_session / ai_message / ai_pending_action 三张表替代 LangGraph checkpointer。

流程：每次请求「读最近 N 条历史 → 连同本轮提问跑一遍图 → 把答复与轨迹写回表」，图本身不留状态。
"""
from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from sqlalchemy import text

from ..database import session_scope


def _row_to_dict(row: Any) -> dict:
    if row is None:
        return {}
    return dict(row._mapping) if hasattr(row, "_mapping") else dict(row)


# ---------------------------------------------------------------- 会话

def create_session(user_id: int, title: str = "新会话", model: str | None = None) -> int:
    with session_scope() as session:
        result = session.execute(
            text(
                "INSERT INTO ai_session (user_id, title, model, status, create_time, update_time)"
                " VALUES (:uid, :title, :model, 1, NOW(), NOW())"
            ),
            {"uid": user_id, "title": title, "model": model},
        )
        return int(result.lastrowid)


def list_sessions(user_id: int) -> list[dict]:
    with session_scope() as session:
        rows = session.execute(
            text(
                "SELECT s.*, (SELECT COUNT(*) FROM ai_message m"
                "  WHERE m.session_id = s.id AND m.deleted IS NULL) AS message_count"
                " FROM ai_session s"
                " WHERE s.user_id = :uid AND s.deleted IS NULL"
                " ORDER BY s.update_time DESC"
            ),
            {"uid": user_id},
        ).fetchall()
        return [_row_to_dict(r) for r in rows]


def get_session(session_id: int, user_id: int) -> dict | None:
    with session_scope() as session:
        row = session.execute(
            text(
                "SELECT * FROM ai_session WHERE id = :sid AND user_id = :uid"
                " AND deleted IS NULL"
            ),
            {"sid": session_id, "uid": user_id},
        ).fetchone()
        return _row_to_dict(row) if row else None


def rename_session(session_id: int, user_id: int, title: str) -> bool:
    with session_scope() as session:
        result = session.execute(
            text(
                "UPDATE ai_session SET title = :title, update_time = NOW()"
                " WHERE id = :sid AND user_id = :uid AND deleted IS NULL"
            ),
            {"sid": session_id, "uid": user_id, "title": title},
        )
        return result.rowcount > 0


def delete_session(session_id: int, user_id: int) -> bool:
    with session_scope() as session:
        result = session.execute(
            text(
                "UPDATE ai_session SET deleted = NOW() WHERE id = :sid"
                " AND user_id = :uid AND deleted IS NULL"
            ),
            {"sid": session_id, "uid": user_id},
        )
        return result.rowcount > 0


def touch_session(session_id: int) -> None:
    with session_scope() as session:
        session.execute(
            text("UPDATE ai_session SET update_time = NOW() WHERE id = :sid"),
            {"sid": session_id},
        )


# ---------------------------------------------------------------- 消息

def add_message(
    session_id: int,
    role: str,
    content: str,
    trace: Any = None,
) -> int:
    with session_scope() as session:
        trace_json = None
        if trace is not None:
            trace_json = json.dumps(trace, ensure_ascii=False, default=str)
        result = session.execute(
            text(
                "INSERT INTO ai_message (session_id, role, content, trace, create_time)"
                " VALUES (:sid, :role, :content, :trace, NOW())"
            ),
            {
                "sid": session_id,
                "role": role,
                "content": content,
                "trace": trace_json,
            },
        )
        return int(result.lastrowid)


def get_history(session_id: int, limit: int = 20) -> list[dict]:
    """取最近 limit 条消息（按时间正序返回）。"""
    with session_scope() as session:
        rows = session.execute(
            text(
                "SELECT id, role, content, trace, create_time FROM ("
                "  SELECT id, role, content, trace, create_time FROM ai_message"
                "  WHERE session_id = :sid AND deleted IS NULL"
                "  ORDER BY id DESC LIMIT :lim"
                ") t ORDER BY t.id ASC"
            ),
            {"sid": session_id, "lim": limit},
        ).fetchall()
        return [_row_to_dict(r) for r in rows]


def get_messages(session_id: int) -> list[dict]:
    """取会话的全部消息（回放用）。"""
    with session_scope() as session:
        rows = session.execute(
            text(
                "SELECT id, role, content, trace, create_time FROM ai_message"
                " WHERE session_id = :sid AND deleted IS NULL ORDER BY id ASC"
            ),
            {"sid": session_id},
        ).fetchall()
        return [_row_to_dict(r) for r in rows]


# ---------------------------------------------------------------- 待确认卡片

def create_pending_action(
    session_id: int,
    message_id: int | None,
    user_id: int,
    action_code: str,
    action_name: str,
    title: str,
    summary: str,
    params: dict,
) -> int:
    with session_scope() as session:
        result = session.execute(
            text(
                "INSERT INTO ai_pending_action"
                " (session_id, message_id, user_id, action_code, action_name, title,"
                "  summary, params, status, create_time, update_time)"
                " VALUES (:sid, :mid, :uid, :code, :name, :title, :summary, :params, 0, NOW(), NOW())"
            ),
            {
                "sid": session_id,
                "mid": message_id,
                "uid": user_id,
                "code": action_code,
                "name": action_name,
                "title": title,
                "summary": summary,
                "params": json.dumps(params, ensure_ascii=False, default=str),
            },
        )
        return int(result.lastrowid)


def list_pending_actions(
    session_id: int | None = None,
    user_id: int | None = None,
    status: int | None = None,
) -> list[dict]:
    conds = ["deleted IS NULL"]
    params: dict[str, Any] = {}
    if session_id is not None:
        conds.append("session_id = :sid")
        params["sid"] = session_id
    if user_id is not None:
        conds.append("user_id = :uid")
        params["uid"] = user_id
    if status is not None:
        conds.append("status = :st")
        params["st"] = status

    with session_scope() as session:
        rows = session.execute(
            text(
                f"SELECT * FROM ai_pending_action WHERE {' AND '.join(conds)}"
                " ORDER BY id DESC"
            ),
            params,
        ).fetchall()
        result = []
        for r in rows:
            d = _row_to_dict(r)
            if isinstance(d.get("params"), str):
                try:
                    d["params"] = json.loads(d["params"])
                except Exception:
                    pass
            result.append(d)
        return result


def get_pending_action(action_id: int, user_id: int | None = None) -> dict | None:
    conds = ["id = :aid", "deleted IS NULL"]
    params: dict[str, Any] = {"aid": action_id}
    if user_id is not None:
        conds.append("user_id = :uid")
        params["uid"] = user_id
    with session_scope() as session:
        row = session.execute(
            text(f"SELECT * FROM ai_pending_action WHERE {' AND '.join(conds)}"),
            params,
        ).fetchone()
        if not row:
            return None
        d = _row_to_dict(row)
        if isinstance(d.get("params"), str):
            try:
                d["params"] = json.loads(d["params"])
            except Exception:
                pass
        return d


def claim_pending_action(action_id: int, user_id: int) -> dict | None:
    """原子地把卡片从「待确认」改成「执行中」状态标记（status=0 条件更新）。

    返回更新后的卡片；若被别人抢先则返回 None。
    """
    with session_scope() as session:
        result = session.execute(
            text(
                "UPDATE ai_pending_action SET status = 4, update_time = NOW()"
                " WHERE id = :aid AND user_id = :uid AND status = 0 AND deleted IS NULL"
            ),
            {"aid": action_id, "uid": user_id},
        )
        if result.rowcount == 0:
            return None
        row = session.execute(
            text("SELECT * FROM ai_pending_action WHERE id = :aid"),
            {"aid": action_id},
        ).fetchone()
        d = _row_to_dict(row)
        if isinstance(d.get("params"), str):
            try:
                d["params"] = json.loads(d["params"])
            except Exception:
                pass
        return d


def finish_pending_action(
    action_id: int,
    status: int,
    result_text: str | None = None,
    error_msg: str | None = None,
) -> None:
    with session_scope() as session:
        session.execute(
            text(
                "UPDATE ai_pending_action"
                " SET status = :st, result = :res, error_msg = :err,"
                "     exec_time = NOW(), update_time = NOW()"
                " WHERE id = :aid"
            ),
            {"aid": action_id, "st": status, "res": result_text, "err": error_msg},
        )


def revert_pending_action(action_id: int) -> None:
    """执行失败时把卡片从「执行中」退回「待确认」，允许重试。"""
    with session_scope() as session:
        session.execute(
            text(
                "UPDATE ai_pending_action SET status = 0, update_time = NOW()"
                " WHERE id = :aid AND status = 4"
            ),
            {"aid": action_id},
        )


def pending_actions_of_message(message_id: int) -> list[dict]:
    with session_scope() as session:
        rows = session.execute(
            text(
                "SELECT * FROM ai_pending_action WHERE message_id = :mid"
                " AND deleted IS NULL ORDER BY id ASC"
            ),
            {"mid": message_id},
        ).fetchall()
        result = []
        for r in rows:
            d = _row_to_dict(r)
            if isinstance(d.get("params"), str):
                try:
                    d["params"] = json.loads(d["params"])
                except Exception:
                    pass
            result.append(d)
        return result


def format_datetime(value: Any) -> str:
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    return str(value) if value else ""

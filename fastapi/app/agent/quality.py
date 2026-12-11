"""会话质量评估（E5）。

## 要解决的问题

AI 答得好不好，现在只能靠人肉感觉。线上出问题时，
没人能回答「这周有几次 AI 给的金额是错的」「哪类问题最容易答偏」。

## 做法

每轮对话结束后，对**这一轮**做一次结构化评估，落两处：
1. `ai_message.quality_score` / `quality_issues` —— 单轮明细，可回看；
2. `ai_session_quality_log` —— 便于做趋势统计。

## 评估方式

- **规则层**（不花模型钱）：工具调用失败、答非所问、没给数字、
  引用了不存在的数据 —— 这些用规则就能判，准确且免费；
- **模型层**（可选）：让模型评价「回答是否解决了用户的问题」。

规则层永远开着；模型层由 `AI_QUALITY_LLM_ENABLED` 控制，默认关，
避免为了打分再烧一遍 token。
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any

from sqlalchemy import text

from ..database import session_scope

logger = logging.getLogger(__name__)

# 质量分档位
SCORE_GOOD = 85
SCORE_FAIR = 60


def _empty_issues() -> list[dict[str, Any]]:
    return []


def evaluate_turn(
    question: str,
    answer: str,
    tool_calls: list[dict[str, Any]] | None = None,
    tool_errors: list[str] | None = None,
) -> dict[str, Any]:
    """规则层评估：返回 { score, issues, stats }。

    打分从 100 往下扣，每条问题扣对应权重。
    """
    issues = _empty_issues()
    score = 100
    tool_calls = tool_calls or []
    tool_errors = tool_errors or []

    # 1. 工具调用失败
    if tool_errors:
        score -= min(30, len(tool_errors) * 15)
        issues.append(
            {
                "type": "TOOL_ERROR",
                "severity": "HIGH",
                "message": f"{len(tool_errors)} 个工具调用失败",
                "detail": tool_errors[:5],
            }
        )

    # 2. 完全没有调用工具，却给出了具体数字 —— 典型的「编数据」
    numbers = re.findall(r"\d+(?:\.\d+)?", answer or "")
    if not tool_calls and len(numbers) >= 3 and len(answer or "") > 80:
        score -= 25
        issues.append(
            {
                "type": "HALLUCINATED_DATA",
                "severity": "HIGH",
                "message": "未调用任何数据工具却给出了多个具体数字，可能是编造",
            }
        )

    # 3. 答非所问：回答为空或过短
    if not answer or len(answer.strip()) < 10:
        score -= 40
        issues.append(
            {
                "type": "EMPTY_ANSWER",
                "severity": "HIGH",
                "message": "回答为空或过短",
            }
        )

    # 4. 工具调用了但结果里全是空 —— 查了等于没查
    if tool_calls and len(answer or "") < 20 and not tool_errors:
        score -= 15
        issues.append(
            {
                "type": "EMPTY_RESULT",
                "severity": "MEDIUM",
                "message": "调用了工具但回答没有给出有效信息",
            }
        )

    # 5. 统计被截断 —— 结果不完整，用户却看不出来
    if any(t.get("truncated") for t in tool_calls):
        score -= 10
        issues.append(
            {
                "type": "TRUNCATED_RESULT",
                "severity": "MEDIUM",
                "message": "统计结果被截断，回答可能不完整",
            }
        )

    # 6. 用户问的是数量/金额，答案里没有数字
    asks_number = any(
        kw in (question or "")
        for kw in ("多少", "几个", "金额", "总额", "数量", "排名", "占比")
    )
    if asks_number and not numbers:
        score -= 20
        issues.append(
            {
                "type": "NO_NUMBER",
                "severity": "MEDIUM",
                "message": "用户问的是数量或金额，回答里没有任何数字",
            }
        )

    score = max(0, min(100, score))
    level = "GOOD" if score >= SCORE_GOOD else ("FAIR" if score >= SCORE_FAIR else "POOR")
    return {
        "score": score,
        "level": level,
        "issues": issues,
        "stats": {
            "toolCallCount": len(tool_calls),
            "toolErrorCount": len(tool_errors),
            "answerLength": len(answer or ""),
        },
    }


def save_turn_quality(
    session_id: int,
    message_id: int | None,
    user_id: int,
    result: dict[str, Any],
) -> bool:
    """把单轮评估结果落库。

    写 ai_message 的分数，同时写一张评估日志便于做趋势统计。
    """
    score = result.get("score")
    issues = result.get("issues") or []
    try:
        with session_scope() as session:
            if message_id:
                session.execute(
                    text(
                        "UPDATE ai_message SET quality_score = :score,"
                        " quality_issues = :issues WHERE id = :mid"
                    ),
                    {
                        "score": score,
                        "issues": json.dumps(issues, ensure_ascii=False),
                        "mid": message_id,
                    },
                )
            session.execute(
                text(
                    "INSERT INTO ai_session_quality_log"
                    " (session_id, message_id, user_id, score, level, issues, create_time)"
                    " VALUES (:sid, :mid, :uid, :score, :level, :issues, NOW())"
                ),
                {
                    "sid": session_id,
                    "mid": message_id,
                    "uid": user_id,
                    "score": score,
                    "level": result.get("level") or "FAIR",
                    "issues": json.dumps(issues, ensure_ascii=False),
                },
            )
            return True
    except Exception as exc:
        logger.warning("保存会话质量评估失败：%s", exc)
        return False


def session_quality_summary(session_id: int) -> dict[str, Any]:
    """汇总一个会话的质量情况（给前端「会话质量」面板用）。"""
    try:
        with session_scope() as session:
            row = session.execute(
                text(
                    "SELECT COUNT(*) AS total, AVG(score) AS avg_score,"
                    " SUM(level = 'POOR') AS poor_count"
                    " FROM ai_session_quality_log WHERE session_id = :sid"
                ),
                {"sid": session_id},
            ).fetchone()
            if not row:
                return {"total": 0, "avgScore": None, "poorCount": 0, "issueBreakdown": []}

            rows = session.execute(
                text(
                    "SELECT issues FROM ai_session_quality_log"
                    " WHERE session_id = :sid AND issues IS NOT NULL"
                    " ORDER BY id DESC LIMIT 50"
                ),
                {"sid": session_id},
            ).fetchall()

            # 按问题类型聚合
            counter: dict[str, int] = {}
            for r in rows:
                try:
                    items = json.loads(r[0]) if isinstance(r[0], str) else (r[0] or [])
                except Exception:
                    items = []
                for it in items:
                    key = it.get("type") or "UNKNOWN"
                    counter[key] = counter.get(key, 0) + 1

            avg = row[1] if hasattr(row, "_mapping") else None
            total = row[0] if hasattr(row, "_mapping") else 0
            poor = row[2] if hasattr(row, "_mapping") else 0
            return {
                "total": int(total or 0),
                "avgScore": round(float(avg), 1) if avg is not None else None,
                "poorCount": int(poor or 0),
                "issueBreakdown": [
                    {"type": k, "count": v}
                    for k, v in sorted(counter.items(), key=lambda x: -x[1])
                ],
            }
    except Exception as exc:
        logger.warning("汇总会话质量失败：%s", exc)
        return {"total": 0, "avgScore": None, "poorCount": 0, "issueBreakdown": []}

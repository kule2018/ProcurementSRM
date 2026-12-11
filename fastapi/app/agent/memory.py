"""上下文记忆（E6）。

## 要解决的问题

多轮对话里，模型最容易丢的是「用户在前面提过的约束」：
- 「只看 A 供应商的订单」→ 下一轮问「那 B 呢」时忘了这个限定
- 「上个月那种口径」→ 不知道指什么
- 「刚才那张 PR-20260101001」→ 记不住是哪张

## 做法

维护一份**会话级记忆摘要**（结构化 JSON，存在 ai_session.memory_json 里），
每轮结束后由模型抽取增量更新，下次对话作为附加上下文注入。

与 LangGraph checkpointer 的区别：
checkpointer 保存的是「消息原文」，这里保存的是「从消息里提炼出的事实」。
前者越来越长且噪音大，后者短小且直接可用。

## 失效保护

- 记忆是**辅助信息**，任何时候都不能覆盖系统规则；
- 用户在当前问题里明确说了新的口径，以当前问题为准；
- 记忆抽取失败不影响主流程。
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any

from sqlalchemy import text

from ..database import session_scope
from .session_store import _row_to_dict

logger = logging.getLogger(__name__)

# 记忆里允许出现的字段与含义
MEMORY_FIELDS = {
    "supplierFilter": "用户关注的供应商（名称或 id）",
    "materialFilter": "用户关注的物料（名称或编码）",
    "timeRange": "用户关注的时间范围描述，如「上个月」「2026 年 Q1」",
    "statusFilter": "用户关注的单据状态",
    "currentObject": "用户当前正在讨论的单据（单号或类型）",
    "preferences": "用户的口径偏好，如「按含税价统计」",
    "notes": "其他需要记住的补充说明",
}

MAX_MEMORY_LEN = 500


def get_memory(session_id: int) -> dict[str, Any]:
    """取会话记忆。表里没有字段或记录时返回空字典。"""
    try:
        with session_scope() as session:
            row = session.execute(
                text("SELECT memory_json FROM ai_session WHERE id = :sid"),
                {"sid": session_id},
            ).fetchone()
            if not row:
                return {}
            raw = _row_to_dict(row).get("memory_json")
            if isinstance(raw, str) and raw.strip():
                data = json.loads(raw)
                return data if isinstance(data, dict) else {}
            if isinstance(raw, dict):
                return raw
            return {}
    except Exception as exc:
        logger.warning("读取会话记忆失败：%s", exc)
        return {}


def save_memory(session_id: int, memory: dict[str, Any]) -> bool:
    """保存会话记忆。"""
    payload = {k: v for k, v in (memory or {}).items() if v not in (None, "", [], {})}
    try:
        with session_scope() as session:
            session.execute(
                text(
                    "UPDATE ai_session SET memory_json = :mem, update_time = NOW()"
                    " WHERE id = :sid"
                ),
                {"sid": session_id, "mem": json.dumps(payload, ensure_ascii=False)},
            )
            return True
    except Exception as exc:
        logger.warning("保存会话记忆失败：%s", exc)
        return False


def memory_as_context(memory: dict[str, Any]) -> str:
    """把记忆渲染成可以拼进系统提示词的一段文字。"""
    if not memory:
        return ""
    lines = []
    for key, desc in MEMORY_FIELDS.items():
        value = memory.get(key)
        if value in (None, "", [], {}):
            continue
        if isinstance(value, (list, tuple, set)):
            value = "、".join(str(v) for v in value)
        lines.append(f"- {desc}：{value}")
    if not lines:
        return ""
    return (
        "【会话记忆（此前对话中用户提到的口径，仅供理解上下文，"
        "用户当前提问优先）】\n" + "\n".join(lines)
    )


# 单号前缀 → 记忆字段
_DOC_PREFIX = re.compile(
    r"\b((?:PR|RFQ|Q|PO|CT|RC|INV|PAY|PL|BG)\d{8,12})\b", re.IGNORECASE
)
_STATUS_WORDS = ("草稿", "待审批", "已通过", "报价中", "已截止", "已定标",
                 "待发货", "部分到货", "已完成", "待签署", "已生效", "已驳回")
_TIME_WORDS = ("今天", "昨天", "本周", "上周", "本月", "上个月", "本季度",
               "今年", "去年")


def extract_memory_from_question(question: str) -> dict[str, Any]:
    """用规则从用户提问里抽取可记忆的口径。

    不调用模型 —— 记忆抽取属于「每行对话都要跑」的路径，
    额外调 LLM 既慢又烧钱，而这里要抓的本来就是规则明确的信息。
    """
    updates: dict[str, Any] = {}
    q = question or ""

    # 单据编号
    doc_nos = [m.upper() for m in _DOC_PREFIX.findall(q)]
    if doc_nos:
        updates["currentObject"] = doc_nos[-1]

    # 状态口径
    statuses = [s for s in _STATUS_WORDS if s in q]
    if statuses:
        updates["statusFilter"] = statuses[-1]

    # 时间口径
    times = [t for t in _TIME_WORDS if t in q]
    if times:
        updates["timeRange"] = times[-1]

    # 供应商/物料（中文名或编码，短句里出现）
    supplier_match = re.search(r"(?:供应商|厂家|供方)\s*[「\"']?([\u4e00-\u9fa5A-Za-z0-9]{2,20})", q)
    if supplier_match:
        updates["supplierFilter"] = supplier_match.group(1)

    material_match = re.search(r"(?:物料|料号)\s*[「\"']?([A-Za-z0-9\-_]{3,30})", q)
    if material_match:
        updates["materialFilter"] = material_match.group(1)

    return updates


def merge_memory(
    old: dict[str, Any],
    updates: dict[str, Any],
) -> dict[str, Any]:
    """合并记忆。

    规则：
    - 标量字段：新的非空值覆盖旧的；
    - 列表字段：并集去重；
    - 都不覆盖时保留旧值。
    """
    merged = dict(old or {})
    for key, value in (updates or {}).items():
        if value in (None, "", [], {}):
            continue
        if isinstance(value, list):
            existing = merged.get(key)
            base = list(existing) if isinstance(existing, list) else []
            seen = {str(v) for v in base}
            for item in value:
                if str(item) not in seen:
                    base.append(item)
                    seen.add(str(item))
            merged[key] = base
        elif isinstance(value, str) and len(value) > MAX_MEMORY_LEN:
            merged[key] = value[:MAX_MEMORY_LEN]
        else:
            merged[key] = value
    return merged

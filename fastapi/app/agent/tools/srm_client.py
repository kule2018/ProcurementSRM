"""调用 nestjs 业务后端的 HTTP 客户端。

所有工具都透传用户 token —— 数据权限、状态机校验仍由 SpringBoot/NestJS 统一把关。
"""
from __future__ import annotations

import asyncio
from typing import Any

import httpx

from ...config import settings
from .context import current_token

_timeout = httpx.Timeout(30.0, connect=10.0)


class SrmError(Exception):
    """业务后端返回的业务错误，转成中文消息回给模型。"""


def resolve_token(token: str = "") -> str:
    """真实 token 以请求上下文为准，模型传入的仅作兜底。"""
    return current_token(token)


async def request(
    method: str,
    path: str,
    token: str,
    params: dict[str, Any] | None = None,
    json_body: dict[str, Any] | None = None,
) -> Any:
    """发起一次后端调用，返回 data 字段。失败抛 SrmError。"""
    url = f"{settings.srm_base_url.rstrip('/')}{path}"
    real_token = resolve_token(token)
    headers = {"Authorization": f"Bearer {real_token}"} if real_token else {}

    try:
        async with httpx.AsyncClient(timeout=_timeout) as client:
            resp = await client.request(
                method, url, params=params, json=json_body, headers=headers
            )
    except httpx.HTTPError as exc:
        raise SrmError(f"调用业务后端失败：{exc}") from exc

    try:
        payload = resp.json()
    except Exception:
        raise SrmError(f"业务后端返回异常（HTTP {resp.status_code}）")

    if resp.status_code != 200:
        message = payload.get("message") if isinstance(payload, dict) else None
        raise SrmError(message or f"业务后端返回 HTTP {resp.status_code}")

    if isinstance(payload, dict):
        if payload.get("code", 200) != 200:
            raise SrmError(payload.get("message") or "业务后端返回错误")
        return payload.get("data")
    return payload


def get(path: str, token: str, **params: Any) -> Any:
    """同步 GET，供工具在 LangChain 线程池里调用。"""
    return asyncio.run(request("GET", path, token, params=params or None))


def get_all(
    path: str,
    token: str,
    *,
    page_size: int = 200,
    max_pages: int = 50,
    **params: Any,
) -> tuple[list[dict[str, Any]], bool]:
    """分页拉取全部数据，返回 (记录列表, 是否被截断)。

    ## 为什么需要它

    统计类工具如果只取第一页（比如 pageSize=500），
    数据量超过上限时会被**静默截断** ——
    模型给出的「供应商中标排名」看着有模有样，实际漏掉了后面几百条，
    用户完全看不出来。这是 AI 分析里最危险的一类错误。

    ## 返回值里的 truncated 标记

    `truncated=True` 表示已经翻到 `max_pages` 仍未取完，
    工具应当把这个标记透传给前端展示，
    让用户知道「统计基于前 N 条，可能不完整」。
    """
    records: list[dict[str, Any]] = []
    page = 1
    truncated = False

    while page <= max_pages:
        query = dict(params)
        query["page"] = page
        query["pageSize"] = page_size

        data = get(path, token, **query)
        rows = (data or {}).get("list") or []
        records.extend(rows)

        total = (data or {}).get("total")
        if isinstance(total, int) and len(records) >= total:
            break
        if not rows or len(rows) < page_size:
            break
        page += 1
    else:
        # 循环正常结束（没 break），说明还有下一页没取
        truncated = True

    return records, truncated


def post(path: str, token: str, body: dict[str, Any] | None = None, **params: Any) -> Any:
    """同步 POST。"""
    return asyncio.run(
        request("POST", path, token, params=params or None, json_body=body)
    )


def put(path: str, token: str, body: dict[str, Any] | None = None, **params: Any) -> Any:
    """同步 PUT。"""
    return asyncio.run(
        request("PUT", path, token, params=params or None, json_body=body)
    )

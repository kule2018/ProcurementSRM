"""履约交付专家的 6 个只读工具。"""
from __future__ import annotations

from typing import Any

from langchain_core.tools import tool

from .srm_client import get


@tool
def list_contracts(
    token: str,
    keyword: str = "",
    status: str = "",
    supplierId: int = 0,
    page: int = 1,
    pageSize: int = 20,
) -> dict:
    """查询采购合同列表。

    什么时候用：用户问「有哪些合同」「已生效的合同有哪些」「某个供应商签了多少合同」时。

    参数：
    - token：用户登录令牌，自动透传。
    - keyword：按合同号、名称、供应商名称模糊搜索。
    - status：合同状态筛选，留空全部。可选值：
      DRAFT(草稿)、APPROVING(审批中)、SIGNING(待签署)、EFFECTIVE(已生效)、
      TERMINATED(终止)、VOIDED(作废)。
    - supplierId：供应商 id，留空 0 表示不限。
    - page / pageSize：分页参数。

    业务红线：只有「已生效」合同能被采购订单关联。
    """
    data = get(
        "/fulfillment/contract/page",
        token,
        keyword=keyword,
        status=status,
        supplierId=supplierId or "",
        page=page,
        pageSize=pageSize,
    )
    return _normalize(data, "合同列表")


@tool
def get_contract(token: str, contractId: int) -> dict:
    """查询单张合同详情（含附件、生效与终止信息）。

    什么时候用：用户问某份合同「金额多少」「什么时候生效」「为什么终止」时。

    参数：
    - token：用户登录令牌，自动透传。
    - contractId：合同 id。

    业务红线：终止与作废必须记录原因，转述时把原因带上。
    """
    data = get(f"/fulfillment/contract/{contractId}", token)
    return _normalize(data, "合同详情")


@tool
def list_purchase_orders(
    token: str,
    keyword: str = "",
    status: str = "",
    supplierId: int = 0,
    page: int = 1,
    pageSize: int = 20,
) -> dict:
    """查询采购订单列表。

    什么时候用：用户问「有哪些订单」「待发货的订单」「订单金额多少」时。

    参数：
    - token：用户登录令牌，自动透传。
    - keyword：按订单号、标题、供应商名称模糊搜索。
    - status：订单状态筛选，留空全部。可选值：
      DRAFT(草稿)、APPROVING(待审批)、TO_SHIP(待发货)、PARTIAL(部分到货)、
      COMPLETED(已完成)、CLOSED(关闭)、CANCELLED(取消)。
    - supplierId：供应商 id，留空 0 表示不限。
    - page / pageSize：分页参数。

    业务红线：订单提交审批时会复核供应商是否合格、是否本人负责。
    """
    data = get(
        "/fulfillment/order/page",
        token,
        keyword=keyword,
        status=status,
        supplierId=supplierId or "",
        page=page,
        pageSize=pageSize,
    )
    return _normalize(data, "订单列表")


@tool
def get_purchase_order(token: str, orderId: int) -> dict:
    """查询单张采购订单详情（含明细与累计收货数量）。

    什么时候用：用户问某张订单「订了什么」「收到多少了」「还差多少」时。

    参数：
    - token：用户登录令牌，自动透传。
    - orderId：订单 id。

    业务红线：明细里 receivedQty 是累计收货数量，和 quantity 相减是未收数量。
    """
    data = get(f"/fulfillment/order/{orderId}", token)
    return _normalize(data, "订单详情")


@tool
def list_receipts(
    token: str,
    keyword: str = "",
    orderId: int = 0,
    page: int = 1,
    pageSize: int = 20,
) -> dict:
    """查询收货单列表。

    什么时候用：用户问「收货记录有哪些」「这张订单收过几次」时。

    参数：
    - token：用户登录令牌，自动透传。
    - keyword：按收货单号、订单号、供应商名称模糊搜索。
    - orderId：订单 id，留空 0 表示不限。
    - page / pageSize：分页参数。

    业务红线：收货单只能对「待发货 / 部分到货」的订单登记。
    """
    data = get(
        "/fulfillment/receipt/page",
        token,
        keyword=keyword,
        orderId=orderId or "",
        page=page,
        pageSize=pageSize,
    )
    return _normalize(data, "收货单列表")


@tool
def list_receivable_orders(token: str) -> dict:
    """查询当前可登记收货的订单（待发货 / 部分到货）。

    什么时候用：用户要收货、问「哪些订单现在可以收货」时。

    参数：
    - token：用户登录令牌，自动透传。

    业务红线：只有待发货与部分到货状态的订单能收货，全部收齐后订单自动变为已完成。
    """
    data = get("/fulfillment/receipt/receivable", token)
    return {"label": "可收货订单", "list": data or [], "total": len(data or [])}


def _normalize(data: Any, label: str) -> dict:
    if data is None:
        return {"label": label, "list": [], "total": 0, "note": "未查询到数据"}
    if isinstance(data, dict) and "list" in data:
        rows = data.get("list") or []
        return {"label": label, "total": data.get("total", len(rows)), "list": rows}
    if isinstance(data, dict):
        return {"label": label, **data}
    return {"label": label, "data": data}

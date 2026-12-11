"""数据分析专家的 4 个统计工具。"""
from __future__ import annotations

from collections import Counter
from typing import Any

from langchain_core.tools import tool

from .srm_client import get, get_all

_INQUIRY_STATUS_NAME = {
    "DRAFT": "草稿",
    "QUOTING": "报价中",
    "CLOSED": "已截止",
    "AWARDED": "已定标",
    "FAILED": "流标",
    "CANCELLED": "关闭",
}

_ORDER_STATUS_NAME = {
    "DRAFT": "草稿",
    "APPROVING": "待审批",
    "TO_SHIP": "待发货",
    "PARTIAL": "部分到货",
    "COMPLETED": "已完成",
    "CLOSED": "关闭",
    "CANCELLED": "取消",
}

_REQUEST_STATUS_NAME = {
    "DRAFT": "草稿",
    "APPROVING": "待审批",
    "APPROVED": "已通过",
    "CONVERTED": "已转询价",
    "REJECTED": "已驳回",
}


@tool
def inquiry_status_distribution(token: str) -> dict:
    """统计询价单的状态分布。

    什么时候用：用户问「询价单各状态有多少」「有多少询价在报价中」时。

    参数：
    - token：用户登录令牌，自动透传。

    返回内容：每个状态的中文名与数量。
    """
    rows, truncated = get_all("/sourcing/inquiry/page", token)
    counter = Counter(r.get("status") for r in rows)
    distribution = [
        {"status": _INQUIRY_STATUS_NAME.get(k, k), "statusCode": k, "count": v}
        for k, v in counter.most_common()
    ]
    return {
        "label": "询价状态分布",
        "total": len(rows),
        "distribution": distribution,
        "truncated": truncated,
    }


@tool
def supplier_award_ranking(token: str) -> dict:
    """统计供应商中标排名。

    什么时候用：用户问「谁中标最多」「供应商中标排名」「哪几家是主力供应商」时。

    参数：
    - token：用户登录令牌，自动透传。

    返回内容：按中标次数与中标金额排序的供应商名单。
    """
    rows, truncated = get_all("/sourcing/inquiry/page", token)
    awarded = [r for r in rows if r.get("status") == "AWARDED"]

    grouped: dict[str, dict[str, Any]] = {}
    for r in awarded:
        name = r.get("awardSupplierName") or "未指定供应商"
        g = grouped.setdefault(
            name, {"supplierName": name, "awardCount": 0, "totalAmount": 0.0}
        )
        g["awardCount"] += 1
        g["totalAmount"] = round(
            g["totalAmount"] + float(r.get("awardAmount") or 0), 2
        )

    ranking = sorted(
        grouped.values(), key=lambda x: (-x["awardCount"], -x["totalAmount"])
    )
    for idx, item in enumerate(ranking):
        item["rank"] = idx + 1
    return {
        "label": "供应商中标排名",
        "awardedCount": len(awarded),
        "ranking": ranking,
        "truncated": truncated,
    }


@tool
def order_amount_summary(token: str) -> dict:
    """统计订单金额汇总。

    什么时候用：用户问「订单总金额多少」「各供应商订单金额」「按状态汇总订单」时。

    参数：
    - token：用户登录令牌，自动透传。

    返回内容：按状态汇总的订单数量与金额，以及按供应商汇总的金额排名。
    """
    rows, truncated = get_all("/fulfillment/order/page", token)

    by_status: dict[str, dict[str, Any]] = {}
    by_supplier: dict[str, dict[str, Any]] = {}
    total_amount = 0.0
    for r in rows:
        status = r.get("status") or "UNKNOWN"
        amount = float(r.get("totalAmount") or 0)
        total_amount += amount

        s = by_status.setdefault(
            status,
            {
                "status": _ORDER_STATUS_NAME.get(status, status),
                "statusCode": status,
                "count": 0,
                "amount": 0.0,
            },
        )
        s["count"] += 1
        s["amount"] = round(s["amount"] + amount, 2)

        sup = r.get("supplierName") or "未指定供应商"
        g = by_supplier.setdefault(
            sup, {"supplierName": sup, "count": 0, "amount": 0.0}
        )
        g["count"] += 1
        g["amount"] = round(g["amount"] + amount, 2)

    supplier_ranking = sorted(by_supplier.values(), key=lambda x: -x["amount"])
    for idx, item in enumerate(supplier_ranking):
        item["rank"] = idx + 1

    return {
        "label": "订单金额汇总",
        "orderCount": len(rows),
        "totalAmount": round(total_amount, 2),
        "byStatus": sorted(by_status.values(), key=lambda x: -x["amount"]),
        "bySupplier": supplier_ranking,
        "truncated": truncated,
    }


@tool
def pending_approval_count(token: str) -> dict:
    """统计各环节待审批的数量。

    什么时候用：用户问「有多少待审批」「我有多少单子要审」时。

    参数：
    - token：用户登录令牌，自动透传。

    返回内容：采购申请、询价单、采购订单、合同四个环节的待审批数量。
    """
    # 这四项只需要「数量」，后端分页返回的 total 就是全量计数，
    # 不受 pageSize 限制，所以直接读 total，不拉明细。
    pr = get("/sourcing/request/page", token, status="APPROVING", page=1, pageSize=1)
    inquiry = get("/sourcing/inquiry/page", token, status="QUOTING", page=1, pageSize=1)
    order = get("/fulfillment/order/page", token, status="APPROVING", page=1, pageSize=1)
    contract = get(
        "/fulfillment/contract/page", token, status="APPROVING", page=1, pageSize=1
    )

    def _count(payload: Any) -> int:
        data = payload or {}
        total = data.get("total")
        if isinstance(total, int):
            return total
        return len(data.get("list") or [])

    return {
        "label": "待审批数量",
        "purchaseRequest": {
            "name": "采购申请",
            "status": "待审批",
            "count": _count(pr),
        },
        "inquiry": {
            "name": "询价单",
            "status": "报价中",
            "count": _count(inquiry),
        },
        "purchaseOrder": {
            "name": "采购订单",
            "status": "待审批",
            "count": _count(order),
        },
        "contract": {
            "name": "合同",
            "status": "审批中",
            "count": _count(contract),
        },
    }

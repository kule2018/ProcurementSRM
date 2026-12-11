"""寻源询价专家的 6 个只读工具。"""
from __future__ import annotations

from typing import Any

from langchain_core.tools import tool

from .srm_client import get


@tool
def list_purchase_requests(
    token: str,
    status: str = "",
    keyword: str = "",
    page: int = 1,
    pageSize: int = 20,
) -> dict:
    """查询采购申请单列表。

    什么时候用：用户问「有哪些采购申请」「待审批的申请有哪些」「申请单状态」时。

    参数：
    - token：用户登录令牌，自动透传，不要手动改。
    - status：申请状态筛选，留空表示全部。可选值：
      DRAFT(草稿)、APPROVING(待审批)、APPROVED(已通过)、CONVERTED(已转询价)、REJECTED(已驳回)。
    - keyword：按单号或标题模糊搜索，留空不筛选。
    - page / pageSize：分页参数，默认第 1 页每页 20 条。

    业务红线：普通采购员只能看到自己负责或自己提交的申请单。
    """
    data = get(
        "/sourcing/request/page",
        token,
        status=status,
        keyword=keyword,
        page=page,
        pageSize=pageSize,
    )
    return _normalize(data, "采购申请")


@tool
def get_purchase_request(token: str, requestId: int) -> dict:
    """查询单张采购申请单的详情（含明细）。

    什么时候用：用户问某一张申请单「PR…的内容是什么」「申请了哪些物料」时。

    参数：
    - token：用户登录令牌，自动透传。
    - requestId：采购申请单 id，从列表查询结果里取。

    业务红线：明细里的行金额与预估总额由后端计算，不要自己算。
    """
    data = get(f"/sourcing/request/{requestId}", token)
    return _normalize(data, "采购申请详情")


@tool
def list_inquiries(
    token: str,
    status: str = "",
    keyword: str = "",
    page: int = 1,
    pageSize: int = 20,
) -> dict:
    """查询询价单列表。

    什么时候用：用户问「有哪些询价单」「报价中的询价有哪些」「已截止的询价」时。

    参数：
    - token：用户登录令牌，自动透传。
    - status：询价状态筛选，留空表示全部。可选值：
      DRAFT(草稿)、QUOTING(报价中)、CLOSED(已截止)、AWARDED(已定标)、FAILED(流标)、CANCELLED(关闭)。
    - keyword：按单号或标题模糊搜索。
    - page / pageSize：分页参数。

    业务红线：定标的前提是询价处于「已截止」状态。
    """
    data = get(
        "/sourcing/inquiry/page",
        token,
        status=status,
        keyword=keyword,
        page=page,
        pageSize=pageSize,
    )
    return _normalize(data, "询价单")


@tool
def get_inquiry(token: str, inquiryId: int) -> dict:
    """查询单张询价单详情（含明细、邀请供应商、各家报价）。

    什么时候用：用户问某张询价单「RFQ…邀请了哪些供应商」「明细有哪些物料」时。

    参数：
    - token：用户登录令牌，自动透传。
    - inquiryId：询价单 id。

    业务红线：只有「草稿」状态的询价单能发布；邀请不足 2 家必须写明原因。
    """
    data = get(f"/sourcing/inquiry/{inquiryId}", token)
    return _normalize(data, "询价单详情")


@tool
def list_quotes(token: str, inquiryId: int) -> dict:
    """查询某张询价单下各家供应商的报价。

    什么时候用：用户问「这张询价有几家报价」「各家报价分别是多少」时。

    参数：
    - token：用户登录令牌，自动透传。
    - inquiryId：询价单 id。

    业务红线：报价由采购员代录，来源分电话/邮件/现场，报价明细的行金额由后端计算。
    """
    data = get(f"/sourcing/inquiry/{inquiryId}/quotes", token)
    return _normalize(data, "报价列表")


@tool
def compare_inquiry(token: str, inquiryId: int) -> dict:
    """查询询价单的比价矩阵。

    什么时候用：用户问「哪家报价最低」「综合得分谁最高」「比价结果是什么」时。

    参数：
    - token：用户登录令牌，自动透传。
    - inquiryId：询价单 id。

    返回内容：每个物料的最低价与最快交期、各供应商的价格分/交期分/综合得分与名次。
    综合得分 = 价格分 × 权重 + 交期分 × 权重，默认权重是价格 0.7、交期 0.3。
    """
    data = get(f"/sourcing/inquiry/{inquiryId}/compare", token)
    return _normalize(data, "比价矩阵")


def _normalize(data: Any, label: str) -> dict:
    """把后端返回的 { list, total } 规整成模型易读的形状。"""
    if data is None:
        return {"label": label, "list": [], "total": 0, "note": "未查询到数据"}
    if isinstance(data, dict) and "list" in data:
        rows = data.get("list") or []
        return {
            "label": label,
            "total": data.get("total", len(rows)),
            "list": rows,
        }
    if isinstance(data, dict):
        return {"label": label, **data}
    return {"label": label, "data": data}

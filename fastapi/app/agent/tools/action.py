"""流程办理专家的 6 个写工具 + 待确认卡片工具。

重要：AI 永远不直接动业务表。
这 6 个工具都只做两件事：
1. 复核前置条件（查真实状态，条件不满足直接报错）
2. 往 ai_pending_action 落一张 status=0 的待确认卡片

用户点「确认执行」后，才由 action_executor 按动作编号真正去调业务后端的写接口。
"""
from __future__ import annotations

from typing import Any

from langchain_core.tools import tool
from langgraph.config import get_stream_writer

from .context import current_session_id, current_user_id
from .srm_client import SrmError, get
from ...session_store import create_pending_action

# 动作编号 → 卡片上的中文名
ACTION_NAMES = {
    "SUBMIT_REQUEST": "提交采购申请",
    "REQUEST_TO_INQUIRY": "申请转询价",
    "PUBLISH_INQUIRY": "发布询价",
    "AWARD_INQUIRY": "询价定标",
    "INQUIRY_TO_ORDER": "询价转订单",
    "SUBMIT_ORDER": "提交采购订单",
    # —— E1 写动作扩容 ——
    "APPROVE_REQUEST": "审批通过采购申请",
    "REJECT_REQUEST": "驳回采购申请",
    "APPROVE_ORDER": "审批通过采购订单",
    "REJECT_ORDER": "驳回采购订单",
    "SUBMIT_CONTRACT": "提交合同审批",
    "APPROVE_CONTRACT": "审批通过合同",
    "SIGN_CONTRACT": "签署合同生效",
    "TERMINATE_CONTRACT": "终止合同",
    "CLOSE_ORDER": "关闭采购订单",
    "CANCEL_ORDER": "取消采购订单",
}


def _push_confirm_event(action_id: int, action_code: str, title: str, summary: str) -> None:
    """把 confirm 事件推给前端（确认卡片）。"""
    try:
        writer = get_stream_writer()
        if writer:
            writer(
                {
                    "type": "confirm",
                    "actionId": action_id,
                    "actionCode": action_code,
                    "title": title,
                    "summary": summary,
                }
            )
    except Exception:
        # 非流式调用时没有 writer，忽略
        pass


def _create_card(
    token: str,
    action_code: str,
    title: str,
    summary: str,
    params: dict[str, Any],
) -> dict:
    """落一张待确认卡片并推 confirm 事件。"""
    session_id = current_session_id()
    user_id = current_user_id()
    if not session_id or not user_id:
        raise SrmError("缺少会话上下文，无法生成待确认卡片")

    action_id = create_pending_action(
        session_id=session_id,
        message_id=None,
        user_id=user_id,
        action_code=action_code,
        action_name=ACTION_NAMES.get(action_code, action_code),
        title=title,
        summary=summary,
        params=params,
    )
    _push_confirm_event(action_id, action_code, title, summary)
    return {
        "ok": True,
        "actionId": action_id,
        "actionCode": action_code,
        "actionName": ACTION_NAMES.get(action_code, action_code),
        "title": title,
        "summary": summary,
        "params": params,
        "nextStep": "已生成待确认卡片，请用户点击「确认执行」后才会真正生效。",
    }


@tool
def submit_purchase_request(
    token: str,
    requestId: int,
) -> dict:
    """提交采购申请，走审批流程。

    什么时候用：用户说「把这张申请提交了」「提交采购申请 PR…」时。

    参数：
    - token：用户登录令牌，自动透传。
    - requestId：采购申请单 id。

    业务红线：只有「草稿」或「已驳回」状态的申请可以提交；明细为空会被拒绝。
    """
    detail = get(f"/sourcing/request/{requestId}", token)
    if not detail:
        raise SrmError("采购申请不存在")
    status = detail.get("status")
    if status not in ("DRAFT", "REJECTED"):
        raise SrmError(
            f"只有草稿或已驳回状态的申请可以提交，当前状态是「{status}」"
        )
    items = detail.get("items") or []
    if not items:
        raise SrmError("申请明细为空，无法提交")

    return _create_card(
        token,
        "SUBMIT_REQUEST",
        f"提交采购申请 {detail.get('requestNo')}",
        f"把采购申请单「{detail.get('requestNo')}」（{detail.get('title')}）提交审批，"
        f"共 {len(items)} 条明细，预估总额 {detail.get('estimatedTotal')} 元。"
        f"提交后状态变为「待审批」，由管理员审批。",
        {"requestId": requestId},
    )


@tool
def convert_request_to_inquiry(
    token: str,
    requestId: int,
    inviteSupplierIds: list[int] | None = None,
    inviteReason: str = "",
    deadline: str = "",
    title: str = "",
) -> dict:
    """把采购申请整单转成询价单草稿。

    什么时候用：用户说「把这张申请转询价」「生成 RFQ」时。

    参数：
    - token：用户登录令牌，自动透传。
    - requestId：采购申请单 id。
    - inviteSupplierIds：要邀请的供应商 id 列表，至少 2 家。
    - inviteReason：邀请不足 2 家时必须填写的原因说明。
    - deadline：报价截止时间，格式 YYYY-MM-DD HH:MM:SS，留空表示由系统带出。
    - title：询价单标题，留空沿用申请标题。

    业务红线：申请必须「已通过」；一张申请只能转一次；邀请不足 2 家必须写明原因。
    """
    detail = get(f"/sourcing/request/{requestId}", token)
    if not detail:
        raise SrmError("采购申请不存在")
    status = detail.get("status")
    if status == "CONVERTED":
        raise SrmError("该申请已经转过询价，不能重复转换")
    if status != "APPROVED":
        raise SrmError(f"只有已通过的申请可以转询价，当前状态是「{status}」")

    invites = inviteSupplierIds or []
    if len(invites) < 2 and not inviteReason:
        raise SrmError("邀请供应商不足 2 家，必须填写邀请不足的原因说明")

    items = detail.get("items") or []
    params = {
        "requestId": requestId,
        "inviteSupplierIds": invites,
        "inviteReason": inviteReason,
    }
    if deadline:
        params["deadline"] = deadline
    if title:
        params["title"] = title

    return _create_card(
        token,
        "REQUEST_TO_INQUIRY",
        f"申请转询价 {detail.get('requestNo')}",
        f"把采购申请单「{detail.get('requestNo')}」整单转成询价单草稿，"
        f"带出 {len(items)} 条明细、邀请 {len(invites)} 家供应商。"
        f"转换后申请状态变为「已转询价」。",
        params,
    )


@tool
def publish_inquiry(token: str, inquiryId: int) -> dict:
    """发布询价单，让供应商开始报价。

    什么时候用：用户说「发布这张询价」「把 RFQ 发出去」时。

    参数：
    - token：用户登录令牌，自动透传。
    - inquiryId：询价单 id。

    业务红线：只有「草稿」状态的询价能发布；明细不能为空；
    要有报价截止时间且晚于当前时间；邀请不足 2 家必须写明原因。
    """
    detail = get(f"/sourcing/inquiry/{inquiryId}", token)
    if not detail:
        raise SrmError("询价单不存在")
    status = detail.get("status")
    if status != "DRAFT":
        raise SrmError(f"只有草稿状态的询价单可以发布，当前状态是「{status}」")

    items = detail.get("items") or []
    if not items:
        raise SrmError("询价明细为空，无法发布")
    invites = detail.get("invites") or []
    if len(invites) < 2 and not detail.get("inviteReason"):
        raise SrmError("邀请供应商不足 2 家，必须填写邀请不足的原因说明")
    if not detail.get("deadline"):
        raise SrmError("该询价单没有报价截止时间，请先补齐再发布")

    return _create_card(
        token,
        "PUBLISH_INQUIRY",
        f"发布询价 {detail.get('inquiryNo')}",
        f"把询价单「{detail.get('inquiryNo')}」（{detail.get('title')}）发布，"
        f"共 {len(items)} 条明细、邀请 {len(invites)} 家供应商，"
        f"报价截止时间 {detail.get('deadline')}。发布后状态变为「报价中」。",
        {"inquiryId": inquiryId},
    )


@tool
def award_inquiry(
    token: str,
    inquiryId: int,
    quoteId: int = 0,
    supplierId: int = 0,
    amount: float = 0,
) -> dict:
    """给询价单定标，确定中标供应商。

    什么时候用：用户说「定标给某某」「这家中标」「把询价定了」时。

    参数：
    - token：用户登录令牌，自动透传。
    - inquiryId：询价单 id。
    - quoteId：中标报价 id，优先传这个；不传则用 supplierId 找该供应商的报价。
    - supplierId：中标供应商 id（quoteId 为 0 时用）。
    - amount：中标金额，0 表示取报价单上的总额。

    业务红线：询价必须是「已截止」状态；中标供应商必须完成了全部明细报价。
    """
    detail = get(f"/sourcing/inquiry/{inquiryId}", token)
    if not detail:
        raise SrmError("询价单不存在")
    status = detail.get("status")
    if status != "CLOSED":
        raise SrmError(f"只有已截止状态的询价单可以定标，当前状态是「{status}」")

    quotes = detail.get("quotes") or []
    quote_items = detail.get("quoteItems") or []
    inquiry_items = detail.get("items") or []

    target_quote = None
    if quoteId:
        target_quote = next((q for q in quotes if q.get("id") == quoteId), None)
        if not target_quote:
            raise SrmError("指定的中标报价不存在")
    elif supplierId:
        target_quote = next((q for q in quotes if q.get("supplierId") == supplierId), None)
        if not target_quote:
            raise SrmError("该供应商没有提交报价，无法定标")
    else:
        raise SrmError("请指定中标供应商或中标报价")

    quoted_item_ids = {
        qi.get("inquiryItemId")
        for qi in quote_items
        if qi.get("quoteId") == target_quote.get("id")
    }
    missing = [i for i in inquiry_items if i.get("id") not in quoted_item_ids]
    if missing:
        names = "、".join(str(m.get("materialName")) for m in missing)
        raise SrmError(
            f"供应商「{target_quote.get('supplierName')}」未完成全部明细报价，缺少：{names}"
        )

    final_amount = amount if amount else float(target_quote.get("totalAmount") or 0)
    params: dict[str, Any] = {
        "inquiryId": inquiryId,
        "quoteId": target_quote.get("id"),
        "supplierId": target_quote.get("supplierId"),
        "amount": final_amount,
    }

    return _create_card(
        token,
        "AWARD_INQUIRY",
        f"定标 {detail.get('inquiryNo')}",
        f"把询价单「{detail.get('inquiryNo')}」定标给「{target_quote.get('supplierName')}」，"
        f"中标金额 {final_amount} 元。定标后状态变为「已定标」。",
        params,
    )


@tool
def convert_inquiry_to_order(
    token: str,
    inquiryId: int,
    contractId: int = 0,
    title: str = "",
) -> dict:
    """把已定标的询价单转成采购订单草稿。

    什么时候用：用户说「把这张询价转成订单」「生成 PO」时。

    参数：
    - token：用户登录令牌，自动透传。
    - inquiryId：询价单 id。
    - contractId：可选，要关联的合同 id。合同必须「已生效」且供应商与询价一致。
    - title：订单标题，留空沿用询价标题。

    业务红线：询价必须「已定标」；一张询价只能转一单；
    带出中标供应商、报价明细与中标价。
    """
    detail = get(f"/sourcing/inquiry/{inquiryId}", token)
    if not detail:
        raise SrmError("询价单不存在")
    status = detail.get("status")
    if status != "AWARDED":
        raise SrmError(f"只有已定标的询价单才能转订单，当前状态是「{status}」")
    if detail.get("orderId"):
        raise SrmError("该询价单已经转过订单，不能重复转换")

    params: dict[str, Any] = {"inquiryId": inquiryId}
    if contractId:
        params["contractId"] = contractId
    if title:
        params["title"] = title

    return _create_card(
        token,
        "INQUIRY_TO_ORDER",
        f"询价转订单 {detail.get('inquiryNo')}",
        f"把询价单「{detail.get('inquiryNo')}」转成采购订单草稿，"
        f"供应商「{detail.get('awardSupplierName')}」，"
        f"金额 {detail.get('awardAmount')} 元，带出中标报价明细与中标价。",
        params,
    )


@tool
def submit_purchase_order(token: str, orderId: int) -> dict:
    """提交采购订单，走审批流程。

    什么时候用：用户说「把这张订单提交了」「提交采购订单 PO…」时。

    参数：
    - token：用户登录令牌，自动透传。
    - orderId：采购订单 id。

    业务红线：只有「草稿」状态的订单可以提交；供应商必须合格；明细不能为空；
    只能提交本人负责的订单。
    """
    detail = get(f"/fulfillment/order/{orderId}", token)
    if not detail:
        raise SrmError("采购订单不存在")
    status = detail.get("status")
    if status != "DRAFT":
        raise SrmError(f"只有草稿状态的订单可以提交，当前状态是「{status}」")

    items = detail.get("items") or []
    if not items:
        raise SrmError("订单明细为空，无法提交")

    supplier = get(f"/srm/supplier/{detail.get('supplierId')}", token)
    if supplier and supplier.get("status") != "QUALIFIED":
        raise SrmError(
            f"供应商「{supplier.get('name')}」当前不是合格状态，不能提交订单"
        )

    return _create_card(
        token,
        "SUBMIT_ORDER",
        f"提交采购订单 {detail.get('orderNo')}",
        f"把采购订单「{detail.get('orderNo')}」（{detail.get('title')}）提交审批，"
        f"供应商「{detail.get('supplierName')}」，金额 {detail.get('totalAmount')} 元，"
        f"共 {len(items)} 条明细。提交后状态变为「待审批」。",
        {"orderId": orderId},
    )


# ======================================================================
# E1 写动作扩容
#
# 原来只覆盖「申请 → 询价 → 订单」这条主线，
# 审批、合同、订单收尾这些高频动作没法用 AI 办理，
# 用户还是得自己一个个点。
#
# 下面这批工具把审批类、合同类、订单收尾类动作补齐，
# 全部遵守同一条红线：只落待确认卡片，绝不直接改业务表。
# ======================================================================


def _require_status(detail: dict, allowed: tuple[str, ...], label: str) -> None:
    """校验单据状态是否在允许集合内。"""
    status = detail.get("status")
    if status not in allowed:
        raise SrmError(
            f"只有「{'/'.join(allowed)}」状态的{label}可以做这个操作，"
            f"当前状态是「{status}」"
        )


@tool
def approve_purchase_request(token: str, requestId: int, remark: str = "") -> dict:
    """审批通过采购申请。

    什么时候用：用户说「把这张申请批了」「同意 PR…」「通过采购申请」时。

    参数：
    - token：用户登录令牌，自动透传。
    - requestId：采购申请单 id。
    - remark：审批意见，可留空。

    业务红线：申请必须是「待审批」状态。
    """
    detail = get(f"/sourcing/request/{requestId}", token)
    if not detail:
        raise SrmError("采购申请不存在")
    _require_status(detail, ("APPROVING",), "采购申请")

    return _create_card(
        token,
        "APPROVE_REQUEST",
        f"审批通过采购申请 {detail.get('requestNo')}",
        f"把采购申请单「{detail.get('requestNo')}」（{detail.get('title')}」）审批通过，"
        f"预估总额 {detail.get('estimatedTotal')} 元。"
        + (f"审批意见：{remark}" if remark else "")
        + "通过后状态变为「已通过」，可转询价。",
        {"requestId": requestId, "remark": remark},
    )


@tool
def reject_purchase_request(token: str, requestId: int, remark: str = "") -> dict:
    """驳回采购申请。

    什么时候用：用户说「驳回这张申请」「PR 打回」时。

    参数：
    - token：用户登录令牌，自动透传。
    - requestId：采购申请单 id。
    - remark：驳回原因，建议填写，便于申请人修改。

    业务红线：申请必须是「待审批」状态。
    """
    detail = get(f"/sourcing/request/{requestId}", token)
    if not detail:
        raise SrmError("采购申请不存在")
    _require_status(detail, ("APPROVING",), "采购申请")

    return _create_card(
        token,
        "REJECT_REQUEST",
        f"驳回采购申请 {detail.get('requestNo')}",
        f"把采购申请单「{detail.get('requestNo')}」驳回。"
        + (f"驳回原因：{remark}" if remark else "未填写驳回原因")
        + "驳回后状态变为「已驳回」，申请人可修改后重新提交。",
        {"requestId": requestId, "remark": remark},
    )


@tool
def approve_purchase_order(token: str, orderId: int, remark: str = "") -> dict:
    """审批通过采购订单。

    什么时候用：用户说「批了这张订单」「同意 PO…」时。

    参数：
    - token：用户登录令牌，自动透传。
    - orderId：采购订单 id。
    - remark：审批意见，可留空。

    业务红线：订单必须是「待审批」状态。
    """
    detail = get(f"/fulfillment/order/{orderId}", token)
    if not detail:
        raise SrmError("采购订单不存在")
    _require_status(detail, ("APPROVING",), "采购订单")

    return _create_card(
        token,
        "APPROVE_ORDER",
        f"审批通过采购订单 {detail.get('orderNo')}",
        f"把采购订单「{detail.get('orderNo')}」（{detail.get('title')}」）审批通过，"
        f"供应商「{detail.get('supplierName')}」，金额 {detail.get('totalAmount')} 元。"
        + (f"审批意见：{remark}" if remark else "")
        + "通过后订单进入发货环节。",
        {"orderId": orderId, "remark": remark},
    )


@tool
def reject_purchase_order(token: str, orderId: int, remark: str = "") -> dict:
    """驳回采购订单。

    什么时候用：用户说「驳回这张订单」「PO 打回」时。

    参数：
    - token：用户登录令牌，自动透传。
    - orderId：采购订单 id。
    - remark：驳回原因，建议填写。

    业务红线：订单必须是「待审批」状态。
    """
    detail = get(f"/fulfillment/order/{orderId}", token)
    if not detail:
        raise SrmError("采购订单不存在")
    _require_status(detail, ("APPROVING",), "采购订单")

    return _create_card(
        token,
        "REJECT_ORDER",
        f"驳回采购订单 {detail.get('orderNo')}",
        f"把采购订单「{detail.get('orderNo')}」驳回。"
        + (f"驳回原因：{remark}" if remark else "未填写驳回原因")
        + "驳回后订单回到「草稿」，可修改后重新提交。",
        {"orderId": orderId, "remark": remark},
    )


@tool
def submit_contract(token: str, contractId: int) -> dict:
    """提交合同审批。

    什么时候用：用户说「提交合同」「把这版合同送审」时。

    参数：
    - token：用户登录令牌，自动透传。
    - contractId：合同 id。

    业务红线：合同必须是「草稿」状态。
    """
    detail = get(f"/fulfillment/contract/{contractId}", token)
    if not detail:
        raise SrmError("合同不存在")
    _require_status(detail, ("DRAFT",), "合同")

    return _create_card(
        token,
        "SUBMIT_CONTRACT",
        f"提交合同审批 {detail.get('contractNo')}",
        f"把合同「{detail.get('contractNo')}」（{detail.get('name')}」）提交审批，"
        f"供应商「{detail.get('supplierName')}」，金额 {detail.get('totalAmount')} 元。"
        "提交后状态变为「待审批」。",
        {"contractId": contractId},
    )


@tool
def approve_contract(token: str, contractId: int, remark: str = "") -> dict:
    """审批通过合同。

    什么时候用：用户说「批了这份合同」「同意合同…」时。

    参数：
    - token：用户登录令牌，自动透传。
    - contractId：合同 id。
    - remark：审批意见，可留空。

    业务红线：合同必须是「待审批」状态。
    """
    detail = get(f"/fulfillment/contract/{contractId}", token)
    if not detail:
        raise SrmError("合同不存在")
    _require_status(detail, ("APPROVING",), "合同")

    return _create_card(
        token,
        "APPROVE_CONTRACT",
        f"审批通过合同 {detail.get('contractNo')}",
        f"把合同「{detail.get('contractNo')}」（{detail.get('name')}」）审批通过，"
        f"金额 {detail.get('totalAmount')} 元。"
        + (f"审批意见：{remark}" if remark else "")
        + "通过后可由双方签署生效。",
        {"contractId": contractId, "remark": remark},
    )


@tool
def sign_contract(token: str, contractId: int, signDate: str = "") -> dict:
    """签署合同使其生效。

    什么时候用：用户说「签署合同」「让合同生效」时。

    参数：
    - token：用户登录令牌，自动透传。
    - contractId：合同 id。
    - signDate：签署日期，格式 YYYY-MM-DD，留空由系统取当天。

    业务红线：合同必须是「待签署」状态。
    """
    detail = get(f"/fulfillment/contract/{contractId}", token)
    if not detail:
        raise SrmError("合同不存在")
    _require_status(detail, ("SIGNING",), "合同")

    params: dict[str, Any] = {"contractId": contractId}
    if signDate:
        params["signDate"] = signDate

    return _create_card(
        token,
        "SIGN_CONTRACT",
        f"签署合同 {detail.get('contractNo')}",
        f"把合同「{detail.get('contractNo')}」（{detail.get('name')}」）签署生效，"
        f"金额 {detail.get('totalAmount')} 元。"
        + (f"签署日期：{signDate}。" if signDate else "")
        + "签署后状态变为「已生效」。",        params,
    )


@tool
def terminate_contract(token: str, contractId: int, remark: str = "") -> dict:
    """终止合同。

    什么时候用：用户说「终止这份合同」「合同作废」时。

    参数：
    - token：用户登录令牌，自动透传。
    - contractId：合同 id。
    - remark：终止原因，建议填写。

    业务红线：合同不能是「已终止」或「已作废」状态。
    """
    detail = get(f"/fulfillment/contract/{contractId}", token)
    if not detail:
        raise SrmError("合同不存在")
    _require_status(
        detail, ("DRAFT", "APPROVING", "SIGNING", "EFFECTIVE"), "合同"
    )

    return _create_card(
        token,
        "TERMINATE_CONTRACT",
        f"终止合同 {detail.get('contractNo')}",
        f"把合同「{detail.get('contractNo')}」（{detail.get('name')}」）终止。"
        + (f"终止原因：{remark}" if remark else "未填写终止原因")
        + "终止后合同不再生效。",
        {"contractId": contractId, "remark": remark},
    )


@tool
def close_purchase_order(token: str, orderId: int, remark: str = "") -> dict:
    """关闭采购订单。

    什么时候用：用户说「把这张订单关掉」「订单结束」时。

    参数：
    - token：用户登录令牌，自动透传。
    - orderId：采购订单 id。
    - remark：关闭说明，可留空。

    业务红线：订单只能是「草稿 / 待审批 / 待发货」，
    且**必须填写关闭原因**（后端强制要求）。
    """
    detail = get(f"/fulfillment/order/{orderId}", token)
    if not detail:
        raise SrmError("采购订单不存在")
    _require_status(detail, ("DRAFT", "APPROVING", "TO_SHIP"), "采购订单")
    if not remark:
        raise SrmError("关闭订单必须填写关闭原因")

    return _create_card(
        token,
        "CLOSE_ORDER",
        f"关闭采购订单 {detail.get('orderNo')}",
        f"把采购订单「{detail.get('orderNo')}」（{detail.get('title')}」）关闭，"
        f"关闭原因：{remark}。关闭后订单状态变为「已关闭」。",
        {"orderId": orderId, "remark": remark},
    )


@tool
def cancel_purchase_order(token: str, orderId: int, remark: str = "") -> dict:
    """取消采购订单。

    什么时候用：用户说「取消这张订单」「PO 不要了」时。

    参数：
    - token：用户登录令牌，自动透传。
    - orderId：采购订单 id。
    - remark：取消原因，建议填写。

    业务红线：订单只能是「草稿 / 待审批」，
    且**必须填写取消原因**（后端强制要求）；已发货的订单不能取消。
    """
    detail = get(f"/fulfillment/order/{orderId}", token)
    if not detail:
        raise SrmError("采购订单不存在")
    _require_status(detail, ("DRAFT", "APPROVING"), "采购订单")
    if not remark:
        raise SrmError("取消订单必须填写取消原因")

    return _create_card(
        token,
        "CANCEL_ORDER",
        f"取消采购订单 {detail.get('orderNo')}",
        f"把采购订单「{detail.get('orderNo')}」（{detail.get('title')}」）取消，"
        f"取消原因：{remark}。取消后订单状态变为「已取消」。",
        {"orderId": orderId, "remark": remark},
    )

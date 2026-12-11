"""待确认卡片的执行器：用户点「确认执行」后，真正去调业务后端的写接口。

关键点：
- 确认接口是图外的独立 HTTP 请求，所以 token 是参数传进去的，
  不是从对话请求的 ContextVar 取。
- 卡片状态更新时附带 status=0 条件，连点两次也只有一次生效。
"""
from __future__ import annotations

from typing import Any

from .session_store import (
    claim_pending_action,
    finish_pending_action,
    get_pending_action,
    revert_pending_action,
)
from .tools.srm_client import SrmError, post

# 动作编号 → (业务后端路径, 参数构造)
def _submit_request(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/sourcing/request/{p['requestId']}/submit", {}


def _request_to_inquiry(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    body: dict[str, Any] = {
        "inviteSupplierIds": p.get("inviteSupplierIds") or [],
        "inviteReason": p.get("inviteReason") or "",
    }
    if p.get("deadline"):
        body["deadline"] = p["deadline"]
    if p.get("title"):
        body["title"] = p["title"]
    return f"/sourcing/request/{p['requestId']}/convert", body


def _publish_inquiry(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/sourcing/inquiry/{p['inquiryId']}/publish", {}


def _award_inquiry(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    body = {"quoteId": p.get("quoteId"), "amount": p.get("amount")}
    if p.get("supplierId"):
        body["supplierId"] = p["supplierId"]
    return f"/sourcing/inquiry/{p['inquiryId']}/award", body


def _inquiry_to_order(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    body: dict[str, Any] = {}
    if p.get("contractId"):
        body["contractId"] = p["contractId"]
    if p.get("title"):
        body["title"] = p["title"]
    return f"/fulfillment/order/from-inquiry/{p['inquiryId']}", body


def _submit_order(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/fulfillment/order/{p['orderId']}/submit", {}


# —— E1 写动作扩容：审批类 / 合同类 / 订单收尾类 ——

def _approve_request(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/sourcing/request/{p['requestId']}/approve", {
        "remark": p.get("remark") or "",
    }


def _reject_request(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/sourcing/request/{p['requestId']}/reject", {
        "remark": p.get("remark") or "",
    }


def _approve_order(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/fulfillment/order/{p['orderId']}/approve", {
        "remark": p.get("remark") or "",
    }


def _reject_order(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/fulfillment/order/{p['orderId']}/reject", {
        "remark": p.get("remark") or "",
    }


def _submit_contract(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/fulfillment/contract/{p['contractId']}/submit", {}


def _approve_contract(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/fulfillment/contract/{p['contractId']}/approve", {
        "remark": p.get("remark") or "",
    }


def _sign_contract(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    body: dict[str, Any] = {}
    if p.get("signDate"):
        body["signDate"] = p["signDate"]
    return f"/fulfillment/contract/{p['contractId']}/sign", body


def _terminate_contract(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/fulfillment/contract/{p['contractId']}/terminate", {
        "reason": p.get("remark") or "",
    }


def _close_order(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/fulfillment/order/{p['orderId']}/close", {
        "reason": p.get("remark") or "",
    }


def _cancel_order(p: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    return f"/fulfillment/order/{p['orderId']}/cancel", {
        "reason": p.get("remark") or "",
    }


ACTIONS = {
    "SUBMIT_REQUEST": _submit_request,
    "REQUEST_TO_INQUIRY": _request_to_inquiry,
    "PUBLISH_INQUIRY": _publish_inquiry,
    "AWARD_INQUIRY": _award_inquiry,
    "INQUIRY_TO_ORDER": _inquiry_to_order,
    "SUBMIT_ORDER": _submit_order,
    # —— E1 写动作扩容 ——
    "APPROVE_REQUEST": _approve_request,
    "REJECT_REQUEST": _reject_request,
    "APPROVE_ORDER": _approve_order,
    "REJECT_ORDER": _reject_order,
    "SUBMIT_CONTRACT": _submit_contract,
    "APPROVE_CONTRACT": _approve_contract,
    "SIGN_CONTRACT": _sign_contract,
    "TERMINATE_CONTRACT": _terminate_contract,
    "CLOSE_ORDER": _close_order,
    "CANCEL_ORDER": _cancel_order,
}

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


def execute_action(action_id: int, user_id: int, token: str) -> dict[str, Any]:
    """执行一张待确认卡片。

    返回：{ ok, message, actionId, data }
    """
    card = get_pending_action(action_id, user_id)
    if not card:
        return {"ok": False, "message": "待确认卡片不存在", "actionId": action_id}

    if card.get("status") == 1:
        return {
            "ok": False,
            "message": "该卡片已经执行过了",
            "actionId": action_id,
        }
    if card.get("status") == 2:
        return {
            "ok": False,
            "message": "该卡片已被取消",
            "actionId": action_id,
        }

    action_code = card.get("actionCode")
    handler = ACTIONS.get(action_code)
    if not handler:
        finish_pending_action(action_id, 3, None, f"未知的动作编号：{action_code}")
        return {
            "ok": False,
            "message": f"未知的动作编号：{action_code}",
            "actionId": action_id,
        }

    # 原子占用卡片：status=0 条件更新，连点两次也只有一次生效
    claimed = claim_pending_action(action_id, user_id)
    if claimed is None:
        return {
            "ok": False,
            "message": "该卡片已被处理，请勿重复执行",
            "actionId": action_id,
        }

    params = card.get("params") or {}
    try:
        path, body = handler(params)
        data = post(path, token, body or {})
    except SrmError as exc:
        revert_pending_action(action_id)
        finish_pending_action(action_id, 3, None, str(exc))
        return {
            "ok": False,
            "message": str(exc),
            "actionId": action_id,
            "actionCode": action_code,
        }
    except Exception as exc:  # 网络异常等
        revert_pending_action(action_id)
        finish_pending_action(action_id, 3, None, f"执行失败：{exc}")
        return {
            "ok": False,
            "message": f"执行失败：{exc}",
            "actionId": action_id,
            "actionCode": action_code,
        }

    message = _describe(action_code, params, data)
    finish_pending_action(action_id, 1, message, None)
    return {
        "ok": True,
        "message": message,
        "actionId": action_id,
        "actionCode": action_code,
        "data": data,
    }


def cancel_action(action_id: int, user_id: int) -> dict[str, Any]:
    """取消一张待确认卡片，业务数据一分不动。"""
    card = get_pending_action(action_id, user_id)
    if not card:
        return {"ok": False, "message": "待确认卡片不存在", "actionId": action_id}
    if card.get("status") != 0:
        return {
            "ok": False,
            "message": f"该卡片当前状态为「{card.get('status')}」，不能取消",
            "actionId": action_id,
        }
    finish_pending_action(action_id, 2, "用户已取消", None)
    return {"ok": True, "message": "已取消该操作，业务数据未做任何修改", "actionId": action_id}


def _describe(action_code: str, params: dict[str, Any], data: Any) -> str:
    """把执行结果写成人话。"""
    if action_code == "SUBMIT_REQUEST":
        no = (data or {}).get("requestNo") or params.get("requestId")
        return f"已提交采购申请 {no}，状态变为「待审批」。"
    if action_code == "REQUEST_TO_INQUIRY":
        no = (data or {}).get("inquiryNo") or ""
        return f"已把采购申请转为询价单 {no}，状态为「草稿」，可发布报价。"
    if action_code == "PUBLISH_INQUIRY":
        return "已发布询价单，状态变为「报价中」，等待供应商报价。"
    if action_code == "AWARD_INQUIRY":
        no = (data or {}).get("inquiryNo") or ""
        name = (data or {}).get("supplierName") or ""
        amount = (data or {}).get("amount") or params.get("amount") or 0
        return f"已把询价单 {no} 定标给「{name}」，中标金额 {amount} 元。"
    if action_code == "INQUIRY_TO_ORDER":
        no = (data or {}).get("orderNo") or ""
        return f"已生成采购订单草稿 {no}，供应商与明细已从中标报价带出，接下来可提交审批。"
    if action_code == "SUBMIT_ORDER":
        no = (data or {}).get("orderNo") or params.get("orderId")
        return f"已提交采购订单 {no}，状态变为「待审批」。"
    # —— E1 写动作扩容 ——
    if action_code == "APPROVE_REQUEST":
        no = (data or {}).get("requestNo") or params.get("requestId")
        return f"已审批通过采购申请 {no}，状态变为「已通过」。"
    if action_code == "REJECT_REQUEST":
        no = (data or {}).get("requestNo") or params.get("requestId")
        return f"已驳回采购申请 {no}，状态变为「已驳回」。"
    if action_code == "APPROVE_ORDER":
        no = (data or {}).get("orderNo") or params.get("orderId")
        return f"已审批通过采购订单 {no}，状态变为「待发货」。"
    if action_code == "REJECT_ORDER":
        no = (data or {}).get("orderNo") or params.get("orderId")
        return f"已驳回采购订单 {no}，状态回到「草稿」。"
    if action_code == "SUBMIT_CONTRACT":
        no = (data or {}).get("contractNo") or params.get("contractId")
        return f"已提交合同 {no}，状态变为「待审批」。"
    if action_code == "APPROVE_CONTRACT":
        no = (data or {}).get("contractNo") or params.get("contractId")
        return f"已审批通过合同 {no}，状态变为「待签署」。"
    if action_code == "SIGN_CONTRACT":
        no = (data or {}).get("contractNo") or params.get("contractId")
        return f"已签署合同 {no}，状态变为「已生效」。"
    if action_code == "TERMINATE_CONTRACT":
        no = (data or {}).get("contractNo") or params.get("contractId")
        return f"已终止合同 {no}。"
    if action_code == "CLOSE_ORDER":
        no = (data or {}).get("orderNo") or params.get("orderId")
        return f"已关闭采购订单 {no}，状态变为「已关闭」。"
    if action_code == "CANCEL_ORDER":
        no = (data or {}).get("orderNo") or params.get("orderId")
        return f"已取消采购订单 {no}，状态变为「已取消」。"
    return "操作已执行完成。"

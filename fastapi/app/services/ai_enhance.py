"""AI 增强服务：需求预测 / 供应商推荐 / 合同审查 / 异常派单。

只用标准库 + 现有 srm_client.get 读取业务后端数据，不新增依赖、不直接写库。
get() 内部使用 asyncio.run，必须在同步上下文调用（路由用普通 def）。
"""
from __future__ import annotations

import re
import time
from typing import Any

from ..agent.tools.srm_client import SrmError, get


def _fetch(path: str, token: str, warnings: list[str], **params: Any) -> Any:
    """读取业务数据；业务后端不可用时降级为空，并把原因返回给前端。"""
    try:
        return get(path, token, **params)
    except SrmError as exc:
        warnings.append(f"{path}：{exc}")
        return None


def _rows(data: Any) -> list[dict[str, Any]]:
    if isinstance(data, list):
        return [r for r in data if isinstance(r, dict)]
    if isinstance(data, dict):
        for key in ("list", "rows", "items", "records"):
            if isinstance(data.get(key), list):
                return [r for r in data[key] if isinstance(r, dict)]
    return []


def _num(value: Any, default: float = 0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _month_after(month: str, offset: int) -> str:
    """YYYY-MM 加 N 个月。"""
    match = re.match(r"^(\d{4})-(\d{2})", str(month or ""))
    if not match:
        return ""
    total = int(match.group(1)) * 12 + int(match.group(2)) - 1 + offset
    return f"{total // 12:04d}-{total % 12 + 1:02d}"


def _linear_forecast(values: list[float], steps: int) -> list[float]:
    """最小二乘线性趋势外推，样本不足时退化为平均值。"""
    if not values:
        return [0.0] * steps
    if len(values) == 1:
        return [values[0]] * steps

    n = len(values)
    xs = list(range(n))
    mx = sum(xs) / n
    my = sum(values) / n
    denom = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, values)) / denom if denom else 0.0
    intercept = my - slope * mx
    result = []
    for i in range(1, steps + 1):
        x = n - 1 + i
        value = intercept + slope * x
        result.append(round(max(value, 0.0), 2))
    return result


# ---------------------------------------------------------------- 需求预测

def demand_forecast(material: str = "", months: int = 3, token: str = "") -> dict[str, Any]:
    """基于历史订单/收货金额趋势预测未来 N 个月的采购需求。"""
    warnings: list[str] = []
    horizon = min(max(int(months or 3), 1), 12)

    monthly = _fetch("/analytics/spend/monthly", token, warnings, months=12)
    board = _fetch("/dashboard", token, warnings)
    shortage = _fetch("/inventory/shortage", token, warnings)

    history_rows = _rows(monthly)
    history = [
        {"month": r.get("month"), "amount": round(_num(r.get("receiptAmount")) or _num(r.get("orderAmount")), 2)}
        for r in history_rows
    ][-12:]
    samples = [item["amount"] for item in history]

    # 指定物料时，用物料 Top 榜里的金额占比把整体趋势折算到该物料。
    share = 1.0
    unit_price = 0.0
    if material:
        tops = _rows((board or {}).get("topMaterials")) if isinstance(board, dict) else []
        key = material.strip().lower()
        matched = next(
            (r for r in tops if key in str(r.get("materialName") or "").lower()
             or key in str(r.get("materialCode") or "").lower()),
            None,
        )
        total_top = sum(_num(r.get("amount")) for r in tops)
        if matched and total_top > 0:
            share = min(_num(matched.get("amount")) / total_top, 1.0)
            qty = _num(matched.get("qty"))
            unit_price = _num(matched.get("amount")) / qty if qty > 0 else 0.0
        else:
            warnings.append(f"未在物料采购榜中找到“{material}”，按整体支出趋势估算")

    last_month = history[-1]["month"] if history else time.strftime("%Y-%m")
    forecast = []
    for i, amount in enumerate(_linear_forecast(samples, horizon), start=1):
        item: dict[str, Any] = {
            "month": _month_after(last_month, i),
            "amount": round(amount * share, 2),
            "confidence": round(max(0.45, 0.9 - 0.05 * i - (0.15 if len(samples) < 3 else 0)), 2),
        }
        if unit_price > 0:
            item["qty"] = round(item["amount"] / unit_price, 2)
        forecast.append(item)

    if len(samples) >= 4:
        first_half = sum(samples[: len(samples) // 2]) / (len(samples) // 2)
        second_half = sum(samples[len(samples) // 2 :]) / (len(samples) - len(samples) // 2)
        trend = "上升" if second_half > first_half * 1.1 else "下降" if second_half < first_half * 0.9 else "平稳"
    else:
        trend = "样本不足"

    suggestions: list[str] = []
    if trend == "上升":
        suggestions.append("需求呈上升趋势，建议提前锁定框架协议与产能，避免临时询价拉长交期")
    elif trend == "下降":
        suggestions.append("需求走弱，建议压缩安全库存、减少批量采购以释放现金流")
    else:
        suggestions.append("需求相对平稳，可按历史月均量滚动补货")
    if material:
        suggestions.append(f"请以“{material}”的 BOM 与安全库存复核预测值，预测仅供参考")

    shortage_rows = _rows(shortage)
    shortage_count = len(shortage_rows)
    if shortage_count:
        suggestions.append(f"当前有 {shortage_count} 项库存低于安全库存，建议优先安排补货")

    return {
        "material": material or "全部物料",
        "history": history,
        "forecast": forecast,
        "trend": trend,
        "basis": {
            "monthsUsed": len(samples),
            "materialShare": round(share, 4),
            "unitPrice": round(unit_price, 4),
            "shortageCount": shortage_count,
        },
        "suggestions": suggestions,
        "warnings": warnings,
    }


# ---------------------------------------------------------------- 供应商推荐

_LEVEL_WEIGHT = {"STRATEGIC": 12, "CORE": 9, "GENERAL": 6, "ALTERNATE": 3}


def recommend_supplier(category: str = "", limit: int = 5, token: str = "") -> dict[str, Any]:
    """综合供应商记分卡、等级、资质状态和品类标签给出推荐排序。"""
    warnings: list[str] = []
    top_n = min(max(int(limit or 5), 1), 20)

    scorecard = _rows(_fetch("/analytics/supplier-scorecard", token, warnings, limit=50))
    # /srm/supplier/list 只返回合格供应商，且无额外权限要求
    supplier_list = _fetch("/srm/supplier/list", token, warnings)
    suppliers = _rows(supplier_list)

    score_by_id = {str(r.get("supplierId")): r for r in scorecard}
    score_by_name = {str(r.get("supplierName")): r for r in scorecard}
    key = category.strip().lower()

    candidates = []
    for s in suppliers:
        card = score_by_id.get(str(s.get("id"))) or score_by_name.get(str(s.get("name"))) or {}
        base = _num(card.get("score"), 60.0)
        level_bonus = _LEVEL_WEIGHT.get(str(s.get("level") or ""), 3)
        tags = str(s.get("tags") or "")
        tag_bonus = 5 if key and key in tags.lower() else 0
        qualified_bonus = 3 if str(s.get("status")) == "QUALIFIED" else 0
        issues = int(_num(card.get("issueCount")))
        score = round(max(0.0, min(100.0, base + level_bonus + tag_bonus + qualified_bonus - issues)), 2)

        reasons = [
            f"记分卡综合得分 {_num(card.get('score')):.1f}" if card else "暂无记分卡数据，按基础分估算",
            f"供应商等级：{s.get('level') or '未分级'}",
        ]
        if tag_bonus:
            reasons.append(f"标签命中品类“{category}”")
        if issues == 0 and card:
            reasons.append("近期无未关闭质量异常")
        elif issues:
            reasons.append(f"存在 {issues} 项未关闭质量异常，需重点跟进")

        candidates.append(
            {
                "supplierId": s.get("id"),
                "supplierName": s.get("name"),
                "code": s.get("code"),
                "level": s.get("level"),
                "score": score,
                "orderAmount": round(_num(card.get("orderAmount")), 2),
                "receiptAmount": round(_num(card.get("receiptAmount")), 2),
                "reasons": reasons,
            }
        )

    candidates.sort(key=lambda item: item["score"], reverse=True)
    if not candidates:
        warnings.append("没有可用的合格供应商数据，请检查供应商档案")
    if category and not any(key in str(s.get("tags") or "").lower() for s in suppliers):
        warnings.append(f"没有供应商标签命中“{category}”，推荐结果仅按综合得分排序")

    return {
        "category": category or "全部品类",
        "candidates": candidates[:top_n],
        "warnings": warnings,
    }


# ---------------------------------------------------------------- 合同审查

_CLAUSE_RULES: list[tuple[str, tuple[str, ...], str, str]] = [
    ("付款条件", ("付款", "支付", "账期", "结算", "发票"), "明确付款节点、比例、账期与发票要求", "HIGH"),
    ("交付与验收", ("交付", "到货", "交货", "验收", "交期"), "约定交付时间、地点、验收标准与签收凭证", "HIGH"),
    ("违约责任", ("违约", "赔偿", "罚金", "滞纳金"), "补充违约情形、赔偿上限与计算方式", "HIGH"),
    ("争议解决", ("争议", "仲裁", "诉讼", "管辖"), "明确争议解决方式与管辖地", "HIGH"),
    ("生效条件", ("生效", "签字", "盖章", "签署"), "写明生效条件、签署主体与生效日期", "HIGH"),
    ("质量与质保", ("质量", "质保", "保修", "检验", "售后"), "明确质量标准、质保期限与售后责任", "MEDIUM"),
    ("价格与调价", ("价格", "单价", "总价", "调价", "含税"), "确认价格口径、税率与调价触发条件", "MEDIUM"),
    ("合同有效期", ("有效期", "期限", "终止日期", "到期"), "约定起止日期与到期续签/终止规则", "MEDIUM"),
    ("保密条款", ("保密", "机密", "商业秘密"), "增加保密范围、期限与违约责任", "LOW"),
    ("不可抗力", ("不可抗力", "自然灾害", "疫情"), "增加不可抗力通知与免责边界", "LOW"),
]


def review_contract_clauses(contract_id: int = 0, clauses: str = "", token: str = "") -> dict[str, Any]:
    """按采购合同审查清单检查条款覆盖度（规则式审查，不替代法务意见）。"""
    warnings: list[str] = []
    contract = None
    if contract_id:
        contract = _fetch(f"/fulfillment/contract/{int(contract_id)}", token, warnings)
        if not contract:
            warnings.append(f"未读取到合同 {contract_id} 的详情")

    text = (clauses or "").strip()
    if not text and isinstance(contract, dict):
        text = str(contract.get("remark") or "")
    lowered = text.lower()

    findings = []
    for name, keywords, suggestion, level in _CLAUSE_RULES:
        covered = any(word.lower() in lowered for word in keywords)
        findings.append(
            {
                "clause": name,
                "status": "已覆盖" if covered else "缺失",
                "level": "INFO" if covered else level,
                "suggestion": "" if covered else suggestion,
            }
        )

    if isinstance(contract, dict):
        if _num(contract.get("amount")) <= 0:
            findings.append({"clause": "合同金额", "status": "异常", "level": "HIGH", "suggestion": "合同金额为空或为 0，请核对"})
        start, end = contract.get("startDate"), contract.get("endDate")
        if start and end and str(end) < str(start):
            findings.append({"clause": "合同期限", "status": "异常", "level": "HIGH", "suggestion": "结束日期早于开始日期，请核对"})

    missing_high = [f for f in findings if f["status"] != "已覆盖" and f["level"] == "HIGH"]
    missing_any = [f for f in findings if f["status"] != "已覆盖"]
    overall = "高" if missing_high else "中" if missing_any else "低"
    suggestions = [f["suggestion"] for f in missing_any if f["suggestion"]]

    return {
        "contractNo": (contract or {}).get("contractNo") if isinstance(contract, dict) else None,
        "contractName": (contract or {}).get("name") if isinstance(contract, dict) else None,
        "clausesChecked": len(_CLAUSE_RULES),
        "coveredCount": len(_CLAUSE_RULES) - sum(1 for f in findings[: len(_CLAUSE_RULES)] if f["status"] != "已覆盖"),
        "overallRisk": overall,
        "findings": findings,
        "suggestions": suggestions,
        "disclaimer": "规则式辅助审查，最终以法务审核为准",
        "warnings": warnings,
    }


# ---------------------------------------------------------------- 异常派单

_OWNER_BY_BIZ = {
    "REQUEST": ("采购员", 24),
    "INQUIRY": ("采购员", 24),
    "ORDER": ("采购员", 12),
    "CONTRACT": ("合同管理员", 24),
    "RECEIPT": ("收货员", 12),
    "SUPPLIER": ("供应商管理员", 48),
    "QUALITY": ("质量工程师", 12),
    "BUDGET": ("财务 BP", 48),
}
_PRIORITY_ORDER = {"P0": 0, "P1": 1, "P2": 2}


def dispatch_anomaly(limit: int = 20, token: str = "") -> dict[str, Any]:
    """汇总我的预警、超预算与库存短缺，生成建议派单（不执行写操作）。"""
    warnings: list[str] = []
    top_n = min(max(int(limit or 20), 1), 100)

    alerts = _rows(_fetch("/platform/alerts/my", token, warnings, limit=100))
    budget = _fetch("/analytics/budget-execution", token, warnings)
    shortage = _rows(_fetch("/inventory/shortage", token, warnings))

    dispatches: list[dict[str, Any]] = []
    for alert in alerts:
        level = str(alert.get("level") or "INFO")
        priority = "P0" if level == "CRITICAL" else "P1" if level == "WARN" else "P2"
        owner, hours = _OWNER_BY_BIZ.get(str(alert.get("bizType") or ""), ("采购主管", 24))
        dispatches.append(
            {
                "source": "预警",
                "refId": alert.get("id"),
                "title": alert.get("title") or alert.get("alertName") or "AI 预警",
                "level": level,
                "priority": priority,
                "owner": owner,
                "deadlineHours": hours,
                "reason": str(alert.get("content") or "")[:300],
                "suggestion": str(alert.get("suggestion") or "请核实后处理预警")[:300],
            }
        )

    if isinstance(budget, dict):
        for row in _rows(budget.get("list")):
            rate = _num(row.get("executionRate"))
            if rate <= 100:
                continue
            dispatches.append(
                {
                    "source": "预算",
                    "refId": row.get("budgetId"),
                    "title": f"预算超支：{row.get('deptName') or '-'} / {row.get('categoryName') or '-'}",
                    "level": "CRITICAL" if rate > 120 else "WARN",
                    "priority": "P0" if rate > 120 else "P1",
                    "owner": _OWNER_BY_BIZ["BUDGET"][0],
                    "deadlineHours": _OWNER_BY_BIZ["BUDGET"][1],
                    "reason": f"执行率 {rate:.2f}%，超出预算 ¥ {_num(row.get('usedAmount')) + _num(row.get('frozenAmount')) + _num(row.get('pendingAmount')) - _num(row.get('amount')):.2f}",
                    "suggestion": "暂停新增采购申请占用，核对已冻结金额并推动预算调整",
                }
            )

    for row in shortage:
        name = row.get("materialName") or row.get("materialCode") or "未知物料"
        dispatches.append(
            {
                "source": "库存",
                "refId": row.get("id"),
                "title": f"库存低于安全库存：{name}",
                "level": "WARN",
                "priority": "P1",
                "owner": "采购计划员",
                "deadlineHours": 24,
                "reason": f"现有 {_num(row.get('quantity'))}，安全库存 {_num(row.get('safetyStock'))}",
                "suggestion": "结合在途订单补货，必要时发起紧急采购申请",
            }
        )

    dispatches.sort(key=lambda item: _PRIORITY_ORDER.get(item["priority"], 3))
    dispatches = dispatches[:top_n]

    grouped: dict[str, list[Any]] = {}
    for item in dispatches:
        grouped.setdefault(item["owner"], []).append(item["refId"])

    return {
        "total": len(dispatches),
        "dispatches": dispatches,
        "byOwner": [
            {"owner": owner, "count": len(ids), "refIds": ids}
            for owner, ids in sorted(grouped.items(), key=lambda kv: -len(kv[1]))
        ],
        "warnings": warnings,
        "disclaimer": "仅生成派单建议，未执行任何写操作",
    }

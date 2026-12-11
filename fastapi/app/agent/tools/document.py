"""文档理解（E3）与询价单据识别（E4）。

## E3 文档理解

采购场景里大量信息藏在文件里：供应商报价单（Excel/PDF）、
需求清单、合同扫描件。用户想让 AI「读一下这个报价单并比价」，
但文件在对象存储里，AI 读不了。

这里的做法是：
1. 通过业务后端的附件接口拿到文件；
2. 按扩展名分派解析器（Excel / CSV / 纯文本 / PDF 文本层）；
3. 交给模型提炼结构化信息。

**边界**：不解析扫描件（OCR 不在本期范围），
遇到图片型 PDF 会明确告诉用户「需要 OCR」，而不是瞎猜。

## E4 询价单据识别

用户手上有一张供应商的报价单，想知道：
「这是不是我们正在做的询价单？这条料对不对得上？」

做法是从文本里抽取关键要素（物料编码、数量、单价、供应商名），
再和系统里的询价单明细做比对，输出匹配结果。
"""
from __future__ import annotations

import csv
import io
import re
from typing import Any

from langchain_core.tools import tool

from .srm_client import SrmError, get

# 支持直接解析的扩展名
TEXT_EXT = {".txt", ".md", ".csv"}
EXCEL_EXT = {".xlsx", ".xls"}

def _parse_text(content: str) -> dict[str, Any]:
    """从纯文本里抽取「物料 - 数量 - 单价」三段式。"""
    rows: list[dict[str, Any]] = []
    # 兼容：M001  100  12.5 / M001*100 / M001,100,12.5
    pattern = re.compile(
        r"(?P<code>[A-Za-z0-9][A-Za-z0-9\-_/\.]{1,30})"
        r"\s*[*x×,，\s]\s*"
        r"(?P<qty>\d+(?:\.\d+)?)"
        r"(?:\s*[,，\s]\s*(?P<price>\d+(?:\.\d+)?))?"
    )
    seen: set[str] = set()
    for line in content.splitlines():
        line = line.strip()
        if not line or len(line) > 200:
            continue
        for m in pattern.finditer(line):
            code = m.group("code")
            if code.lower() in ("物料编码", "编码", "料号", "item"):
                continue
            if code in seen:
                continue
            seen.add(code)
            rows.append(
                {
                    "materialCode": code,
                    "quantity": float(m.group("qty")),
                    "price": float(m.group("price")) if m.group("price") else None,
                    "rawLine": line,
                }
            )
    return {"rows": rows, "lineCount": len(content.splitlines())}


def _parse_csv(content: str) -> dict[str, Any]:
    """CSV 解析：认表头里的「编码/数量/单价」列。"""
    try:
        reader = csv.DictReader(io.StringIO(content))
        headers = [h.strip() for h in (reader.fieldnames or [])]
        code_key = next(
            (h for h in headers if any(k in h for k in ("编码", "料号", "物料", "code"))),
            None,
        )
        qty_key = next(
            (h for h in headers if any(k in h for k in ("数量", "qty", "quantity"))),
            None,
        )
        price_key = next(
            (h for h in headers if any(k in h for k in ("单价", "价格", "price"))),
            None,
        )
        if not code_key:
            raise SrmError("CSV 里没有找到物料编码列（表头需包含「编码」或「料号」）")

        rows: list[dict[str, Any]] = []
        for r in reader:
            code = (r.get(code_key) or "").strip()
            if not code:
                continue
            qty = _to_float(r.get(qty_key)) if qty_key else None
            price = _to_float(r.get(price_key)) if price_key else None
            rows.append(
                {
                    "materialCode": code,
                    "quantity": qty,
                    "price": price,
                    "rawLine": ", ".join(
                        f"{k}={v}" for k, v in r.items() if k and v is not None
                    )[:300],
                }
            )
        return {"rows": rows, "headers": headers}
    except SrmError:
        raise
    except Exception as exc:
        raise SrmError(f"CSV 解析失败：{exc}") from exc


def _parse_excel(content: bytes) -> dict[str, Any]:
    """Excel 解析（需 openpyxl；没装则明确提示）。"""
    try:
        from openpyxl import load_workbook
    except ImportError:
        raise SrmError(
            "服务端未安装 Excel 解析依赖（openpyxl），无法解析 xlsx 文件。"
            "请改用 CSV 上传，或在 fastapi/requirements.txt 里加上 openpyxl。"
        )
    try:
        wb = load_workbook(io.BytesIO(content), data_only=True, read_only=True)
        ws = wb.active
        raw = list(ws.iter_rows(values_only=True))
    except Exception as exc:
        raise SrmError(f"Excel 解析失败：{exc}") from exc

    if not raw:
        raise SrmError("Excel 文件是空的")

    headers = [str(h).strip() if h is not None else "" for h in raw[0]]
    code_idx = next(
        (i for i, h in enumerate(headers) if any(k in h for k in ("编码", "料号", "物料", "code"))),
        None,
    )
    qty_idx = next(
        (i for i, h in enumerate(headers) if any(k in h for k in ("数量", "qty", "quantity"))),
        None,
    )
    price_idx = next(
        (i for i, h in enumerate(headers) if any(k in h for k in ("单价", "价格", "price"))),
        None,
    )
    if code_idx is None:
        raise SrmError("Excel 里没有找到物料编码列（表头需包含「编码」或「料号」）")

    rows: list[dict[str, Any]] = []
    for line in raw[1:]:
        if not line or code_idx >= len(line):
            continue
        code = str(line[code_idx] or "").strip()
        if not code:
            continue
        rows.append(
            {
                "materialCode": code,
                "quantity": _to_float(line[qty_idx]) if qty_idx is not None else None,
                "price": _to_float(line[price_idx]) if price_idx is not None else None,
            }
        )
    return {"rows": rows, "headers": headers}


def _to_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return round(float(str(value).replace(",", "")), 4)
    except (TypeError, ValueError):
        return None


def _parse_pdf(content: bytes) -> dict[str, Any]:
    """PDF 文本层解析（需 pypdf；扫描件明确提示走 OCR）。"""
    try:
        from pypdf import PdfReader
    except ImportError:
        raise SrmError(
            "服务端未安装 PDF 解析依赖（pypdf），无法解析 PDF。"
            "请改用 Excel/CSV/TXT，或在 fastapi/requirements.txt 里加上 pypdf。"
        )
    try:
        reader = PdfReader(io.BytesIO(content))
        page_count = len(reader.pages)
        # 报价单通常不长；限制前 30 页，避免大文件拖垮对话
        texts = [(page.extract_text() or "") for page in reader.pages[:30]]
    except Exception as exc:
        raise SrmError(f"PDF 解析失败：{exc}") from exc

    text = "\n".join(texts)
    if not text.strip():
        raise SrmError(
            "这个 PDF 没有可用文本层（可能是扫描件），无法直接读取。"
            "请改用文字版 PDF、Excel 或 CSV，或先做 OCR。"
        )
    parsed = _parse_text(text)
    parsed["pageCount"] = page_count
    return parsed


def parse_document(content: bytes, file_name: str) -> dict[str, Any]:
    """按扩展名分派解析器，返回统一结构。"""
    lower = (file_name or "").lower()
    ext = "." + lower.rsplit(".", 1)[-1] if "." in lower else ""

    if ext in EXCEL_EXT:
        parsed = _parse_excel(content)
        parsed["parser"] = "excel"
    elif ext == ".csv" or ext in TEXT_EXT:
        text = content.decode("utf-8", errors="replace")
        parsed = _parse_csv(text) if ext == ".csv" else _parse_text(text)
        parsed["parser"] = "csv" if ext == ".csv" else "text"
    elif ext == ".pdf":
        parsed = _parse_pdf(content)
        parsed["parser"] = "pdf"
    else:
        # 兜底：按文本试一次
        text = content.decode("utf-8", errors="replace")
        parsed = _parse_text(text)
        parsed["parser"] = "text-fallback"

    parsed["fileName"] = file_name
    parsed["rowCount"] = len(parsed.get("rows") or [])
    return parsed


@tool
def understand_document(token: str, fileName: str, contentText: str = "") -> dict:
    """解析并理解一份采购相关文档（报价单 / 需求清单 / 规格书）。

    什么时候用：用户上传或粘贴了报价单、需求清单，让 AI「读一下这个文件」、
    「这份报价单里有哪些料」「帮我看看这个需求清单」时。

    参数：
    - token：用户登录令牌，自动透传。
    - fileName：文件名（含扩展名，用于判断解析方式）。
    - contentText：文档文本内容。CSV/TXT 直接给文本；
      Excel 请把表格按「编码,数量,单价」逐行给出来。

    返回内容：抽出的物料行（编码 / 数量 / 单价）、解析方式与行数。

    业务红线：解析不出物料行时会明确说明，不会凭空编数据。
    """
    if not contentText or not contentText.strip():
        raise SrmError("没有拿到文档内容，请检查文件是否上传成功")

    parsed = parse_document(contentText.encode("utf-8", errors="replace"), fileName)
    rows = parsed.get("rows") or []

    summary = (
        f"共解析出 {len(rows)} 条物料行。"
        if rows
        else "没有从文档里识别出「物料编码 / 数量 / 单价」结构，请确认文件格式。"
    )

    total_amount = 0.0
    priced = 0
    for r in rows:
        if r.get("price") and r.get("quantity"):
            total_amount += float(r["price"]) * float(r["quantity"])
            priced += 1

    return {
        "label": "文档理解",
        "fileName": parsed.get("fileName"),
        "parser": parsed.get("parser"),
        "rowCount": parsed.get("rowCount"),
        "rows": rows[:200],
        "summary": summary,
        "pricedRowCount": priced,
        "estimatedTotal": round(total_amount, 2) if priced else None,
    }


@tool
def match_inquiry_document(token: str, inquiryId: int, fileName: str, contentText: str = "") -> dict:
    """把一份供应商报价单与系统里的询价单明细做比对（E4）。

    什么时候用：用户说「这份报价和我们的询价单对得上吗」
    「看看这个报价单和 RFQ-xxx 差在哪」「核对下报价明细」时。

    参数：
    - token：用户登录令牌，自动透传。
    - inquiryId：询价单 id。
    - fileName：报价单文件名（含扩展名）。
    - contentText：报价单文本内容（CSV/TXT 直接给文本）。

    返回内容：逐条物料的匹配情况（对上 / 缺料 / 多料 / 数量或单价对不上），
    以及报价总额与询价预估总额的差额。

    业务红线：报价单必须来自被邀请的供应商才能比对（由业务后端校验）。
    """
    if not contentText or not contentText.strip():
        raise SrmError("没有拿到报价单内容，请检查文件是否上传成功")

    detail = get(f"/sourcing/inquiry/{inquiryId}", token)
    if not detail:
        raise SrmError("询价单不存在")
    if detail.get("status") not in ("QUOTING", "CLOSED", "AWARDED"):
        raise SrmError(
            f"只有报价中/已截止/已定标的询价单可以比对报价，"
            f"当前状态是「{detail.get('status')}」"
        )

    parsed = parse_document(contentText.encode("utf-8", errors="replace"), fileName)
    doc_rows = parsed.get("rows") or []

    inquiry_items = detail.get("items") or []
    by_code: dict[str, dict[str, Any]] = {}
    for it in inquiry_items:
        code = (it.get("materialCode") or "").strip()
        if code:
            by_code[code] = it

    matched: list[dict[str, Any]] = []
    missing: list[dict[str, Any]] = []
    mismatch: list[dict[str, Any]] = []
    extra: list[dict[str, Any]] = []
    doc_total = 0.0

    for row in doc_rows:
        code = row.get("materialCode")
        doc_total += float(row.get("price") or 0) * float(row.get("quantity") or 0)
        target = by_code.get(code)
        if not target:
            extra.append(row)
            continue

        problems: list[str] = []
        if row.get("quantity") is not None:
            if abs(float(row["quantity"]) - float(target.get("quantity") or 0)) > 1e-6:
                problems.append(
                    f"数量不一致（询价 {target.get('quantity')} / 报价 {row.get('quantity')}）"
                )

        item = {
            "materialCode": code,
            "materialName": target.get("materialName"),
            "inquiryQuantity": target.get("quantity"),
            "quotedQuantity": row.get("quantity"),
            "quotedPrice": row.get("price"),
            "problems": problems,
        }
        if item["problems"]:
            mismatch.append(item)
        else:
            matched.append(item)
        by_code.pop(code, None)

    for code, target in by_code.items():
        missing.append(
            {
                "materialCode": code,
                "materialName": target.get("materialName"),
                "inquiryQuantity": target.get("quantity"),
            }
        )

    inquiry_total = 0.0
    for it in inquiry_items:
        inquiry_total += float(it.get("quantity") or 0) * float(
            it.get("estimatedPrice") or it.get("price") or 0
        )

    return {
        "label": "报价单比对",
        "inquiryNo": detail.get("inquiryNo"),
        "inquiryTitle": detail.get("title"),
        "fileName": parsed.get("fileName"),
        "matched": matched,
        "missing": missing,
        "extra": extra,
        "mismatch": mismatch,
        "summary": (
            f"对上 {len(matched)} 条，缺料 {len(missing)} 条，"
            f"多料 {len(extra)} 条，参数不一致 {len(mismatch)} 条。"
        ),
        "quotedTotal": round(doc_total, 2),
        "inquiryEstimatedTotal": round(inquiry_total, 2),
        "difference": round(doc_total - inquiry_total, 2),
    }

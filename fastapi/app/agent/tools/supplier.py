"""供应商物料专家的 5 个只读工具。"""
from __future__ import annotations

from typing import Any

from langchain_core.tools import tool

from .srm_client import get


@tool
def list_suppliers(
    token: str,
    keyword: str = "",
    level: str = "",
    status: str = "",
    page: int = 1,
    pageSize: int = 20,
) -> dict:
    """查询供应商档案列表。

    什么时候用：用户问「有哪些供应商」「核心供应商有哪些」「某个状态的供应商」时。

    参数：
    - token：用户登录令牌，自动透传。
    - keyword：按名称、编码、简称、联系人模糊搜索。
    - level：等级筛选，留空全部。可选值：STRATEGIC(战略)、CORE(核心)、GENERAL(一般)、ALTERNATE(备选)。
    - status：状态筛选，留空全部。可选值：QUALIFIED(合格)、SUSPENDED(暂停)、ELIMINATED(淘汰)、BLACKLIST(黑名单)。
    - page / pageSize：分页参数。

    业务红线：只有「合格」状态的供应商能被邀请参与询价。
    """
    data = get(
        "/srm/supplier/page",
        token,
        keyword=keyword,
        level=level,
        status=status,
        page=page,
        pageSize=pageSize,
    )
    return _normalize(data, "供应商列表")


@tool
def get_supplier(token: str, supplierId: int) -> dict:
    """查询单个供应商的完整档案（含开户行、银行账号、资质附件、标签、负责采购员）。

    什么时候用：用户问某家供应商「资质有哪些」「开户行是哪个」「谁负责」时。

    参数：
    - token：用户登录令牌，自动透传。
    - supplierId：供应商 id。

    业务红线：银行账号等敏感字段按后端返回原样转述，不要臆造。
    """
    data = get(f"/srm/supplier/{supplierId}", token)
    return _normalize(data, "供应商详情")


@tool
def list_materials(
    token: str,
    keyword: str = "",
    categoryId: int = 0,
    isKey: int = -1,
    page: int = 1,
    pageSize: int = 20,
) -> dict:
    """查询物料档案列表。

    什么时候用：用户问「有哪些物料」「关键件有哪些」「某个分类下有什么物料」时。

    参数：
    - token：用户登录令牌，自动透传。
    - keyword：按名称、编码、规格模糊搜索。
    - categoryId：物料分类 id，留空 0 表示不限。
    - isKey：是否关键件，-1 不限，1 只看关键件，0 只看非关键件。
    - page / pageSize：分页参数。

    业务红线：物料带默认税率与检验要求，是采购与报价的基础数据。
    """
    data = get(
        "/srm/material/page",
        token,
        keyword=keyword,
        categoryId=categoryId or "",
        isKey=isKey,
        page=page,
        pageSize=pageSize,
    )
    return _normalize(data, "物料列表")


@tool
def get_material_category_tree(token: str) -> dict:
    """查询物料分类树。

    什么时候用：用户问「物料分几类」「有哪些分类」「这个物料属于哪一类」时。

    参数：
    - token：用户登录令牌，自动透传。

    返回内容：树形结构，每层含 id、name、code、children。
    """
    data = get("/srm/material/category/tree", token)
    return {"label": "物料分类树", "tree": data or []}


@tool
def list_price_books(
    token: str,
    keyword: str = "",
    materialId: int = 0,
    supplierId: int = 0,
    page: int = 1,
    pageSize: int = 20,
) -> dict:
    """查询采购价目表（供应商协议价）。

    什么时候用：用户问「某物料的协议价是多少」「谁的价目表快到期了」时。

    参数：
    - token：用户登录令牌，自动透传。
    - keyword：按物料名称、编码、供应商名称模糊搜索。
    - materialId：物料 id，留空 0 表示不限。
    - supplierId：供应商 id，留空 0 表示不限。
    - page / pageSize：分页参数。

    业务红线：每条价目带生效/失效日期，后端会标出「未生效 / 生效中 / 即将到期 / 已到期」，
    转述时要保留这个状态，别把已过期的价当成有效价。
    """
    data = get(
        "/srm/price/page",
        token,
        keyword=keyword,
        materialId=materialId or "",
        supplierId=supplierId or "",
        page=page,
        pageSize=pageSize,
    )
    return _normalize(data, "价目表")


def _normalize(data: Any, label: str) -> dict:
    if data is None:
        return {"label": label, "list": [], "total": 0, "note": "未查询到数据"}
    if isinstance(data, dict) and "list" in data:
        rows = data.get("list") or []
        return {"label": label, "total": data.get("total", len(rows)), "list": rows}
    if isinstance(data, dict):
        return {"label": label, **data}
    return {"label": label, "data": data}

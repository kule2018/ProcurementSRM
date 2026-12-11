"""AI 增强接口：需求预测、供应商推荐、合同审查、异常派单。"""
from __future__ import annotations

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from ..services.ai_enhance import (
    demand_forecast,
    dispatch_anomaly,
    recommend_supplier,
    review_contract_clauses,
)

router = APIRouter(prefix="/enhance", tags=["AI 增强"])


class DemandForecastRequest(BaseModel):
    material: str = Field(default="", description="物料名称或编码，留空表示全部物料")
    months: int = Field(default=3, ge=1, le=12, description="预测月数")


class ContractReviewRequest(BaseModel):
    contractId: int = Field(default=0, ge=0, description="合同 id，0 表示仅审查文本")
    clauses: str = Field(default="", description="待审查的合同条款文本")


def _ok(data):
    return {"code": 200, "message": "ok", "data": data}


def _token(authorization: str | None) -> str:
    if not authorization:
        raise HTTPException(status_code=401, detail="请先登录")
    if authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return authorization.strip()


# 以下接口使用同步 def：ai_enhance 内部调用 srm_client.get（asyncio.run），
# FastAPI 会把同步端点放进线程池，避免在运行中的事件循环里再次调用 asyncio.run。

@router.post("/demand-forecast")
def demand_forecast_api(
    body: DemandForecastRequest,
    authorization: str | None = Header(default=None),
):
    """需求预测：基于历史支出趋势外推未来采购需求。"""
    return _ok(demand_forecast(body.material, body.months, _token(authorization)))


@router.get("/supplier-recommend")
def supplier_recommend_api(
    category: str = "",
    limit: int = 5,
    authorization: str | None = Header(default=None),
):
    """供应商推荐：记分卡 + 等级 + 品类标签综合排序。"""
    return _ok(recommend_supplier(category, limit, _token(authorization)))


@router.post("/contract-review")
def contract_review_api(
    body: ContractReviewRequest,
    authorization: str | None = Header(default=None),
):
    """合同条款审查：10 项关键条款覆盖度检查。"""
    return _ok(review_contract_clauses(body.contractId, body.clauses, _token(authorization)))


@router.get("/anomaly-dispatch")
def anomaly_dispatch_api(
    limit: int = 20,
    authorization: str | None = Header(default=None),
):
    """异常派单：汇总预警、超预算与库存短缺，给出派单建议。"""
    return _ok(dispatch_anomaly(limit, _token(authorization)))

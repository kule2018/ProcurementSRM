"""FastAPI 入口。"""
from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import check_database
from .routers.ai import router as ai_router
from .routers.enhance import router as enhance_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="SRM 采购多 Agent 服务",
    description="LangGraph 编排 1 位调度主管 + 5 位领域专家，通过 SSE 输出执行轨迹",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ai_router, prefix="/api")
app.include_router(enhance_router)


@app.get("/health")
def health():
    """健康检查。"""
    return {
        "code": 200,
        "message": "ok",
        "data": {
            "service": "srm-fastapi",
            "llmReady": settings.llm_ready,
            "llmModel": settings.llm_model,
            "database": check_database(),
            "srmBaseUrl": settings.srm_base_url,
        },
    }


@app.get("/")
def index():
    return {
        "name": "SRM 采购多 Agent 服务",
        "docs": "/docs",
        "health": "/health",
        "chat": "POST /api/ai/chat (SSE)",
    }

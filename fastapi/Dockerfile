# ---------- 构建阶段 ----------
FROM python:3.11-slim AS builder

WORKDIR /app

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# 编译依赖（某些包需要）
RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --prefix=/install -r requirements.txt

# ---------- 运行阶段 ----------
FROM python:3.11-slim AS runner

WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    TZ=Asia/Shanghai \
    PYTHONPATH="/app/venv/lib/python3.11/site-packages" \
    PATH="/app/venv/bin:$PATH"

# builder 用 pip --prefix=/install 安装，包落在 /install/lib/python3.11/site-packages。
# 复制到 /app/venv 后不是标准 venv 布局，必须显式加 PYTHONPATH，
# 否则 /app/venv/bin/uvicorn 的 shebang 指向系统 python 会找不到 uvicorn。
COPY --from=builder /install /app/venv

COPY . .

# 构建期校验：确保运行阶段的 python 能真正 import 到依赖
RUN python -c "import uvicorn, fastapi, langgraph"

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health').status==200 else 1)"

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

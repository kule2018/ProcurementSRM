#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "=========================================================="
echo "  SRM 采购协同系统 - 一键启动"
echo "=========================================================="

command -v mysql >/dev/null 2>&1 \
  && echo "[提示] 导入数据库: mysql -u root -p < srm.sql" \
  || echo "[提示] 未检测到 mysql 命令，请先手动执行 srm.sql 建库"

echo "[1/3] 启动 NestJS 业务后端 (3000)..."
(cd nestjs && npm run start:dev) &
sleep 3

echo "[2/3] 启动 FastAPI AI 服务 (8000)..."
(cd fastapi && uvicorn app.main:app --reload --port 8000) &
sleep 2

echo "[3/3] 启动 Vue 前端 (90)..."
(cd vue && npm run dev) &

echo ""
echo "=========================================================="
echo "  全部启动完毕"
echo "  前端:      http://localhost:90"
echo "  业务后端:  http://localhost:3000"
echo "  接口文档:  http://localhost:3000/api-docs"
echo "  AI 服务:   http://localhost:8000/health"
echo "  演示账号:  admin / 123456"
echo "=========================================================="
wait

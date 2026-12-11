@echo off
chcp 65001 > nul
echo ==========================================================
echo   SRM 采购协同系统 - 一键启动
echo ==========================================================
echo.

REM 检查 MySQL
where mysql >nul 2>nul
if errorlevel 1 (
  echo [提示] 未检测到 mysql 命令，请先手动执行 srm.sql 建库
) else (
  echo [提示] 检测到 mysql，可执行: mysql -u root -p ^< srm.sql
)
echo.

REM 启动业务后端
echo [1/3] 启动 NestJS 业务后端 (3000)...
start "SRM NestJS" cmd /k "cd /d "%~dp0nestjs" && npm run start:dev"
timeout /t 3 /nobreak > nul

REM 启动 AI 服务
echo [2/3] 启动 FastAPI AI 服务 (8000)...
start "SRM FastAPI" cmd /k "cd /d "%~dp0fastapi" && uvicorn app.main:app --reload --port 8000"
timeout /t 2 /nobreak > nul

REM 启动前端
echo [3/3] 启动 Vue 前端 (90)...
start "SRM Vue" cmd /k "cd /d "%~dp0vue" && npm run dev"

echo.
echo ==========================================================
echo   全部启动完毕
echo   前端:      http://localhost:90
echo   业务后端:  http://localhost:3000
echo   接口文档:  http://localhost:3000/api-docs
echo   AI 服务:   http://localhost:8000/health
echo   演示账号:  admin / 123456
echo ==========================================================
pause

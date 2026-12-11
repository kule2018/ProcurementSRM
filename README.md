# SRM 采购协同系统

一套完整落地的供应商关系管理系统：**NestJS** 业务后端把「供应商、物料、申请、询价、合同、订单、收货」的真实业务全部做通；**FastAPI + LangGraph** 为它编排一支 AI 团队（1 位调度主管 + 5 位领域专家），整轮执行过程实时流到页面。

三块共享同一个 MySQL 库与同一套 JWT 登录态。

| 组成 | 技术底座 | 面向谁 | 解决什么 |
|---|---|---|---|
| SRM 管理后台 | NestJS + TypeORM + MySQL 8 | 采购员 / 管理员 | 供应商、物料、申请、询价、合同、订单、收货全流程作业 |
| 采购多 Agent 服务 | Python FastAPI + LangGraph + LangChain + DeepSeek | 所有登录用户 | 一张 StateGraph 编排 1 主管 + 5 专家，查询、统计、生成待确认动作 |
| 统一前端 | Vue 3 + Vite + Pinia + Tailwind 4 | 管理员 / 采购员 / 普通用户 | 管理端动态菜单 + AI 对话页，一套代码多种身份 |

---

## 一、目录结构

```
srm/
├── nestjs/          # 业务后端（NestJS）
│   ├── src/
│   │   ├── common/          # 响应包装、异常过滤、守卫、单号生成、数据权限
│   │   ├── modules/
│   │   │   ├── auth/        # JWT 登录、Token 黑名单退出、权限守卫
│   │   │   ├── system/      # 用户/角色/菜单/部门/文件，动态路由下发
│   │   │   └── srm/         # 11 个业务 Controller
│   │   │       ├── entities/ # 18 张业务表实体
│   │   │       ├── supplier.service.ts   # 供应商 + Excel 导入导出
│   │   │       ├── material.service.ts   # 物料 / 分类 / 价目表
│   │   │       ├── purchase-request.service.ts # 采购申请状态机
│   │   │       ├── inquiry.service.ts     # 询价 / 报价 / 比价矩阵 / 定标
│   │   │       ├── contract.service.ts    # 合同
│   │   │       ├── order.service.ts       # 订单
│   │   │       └── receipt.service.ts     # 收货（事务内三处更新）
│   │   ├── app.module.ts
│   │   └── main.ts
│   └── .env.example
├── fastapi/         # AI 后端（LangGraph）
│   ├── app/
│   │   ├── agent/
│   │   │   ├── state.py         # AgentState（messages/visited）与 RouteDecision
│   │   │   ├── nodes.py         # supervisor_node（Command 选路）+ respond_node
│   │   │   ├── graph.py         # 图装配：5 位专家子图、限流、懒编译
│   │   │   ├── prompts.py       # 总控、汇总与 5 位专家的 7 段提示词
│   │   │   ├── session_store.py # 三张 AI 表的读写，替代 checkpointer
│   │   │   ├── action_executor.py # 确认卡片后真正调后端的 6 个写动作
│   │   │   └── tools/           # 27 个数据工具，按领域分 5 组
│   │   ├── services/ai_service.py # astream 三模式 → SSE 事件、轨迹落库
│   │   ├── routers/ai.py
│   │   └── main.py
│   └── .env.example
├── vue/             # 前端（Vue 3）
│   ├── src/
│   │   ├── layouts/Layout.vue   # 顶部一级导航 + 左侧二级菜单 + 通知/待办徽标
│   │   ├── views/               # 登录、供应商、物料、寻源、合同、订单、收货、系统
│   │   ├── views/ai/Chat.vue    # AI 对话页（时间线 / 打字机 / 确认卡片 / 图表）
│   │   ├── views/portal/        # 用户前台 / 待办中心 / 通知中心 / 个人中心
│   │   ├── views/dashboard/     # 采购看板（多维统计图表）
│   │   └── components/          # 弹窗、表格、状态标签、图表、确认卡片、打印预览
│   ├── nginx.conf   # 生产环境反向代理（/api → nestjs，/ai-api → fastapi）
│   └── Dockerfile
├── docker-compose.yml  # 一键部署（MySQL + NestJS + FastAPI + Vue）
├── init/01-schema.sql # 容器首次启动自动建库建表
├── seed/run-seed.sh   # 幂等种子脚本（系统参数 + 演示账号）
└── srm.sql          # 建库脚本（35 张表，含演示数据与 AI 会话表）
```

---

## 二、环境要求

**方式 A：Docker 一键部署（推荐用于线上）**

- Docker 20+ 与 Docker Compose v2
- 其余全部由镜像提供（MySQL 8 / Node 20 / Python 3.11 / Nginx）

**方式 B：本机开发**

- Node.js ≥ 18（建议 20+）与 npm
- Python ≥ 3.10 与虚拟环境
- MySQL 8.0
- 一个 DeepSeek API Key（`sk-` 开头）

---

## 三、启动步骤

### 方式 A：Docker 一键部署（线上推荐）

```bash
cd srm
# 可选：先复制并按需修改环境变量
copy .env.example .env        # Windows
# cp .env.example .env         # Linux/macOS

docker compose up -d
```

启动完成后：

| 服务 | 地址 | 说明 |
|---|---|---|
| 前端（统一入口） | http://localhost:90 | Nginx 托管，`/api` 与 `/ai-api` 自动反代 |
| 业务后端 | http://localhost:3000 | 接口文档 `/api-docs`，健康检查 `/health` |
| AI 服务 | http://localhost:8000 | 文档 `/docs`，健康检查 `/health` |
| MySQL | localhost:3306 | 库名 `srm` |

首次启动时 `mysql` 容器会自动执行 `init/01-schema.sql` 建库建表，
`srm-init` 容器再执行 `seed/run-seed.sh` 写入系统参数与演示账号。

常用命令：

```bash
docker compose ps             # 查看服务状态
docker compose logs -f nestjs # 跟踪后端日志
docker compose down           # 停止（保留数据卷）
docker compose down -v        # 停止并清空 MySQL 数据卷
```

生产部署请务必修改 `.env` 里的 `JWT_SECRET` 与 `DB_PASSWORD`。

### 方式 B：本机开发

#### 1. 建库

```bash
mysql -u root -p < srm/srm.sql
```

脚本会创建 `srm` 库、35 张表与演示数据。

> 演示账号密码在 `srm.sql` 里以 bcrypt 散列固化。如需重置：
> `cd srm/nestjs && npm run seed -- --password=你的新密码`

#### 2. 启动业务后端（NestJS，端口 3000）

```bash
cd srm/nestjs
npm install
copy .env.example .env      # Windows
# cp .env.example .env      # Linux/macOS
npm run start:dev
```

`.env` 里至少确认 `DB_HOST / DB_USER / DB_PASSWORD / DB_DATABASE=srm` 与 `JWT_SECRET`。

启动后可访问接口文档：<http://localhost:3000/api-docs>
健康检查：<http://localhost:3000/health>

#### 3. 启动 AI 服务（FastAPI，端口 8000）

```bash
cd srm/fastapi
python -m venv .venv
.venv\Scripts\activate       # Windows
# source .venv/bin/activate  # Linux/macOS
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

`.env` 里填写 `LLM_API_KEY=sk-...`（DeepSeek Key）。未填 Key 时服务照常启动，只有真正调用 AI 接口时才会报错 —— 图是懒编译的。

健康检查：<http://localhost:8000/health>

#### 4. 启动前端（Vue，端口 90）

```bash
cd srm/vue
npm install
npm run dev
```

访问 <http://localhost:90>

---

## 四、演示账号

密码统一为 `123456`。

| 账号 | 角色 | 能看到什么 |
|---|---|---|
| `admin` | 超级管理员 | 全部菜单，全部数据的审批权，操作审计与登录日志 |
| `buyer01` / `buyer02` | 采购员 | 供应商、物料、寻源、合同、订单、收货、工作台、绩效（只能看到自己负责的单据） |
| `user01` | 普通用户 | 用户前台、我的采购申请、待办、通知、个人中心、看板、AI 对话 |

> 密码统一为 `123456`。`srm.sql` 里是 bcrypt 散列（不是明文），
> 用 `npm run seed -- --password=xxx` 可随时重置。

---

## 五、数据库表概览（35 张）

| 分组 | 表 |
|---|---|
| 权限体系 | `sys_user` `sys_dept` `sys_role` `sys_menu` `sys_user_role` `sys_role_menu` `sys_token_blacklist` `sys_config` |
| 主数据 | `srm_supplier` `srm_supplier_qualification` `srm_material_category` `srm_material` `srm_price_book` `srm_supplier_account` |
| 采购寻源 | `srm_purchase_request` `srm_purchase_request_item` `srm_inquiry` `srm_inquiry_item` `srm_inquiry_invite` `srm_quote` `srm_quote_item` |
| 履约交付 | `srm_contract` `srm_contract_file` `srm_purchase_order` `srm_purchase_order_item` `srm_receipt` `srm_receipt_item` |
| 平台运维 | `sys_oper_log` `sys_login_log` `srm_notification` `srm_supplier_evaluation` `srm_no_sequence` |
| AI 会话 | `ai_session` `ai_message` `ai_pending_action` |

> 所有带软删除的表，唯一索引都建成 `(业务列, deleted)` 联合索引 ——
> 这样删除一条记录后可以用相同编码重建，不会撞唯一约束。

---

## 六、配置项（全部在 `.env`）

配置一律走 `.env`，不再散落在 `application.yml`。

### NestJS（`srm/nestjs/.env`）

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | 3000 | 业务后端端口 |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_DATABASE` | 127.0.0.1 / 3306 / root / 123456 / srm | 数据库连接 |
| `DB_LOGGING` | false | 是否打印 SQL |
| `JWT_SECRET` | srm-secret | **线上必须改** |
| `JWT_EXPIRES_IN` | 7d | token 有效期 |
| `CORS_ORIGIN` | 空（放开） | 逗号分隔的允许来源 |
| `COMPARE_PRICE_WEIGHT` | 0.7 | 比价价格权重 |
| `COMPARE_DELIVERY_WEIGHT` | 0.3 | 比价交期权重 |
| `LOGIN_MAX_FAIL_COUNT` | 5 | 登录失败锁定阈值 |
| `LOGIN_LOCK_MINUTES` | 15 | 锁定时长（分钟） |
| `PASSWORD_MIN_LENGTH` | 6 | 密码最小长度 |
| `UPLOAD_DIR` | ./uploads | 上传目录 |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` / `SMTP_FROM` | 空 | 邮件通道，未配置时询价邀请只发站内通知 |

### FastAPI（`srm/fastapi/.env`）

| 变量 | 默认 | 说明 |
|---|---|---|
| `LLM_API_KEY` | 空 | DeepSeek Key，未配置时 AI 接口报 `60001` |
| `LLM_BASE_URL` | https://api.deepseek.com | 换供应商只改这里 |
| `LLM_MODEL` | deepseek-chat | 模型名 |
| `SRM_BASE_URL` | http://localhost:3000 | 业务后端地址 |

---

## 七、平台能力清单

### 已上线的 P0 能力

| 能力 | 位置 |
|---|---|
| 统一错误码（1xxxx 通用 / 2xxxx 认证 / 3xxxx 主数据 / 4xxxx 寻源 / 5xxxx 履约 / 6xxxx AI） | `nestjs/src/common/error-code.ts` |
| 全局异常过滤器 + 请求日志中间件 | `common/all-exceptions.filter.ts` `common/request-logger.middleware.ts` |
| 操作审计日志（写操作自动落库、敏感字段脱敏） | `common/oper-log.interceptor.ts` + `sys_oper_log` |
| 登录日志 / 失败次数锁定 / 登出所有设备 / token 刷新 / 修改密码 | `modules/auth/auth.service.ts` |
| 个人中心（资料、头像、密码、登录记录、最近操作） | `views/portal/Profile.vue` |
| 用户前台（指标卡 + 我的申请 + 待办 + 通知） | `views/portal/Home.vue` |
| 待办中心（待审批 / 待报价 / 待收货 / 我的进度） | `views/portal/Todo.vue` + `todo.service.ts` |
| 通知中心（站内通知、全部已读、未读徽标） | `views/portal/Notice.vue` + `srm_notification` |
| 通用 Excel 导出（询价 / 合同 / 订单 / 收货 / 物料 / 供应商） | `common/excel-export.ts` + `utils/export.js` |
| 数据权限落到每个列表与详情（越权详情返 404 而非 403） | `common/data-scope.ts` |
| 审批动作 Service 层管理员双重校验 | `purchase-request / order / contract.service.ts` |
| 并发安全的单号生成（序列表 + 行锁 + 唯一索引重试） | `common/no-generator.service.ts` + `srm_no_sequence` |
| 健康检查与就绪探针 | `common/health.controller.ts` |
| Docker 一键部署 + 初始化脚本 | `docker-compose.yml` `init/` `seed/` |

### P1 业务增强

| 能力 | 位置 |
|---|---|
| 供应商绩效考核（质量 40% / 交付 30% / 价格 20% / 服务 10%，A/B/C/D 分级） | `evaluation.service.ts` + `views/supplier/Evaluation.vue` |
| 合格评定到期提醒（30 天内到期预警） | `GET /evaluation/expiring` |
| 采购看板（指标卡 / 状态分布 / 中标排名 / 金额趋势 / 物料 Top） | `dashboard.service.ts` + `views/dashboard/Board.vue` |
| 订单与合同打印模板 | `components/PrintPreview.vue` |
| 询价邀请供应商邮件 + 站内通知 | `notification.service.ts` + `inquiry.service.ts#notifyPublished` |

---

## 八、业务规则速查

### 采购申请
`草稿 → 待审批 → 已通过 → 已转询价`，驳回退回草稿可修改后再提。
提交前校验明细非空；审批由管理员执行；同一张申请只能整单转一次询价。

### 询价
`草稿 → 报价中 → 已截止 → 已定标`，另有流标与关闭两条出口。
邀请不足 2 家必须写明原因；发布时复核明细、邀请名单与报价截止时间。

### 报价
由采购员代录，来源分电话 / 邮件 / 现场。只有「报价中且未截止」的询价才能录；报价明细的物料快照与行金额全部由后端重算。

### 比价
逐物料标出最低价与最快交期，再按「价格分 70% + 交期分 30%」算出综合得分与名次。权重在 `.env` 的 `COMPARE_PRICE_WEIGHT` / `COMPARE_DELIVERY_WEIGHT` 可调。

### 合同
`草稿 → 审批中 → 待签署 → 已生效`，支持终止与作废并记录原因。只有已生效合同才能被采购订单关联，且合同供应商必须与订单供应商一致。

### 订单
`草稿 → 待审批 → 待发货 → 部分到货 / 已完成`，另有关闭与取消。
提交时复核供应商是否合格、明细是否为空、是否本人负责；审批由管理员执行，驳回退回草稿。

### 收货
单号 `GR + 日期 + 4 位流水`。只能对「待发货 / 部分到货」的订单登记收货；整单收货即一次收完剩余未收数量；收货明细写入物料与价格快照，同时回写订单明细累计收货数量；全部收齐自动把订单置为「已完成」，否则置为「部分到货」。主表、明细、订单状态三处更新放在同一个事务里。

### 权限
JWT 登录校验 + Token 黑名单退出机制，前端菜单由后端动态下发。非管理员只能查看、操作自己负责（`buyer_id`）的单据，审批动作只开放给超级管理员。并发场景用「更新时附带原状态条件」保证状态只流转一次。

---

## 九、AI 部分怎么读

| 想看什么 | 按这个顺序读 |
|---|---|
| LangGraph 真实落地 | `agent/state.py` → `agent/nodes.py` → `agent/graph.py` → `services/ai_service.py` → `agent/session_store.py` → `agent/tools/action.py` + `agent/action_executor.py` |
| 前后端分离业务系统 | NestJS 的 Controller → Service 纵向跟一张询价单的完整生命周期 |
| AI 与业务系统的安全接法 | AI 写操作如何被「待确认卡片 + 人工确认 + 执行器」约束在人工审核流之内，工具如何透传用户 token、复用业务系统的权限边界 |

### 图长什么样

```
START ──> supervisor（总控：读对话，决定下一站）
            │
            │ Command(goto=..., update={"visited": [...]})
            ├──> sourcing      寻源询价专家 ─┐
            ├──> supplier      供应商物料专家 ─┤
            ├──> fulfillment   履约交付专家 ──┼──> 干完统一回 supervisor 再判断
            ├──> analysis      数据分析专家 ──┤     （一轮最多派 4 位）
            └──> action        流程办理专家 ──┘
            │
            └──> respond（汇总：把专家结论讲成人话）──> END
```

### 七个关键设计

1. **状态只有一块留言板** —— `AgentState` 只有 `messages`（`add_messages` reducer 按条追加）与 `visited`（本轮派过哪些专家）两个字段。
2. **选路用 Command，不写条件边** —— `supervisor_node` 返回 `Command(goto="sourcing", update={"visited": [...]})`；决策用 `RouteDecision` 配 `with_structured_output`，模型偶尔把 JSON Schema 原样吐回来时自动重试一次。
3. **一轮最多派 4 位专家** —— `MAX_EXPERTS_PER_TURN = 4`，派满直接收尾，既防死循环也控成本。
4. **专家不是手写节点，是现搭的子图** —— 5 位专家全部用 `create_agent(model + tools + system_prompt)` 现搭再挂进大图，每位只挂自己领域的工具（6 / 5 / 6 / 4 / 6 个）。
5. **工具报错不炸图** —— 业务异常经 `ToolErrorMiddleware` 转成一条中文工具消息交回模型。
6. **不挂 checkpointer，历史自己管** —— 会话历史存在 `ai_session` / `ai_message` / `ai_pending_action` 三张表。
7. **图懒编译** —— `get_graph()` 第一次用到才 `compile()` 并缓存。

### 写操作的安全设计

不能 `interrupt()` 在人机确认处暂停图，那就把「要做什么」落成一条库记录：

- AI 唯一能碰的「写」，是往 `ai_pending_action` 落一张 `status=0` 的待确认卡片
- 动作只有 6 个：提交采购申请、申请转询价、发布询价、询价定标、询价转订单、提交采购订单
- 卡片上带单号、一句话影响说明与执行参数
- 用户点「确认执行」后，才由 `action_executor` 按动作编号真正去调 NestJS 的写接口，取消则业务数据一分不动
- 卡片状态 0 待确认 / 1 已执行 / 2 已取消 / 3 执行失败，更新时附带 `status=0` 条件，连点两次也只有一次生效
- 确认接口是图外的独立 HTTP 请求，所以 token 是参数传进去的，不是从对话请求的 ContextVar 取
- **AI 永远不直接动业务表** —— 所有工具都透传用户 token，数据权限、状态机校验仍由 NestJS 统一把关

### SSE 事件流

服务层用 `graph.astream(..., stream_mode=["messages", "updates", "custom"], subgraphs=True)` 跑图：

| LangGraph 输出 | 前端事件 | 页面表现 |
|---|---|---|
| `messages`（只放行 `langgraph_node == "respond"` 的片段） | `token` | 逐字正文 / 打字机效果 |
| `custom`（`get_stream_writer()` 推的 route / confirm） | `route` / `confirm` | 派了哪位专家与理由 / 待确认卡片 |
| `updates`（AIMessage.tool_calls 与 ToolMessage） | `tool_start` / `tool_end` | 工具调用时间线与结果摘要 |

两个容易踩的细节：`subgraphs=True` 必须开（确认卡片是专家小图里的写工具推的，不开收不到）；`updates` 要按 `tool_call_id` 去重（父图会把子图的消息再报一遍）。轨迹最后存进 `ai_message.trace`，刷新页面或服务重启后从库里读回来原样回放。

---

## 十、常见问题

**Q：前端提示「请求失败」但后端没报错？**
A：检查 NestJS 是否已启动、`srm` 库是否导入成功。前端所有接口都走 `/api` 代理到 `localhost:3000`。

**Q：AI 报「未配置 LLM_API_KEY」？**
A：在 `srm/fastapi/.env` 里填 `LLM_API_KEY=sk-...`，然后重启 FastAPI。

**Q：AI 查不到数据？**
A：AI 工具是透传用户 token 调业务后端的，如果该用户在业务系统里没有对应数据权限，AI 也查不到 —— 这是设计如此。

**Q：比价综合得分怎么算的？**
A：价格分 = 各物料「该家价格 / 该物料最低价」的平均值 × 100；交期分 = 各物料「该物料最快交期 / 该家交期」的平均值 × 100；综合得分 = 价格分 × 0.7 + 交期分 × 0.3。

**Q：收货后订单状态没变？**
A：收货是全量收齐才置「已完成」，部分收货置「部分到货」。主表、明细、订单状态三处更新在同一事务里，不会出现「单收了、账没动」。

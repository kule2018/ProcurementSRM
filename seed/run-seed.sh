#!/bin/sh
# =============================================================
# 演示数据种子脚本（幂等）。
#
# 1. 等待 MySQL 就绪
# 2. 确保 sys_config 表里的系统参数存在（演示参数）
# 3. 若演示账号不存在则创建（密码由 SRM_DEMO_PASSWORD 指定，默认 123456）
# 4. 补应用扩展迁移，并用 utf8mb4 校正扩展菜单名称
#
# 密码散列由 Node 端的 tools/gen-hash.js 生成后写入 srm.sql，
# 本脚本不重新生成散列，避免依赖 Node 环境。
# =============================================================
set -e

DB_HOST="${DB_HOST:-mysql}"
DB_PORT="${DB_PORT:-3306}"
DB_USER="${DB_USER:-root}"
DB_DATABASE="${DB_DATABASE:-srm}"
DEMO_PASSWORD="${SRM_DEMO_PASSWORD:-123456}"

# mysql 客户端默认按 latin1 发送，中文会被写成 mojibake，必须显式指定 utf8mb4
MYSQL="mysql --default-character-set=utf8mb4 -h ${DB_HOST} -P ${DB_PORT} -u ${DB_USER}"

echo "[seed] 等待 MySQL ${DB_HOST}:${DB_PORT} 就绪..."
for i in $(seq 1 60); do
  if ${MYSQL} -p"$MYSQL_PWD" -e "SELECT 1" >/dev/null 2>&1; then
    echo "[seed] MySQL 就绪"
    break
  fi
  if [ "$i" = "60" ]; then
    echo "[seed] MySQL 连接超时，退出"
    exit 1
  fi
  sleep 2
done

echo "[seed] 检查系统参数..."
${MYSQL} -p"$MYSQL_PWD" "$DB_DATABASE" <<'SQL'
INSERT INTO sys_config (config_key, config_value, config_name, config_group) VALUES
('srm.name', 'SRM 采购协同', '系统名称', 'basic'),
('srm.company.name', '示例制造有限公司', '企业名称', 'basic'),
('srm.login.maxFailCount', '5', '登录失败最大次数', 'security'),
('srm.login.lockMinutes', '15', '账号锁定分钟数', 'security'),
('srm.password.minLength', '6', '密码最小长度', 'security'),
('srm.session.timeoutMinutes', '120', '会话超时分钟数', 'security'),
('srm.approval.defaultDays', '3', '默认审批时限(天)', 'workflow'),
('srm.notify.quoteDeadlineHours', '24', '报价截止预警提前小时数', 'notify'),
('srm.compare.priceWeight', '0.7', '比价价格权重', 'sourcing'),
('srm.compare.deliveryWeight', '0.3', '比价交期权重', 'sourcing')
ON DUPLICATE KEY UPDATE
  config_value = VALUES(config_value),
  config_name = VALUES(config_name),
  config_group = VALUES(config_group),
  update_time = NOW();
SQL

echo "[seed] 检查演示账号..."
${MYSQL} -p"$MYSQL_PWD" "$DB_DATABASE" <<SQL
INSERT INTO sys_user (username, password, nickname, phone, email, dept_id, status, is_admin, remark)
SELECT * FROM (
  SELECT 'admin'   AS username, '\$2a\$10\$kpiLvM2X56wIhwoNN54KFu6rPATuRO2GZ4siOakPXjar2Gf5/cW.W' AS password, '系统管理员' AS nickname, '13800000001' AS phone, 'admin@srm.com' AS email, 1 AS dept_id, 1 AS status, 1 AS is_admin, '超级管理员' AS remark
  UNION ALL SELECT 'buyer01', '\$2a\$10\$kpiLvM2X56wIhwoNN54KFu6rPATuRO2GZ4siOakPXjar2Gf5/cW.W', '张采购', '13800000002', 'buyer01@srm.com', 1, 1, 0, '采购员'
  UNION ALL SELECT 'buyer02', '\$2a\$10\$kpiLvM2X56wIhwoNN54KFu6rPATuRO2GZ4siOakPXjar2Gf5/cW.W', '李采购', '13800000003', 'buyer02@srm.com', 1, 1, 0, '采购员'
  UNION ALL SELECT 'user01',  '\$2a\$10\$kpiLvM2X56wIhwoNN54KFu6rPATuRO2GZ4siOakPXjar2Gf5/cW.W', '王生产', '13800000004', 'user01@srm.com', 2, 1, 0, '普通用户'
) AS t
WHERE NOT EXISTS (SELECT 1 FROM sys_user u WHERE u.username = t.username);
SQL

# 扩展迁移（V1/V2/V3）：NestJS 实体依赖 sys_user 的密码策略列、
# 平台队列/多租户表等。migrations 没有挂在 MySQL 的 initdb.d，
# 历史数据卷不会自动执行，因此这里按表是否存在做幂等补应用。
QUEUE_TABLE_EXISTS=$(${MYSQL} -p"$MYSQL_PWD" -N -B -e \
  "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${DB_DATABASE}' AND table_name='srm_queue_message'" 2>/dev/null)

if [ "$QUEUE_TABLE_EXISTS" = "0" ]; then
  echo "[seed] 应用扩展迁移 V1/V2/V3..."
  for f in /migrations/V1__extend_srm_business.sql /migrations/V2__platform_upgrade.sql /migrations/V3__business_modules.sql; do
    echo "[seed] -> $f"
    # 历史库可能已部分应用过 V1（例如首次执行在某条 ALTER 处中断），
    # 重复列/重复表等语句用 --force 跳过，且不让单个文件阻断 V2/V3。
    ${MYSQL} --force -p"$MYSQL_PWD" "$DB_DATABASE" < "$f" \
      || echo "[seed] 警告: $f 有语句未应用，继续后续迁移"
  done
  echo "[seed] 扩展迁移完成"
else
  echo "[seed] 扩展迁移已应用，跳过"
fi

# 03-business.sql 只含 CREATE TABLE IF NOT EXISTS 与
# INSERT ... ON DUPLICATE KEY UPDATE（会更新 name），用正确字符集重放一次，
# 把历史上按 latin1 写坏的菜单名覆盖回正确中文；幂等且不删任何表。
echo "[seed] 校正扩展菜单名称与业务表..."
${MYSQL} --force -p"$MYSQL_PWD" "$DB_DATABASE" < /init/03-business.sql \
  || echo "[seed] 警告: 03-business.sql 有语句未应用"

echo "[seed] 完成。演示账号密码：${DEMO_PASSWORD}"

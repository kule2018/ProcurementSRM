-- =============================================================
-- SRM 采购协同系统 · 扩展迁移脚本 M2
-- 内容：D3 单据时间线 / D5 消息渠道 / D7 导入模板 / D8 个性化看板
--       D9 多币种汇率 / E2 AI 预警 / F1 多租户隔离 / F5 灰度开关
--       F8 消息队列 / A6 密码重置令牌
-- 说明：可重复执行（先 DROP 再 CREATE），执行前请先备份。
-- =============================================================

USE srm;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- =============================================================
-- 一、F1 多租户：给核心业务表加 tenant_id
-- =============================================================

-- 租户成员表：用户与租户的绑定关系
DROP TABLE IF EXISTS srm_tenant_user;
CREATE TABLE srm_tenant_user (
  id          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  tenant_id   BIGINT      NOT NULL COMMENT '租户id',
  user_id     BIGINT      NOT NULL COMMENT '用户id',
  is_default  TINYINT     NOT NULL DEFAULT 0 COMMENT '1默认租户',
  create_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted     DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_tenant_user (tenant_id, user_id, deleted),
  KEY idx_srm_tenant_user_user (user_id)
) ENGINE=InnoDB COMMENT='租户成员';

-- 给业务表加租户列（可重复执行：用 IF NOT EXISTS 不被 MySQL 支持，
-- 这里采用 information_schema 判断的存储过程，见文件末尾）
DROP PROCEDURE IF EXISTS srm_add_tenant_column;
DELIMITER $$
CREATE PROCEDURE srm_add_tenant_column(IN tbl VARCHAR(64))
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'srm' AND TABLE_NAME = tbl AND COLUMN_NAME = 'tenant_id'
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `', tbl, '` ADD COLUMN `tenant_id` BIGINT NOT NULL DEFAULT 0 COMMENT ''租户id（0=默认租户）'' AFTER `id`');
    PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL srm_add_tenant_column('srm_supplier');
CALL srm_add_tenant_column('srm_supplier_qualification');
CALL srm_add_tenant_column('srm_material');
CALL srm_add_tenant_column('srm_material_category');
CALL srm_add_tenant_column('srm_price_book');
CALL srm_add_tenant_column('srm_purchase_request');
CALL srm_add_tenant_column('srm_purchase_request_item');
CALL srm_add_tenant_column('srm_inquiry');
CALL srm_add_tenant_column('srm_inquiry_item');
CALL srm_add_tenant_column('srm_inquiry_invite');
CALL srm_add_tenant_column('srm_quote');
CALL srm_add_tenant_column('srm_quote_item');
CALL srm_add_tenant_column('srm_contract');
CALL srm_add_tenant_column('srm_contract_file');
CALL srm_add_tenant_column('srm_purchase_order');
CALL srm_add_tenant_column('srm_purchase_order_item');
CALL srm_add_tenant_column('srm_receipt');
CALL srm_add_tenant_column('srm_receipt_item');
CALL srm_add_tenant_column('srm_inventory');
CALL srm_add_tenant_column('srm_inventory_txn');
CALL srm_add_tenant_column('srm_return');
CALL srm_add_tenant_column('srm_return_item');
CALL srm_add_tenant_column('srm_invoice');
CALL srm_add_tenant_column('srm_payment');
CALL srm_add_tenant_column('srm_reconciliation');
CALL srm_add_tenant_column('srm_purchase_plan');
CALL srm_add_tenant_column('srm_budget');
CALL srm_add_tenant_column('srm_flow_instance');
CALL srm_add_tenant_column('srm_flow_task');
CALL srm_add_tenant_column('srm_attachment');
CALL srm_add_tenant_column('srm_price_rule');
CALL srm_add_tenant_column('srm_auction');
CALL srm_add_tenant_column('srm_auction_bid');

DROP PROCEDURE IF EXISTS srm_add_tenant_column;

-- =============================================================
-- 二、D3 单据时间线（留痕）
-- =============================================================

DROP TABLE IF EXISTS srm_biz_timeline;
CREATE TABLE srm_biz_timeline (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  biz_type      VARCHAR(30)  NOT NULL COMMENT '业务类型 REQUEST/INQUIRY/CONTRACT/ORDER/RECEIPT/RETURN/INVOICE/PAYMENT/PLAN',
  biz_id        BIGINT       NOT NULL COMMENT '业务主键',
  biz_no        VARCHAR(32)  DEFAULT NULL COMMENT '业务单号',
  node_code     VARCHAR(50)  DEFAULT NULL COMMENT '环节编码',
  node_name     VARCHAR(100) DEFAULT NULL COMMENT '环节名称',
  action        VARCHAR(30)  NOT NULL COMMENT '动作 SUBMIT/APPROVE/REJECT/RETURN/TRANSFER/CREATE/UPDATE/DELETE/RECEIVE/PAY/AWARD',
  action_name   VARCHAR(50)  DEFAULT NULL COMMENT '动作中文名',
  from_status   VARCHAR(20)  DEFAULT NULL COMMENT '变更前状态',
  to_status     VARCHAR(20)  DEFAULT NULL COMMENT '变更后状态',
  operator_id   BIGINT       DEFAULT NULL COMMENT '操作人id',
  operator_name VARCHAR(50)  DEFAULT NULL COMMENT '操作人',
  opinion       VARCHAR(1000) DEFAULT NULL COMMENT '审批意见/备注',
  attach_user_ids VARCHAR(255) DEFAULT NULL COMMENT '@提醒的用户id，逗号分隔',
  extra         TEXT         DEFAULT NULL COMMENT '扩展信息 JSON',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (id),
  KEY idx_srm_biz_timeline_biz (biz_type, biz_id, id),
  KEY idx_srm_biz_timeline_operator (operator_id)
) ENGINE=InnoDB COMMENT='单据全流程时间线';

-- =============================================================
-- 三、D5 消息渠道配置
-- =============================================================

DROP TABLE IF EXISTS srm_notification_channel;
CREATE TABLE srm_notification_channel (
  id          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  channel_code VARCHAR(50) NOT NULL COMMENT '渠道编码 INBOX/EMAIL/SMS/WECHAT/DINGTALK/WEBHOOK',
  channel_name VARCHAR(50) NOT NULL COMMENT '渠道名称',
  biz_types   VARCHAR(255) DEFAULT NULL COMMENT '适用业务类型，空表示全部',
  config      TEXT         DEFAULT NULL COMMENT '渠道配置 JSON（webhook 地址、smtp 账号等）',
  status      TINYINT      NOT NULL DEFAULT 1 COMMENT '1启用 0停用',
  priority    INT          NOT NULL DEFAULT 0 COMMENT '优先级，越大越先执行',
  remark      VARCHAR(255) DEFAULT NULL COMMENT '备注',
  create_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted     DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_notify_channel_code (channel_code, deleted)
) ENGINE=InnoDB COMMENT='消息通知渠道配置';

DROP TABLE IF EXISTS srm_notification_log;
CREATE TABLE srm_notification_log (
  id           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  channel_code VARCHAR(50)  NOT NULL COMMENT '渠道编码',
  user_id      BIGINT       DEFAULT NULL COMMENT '接收人id',
  target       VARCHAR(255) DEFAULT NULL COMMENT '接收目标（邮箱/手机号/webhook）',
  title        VARCHAR(255) NOT NULL COMMENT '标题',
  content      TEXT         DEFAULT NULL COMMENT '内容',
  biz_type     VARCHAR(30)  DEFAULT NULL COMMENT '业务类型',
  biz_id       BIGINT       DEFAULT NULL COMMENT '业务主键',
  biz_no       VARCHAR(32)  DEFAULT NULL COMMENT '业务单号',
  send_status  TINYINT      NOT NULL DEFAULT 0 COMMENT '0待发 1成功 2失败',
  retry_count  INT          NOT NULL DEFAULT 0 COMMENT '重试次数',
  error_msg    VARCHAR(500) DEFAULT NULL COMMENT '失败原因',
  create_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  KEY idx_srm_notify_log_status (send_status, id)
) ENGINE=InnoDB COMMENT='消息发送日志';

-- =============================================================
-- 四、D7 导入导出模板与错误行
-- =============================================================

DROP TABLE IF EXISTS srm_import_template;
CREATE TABLE srm_import_template (
  id           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  biz_type     VARCHAR(30)  NOT NULL COMMENT '业务类型 SUPPLIER/MATERIAL/REQUEST/ORDER/PRICE_BOOK',
  template_name VARCHAR(100) NOT NULL COMMENT '模板名称',
  file_path    VARCHAR(500) DEFAULT NULL COMMENT '模板文件路径',
  field_mapping TEXT        DEFAULT NULL COMMENT '字段映射 JSON（Excel 列 → 系统字段）',
  required_fields VARCHAR(500) DEFAULT NULL COMMENT '必填字段，逗号分隔',
  remark       VARCHAR(255) DEFAULT NULL COMMENT '填写说明',
  status       TINYINT      NOT NULL DEFAULT 1 COMMENT '1启用 0停用',
  create_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted      DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_import_template (biz_type, template_name, deleted)
) ENGINE=InnoDB COMMENT='导入模板';

DROP TABLE IF EXISTS srm_import_error;
CREATE TABLE srm_import_error (
  id          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  batch_no    VARCHAR(32) NOT NULL COMMENT '导入批次号',
  biz_type    VARCHAR(30) NOT NULL COMMENT '业务类型',
  row_no      INT         NOT NULL COMMENT 'Excel 行号（含表头，从 2 开始）',
  field_name  VARCHAR(50) DEFAULT NULL COMMENT '出错字段',
  error_msg   VARCHAR(500) NOT NULL COMMENT '错误信息',
  raw_data    TEXT        DEFAULT NULL COMMENT '原始行数据 JSON',
  create_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (id),
  KEY idx_srm_import_error_batch (batch_no)
) ENGINE=InnoDB COMMENT='导入错误行';

-- =============================================================
-- 五、D8 个性化看板布局
-- =============================================================

DROP TABLE IF EXISTS srm_dashboard_preference;
CREATE TABLE srm_dashboard_preference (
  id          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  user_id     BIGINT      NOT NULL COMMENT '用户id',
  dashboard_code VARCHAR(50) NOT NULL DEFAULT 'DEFAULT' COMMENT '看板编码',
  layout      TEXT        DEFAULT NULL COMMENT '组件布局 JSON',
  filters     TEXT        DEFAULT NULL COMMENT '筛选条件 JSON',
  create_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted     DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_dash_pref (user_id, dashboard_code, deleted)
) ENGINE=InnoDB COMMENT='个性化看板配置';

-- =============================================================
-- 六、D9 币种与汇率
-- =============================================================

DROP TABLE IF EXISTS srm_currency;
CREATE TABLE srm_currency (
  id          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  code        VARCHAR(10) NOT NULL COMMENT '币种代码 CNY/USD/EUR',
  name        VARCHAR(50) NOT NULL COMMENT '币种名称',
  symbol      VARCHAR(10) DEFAULT NULL COMMENT '符号 ¥/$/€',
  decimals    INT         NOT NULL DEFAULT 2 COMMENT '小数位',
  is_base     TINYINT     NOT NULL DEFAULT 0 COMMENT '1本位币',
  status      TINYINT     NOT NULL DEFAULT 1 COMMENT '1启用 0停用',
  create_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted     DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_currency_code (code, deleted)
) ENGINE=InnoDB COMMENT='币种';

DROP TABLE IF EXISTS srm_exchange_rate;
CREATE TABLE srm_exchange_rate (
  id           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  from_currency VARCHAR(10) NOT NULL COMMENT '源币种',
  to_currency   VARCHAR(10) NOT NULL COMMENT '目标币种',
  rate         DECIMAL(18,6) NOT NULL COMMENT '汇率（1 源币种 = rate 目标币种）',
  rate_date    DATE         NOT NULL COMMENT '汇率日期',
  source       VARCHAR(50)  DEFAULT NULL COMMENT '数据来源',
  create_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_rate (from_currency, to_currency, rate_date)
) ENGINE=InnoDB COMMENT='汇率表';

-- =============================================================
-- 七、E2 AI 主动预警
-- =============================================================

DROP TABLE IF EXISTS srm_ai_alert;
CREATE TABLE srm_ai_alert (
  id           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  alert_code   VARCHAR(50)  NOT NULL COMMENT '预警编码',
  alert_name   VARCHAR(100) NOT NULL COMMENT '预警名称',
  level        VARCHAR(10)  NOT NULL DEFAULT 'INFO' COMMENT 'INFO/WARN/CRITICAL',
  biz_type     VARCHAR(30)  DEFAULT NULL COMMENT '关联业务类型',
  biz_id       BIGINT       DEFAULT NULL COMMENT '关联业务主键',
  biz_no       VARCHAR(32)  DEFAULT NULL COMMENT '关联业务单号',
  owner_id     BIGINT       DEFAULT NULL COMMENT '责任人id',
  title        VARCHAR(255) NOT NULL COMMENT '预警标题',
  content      TEXT         DEFAULT NULL COMMENT '预警内容',
  suggestion   TEXT         DEFAULT NULL COMMENT '处置建议',
  status       VARCHAR(20)  NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN/HANDLED/IGNORED',
  handle_user_id BIGINT     DEFAULT NULL COMMENT '处理人id',
  handle_time  DATETIME     DEFAULT NULL COMMENT '处理时间',
  handle_remark VARCHAR(500) DEFAULT NULL COMMENT '处理说明',
  create_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted      DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_ai_alert_status (status, level, id),
  KEY idx_srm_ai_alert_owner (owner_id, status)
) ENGINE=InnoDB COMMENT='AI 主动预警';

-- =============================================================
-- 八、F5 灰度开关与版本
-- =============================================================

DROP TABLE IF EXISTS srm_feature_flag;
CREATE TABLE srm_feature_flag (
  id           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  flag_key     VARCHAR(100) NOT NULL COMMENT '开关 key',
  flag_name    VARCHAR(100) NOT NULL COMMENT '开关名称',
  enabled      TINYINT      NOT NULL DEFAULT 0 COMMENT '总开关 1开 0关',
  rollout_ratio INT         NOT NULL DEFAULT 100 COMMENT '灰度比例 0-100，按用户 id 哈希分流',
  allow_user_ids VARCHAR(500) DEFAULT NULL COMMENT '白名单用户id，逗号分隔',
  deny_user_ids  VARCHAR(500) DEFAULT NULL COMMENT '黑名单用户id，逗号分隔',
  value        VARCHAR(500) DEFAULT NULL COMMENT '开关值（如 JSON 配置）',
  remark       VARCHAR(255) DEFAULT NULL COMMENT '说明',
  create_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted      DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_feature_flag (flag_key, deleted)
) ENGINE=InnoDB COMMENT='灰度功能开关';

DROP TABLE IF EXISTS srm_release_version;
CREATE TABLE srm_release_version (
  id           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  version      VARCHAR(50)  NOT NULL COMMENT '版本号',
  channel      VARCHAR(20)  NOT NULL DEFAULT 'STABLE' COMMENT 'STABLE/GRAY/CANARY',
  status       VARCHAR(20)  NOT NULL DEFAULT 'PUBLISHED' COMMENT 'DRAFT/PUBLISHED/ROLLBACK/DEPRECATED',
  ratio        INT          NOT NULL DEFAULT 100 COMMENT '灰度比例',
  artifact_url VARCHAR(500) DEFAULT NULL COMMENT '制品地址（镜像 tag / 前端包）',
  description  VARCHAR(500) DEFAULT NULL COMMENT '版本说明',
  publish_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '发布时间',
  rollback_time DATETIME    DEFAULT NULL COMMENT '回滚时间',
  create_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted      DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_release_version (version, deleted)
) ENGINE=InnoDB COMMENT='发布版本与灰度';

-- =============================================================
-- 九、F8 消息队列表
-- =============================================================

DROP TABLE IF EXISTS srm_queue_message;
CREATE TABLE srm_queue_message (
  id           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  queue_name   VARCHAR(50)  NOT NULL COMMENT '队列名',
  message_id   VARCHAR(64)  NOT NULL COMMENT '业务消息 id（幂等）',
  payload      TEXT         DEFAULT NULL COMMENT '消息体 JSON',
  status       VARCHAR(20)  NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/PROCESSING/SUCCESS/FAILED/DEAD',
  retry_count  INT          NOT NULL DEFAULT 0 COMMENT '已重试次数',
  max_retry    INT          NOT NULL DEFAULT 3 COMMENT '最大重试次数',
  priority     INT          NOT NULL DEFAULT 0 COMMENT '优先级，越大越先出队',
  available_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '可消费时间',
  locked_by    VARCHAR(64)  DEFAULT NULL COMMENT '消费者标识',
  locked_at    DATETIME     DEFAULT NULL COMMENT '加锁时间',
  error_msg    VARCHAR(1000) DEFAULT NULL COMMENT '最后错误',
  create_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_queue_msg (message_id),
  KEY idx_srm_queue_poll (queue_name, status, priority, available_at)
) ENGINE=InnoDB COMMENT='轻量消息队列';

-- =============================================================
-- 十、A6 密码重置令牌
-- =============================================================

DROP TABLE IF EXISTS srm_password_reset_token;
CREATE TABLE srm_password_reset_token (
  id          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  user_id     BIGINT       NOT NULL COMMENT '用户id',
  email       VARCHAR(100) NOT NULL COMMENT '接收邮箱',
  token       VARCHAR(64)  NOT NULL COMMENT '重置令牌',
  expire_time DATETIME     NOT NULL COMMENT '过期时间',
  used        TINYINT      NOT NULL DEFAULT 0 COMMENT '1已使用',
  ip          VARCHAR(50)  DEFAULT NULL COMMENT '申请IP',
  create_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_pwd_reset_token (token),
  KEY idx_srm_pwd_reset_user (user_id)
) ENGINE=InnoDB COMMENT='密码重置令牌';

-- =============================================================
-- 十一、D10 移动端推送设备
-- =============================================================

DROP TABLE IF EXISTS srm_push_device;
CREATE TABLE srm_push_device (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  user_id       BIGINT       NOT NULL COMMENT '用户id',
  device_type   VARCHAR(20)  NOT NULL DEFAULT 'H5' COMMENT 'H5/IOS/ANDROID/WECHAT',
  device_token  VARCHAR(255) NOT NULL COMMENT '推送 token',
  platform      VARCHAR(30)  DEFAULT NULL COMMENT '平台',
  app_version   VARCHAR(30)  DEFAULT NULL COMMENT 'App 版本',
  status        TINYINT      NOT NULL DEFAULT 1 COMMENT '1启用 0停用',
  last_push_at  DATETIME     DEFAULT NULL COMMENT '最后推送时间',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_push_device_token (device_token),
  KEY idx_srm_push_device_user (user_id, status)
) ENGINE=InnoDB COMMENT='移动端推送设备';

-- 用户表扩展：密码到期与首次登录强制改密（幂等：不存在才加）
DROP PROCEDURE IF EXISTS srm_add_column_if_absent;
DELIMITER $$
CREATE PROCEDURE srm_add_column_if_absent(IN tbl VARCHAR(64), IN col VARCHAR(64), IN ddl_tail VARCHAR(500))
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'srm' AND TABLE_NAME = tbl AND COLUMN_NAME = col
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `', tbl, '` ADD COLUMN `', col, '` ', ddl_tail);
    PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL srm_add_column_if_absent('sys_user', 'password_update_time', 'DATETIME DEFAULT NULL COMMENT ''密码最后修改时间'' AFTER `last_login_at`');
CALL srm_add_column_if_absent('sys_user', 'need_change_password', 'TINYINT NOT NULL DEFAULT 0 COMMENT ''1下次登录强制改密'' AFTER `password_update_time`');
CALL srm_add_column_if_absent('sys_user', 'pwd_expire_days', 'INT DEFAULT NULL COMMENT ''密码有效期（天），空表示不过期'' AFTER `need_change_password`');
CALL srm_add_column_if_absent('sys_user', 'fail_count', 'INT NOT NULL DEFAULT 0 COMMENT ''连续登录失败次数'' AFTER `pwd_expire_days`');
CALL srm_add_column_if_absent('sys_user', 'lock_until', 'DATETIME DEFAULT NULL COMMENT ''锁定截止时间'' AFTER `fail_count`');

-- E6 上下文记忆：会话级结构化记忆（供应商/物料/时间口径等）
CALL srm_add_column_if_absent('ai_session', 'memory_json', 'TEXT DEFAULT NULL COMMENT ''会话记忆 JSON（上下文口径）'' AFTER `model`');

-- E5 会话质量评估：每轮对话的打分与问题归因
CALL srm_add_column_if_absent('ai_message', 'quality_score', 'TINYINT DEFAULT NULL COMMENT ''本轮质量分 0-100'' AFTER `trace`');
CALL srm_add_column_if_absent('ai_message', 'quality_issues', 'TEXT DEFAULT NULL COMMENT ''质量问题 JSON 数组'' AFTER `quality_score`');

-- E5 会话质量评估日志（趋势统计用）
DROP TABLE IF EXISTS ai_session_quality_log;
CREATE TABLE ai_session_quality_log (
  id          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  session_id  BIGINT      NOT NULL COMMENT '会话id',
  message_id  BIGINT      DEFAULT NULL COMMENT '对应的助手消息id',
  user_id     BIGINT      NOT NULL COMMENT '用户id',
  score       TINYINT     NOT NULL DEFAULT 0 COMMENT '质量分 0-100',
  level       VARCHAR(10) NOT NULL DEFAULT 'FAIR' COMMENT 'GOOD/FAIR/POOR',
  issues      TEXT        DEFAULT NULL COMMENT '质量问题 JSON 数组',
  create_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (id),
  KEY idx_ai_quality_session (session_id, id),
  KEY idx_ai_quality_user (user_id, create_time),
  KEY idx_ai_quality_level (level, create_time)
) ENGINE=InnoDB COMMENT='AI 会话质量评估日志';

DROP PROCEDURE IF EXISTS srm_add_column_if_absent;

SET FOREIGN_KEY_CHECKS = 1;

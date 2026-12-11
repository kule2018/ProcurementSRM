-- =============================================================
-- SRM 采购协同系统 · 业务扩展迁移脚本 M3
-- 内容：供应商准入 / 来料检验 IQC / ASN 物流 / 仓库盘点 /
--       框架协议 / 请购合并 / 合同签章 / 风险合规 / 发票 OCR / 供应商协同
-- 适用：已存在的 srm 库升级；新建库由 init/01-schema.sql 自动执行
-- =============================================================

-- 1. 供应商自助注册与准入
CREATE TABLE IF NOT EXISTS srm_supplier_application (
  id BIGINT NOT NULL AUTO_INCREMENT,
  application_no VARCHAR(32) NOT NULL COMMENT '申请单号',
  company_name VARCHAR(200) NOT NULL COMMENT '公司名称',
  credit_code VARCHAR(64) NOT NULL COMMENT '统一社会信用代码',
  address VARCHAR(300) DEFAULT NULL,
  contact_name VARCHAR(50) DEFAULT NULL,
  contact_phone VARCHAR(30) DEFAULT NULL,
  email VARCHAR(100) DEFAULT NULL,
  business_scope VARCHAR(500) DEFAULT NULL,
  qualification_files VARCHAR(1000) DEFAULT NULL COMMENT '资质文件JSON数组字符串',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/APPROVED/REJECTED',
  remark VARCHAR(500) DEFAULT NULL,
  review_user_id BIGINT DEFAULT NULL,
  review_time DATETIME DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_application_no (application_no),
  KEY idx_application_credit (credit_code),
  KEY idx_application_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商注册准入申请';

-- 2. 来料检验
CREATE TABLE IF NOT EXISTS srm_inspection (
  id BIGINT NOT NULL AUTO_INCREMENT,
  inspect_no VARCHAR(32) NOT NULL COMMENT '检验单号',
  receipt_id BIGINT NOT NULL,
  receipt_no VARCHAR(32) DEFAULT NULL,
  supplier_id BIGINT DEFAULT NULL,
  supplier_name VARCHAR(150) DEFAULT NULL,
  material_id BIGINT NOT NULL,
  material_code VARCHAR(64) DEFAULT NULL,
  material_name VARCHAR(150) DEFAULT NULL,
  inspect_qty DECIMAL(18,4) NOT NULL DEFAULT 0,
  sample_qty DECIMAL(18,4) NOT NULL DEFAULT 0,
  result VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/PASS/CONCEDED/REJECT',
  inspector_id BIGINT DEFAULT NULL,
  inspect_time DATETIME DEFAULT NULL,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_inspect_no (inspect_no),
  KEY idx_inspection_receipt (receipt_id),
  KEY idx_inspection_status (result)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='来料检验单';

CREATE TABLE IF NOT EXISTS srm_inspection_item (
  id BIGINT NOT NULL AUTO_INCREMENT,
  inspection_id BIGINT NOT NULL,
  item_name VARCHAR(100) NOT NULL,
  standard VARCHAR(300) DEFAULT NULL,
  sample_qty DECIMAL(18,4) DEFAULT NULL,
  actual_value VARCHAR(200) DEFAULT NULL,
  result VARCHAR(10) DEFAULT NULL COMMENT 'OK/NG',
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_inspect_item_parent (inspection_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='来料检验项目';

-- 3. ASN 发货通知
CREATE TABLE IF NOT EXISTS srm_asn (
  id BIGINT NOT NULL AUTO_INCREMENT,
  asn_no VARCHAR(32) NOT NULL COMMENT '发货通知单号',
  order_id BIGINT NOT NULL,
  order_no VARCHAR(32) DEFAULT NULL,
  supplier_id BIGINT DEFAULT NULL,
  supplier_name VARCHAR(150) DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/SHIPPED/ARRIVED/CANCELLED',
  carrier VARCHAR(100) DEFAULT NULL,
  tracking_no VARCHAR(100) DEFAULT NULL,
  shipped_at DATETIME DEFAULT NULL,
  expected_arrival DATE DEFAULT NULL,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_asn_no (asn_no),
  KEY idx_asn_order (order_id),
  KEY idx_asn_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商发货通知';

CREATE TABLE IF NOT EXISTS srm_asn_item (
  id BIGINT NOT NULL AUTO_INCREMENT,
  asn_id BIGINT NOT NULL,
  order_item_id BIGINT DEFAULT NULL,
  material_code VARCHAR(64) DEFAULT NULL,
  material_name VARCHAR(150) DEFAULT NULL,
  quantity DECIMAL(18,4) NOT NULL DEFAULT 0,
  shipped_qty DECIMAL(18,4) NOT NULL DEFAULT 0,
  received_qty DECIMAL(18,4) NOT NULL DEFAULT 0,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_asn_item_parent (asn_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='发货通知明细';

-- 4. 仓库 / 库位 / 盘点
CREATE TABLE IF NOT EXISTS srm_warehouse (
  id BIGINT NOT NULL AUTO_INCREMENT,
  code VARCHAR(64) NOT NULL COMMENT '仓库编码',
  name VARCHAR(150) NOT NULL COMMENT '仓库名称',
  address VARCHAR(300) DEFAULT NULL,
  manager VARCHAR(50) DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ENABLED' COMMENT 'ENABLED/DISABLED',
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_warehouse_code (code, deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='仓库档案';

CREATE TABLE IF NOT EXISTS srm_warehouse_location (
  id BIGINT NOT NULL AUTO_INCREMENT,
  warehouse_id BIGINT NOT NULL,
  code VARCHAR(64) NOT NULL COMMENT '库位编码',
  name VARCHAR(150) DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ENABLED' COMMENT 'ENABLED/DISABLED',
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_location_code (warehouse_id, code, deleted),
  KEY idx_location_warehouse (warehouse_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='库位档案';

CREATE TABLE IF NOT EXISTS srm_stock_count (
  id BIGINT NOT NULL AUTO_INCREMENT,
  count_no VARCHAR(32) NOT NULL COMMENT '盘点单号',
  warehouse VARCHAR(100) DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/COUNTING/DONE',
  operator_id BIGINT DEFAULT NULL,
  count_time DATETIME DEFAULT NULL,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_count_no (count_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='库存盘点单';

CREATE TABLE IF NOT EXISTS srm_stock_count_item (
  id BIGINT NOT NULL AUTO_INCREMENT,
  count_id BIGINT NOT NULL,
  material_id BIGINT NOT NULL,
  material_code VARCHAR(64) DEFAULT NULL,
  material_name VARCHAR(150) DEFAULT NULL,
  location VARCHAR(100) DEFAULT NULL,
  book_qty DECIMAL(18,4) NOT NULL DEFAULT 0,
  actual_qty DECIMAL(18,4) NOT NULL DEFAULT 0,
  difference DECIMAL(18,4) NOT NULL DEFAULT 0,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_count_item_parent (count_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='盘点明细';

-- 5. 框架协议与呼叫订单
CREATE TABLE IF NOT EXISTS srm_framework_agreement (
  id BIGINT NOT NULL AUTO_INCREMENT,
  agreement_no VARCHAR(32) NOT NULL,
  title VARCHAR(200) NOT NULL,
  supplier_id BIGINT NOT NULL,
  supplier_name VARCHAR(150) DEFAULT NULL,
  start_date DATE DEFAULT NULL,
  end_date DATE DEFAULT NULL,
  total_amount DECIMAL(18,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/EFFECTIVE/EXPIRED/TERMINATED',
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_agreement_no (agreement_no),
  KEY idx_agreement_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='框架协议';

CREATE TABLE IF NOT EXISTS srm_agreement_item (
  id BIGINT NOT NULL AUTO_INCREMENT,
  agreement_id BIGINT NOT NULL,
  material_id BIGINT NOT NULL,
  material_code VARCHAR(64) DEFAULT NULL,
  material_name VARCHAR(150) DEFAULT NULL,
  unit_price DECIMAL(18,4) NOT NULL DEFAULT 0,
  currency VARCHAR(10) DEFAULT 'CNY',
  min_qty DECIMAL(18,4) DEFAULT NULL,
  max_qty DECIMAL(18,4) DEFAULT NULL,
  remaining_qty DECIMAL(18,4) NOT NULL DEFAULT 0,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_agreement_item_parent (agreement_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='框架协议物料明细';

CREATE TABLE IF NOT EXISTS srm_call_off_order (
  id BIGINT NOT NULL AUTO_INCREMENT,
  call_no VARCHAR(32) NOT NULL,
  agreement_id BIGINT NOT NULL,
  agreement_no VARCHAR(32) DEFAULT NULL,
  order_id BIGINT DEFAULT NULL,
  material_id BIGINT NOT NULL,
  quantity DECIMAL(18,4) NOT NULL DEFAULT 0,
  unit_price DECIMAL(18,4) NOT NULL DEFAULT 0,
  amount DECIMAL(18,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/CONFIRMED/CANCELLED',
  call_date DATE DEFAULT NULL,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_call_no (call_no),
  KEY idx_call_agreement (agreement_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='框架协议呼叫单';

-- 6. 请购合并
CREATE TABLE IF NOT EXISTS srm_request_merge (
  id BIGINT NOT NULL AUTO_INCREMENT,
  merge_no VARCHAR(32) NOT NULL,
  title VARCHAR(200) DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT/MERGED/CANCELLED',
  creator_id BIGINT DEFAULT NULL,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_merge_no (merge_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='请购合并单';

CREATE TABLE IF NOT EXISTS srm_request_merge_item (
  id BIGINT NOT NULL AUTO_INCREMENT,
  merge_id BIGINT NOT NULL,
  request_id BIGINT NOT NULL,
  request_no VARCHAR(32) DEFAULT NULL,
  material_id BIGINT DEFAULT NULL,
  material_code VARCHAR(64) DEFAULT NULL,
  material_name VARCHAR(150) DEFAULT NULL,
  quantity DECIMAL(18,4) NOT NULL DEFAULT 0,
  unit VARCHAR(20) DEFAULT NULL,
  need_date DATE DEFAULT NULL,
  estimated_price DECIMAL(18,4) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_merge_item_parent (merge_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='请购合并明细';

-- 7. 合同签章与归档
CREATE TABLE IF NOT EXISTS srm_contract_signature (
  id BIGINT NOT NULL AUTO_INCREMENT,
  contract_id BIGINT NOT NULL,
  contract_no VARCHAR(32) DEFAULT NULL,
  signer_name VARCHAR(100) DEFAULT NULL,
  signer_user_id BIGINT DEFAULT NULL,
  sign_method VARCHAR(20) NOT NULL DEFAULT 'UPLOAD' COMMENT 'UPLOAD/EXTERNAL',
  sign_file_url VARCHAR(500) DEFAULT NULL,
  signed_at DATETIME DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/SIGNED/VOID',
  archive_no VARCHAR(64) DEFAULT NULL,
  archive_url VARCHAR(500) DEFAULT NULL,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_signature_contract (contract_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='合同签章归档记录';

-- 8. 供应商风险与合规
CREATE TABLE IF NOT EXISTS srm_supplier_risk (
  id BIGINT NOT NULL AUTO_INCREMENT,
  supplier_id BIGINT NOT NULL,
  supplier_name VARCHAR(150) DEFAULT NULL,
  risk_level VARCHAR(10) NOT NULL DEFAULT 'MEDIUM',
  score DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  factors JSON DEFAULT NULL,
  source VARCHAR(50) DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN/REVIEWED/WAIVED/BLACKLISTED',
  review_user_id BIGINT DEFAULT NULL,
  review_time DATETIME DEFAULT NULL,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_risk_supplier (supplier_id),
  KEY idx_risk_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商合规风险记录';

CREATE TABLE IF NOT EXISTS srm_blacklist_appeal (
  id BIGINT NOT NULL AUTO_INCREMENT,
  risk_id BIGINT NOT NULL,
  supplier_id BIGINT NOT NULL,
  reason VARCHAR(1000) DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/APPROVED/REJECTED',
  review_user_id BIGINT DEFAULT NULL,
  review_time DATETIME DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_appeal_risk (risk_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='拉黑申诉记录';

-- 9. 发票 OCR
CREATE TABLE IF NOT EXISTS srm_invoice_ocr (
  id BIGINT NOT NULL AUTO_INCREMENT,
  invoice_id BIGINT DEFAULT NULL,
  file_name VARCHAR(255) DEFAULT NULL,
  raw_text TEXT DEFAULT NULL,
  supplier_name VARCHAR(150) DEFAULT NULL,
  invoice_no VARCHAR(64) DEFAULT NULL,
  invoice_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  tax_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  invoice_date DATE DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/MATCHED/DIFF/RESOLVED',
  matched_order_id BIGINT DEFAULT NULL,
  match_detail TEXT DEFAULT NULL,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_ocr_invoice_no (invoice_no),
  KEY idx_ocr_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='发票OCR识别记录';

-- 10. 供应商协同
CREATE TABLE IF NOT EXISTS srm_supplier_message (
  id BIGINT NOT NULL AUTO_INCREMENT,
  supplier_id BIGINT DEFAULT NULL,
  supplier_name VARCHAR(150) DEFAULT NULL,
  from_user_id BIGINT DEFAULT NULL,
  title VARCHAR(200) NOT NULL,
  content TEXT DEFAULT NULL,
  message_type VARCHAR(20) NOT NULL DEFAULT 'MESSAGE' COMMENT 'MESSAGE/ANNOUNCEMENT',
  read_status VARCHAR(10) NOT NULL DEFAULT 'UNREAD' COMMENT 'UNREAD/READ',
  reply_content VARCHAR(1000) DEFAULT NULL,
  reply_time DATETIME DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_msg_supplier (supplier_id),
  KEY idx_msg_type (message_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商协同消息';

CREATE TABLE IF NOT EXISTS srm_supplier_dispute (
  id BIGINT NOT NULL AUTO_INCREMENT,
  dispute_no VARCHAR(32) NOT NULL,
  biz_type VARCHAR(20) NOT NULL COMMENT 'ORDER/RECEIPT/INVOICE',
  biz_id BIGINT DEFAULT NULL,
  biz_no VARCHAR(32) DEFAULT NULL,
  supplier_id BIGINT NOT NULL,
  supplier_name VARCHAR(150) DEFAULT NULL,
  raised_by BIGINT DEFAULT NULL,
  content VARCHAR(1000) DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN/PROCESSING/RESOLVED/CLOSED',
  solution VARCHAR(1000) DEFAULT NULL,
  handler_id BIGINT DEFAULT NULL,
  remark VARCHAR(500) DEFAULT NULL,
  tenant_id BIGINT NOT NULL DEFAULT 0,
  create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_dispute_no (dispute_no),
  KEY idx_dispute_supplier (supplier_id),
  KEY idx_dispute_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商业务争议';

-- =============================================================
-- 菜单：新增业务功能入口（component 相对 vue/src/views）
-- =============================================================
INSERT INTO sys_menu (id, parent_id, name, path, component, icon, sort, type, permission) VALUES
(40,  2, '供应商准入', '/supplier/onboarding', 'supplier/Onboarding', 'mdi:account-plus', 3, 2, 'srm:supplier:list'),
(41,  2, '合规风控',   '/supplier/risk',       'supplier/Risk',       'mdi:shield-alert',  4, 2, 'srm:supplier:risk:list'),
(42,  2, '协同消息',   '/supplier/collab',     'supplier/Collab',     'mdi:message-text',  5, 2, 'srm:collab:message:list'),
(43,  7, '来料检验',   '/receipt/inspection',  'receipt/Inspection',  'mdi:clipboard-check', 2, 2, 'srm:receipt:list'),
(44,  7, '发货通知',   '/receipt/asn',         'receipt/Asn',         'mdi:truck-delivery',  3, 2, 'srm:receipt:list'),
(45,  3, '仓库管理',   '/inventory/warehouse', 'inventory/Warehouse', 'mdi:warehouse',       3, 2, 'srm:material:list'),
(46,  3, '库存盘点',   '/inventory/stock-count','inventory/StockCount','mdi:clipboard-outline',4, 2, 'srm:material:list'),
(47,  5, '框架协议',   '/contract/framework',  'contract/Framework',  'mdi:file-table',      2, 2, 'srm:contract:list'),
(48,  5, '合同生命周期','/contract/lifecycle', 'contract/Lifecycle',  'mdi:file-clock',      3, 2, 'srm:contract:list'),
(49,  4, '请购合并',   '/sourcing/merge',      'sourcing/RequestMerge','mdi:merge',           4, 2, 'srm:request:list'),
(50,  0, '财务管理',   '/finance',             'Layout',              'mdi:cash',           11, 1, NULL),
(51, 50, '发票 OCR',   '/finance/invoice-ocr', 'finance/InvoiceOcr',  'mdi:text-recognition',1, 2, 'srm:invoice:ocr:list'),
(52, 23, '支出分析',   '/dashboard/spend',     'dashboard/Spend',     'mdi:chart-line',      5, 2, 'dashboard:view'),
(53, 23, '供应商记分卡','/dashboard/scorecard','dashboard/Scorecard', 'mdi:scoreboard',      6, 2, 'dashboard:view'),
(54, 23, '移动工作台', '/mobile/home',         'mobile/MobileHome',   'mdi:cellphone',       7, 2, 'workbench:view'),
(55, 23, '移动审批',   '/mobile/approval',     'mobile/MobileApproval','mdi:cellphone-check', 8, 2, 'workbench:view'),
(56,  1, 'AI 增强',    '/ai/enhance',          'ai/Enhance',          'mdi:brain',           2, 2, 'ai:chat')
ON DUPLICATE KEY UPDATE
  name = VALUES(name), path = VALUES(path), component = VALUES(component),
  icon = VALUES(icon), sort = VALUES(sort), permission = VALUES(permission);

-- 管理员自动获得全部新菜单；采购员/普通用户按需授予
INSERT IGNORE INTO sys_role_menu (role_id, menu_id) VALUES
(1,40),(1,41),(1,42),(1,43),(1,44),(1,45),(1,46),(1,47),(1,48),(1,49),(1,50),(1,51),(1,52),(1,53),(1,54),(1,55),(1,56),
(2,40),(2,43),(2,44),(2,45),(2,46),(2,47),(2,48),(2,49),(2,52),(2,53),(2,54),(2,55),
(3,52),(3,54);

-- =============================================================
-- SRM 采购协同系统 · 扩展迁移脚本 M1
-- 说明：本脚本是「增量迁移」，用于已存在的 srm 库升级。
--       新建库时执行 srm.sql（已包含全部表），本脚本可跳过。
-- 新增表：B1 付款发票对账 / B2 退货质量 / B3 库存 / B4 计划预算
--          B7 招标竞价 / B8 变更单 / B9 通用附件 / C1 审批流引擎
--          C7 价格规则 / C6 幂等键 / F1 多租户
-- =============================================================

USE srm;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- =============================================================
-- 一、通用附件（B9）
-- =============================================================

DROP TABLE IF EXISTS srm_attachment;
CREATE TABLE srm_attachment (
  id           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  biz_type     VARCHAR(30)  NOT NULL COMMENT '业务类型 REQUEST/INQUIRY/CONTRACT/ORDER/RECEIPT/SUPPLIER/INVOICE/RETURN/PAYMENT/PLAN/FLOW',
  biz_id       BIGINT       NOT NULL COMMENT '业务主键',
  file_name    VARCHAR(255) NOT NULL COMMENT '原始文件名',
  file_path    VARCHAR(500) NOT NULL COMMENT '存储路径或对象存储 key',
  file_size    BIGINT       DEFAULT NULL COMMENT '文件大小（字节）',
  file_ext     VARCHAR(20)  DEFAULT NULL COMMENT '扩展名',
  content_type VARCHAR(100) DEFAULT NULL COMMENT 'MIME 类型',
  file_hash    VARCHAR(64)  DEFAULT NULL COMMENT 'SHA-256 摘要，用于秒传与去重',
  upload_user_id   BIGINT   DEFAULT NULL COMMENT '上传人id',
  upload_user_name VARCHAR(50) DEFAULT NULL COMMENT '上传人',
  remark       VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted      DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_attachment_biz (biz_type, biz_id),
  KEY idx_srm_attachment_hash (file_hash)
) ENGINE=InnoDB COMMENT='通用附件表';

-- =============================================================
-- 二、库存（B3）
-- =============================================================

DROP TABLE IF EXISTS srm_inventory;
CREATE TABLE srm_inventory (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  material_id   BIGINT       NOT NULL COMMENT '物料id',
  material_code VARCHAR(50)  NOT NULL COMMENT '物料编码快照',
  material_name VARCHAR(100) NOT NULL COMMENT '物料名称快照',
  warehouse     VARCHAR(50)  NOT NULL DEFAULT '默认仓库' COMMENT '仓库名称',
  location      VARCHAR(100) DEFAULT NULL COMMENT '库位',
  quantity      DECIMAL(18,3) NOT NULL DEFAULT 0 COMMENT '现有库存',
  locked_qty    DECIMAL(18,3) NOT NULL DEFAULT 0 COMMENT '已占用（已下单未收货）',
  available_qty DECIMAL(18,3) NOT NULL DEFAULT 0 COMMENT '可用库存 = quantity - locked_qty',
  unit          VARCHAR(20)  DEFAULT NULL COMMENT '单位',
  safety_stock  DECIMAL(18,3) DEFAULT 0 COMMENT '安全库存（冗余自物料档案）',
  last_in_time  DATETIME     DEFAULT NULL COMMENT '最后入库时间',
  last_out_time DATETIME     DEFAULT NULL COMMENT '最后出库时间',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted       DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_inventory_mat_wh (material_id, warehouse, deleted),
  KEY idx_srm_inventory_available (available_qty)
) ENGINE=InnoDB COMMENT='物料库存台账';

DROP TABLE IF EXISTS srm_inventory_txn;
CREATE TABLE srm_inventory_txn (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  txn_no         VARCHAR(32)  NOT NULL COMMENT '流水号',
  material_id    BIGINT       NOT NULL COMMENT '物料id',
  material_code  VARCHAR(50)  NOT NULL COMMENT '物料编码快照',
  material_name  VARCHAR(100) NOT NULL COMMENT '物料名称快照',
  warehouse      VARCHAR(50)  NOT NULL DEFAULT '默认仓库' COMMENT '仓库名称',
  biz_type       VARCHAR(30)  NOT NULL COMMENT 'RECEIPT入库/RETURN退料/ORDER_LOCK占用/ORDER_UNLOCK释放/ADJUST盘点调整/MANUAL手工调整',
  biz_id         BIGINT       DEFAULT NULL COMMENT '关联业务主键',
  biz_no         VARCHAR(32)  DEFAULT NULL COMMENT '关联单号',
  direction      VARCHAR(10)  NOT NULL COMMENT 'IN入库 OUT出库 LOCK占用 UNLOCK释放',
  quantity       DECIMAL(18,3) NOT NULL DEFAULT 0 COMMENT '本次数量（正数）',
  before_qty     DECIMAL(18,3) NOT NULL DEFAULT 0 COMMENT '变动前现有库存',
  after_qty      DECIMAL(18,3) NOT NULL DEFAULT 0 COMMENT '变动后现有库存',
  unit_price     DECIMAL(18,4) DEFAULT NULL COMMENT '单价',
  amount         DECIMAL(18,2) DEFAULT NULL COMMENT '金额',
  operator_id    BIGINT       DEFAULT NULL COMMENT '操作人id',
  operator_name  VARCHAR(50)  DEFAULT NULL COMMENT '操作人',
  remark         VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_inventory_txn_no (txn_no, deleted),
  KEY idx_srm_inventory_txn_mat (material_id, warehouse),
  KEY idx_srm_inventory_txn_biz (biz_type, biz_id)
) ENGINE=InnoDB COMMENT='库存流水';

-- =============================================================
-- 三、退货与质量异常（B2）
-- =============================================================

DROP TABLE IF EXISTS srm_return;
CREATE TABLE srm_return (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  return_no      VARCHAR(32)  NOT NULL COMMENT '退货单号 RT+日期+流水',
  order_id       BIGINT       DEFAULT NULL COMMENT '原订单id',
  order_no       VARCHAR(32)  DEFAULT NULL COMMENT '原订单单号',
  receipt_id     BIGINT       DEFAULT NULL COMMENT '原收货单id',
  receipt_no     VARCHAR(32)  DEFAULT NULL COMMENT '原收货单号',
  supplier_id    BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name  VARCHAR(100) DEFAULT NULL COMMENT '供应商名称快照',
  reason_type    VARCHAR(30)  NOT NULL COMMENT 'QUALITY质量/ WRONG_ITEM错货/ SHORT_QTY短少/ DAMAGE破损/ OTHER其他',
  reason         VARCHAR(500) DEFAULT NULL COMMENT '退货原因说明',
  total_qty      DECIMAL(18,3) NOT NULL DEFAULT 0 COMMENT '退货总数量',
  total_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '退货总金额',
  status         VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/APPROVING审批中/APPROVED已通过/COMPLETED已完成/REJECTED已驳回/CANCELLED已取消',
  claim_amount   DECIMAL(18,2) DEFAULT 0 COMMENT '索赔金额',
  apply_user_id  BIGINT       DEFAULT NULL COMMENT '申请人id',
  apply_user_name VARCHAR(50) DEFAULT NULL COMMENT '申请人',
  approve_user_id BIGINT      DEFAULT NULL COMMENT '审批人id',
  approve_time   DATETIME     DEFAULT NULL COMMENT '审批时间',
  approve_remark VARCHAR(500) DEFAULT NULL COMMENT '审批意见',
  finish_time    DATETIME     DEFAULT NULL COMMENT '完成时间',
  remark         VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_return_no (return_no, deleted),
  KEY idx_srm_return_order (order_id),
  KEY idx_srm_return_supplier (supplier_id),
  KEY idx_srm_return_status (status)
) ENGINE=InnoDB COMMENT='采购退货单';

DROP TABLE IF EXISTS srm_return_item;
CREATE TABLE srm_return_item (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  return_id     BIGINT       NOT NULL COMMENT '退货单id',
  order_item_id BIGINT       DEFAULT NULL COMMENT '原订单明细id',
  material_id   BIGINT       NOT NULL COMMENT '物料id',
  material_code VARCHAR(50)  NOT NULL COMMENT '物料编码快照',
  material_name VARCHAR(100) NOT NULL COMMENT '物料名称快照',
  spec          VARCHAR(100) DEFAULT NULL COMMENT '规格',
  unit          VARCHAR(20)  DEFAULT NULL COMMENT '单位',
  return_qty    DECIMAL(18,3) NOT NULL DEFAULT 0 COMMENT '退货数量',
  price         DECIMAL(18,4) DEFAULT NULL COMMENT '单价',
  line_amount   DECIMAL(18,2) DEFAULT NULL COMMENT '行金额',
  reason        VARCHAR(500) DEFAULT NULL COMMENT '行级原因',
  sort          INT          NOT NULL DEFAULT 0 COMMENT '排序',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted       DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_return_item_return (return_id)
) ENGINE=InnoDB COMMENT='采购退货明细';

DROP TABLE IF EXISTS srm_quality_issue;
CREATE TABLE srm_quality_issue (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  issue_no       VARCHAR(32)  NOT NULL COMMENT '质量异常单号 QI+日期+流水',
  receipt_id     BIGINT       DEFAULT NULL COMMENT '关联收货单id',
  receipt_no     VARCHAR(32)  DEFAULT NULL COMMENT '关联收货单号',
  order_id       BIGINT       DEFAULT NULL COMMENT '关联订单id',
  material_id    BIGINT       NOT NULL COMMENT '物料id',
  material_code  VARCHAR(50)  DEFAULT NULL COMMENT '物料编码快照',
  material_name  VARCHAR(100) DEFAULT NULL COMMENT '物料名称快照',
  supplier_id    BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name  VARCHAR(100) DEFAULT NULL COMMENT '供应商名称快照',
  issue_type     VARCHAR(30)  NOT NULL COMMENT 'QUALITY质量/DAMAGE破损/SHORT_QTY短少/WRONG_ITEM错货/DOCUMENT文件不符',
  severity       VARCHAR(10)  NOT NULL DEFAULT 'MEDIUM' COMMENT 'HIGH高/MEDIUM中/LOW低',
  description    VARCHAR(1000) DEFAULT NULL COMMENT '问题描述',
  quantity       DECIMAL(18,3) DEFAULT NULL COMMENT '涉及数量',
  status         VARCHAR(20)  NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN待处理/INVESTIGATING处理中/CONFIRMED已确认/CLOSED已关闭',
  responsibility VARCHAR(30)  DEFAULT NULL COMMENT 'SUPPLIER供应商责任/BUYER采购责任/LOGISTICS物流责任',
  claim_amount   DECIMAL(18,2) DEFAULT 0 COMMENT '索赔金额',
  solution       VARCHAR(500) DEFAULT NULL COMMENT '处理方案',
  report_user_id BIGINT       DEFAULT NULL COMMENT '上报人id',
  report_user_name VARCHAR(50) DEFAULT NULL COMMENT '上报人',
  close_time     DATETIME     DEFAULT NULL COMMENT '关闭时间',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_quality_issue_no (issue_no, deleted),
  KEY idx_srm_quality_issue_supplier (supplier_id),
  KEY idx_srm_quality_issue_status (status)
) ENGINE=InnoDB COMMENT='质量异常单';

-- =============================================================
-- 四、付款 / 发票 / 对账 / 三单匹配（B1 / C8）
-- =============================================================

DROP TABLE IF EXISTS srm_invoice;
CREATE TABLE srm_invoice (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  invoice_no     VARCHAR(32)  NOT NULL COMMENT '发票记录号 IV+日期+流水',
  invoice_code   VARCHAR(50)  DEFAULT NULL COMMENT '发票代码',
  invoice_number VARCHAR(50)  NOT NULL COMMENT '发票号码',
  invoice_type   VARCHAR(30)  NOT NULL DEFAULT 'VAT_SPECIAL' COMMENT 'VAT_SPECIAL增值税专票/VAT_NORMAL增值税普票/ELECTRONIC电子发票',
  supplier_id    BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name  VARCHAR(100) DEFAULT NULL COMMENT '供应商名称快照',
  order_id       BIGINT       DEFAULT NULL COMMENT '关联订单id',
  order_no       VARCHAR(32)  DEFAULT NULL COMMENT '关联订单号',
  receipt_id     BIGINT       DEFAULT NULL COMMENT '关联收货单id',
  receipt_no     VARCHAR(32)  DEFAULT NULL COMMENT '关联收货单号',
  amount         DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '价税合计',
  tax_amount     DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '税额',
  tax_rate       DECIMAL(6,3) DEFAULT NULL COMMENT '税率',
  invoice_date   DATE         DEFAULT NULL COMMENT '开票日期',
  status         VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT待录入/SUBMITTED待审核/VERIFIED已查验/MATCHED已匹配/REJECTED已驳回',
  verify_result  VARCHAR(30)  DEFAULT NULL COMMENT '查验结果',
  attachment_id  BIGINT       DEFAULT NULL COMMENT '发票影像附件id（srm_attachment.id）',
  upload_user_id BIGINT       DEFAULT NULL COMMENT '录入人id',
  upload_user_name VARCHAR(50) DEFAULT NULL COMMENT '录入人',
  remark         VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_invoice_no (invoice_no, deleted),
  KEY idx_srm_invoice_supplier (supplier_id),
  KEY idx_srm_invoice_order (order_id),
  KEY idx_srm_invoice_status (status)
) ENGINE=InnoDB COMMENT='采购发票';

DROP TABLE IF EXISTS srm_payment;
CREATE TABLE srm_payment (
  id              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  payment_no      VARCHAR(32)  NOT NULL COMMENT '付款单号 PM+日期+流水',
  supplier_id     BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name   VARCHAR(100) DEFAULT NULL COMMENT '供应商名称快照',
  invoice_id      BIGINT       DEFAULT NULL COMMENT '关联发票id',
  invoice_no      VARCHAR(32)  DEFAULT NULL COMMENT '关联发票记录号',
  order_id        BIGINT       DEFAULT NULL COMMENT '关联订单id',
  order_no        VARCHAR(32)  DEFAULT NULL COMMENT '关联订单号',
  contract_id     BIGINT       DEFAULT NULL COMMENT '关联合同id',
  contract_no     VARCHAR(32)  DEFAULT NULL COMMENT '关联合同号',
  payment_type    VARCHAR(30)  NOT NULL DEFAULT 'FINAL' COMMENT 'PREPAY预付款/FINAL尾款/DEPOSIT定金/QUALITY质保金/OTHER其他',
  amount          DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '付款金额',
  currency        VARCHAR(10)  NOT NULL DEFAULT 'CNY' COMMENT '币种',
  pay_date        DATE         DEFAULT NULL COMMENT '付款日期',
  status          VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/APPROVING审批中/APPROVED已批准/PAID已支付/CANCELLED已取消',
  pay_method      VARCHAR(30)  DEFAULT NULL COMMENT 'TRANSFER电汇/CHECK支票/CASH现金/ACCEPTANCE承兑',
  voucher_no      VARCHAR(50)  DEFAULT NULL COMMENT '凭证号',
  payee_account   VARCHAR(100) DEFAULT NULL COMMENT '收款账号',
  payee_bank      VARCHAR(100) DEFAULT NULL COMMENT '收款开户行',
  apply_user_id   BIGINT       DEFAULT NULL COMMENT '申请人id',
  apply_user_name VARCHAR(50)  DEFAULT NULL COMMENT '申请人',
  approve_user_id BIGINT       DEFAULT NULL COMMENT '审批人id',
  approve_time    DATETIME     DEFAULT NULL COMMENT '审批时间',
  approve_remark  VARCHAR(500) DEFAULT NULL COMMENT '审批意见',
  pay_time        DATETIME     DEFAULT NULL COMMENT '支付时间',
  remark          VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted         DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_payment_no (payment_no, deleted),
  KEY idx_srm_payment_supplier (supplier_id),
  KEY idx_srm_payment_invoice (invoice_id),
  KEY idx_srm_payment_status (status)
) ENGINE=InnoDB COMMENT='采购付款单';

DROP TABLE IF EXISTS srm_reconciliation;
CREATE TABLE srm_reconciliation (
  id               BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  recon_no         VARCHAR(32)  NOT NULL COMMENT '对账单号 RC+日期+流水',
  supplier_id      BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name    VARCHAR(100) DEFAULT NULL COMMENT '供应商名称快照',
  period_start     DATE         NOT NULL COMMENT '对账期间起',
  period_end       DATE         NOT NULL COMMENT '对账期间止',
  order_count      INT          NOT NULL DEFAULT 0 COMMENT '订单笔数',
  receipt_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '收货金额',
  invoice_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '发票金额',
  payment_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '已付金额',
  difference_amount DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '差异金额 = 收货 - 发票',
  status           VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/SENT已发送/CONFIRMED供应商已确认/DISPUTED存在争议/SETTLED已结清',
  confirm_time     DATETIME     DEFAULT NULL COMMENT '确认时间',
  supplier_reply   VARCHAR(1000) DEFAULT NULL COMMENT '供应商反馈',
  create_user_id   BIGINT       DEFAULT NULL COMMENT '创建人id',
  create_user_name VARCHAR(50)  DEFAULT NULL COMMENT '创建人',
  remark           VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted          DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_reconciliation_no (recon_no, deleted),
  KEY idx_srm_reconciliation_supplier (supplier_id)
) ENGINE=InnoDB COMMENT='供应商对账单';

DROP TABLE IF EXISTS srm_reconciliation_item;
CREATE TABLE srm_reconciliation_item (
  id               BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  recon_id         BIGINT       NOT NULL COMMENT '对账单id',
  order_id         BIGINT       DEFAULT NULL COMMENT '订单id',
  order_no         VARCHAR(32)  DEFAULT NULL COMMENT '订单单号',
  receipt_no       VARCHAR(32)  DEFAULT NULL COMMENT '收货单号',
  invoice_no       VARCHAR(50)  DEFAULT NULL COMMENT '发票号码',
  order_amount     DECIMAL(18,2) DEFAULT NULL COMMENT '订单金额',
  receipt_amount   DECIMAL(18,2) DEFAULT NULL COMMENT '收货金额',
  invoice_amount   DECIMAL(18,2) DEFAULT NULL COMMENT '发票金额',
  difference_amount DECIMAL(18,2) DEFAULT NULL COMMENT '差异金额',
  match_result     VARCHAR(20)  NOT NULL DEFAULT 'UNMATCHED' COMMENT 'MATCH完全匹配/PARTIAL部分匹配/UNMATCHED未匹配',
  remark           VARCHAR(500) DEFAULT NULL COMMENT '差异说明',
  create_time      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted          DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_reconciliation_item_recon (recon_id)
) ENGINE=InnoDB COMMENT='对账明细';

DROP TABLE IF EXISTS srm_three_match;
CREATE TABLE srm_three_match (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  order_id       BIGINT       NOT NULL COMMENT '订单id',
  order_no       VARCHAR(32)  DEFAULT NULL COMMENT '订单单号',
  receipt_id     BIGINT       DEFAULT NULL COMMENT '收货单id',
  receipt_no     VARCHAR(32)  DEFAULT NULL COMMENT '收货单号',
  invoice_id     BIGINT       DEFAULT NULL COMMENT '发票id',
  invoice_no     VARCHAR(50)  DEFAULT NULL COMMENT '发票号码',
  payment_id     BIGINT       DEFAULT NULL COMMENT '付款单id',
  payment_no     VARCHAR(32)  DEFAULT NULL COMMENT '付款单号',
  order_amount   DECIMAL(18,2) DEFAULT NULL COMMENT '订单金额',
  receipt_amount DECIMAL(18,2) DEFAULT NULL COMMENT '收货金额',
  invoice_amount DECIMAL(18,2) DEFAULT NULL COMMENT '发票金额',
  tolerance      DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '容差',
  amount_match   TINYINT      NOT NULL DEFAULT 0 COMMENT '金额是否匹配 1是',
  qty_match      TINYINT      NOT NULL DEFAULT 0 COMMENT '数量是否匹配 1是',
  supplier_match TINYINT      NOT NULL DEFAULT 0 COMMENT '供应商是否一致 1是',
  result         VARCHAR(20)  NOT NULL DEFAULT 'UNMATCHED' COMMENT 'MATCH完全匹配/PARTIAL部分匹配/UNMATCHED不匹配',
  mismatch_detail VARCHAR(1000) DEFAULT NULL COMMENT '不匹配明细说明',
  check_time     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '核对时间',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_three_match_order (order_id),
  KEY idx_srm_three_match_invoice (invoice_id)
) ENGINE=InnoDB COMMENT='订单收货发票三单匹配';

-- =============================================================
-- 五、采购计划与预算（B4）
-- =============================================================

DROP TABLE IF EXISTS srm_purchase_plan;
CREATE TABLE srm_purchase_plan (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  plan_no       VARCHAR(32)  NOT NULL COMMENT '计划单号 PL+日期+流水',
  plan_name     VARCHAR(200) NOT NULL COMMENT '计划名称',
  plan_type     VARCHAR(20)  NOT NULL DEFAULT 'ANNUAL' COMMENT 'ANNUAL年度/QUARTERLY季度/MONTHLY月度/SPECIAL专项',
  period_start  DATE         NOT NULL COMMENT '计划期间起',
  period_end    DATE         NOT NULL COMMENT '计划期间止',
  dept_id       BIGINT       DEFAULT NULL COMMENT '申请部门id',
  dept_name     VARCHAR(50)  DEFAULT NULL COMMENT '申请部门',
  category_id   BIGINT       DEFAULT NULL COMMENT '物料分类id',
  category_name VARCHAR(50)  DEFAULT NULL COMMENT '物料分类',
  total_amount  DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '计划总金额',
  used_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '已使用金额（关联已通过申请）',
  status        VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/APPROVING审批中/APPROVED已通过/EXECUTING执行中/CLOSED已关闭',
  owner_id      BIGINT       DEFAULT NULL COMMENT '负责人id',
  owner_name    VARCHAR(50)  DEFAULT NULL COMMENT '负责人',
  approve_user_id BIGINT     DEFAULT NULL COMMENT '审批人id',
  approve_time  DATETIME     DEFAULT NULL COMMENT '审批时间',
  approve_remark VARCHAR(500) DEFAULT NULL COMMENT '审批意见',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted       DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_purchase_plan_no (plan_no, deleted),
  KEY idx_srm_purchase_plan_status (status),
  KEY idx_srm_purchase_plan_dept (dept_id)
) ENGINE=InnoDB COMMENT='采购计划';

DROP TABLE IF EXISTS srm_budget;
CREATE TABLE srm_budget (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  budget_no     VARCHAR(32)  NOT NULL COMMENT '预算编号 BG+日期+流水',
  plan_id       BIGINT       DEFAULT NULL COMMENT '关联采购计划id',
  fiscal_year   INT          NOT NULL COMMENT '会计年度',
  fiscal_quarter TINYINT     DEFAULT NULL COMMENT '会计季度 1-4',
  dept_id       BIGINT       DEFAULT NULL COMMENT '部门id',
  dept_name     VARCHAR(50)  DEFAULT NULL COMMENT '部门',
  category_id   BIGINT       DEFAULT NULL COMMENT '物料分类id',
  category_name VARCHAR(50)  DEFAULT NULL COMMENT '物料分类',
  budget_type   VARCHAR(20)  NOT NULL DEFAULT 'EXPENSE' COMMENT 'EXPENSE费用预算/CAPEX资本预算',
  amount        DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '预算金额',
  used_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '已占用金额',
  frozen_amount DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '已冻结金额',
  available_amount DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '可用金额 = amount - used - frozen',
  status        VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/APPROVING审批中/APPROVED已生效/CLOSED已关闭',
  approve_user_id BIGINT     DEFAULT NULL COMMENT '审批人id',
  approve_time  DATETIME     DEFAULT NULL COMMENT '审批时间',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted       DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_budget_no (budget_no, deleted),
  KEY idx_srm_budget_scope (fiscal_year, dept_id, category_id)
) ENGINE=InnoDB COMMENT='采购预算';

-- =============================================================
-- 六、招标竞价与多轮报价（B7）
-- =============================================================

DROP TABLE IF EXISTS srm_quote_round;
CREATE TABLE srm_quote_round (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  inquiry_id    BIGINT       NOT NULL COMMENT '询价单id',
  inquiry_no    VARCHAR(32)  NOT NULL COMMENT '询价单号快照',
  round_no      INT          NOT NULL COMMENT '轮次序号 从1开始',
  round_name    VARCHAR(50)  DEFAULT NULL COMMENT '轮次名称，如 首轮报价/二轮压价',
  min_quotes    INT          NOT NULL DEFAULT 2 COMMENT '最少有效报价家数',
  deadline      DATETIME     DEFAULT NULL COMMENT '本轮报价截止时间',
  status        VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/QUOTING报价中/CLOSED已截止/AWARDED已定标/CANCELLED已取消',
  start_time    DATETIME     DEFAULT NULL COMMENT '开始时间',
  close_time    DATETIME     DEFAULT NULL COMMENT '截止时间',
  award_quote_id BIGINT      DEFAULT NULL COMMENT '本轮中标报价id',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted       DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_quote_round_inquiry_no (inquiry_id, round_no, deleted),
  KEY idx_srm_quote_round_status (status)
) ENGINE=InnoDB COMMENT='询价报价轮次';

DROP TABLE IF EXISTS srm_auction;
CREATE TABLE srm_auction (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  auction_no     VARCHAR(32)  NOT NULL COMMENT '竞价活动号 AU+日期+流水',
  inquiry_id     BIGINT       NOT NULL COMMENT '询价单id',
  inquiry_no     VARCHAR(32)  DEFAULT NULL COMMENT '询价单号快照',
  round_id       BIGINT       DEFAULT NULL COMMENT '报价轮次id',
  auction_type   VARCHAR(20)  NOT NULL DEFAULT 'SEALED' COMMENT 'SEALED暗标/ENGLISH英式升价/DUTCH荷兰式降价',
  start_price    DECIMAL(18,4) DEFAULT NULL COMMENT '起始价',
  reserve_price  DECIMAL(18,4) DEFAULT NULL COMMENT '保留价（低于此价不成交）',
  min_increment  DECIMAL(18,4) DEFAULT 0 COMMENT '最小加价幅度',
  currency       VARCHAR(10)  NOT NULL DEFAULT 'CNY' COMMENT '币种',
  start_time     DATETIME     DEFAULT NULL COMMENT '开始时间',
  end_time       DATETIME     DEFAULT NULL COMMENT '结束时间',
  status         VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/RUNNING进行中/FINISHED已结束/CANCELLED已取消',
  current_price  DECIMAL(18,4) DEFAULT NULL COMMENT '当前价',
  winner_quote_id BIGINT      DEFAULT NULL COMMENT '中标报价id',
  winner_supplier_id BIGINT   DEFAULT NULL COMMENT '中标供应商id',
  winner_supplier_name VARCHAR(100) DEFAULT NULL COMMENT '中标供应商名称',
  winner_amount  DECIMAL(18,2) DEFAULT NULL COMMENT '中标金额',
  bid_count      INT          NOT NULL DEFAULT 0 COMMENT '出价次数',
  extend_times   INT          NOT NULL DEFAULT 0 COMMENT '延长次数（防狙击）',
  remark         VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_auction_no (auction_no, deleted),
  KEY idx_srm_auction_inquiry (inquiry_id),
  KEY idx_srm_auction_status (status)
) ENGINE=InnoDB COMMENT='竞价活动';

DROP TABLE IF EXISTS srm_auction_bid;
CREATE TABLE srm_auction_bid (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  auction_id     BIGINT       NOT NULL COMMENT '竞价活动id',
  quote_id       BIGINT       DEFAULT NULL COMMENT '关联报价id',
  supplier_id    BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name  VARCHAR(100) DEFAULT NULL COMMENT '供应商名称快照',
  price          DECIMAL(18,4) NOT NULL COMMENT '出价',
  quantity       DECIMAL(18,3) DEFAULT NULL COMMENT '数量',
  bid_user_id    BIGINT       DEFAULT NULL COMMENT '出价人id（供应商账号）',
  bid_user_name  VARCHAR(50)  DEFAULT NULL COMMENT '出价人',
  bid_time       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '出价时间',
  is_winning     TINYINT      NOT NULL DEFAULT 0 COMMENT '是否中标 1是',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_auction_bid_auction (auction_id)
) ENGINE=InnoDB COMMENT='竞价出价记录';

-- =============================================================
-- 七、单据变更单（B8）
-- =============================================================

DROP TABLE IF EXISTS srm_contract_change;
CREATE TABLE srm_contract_change (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  change_no      VARCHAR(32)  NOT NULL COMMENT '变更单号 CC+日期+流水',
  contract_id    BIGINT       NOT NULL COMMENT '合同id',
  contract_no    VARCHAR(32)  NOT NULL COMMENT '合同单号快照',
  change_type    VARCHAR(30)  NOT NULL COMMENT 'AMOUNT金额/QUANTITY数量/DELIVERY交期/SCOPE范围/TERMINATE提前终止/OTHER其他',
  before_content VARCHAR(1000) DEFAULT NULL COMMENT '变更前内容',
  after_content  VARCHAR(1000) DEFAULT NULL COMMENT '变更后内容',
  amount_before  DECIMAL(18,2) DEFAULT NULL COMMENT '变更前金额',
  amount_after   DECIMAL(18,2) DEFAULT NULL COMMENT '变更后金额',
  reason         VARCHAR(500) DEFAULT NULL COMMENT '变更原因',
  status         VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/APPROVING审批中/APPROVED已通过/REJECTED已驳回/CANCELLED已取消',
  apply_user_id  BIGINT       DEFAULT NULL COMMENT '申请人id',
  apply_user_name VARCHAR(50) DEFAULT NULL COMMENT '申请人',
  approve_user_id BIGINT     DEFAULT NULL COMMENT '审批人id',
  approve_time   DATETIME     DEFAULT NULL COMMENT '审批时间',
  approve_remark VARCHAR(500) DEFAULT NULL COMMENT '审批意见',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_contract_change_no (change_no, deleted),
  KEY idx_srm_contract_change_contract (contract_id)
) ENGINE=InnoDB COMMENT='合同变更单';

DROP TABLE IF EXISTS srm_order_change;
CREATE TABLE srm_order_change (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  change_no      VARCHAR(32)  NOT NULL COMMENT '变更单号 OC+日期+流水',
  order_id       BIGINT       NOT NULL COMMENT '订单id',
  order_no       VARCHAR(32)  NOT NULL COMMENT '订单单号快照',
  change_type    VARCHAR(30)  NOT NULL COMMENT 'AMOUNT金额/QUANTITY数量/DELIVERY交期/SCOPE范围/OTHER其他',
  before_content VARCHAR(1000) DEFAULT NULL COMMENT '变更前内容',
  after_content  VARCHAR(1000) DEFAULT NULL COMMENT '变更后内容',
  amount_before  DECIMAL(18,2) DEFAULT NULL COMMENT '变更前金额',
  amount_after   DECIMAL(18,2) DEFAULT NULL COMMENT '变更后金额',
  reason         VARCHAR(500) DEFAULT NULL COMMENT '变更原因',
  status         VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT草稿/APPROVING审批中/APPROVED已通过/REJECTED已驳回/CANCELLED已取消',
  apply_user_id  BIGINT       DEFAULT NULL COMMENT '申请人id',
  apply_user_name VARCHAR(50) DEFAULT NULL COMMENT '申请人',
  approve_user_id BIGINT     DEFAULT NULL COMMENT '审批人id',
  approve_time   DATETIME     DEFAULT NULL COMMENT '审批时间',
  approve_remark VARCHAR(500) DEFAULT NULL COMMENT '审批意见',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_order_change_no (change_no, deleted),
  KEY idx_srm_order_change_order (order_id)
) ENGINE=InnoDB COMMENT='订单变更单';

-- =============================================================
-- 八、可配置审批流引擎（C1 / C2 / C3）
-- =============================================================

DROP TABLE IF EXISTS srm_flow_definition;
CREATE TABLE srm_flow_definition (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  flow_code     VARCHAR(50)  NOT NULL COMMENT '流程编码，如 REQUEST_APPROVE',
  flow_name     VARCHAR(100) NOT NULL COMMENT '流程名称',
  biz_type      VARCHAR(30)  NOT NULL COMMENT 'REQUEST采购申请/CONTRACT合同/ORDER订单/PAYMENT付款/INVOICE发票/PLAN计划/BUDGET预算/RETURN退货/CHANGE变更',
  match_rule    VARCHAR(500) DEFAULT NULL COMMENT '匹配规则 JSON，如 {"minAmount":0,"maxAmount":10000}',
  priority      INT          NOT NULL DEFAULT 0 COMMENT '优先级，多条命中取最大的',
  version       INT          NOT NULL DEFAULT 1 COMMENT '版本号',
  is_default    TINYINT      NOT NULL DEFAULT 0 COMMENT '是否默认流程 1是',
  status        TINYINT      NOT NULL DEFAULT 1 COMMENT '1启用 0停用',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted       DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_flow_definition_code (flow_code, deleted),
  KEY idx_srm_flow_definition_biz (biz_type, status)
) ENGINE=InnoDB COMMENT='审批流定义';

DROP TABLE IF EXISTS srm_flow_node;
CREATE TABLE srm_flow_node (
  id              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  flow_id         BIGINT       NOT NULL COMMENT '流程定义id',
  node_code       VARCHAR(50)  NOT NULL COMMENT '节点编码',
  node_name       VARCHAR(100) NOT NULL COMMENT '节点名称，如 部门经理审批',
  node_type       VARCHAR(20)  NOT NULL DEFAULT 'APPROVAL' COMMENT 'APPROVAL审批/CC抄送/NOTIFY通知',
  order_no        INT          NOT NULL DEFAULT 1 COMMENT '节点顺序 从1开始',
  approver_type   VARCHAR(20)  NOT NULL DEFAULT 'ROLE' COMMENT 'USER指定用户/ROLE指定角色/DEPT部门主管/SUPPLIER_LEVEL按供应商等级/AMOUNT按金额',
  approver_ids   VARCHAR(500) DEFAULT NULL COMMENT '审批人id列表，逗号分隔（USER/ROLE/DEPT 类型用）',
  approver_role_codes VARCHAR(500) DEFAULT NULL COMMENT '角色编码列表（ROLE 类型用）',
  supplier_levels VARCHAR(100) DEFAULT NULL COMMENT '供应商等级列表（SUPPLIER_LEVEL 类型用）',
  min_amount      DECIMAL(18,2) DEFAULT NULL COMMENT '金额下限（AMOUNT 类型用）',
  max_amount      DECIMAL(18,2) DEFAULT NULL COMMENT '金额上限（AMOUNT 类型用）',
  allow_delegate  TINYINT      NOT NULL DEFAULT 1 COMMENT '允许转办 1是',
  allow_add_sign  TINYINT      NOT NULL DEFAULT 1 COMMENT '允许加签 1是',
  timeout_hours   INT          DEFAULT NULL COMMENT '超时小时数',
  timeout_action  VARCHAR(20)  DEFAULT NULL COMMENT '超时动作 REMIND提醒/AUTO_APPROVE自动通过/AUTO_REJECT自动驳回',
  remark          VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted         DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_flow_node_flow (flow_id, order_no)
) ENGINE=InnoDB COMMENT='审批流节点';

DROP TABLE IF EXISTS srm_flow_instance;
CREATE TABLE srm_flow_instance (
  id               BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  instance_no      VARCHAR(32)  NOT NULL COMMENT '实例号 FI+日期+流水',
  flow_id          BIGINT       NOT NULL COMMENT '流程定义id',
  biz_type         VARCHAR(30)  NOT NULL COMMENT '业务类型',
  biz_id           BIGINT       NOT NULL COMMENT '业务主键',
  biz_no           VARCHAR(32)  NOT NULL COMMENT '业务单号快照',
  biz_amount       DECIMAL(18,2) DEFAULT NULL COMMENT '业务金额（用于金额分级）',
  current_node_id  BIGINT       DEFAULT NULL COMMENT '当前节点id',
  current_node_code VARCHAR(50) DEFAULT NULL COMMENT '当前节点编码',
  current_node_name VARCHAR(100) DEFAULT NULL COMMENT '当前节点名称',
  status           VARCHAR(20)  NOT NULL DEFAULT 'RUNNING' COMMENT 'RUNNING审批中/APPROVED已通过/REJECTED已驳回/CANCELLED已撤销',
  submit_user_id   BIGINT       DEFAULT NULL COMMENT '发起人id',
  submit_user_name VARCHAR(50)  DEFAULT NULL COMMENT '发起人',
  submit_time      DATETIME     DEFAULT NULL COMMENT '发起时间',
  finish_time      DATETIME     DEFAULT NULL COMMENT '结束时间',
  create_time      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted          DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_flow_instance_no (instance_no, deleted),
  KEY idx_srm_flow_instance_biz (biz_type, biz_id),
  KEY idx_srm_flow_instance_status (status)
) ENGINE=InnoDB COMMENT='审批流实例';

DROP TABLE IF EXISTS srm_flow_task;
CREATE TABLE srm_flow_task (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  instance_id    BIGINT       NOT NULL COMMENT '流程实例id',
  node_id        BIGINT       NOT NULL COMMENT '节点id',
  node_code      VARCHAR(50)  DEFAULT NULL COMMENT '节点编码快照',
  node_name      VARCHAR(100) DEFAULT NULL COMMENT '节点名称快照',
  order_no       INT          NOT NULL DEFAULT 1 COMMENT '节点顺序快照',
  approver_id    BIGINT       DEFAULT NULL COMMENT '审批人id',
  approver_name  VARCHAR(50)  DEFAULT NULL COMMENT '审批人',
  status         VARCHAR(20)  NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING待处理/APPROVED已通过/REJECTED已驳回/RETURNED已退回/TRANSFERRED已转办/ADD_SIGN已加签/SKIPPED已跳过/CANCELLED已取消',
  opinion        VARCHAR(500) DEFAULT NULL COMMENT '审批意见',
  action_time    DATETIME     DEFAULT NULL COMMENT '处理时间',
  delegate_from_id BIGINT     DEFAULT NULL COMMENT '转办来源人id（被委托时记录原审批人）',
  delegate_to_id BIGINT       DEFAULT NULL COMMENT '转办目标人id',
  add_sign_type  VARCHAR(20)  DEFAULT NULL COMMENT '加签类型 BEFORE前加签/AFTER后加签',
  timeout_at     DATETIME     DEFAULT NULL COMMENT '超时时间点',
  remind_count   INT          NOT NULL DEFAULT 0 COMMENT '已催办次数',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_flow_task_instance (instance_id, order_no),
  KEY idx_srm_flow_task_approver (approver_id, status)
) ENGINE=InnoDB COMMENT='审批流任务';

-- =============================================================
-- 九、价格校验规则（C7）
-- =============================================================

DROP TABLE IF EXISTS srm_price_rule;
CREATE TABLE srm_price_rule (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  rule_code      VARCHAR(50)  NOT NULL COMMENT '规则编码',
  rule_name      VARCHAR(100) NOT NULL COMMENT '规则名称',
  rule_type      VARCHAR(30)  NOT NULL COMMENT 'ABOVE_PRICE_BOOK高于价目表/BELOW_HISTORY低于历史价/DEVIATION_AVG偏离均价/ABSOLUTE_LIMIT绝对上限',
  scope_type     VARCHAR(20)  NOT NULL DEFAULT 'ALL' COMMENT 'ALL全部/MATERIAL物料/CATEGORY物料分类/SUPPLIER供应商',
  scope_id       BIGINT       DEFAULT NULL COMMENT '作用范围id（scope_type 非 ALL 时有效）',
  scope_name     VARCHAR(100) DEFAULT NULL COMMENT '作用范围名称快照',
  threshold_rate DECIMAL(10,4) DEFAULT NULL COMMENT '阈值比例，如 1.10 表示超出10%',
  threshold_amount DECIMAL(18,2) DEFAULT NULL COMMENT '绝对金额阈值',
  severity       VARCHAR(10)  NOT NULL DEFAULT 'WARN' COMMENT 'WARN警告不阻断/ERROR阻断必须处理',
  status         TINYINT      NOT NULL DEFAULT 1 COMMENT '1启用 0停用',
  remark         VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted        DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_price_rule_code (rule_code, deleted),
  KEY idx_srm_price_rule_scope (scope_type, scope_id)
) ENGINE=InnoDB COMMENT='价格校验规则';

-- =============================================================
-- 十、幂等键（C6）
-- =============================================================

DROP TABLE IF EXISTS srm_idempotency;
CREATE TABLE srm_idempotency (
  id              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  idempotency_key VARCHAR(100) NOT NULL COMMENT '幂等键（客户端生成）',
  user_id         BIGINT       DEFAULT NULL COMMENT '用户id',
  biz_type        VARCHAR(30)  DEFAULT NULL COMMENT '业务类型',
  biz_id          BIGINT       DEFAULT NULL COMMENT '业务主键',
  response_body   TEXT         DEFAULT NULL COMMENT '首次执行的响应体',
  expire_time     DATETIME     DEFAULT NULL COMMENT '过期时间',
  create_time     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_idempotency_key (idempotency_key)
) ENGINE=InnoDB COMMENT='接口幂等键';

-- =============================================================
-- 十一、多租户（F1）—— 仅预留字段，供后续启用
-- 说明：不改已有 35 张表，改为独立业务表带 tenant_id，
--       后续要做 SaaS 隔离时统一补齐。
-- =============================================================

DROP TABLE IF EXISTS srm_tenant;
CREATE TABLE srm_tenant (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  tenant_code   VARCHAR(50)  NOT NULL COMMENT '租户编码',
  tenant_name   VARCHAR(100) NOT NULL COMMENT '租户名称',
  contact_name  VARCHAR(50)  DEFAULT NULL COMMENT '联系人',
  phone         VARCHAR(20)  DEFAULT NULL COMMENT '联系电话',
  email         VARCHAR(100) DEFAULT NULL COMMENT '邮箱',
  plan_type     VARCHAR(20)  NOT NULL DEFAULT 'STANDARD' COMMENT 'STANDARD标准/ENTERPRISE企业版',
  max_users     INT          DEFAULT NULL COMMENT '最大用户数',
  expire_date   DATE         DEFAULT NULL COMMENT '服务到期日',
  status        TINYINT      NOT NULL DEFAULT 1 COMMENT '1启用 0停用',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted       DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_tenant_code (tenant_code, deleted)
) ENGINE=InnoDB COMMENT='租户';

-- =============================================================
-- 十二、补充：供应商门户与成本节约所需字段
-- =============================================================

-- 供应商门户账号扩展：加邮箱验证与最后报价时间
ALTER TABLE srm_supplier_account
  ADD COLUMN email_verified TINYINT NOT NULL DEFAULT 0 COMMENT '邮箱已验证 1是' AFTER email,
  ADD COLUMN last_quote_at DATETIME DEFAULT NULL COMMENT '最后报价时间' AFTER last_login_at;

-- 供应商资质附件扩展：加到期提醒日期（用于定时任务去重）
-- 基础表里的有效期列名为 valid_date，不是 expire_date
ALTER TABLE srm_supplier_qualification
  ADD COLUMN remind_date DATE DEFAULT NULL COMMENT '到期提醒日期（定时任务去重用）' AFTER valid_date;

-- 采购申请关联采购计划与预算（计划预算闭环）
ALTER TABLE srm_purchase_request
  ADD COLUMN plan_id BIGINT DEFAULT NULL COMMENT '关联采购计划id' AFTER dept_id,
  ADD COLUMN budget_id BIGINT DEFAULT NULL COMMENT '占用预算id' AFTER plan_id;

-- 订单关联库存占用
ALTER TABLE srm_purchase_order
  ADD COLUMN budget_id BIGINT DEFAULT NULL COMMENT '占用预算id' AFTER contract_no;

-- 询价关联竞价活动
ALTER TABLE srm_inquiry
  ADD COLUMN current_round INT NOT NULL DEFAULT 1 COMMENT '当前报价轮次' AFTER deadline,
  ADD COLUMN auction_id BIGINT DEFAULT NULL COMMENT '竞价活动id' AFTER current_round;

-- 成本节约：询价定标时记录节约额
ALTER TABLE srm_inquiry
  ADD COLUMN saving_amount DECIMAL(18,2) DEFAULT NULL COMMENT '成本节约额（对比目标价/历史价）' AFTER auction_id;

SET FOREIGN_KEY_CHECKS = 1;

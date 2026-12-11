-- =============================================================
-- SRM 采购协同系统 · 建库脚本
-- 数据库: srm   引擎: InnoDB   字符集: utf8mb4
-- 覆盖: 权限体系(sys_*) + 采购业务(srm_*) + AI 会话(ai_*)
-- =============================================================

DROP DATABASE IF EXISTS srm;
CREATE DATABASE srm DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE srm;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- =============================================================
-- 一、权限体系
-- =============================================================

DROP TABLE IF EXISTS sys_user;
CREATE TABLE sys_user (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  username      VARCHAR(50)  NOT NULL COMMENT '登录账号',
  password      VARCHAR(100) NOT NULL COMMENT 'BCrypt 密码散列',
  nickname      VARCHAR(50)  NOT NULL COMMENT '姓名',
  phone         VARCHAR(20)  DEFAULT NULL COMMENT '手机号',
  email         VARCHAR(100) DEFAULT NULL COMMENT '邮箱',
  avatar        VARCHAR(255) DEFAULT NULL COMMENT '头像地址',
  dept_id       BIGINT       DEFAULT NULL COMMENT '所属部门',
  status        TINYINT      NOT NULL DEFAULT 1 COMMENT '状态 1启用 0停用',
  is_admin      TINYINT      NOT NULL DEFAULT 0 COMMENT '是否超级管理员 1是',
  remark        VARCHAR(255) DEFAULT NULL COMMENT '备注',
  last_login_at DATETIME     DEFAULT NULL COMMENT '最后登录时间',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_sys_user_username (username, deleted),
  KEY idx_sys_user_dept (dept_id)
) ENGINE=InnoDB COMMENT='系统用户';

DROP TABLE IF EXISTS sys_dept;
CREATE TABLE sys_dept (
  id         BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  parent_id  BIGINT      DEFAULT 0 COMMENT '父部门id',
  name       VARCHAR(50) NOT NULL COMMENT '部门名称',
  code       VARCHAR(50) DEFAULT NULL COMMENT '部门编码',
  sort       INT         NOT NULL DEFAULT 0 COMMENT '排序',
  status     TINYINT     NOT NULL DEFAULT 1 COMMENT '状态 1启用 0停用',
  create_time DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id)
) ENGINE=InnoDB COMMENT='部门';

DROP TABLE IF EXISTS sys_role;
CREATE TABLE sys_role (
  id          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  name        VARCHAR(50) NOT NULL COMMENT '角色名称',
  code        VARCHAR(50) NOT NULL COMMENT '角色标识 如 admin/buyer',
  sort        INT         NOT NULL DEFAULT 0 COMMENT '排序',
  status      TINYINT     NOT NULL DEFAULT 1 COMMENT '状态 1启用 0停用',
  remark      VARCHAR(255) DEFAULT NULL COMMENT '备注',
  create_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_sys_role_code (code, deleted)
) ENGINE=InnoDB COMMENT='角色';

DROP TABLE IF EXISTS sys_menu;
CREATE TABLE sys_menu (
  id          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  parent_id   BIGINT       NOT NULL DEFAULT 0 COMMENT '父菜单id 0为顶级',
  name        VARCHAR(50)  NOT NULL COMMENT '路由名称',
  path        VARCHAR(100) DEFAULT NULL COMMENT '路由路径',
  component   VARCHAR(150) DEFAULT NULL COMMENT '前端组件路径',
  icon        VARCHAR(50)  DEFAULT NULL COMMENT '菜单图标',
  sort        INT          NOT NULL DEFAULT 0 COMMENT '排序',
  type        TINYINT      NOT NULL DEFAULT 1 COMMENT '类型 1目录 2菜单',
  permission  VARCHAR(100) DEFAULT NULL COMMENT '权限标识 如 srm:supplier:list',
  visible     TINYINT      NOT NULL DEFAULT 1 COMMENT '是否显示 1显示',
  status      TINYINT      NOT NULL DEFAULT 1 COMMENT '状态 1启用 0停用',
  create_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_sys_menu_parent (parent_id)
) ENGINE=InnoDB COMMENT='菜单';

DROP TABLE IF EXISTS sys_user_role;
CREATE TABLE sys_user_role (
  user_id BIGINT NOT NULL COMMENT '用户id',
  role_id BIGINT NOT NULL COMMENT '角色id',
  PRIMARY KEY (user_id, role_id)
) ENGINE=InnoDB COMMENT='用户角色关联';

DROP TABLE IF EXISTS sys_role_menu;
CREATE TABLE sys_role_menu (
  role_id BIGINT NOT NULL COMMENT '角色id',
  menu_id BIGINT NOT NULL COMMENT '菜单id',
  PRIMARY KEY (role_id, menu_id)
) ENGINE=InnoDB COMMENT='角色菜单关联';

DROP TABLE IF EXISTS sys_token_blacklist;
CREATE TABLE sys_token_blacklist (
  id         BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  token      VARCHAR(500) NOT NULL COMMENT '被注销的 token',
  user_id    BIGINT      DEFAULT NULL COMMENT '用户id',
  expire_at  DATETIME    NOT NULL COMMENT '原 token 过期时间',
  create_time DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '注销时间',
  PRIMARY KEY (id),
  KEY idx_sys_token_blacklist_token (token(191))
) ENGINE=InnoDB COMMENT='JWT 黑名单';

-- =============================================================
-- 二、SRM 业务主数据
-- =============================================================

DROP TABLE IF EXISTS srm_supplier;
CREATE TABLE srm_supplier (
  id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  code           VARCHAR(50)  NOT NULL COMMENT '供应商编码',
  name           VARCHAR(150) NOT NULL COMMENT '供应商名称',
  short_name     VARCHAR(50)  DEFAULT NULL COMMENT '简称',
  level          VARCHAR(20)  NOT NULL DEFAULT 'GENERAL' COMMENT '等级 STRATEGIC战略 CORE核心 GENERAL一般 ALTERNATE备选',
  status         VARCHAR(20)  NOT NULL DEFAULT 'QUALIFIED' COMMENT '状态 QUALIFIED合格 SUSPENDED暂停 ELIMINATED淘汰 BLACKLIST黑名单',
  contact        VARCHAR(50)  DEFAULT NULL COMMENT '联系人',
  phone          VARCHAR(20)  DEFAULT NULL COMMENT '联系电话',
  email          VARCHAR(100) DEFAULT NULL COMMENT '邮箱',
  address        VARCHAR(255) DEFAULT NULL COMMENT '地址',
  tax_no         VARCHAR(50)  DEFAULT NULL COMMENT '纳税人识别号',
  bank_name      VARCHAR(150) DEFAULT NULL COMMENT '开户行',
  bank_account   VARCHAR(100) DEFAULT NULL COMMENT '银行账号',
  tags           VARCHAR(255) DEFAULT NULL COMMENT '标签 逗号分隔',
  buyer_id       BIGINT       DEFAULT NULL COMMENT '负责采购员id',
  qualify_date   DATE         DEFAULT NULL COMMENT '准入日期',
  expire_date    DATE         DEFAULT NULL COMMENT '资质有效期至',
  remark         VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_supplier_code (code, deleted),
  KEY idx_srm_supplier_buyer (buyer_id),
  KEY idx_srm_supplier_status (status)
) ENGINE=InnoDB COMMENT='供应商档案';

DROP TABLE IF EXISTS srm_supplier_qualification;
CREATE TABLE srm_supplier_qualification (
  id          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  supplier_id BIGINT       NOT NULL COMMENT '供应商id',
  name        VARCHAR(100) NOT NULL COMMENT '资质名称',
  file_name   VARCHAR(255) DEFAULT NULL COMMENT '原文件名',
  file_path   VARCHAR(500) NOT NULL COMMENT '文件存储路径',
  file_size   BIGINT       DEFAULT NULL COMMENT '文件大小(字节)',
  file_type   VARCHAR(50)  DEFAULT NULL COMMENT '文件类型',
  valid_date  DATE         DEFAULT NULL COMMENT '有效期至',
  create_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_supplier_qual_supplier (supplier_id)
) ENGINE=InnoDB COMMENT='供应商资质附件';

DROP TABLE IF EXISTS srm_material_category;
CREATE TABLE srm_material_category (
  id         BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  parent_id  BIGINT      NOT NULL DEFAULT 0 COMMENT '父分类id',
  name       VARCHAR(50) NOT NULL COMMENT '分类名称',
  code       VARCHAR(50) DEFAULT NULL COMMENT '分类编码',
  sort       INT         NOT NULL DEFAULT 0 COMMENT '排序',
  status     TINYINT     NOT NULL DEFAULT 1 COMMENT '状态 1启用 0停用',
  create_time DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_material_category_parent (parent_id)
) ENGINE=InnoDB COMMENT='物料分类';

DROP TABLE IF EXISTS srm_material;
CREATE TABLE srm_material (
  id           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  code         VARCHAR(50)  NOT NULL COMMENT '物料编码',
  name         VARCHAR(150) NOT NULL COMMENT '物料名称',
  category_id  BIGINT       DEFAULT NULL COMMENT '分类id',
  spec         VARCHAR(150) DEFAULT NULL COMMENT '规格型号',
  unit         VARCHAR(20)  NOT NULL DEFAULT '个' COMMENT '单位',
  material_type VARCHAR(20) NOT NULL DEFAULT 'RAW' COMMENT '类型 RAW原材料 FINISHED成品 PACKAGING包装 CONSUMABLE耗材',
  is_key       TINYINT      NOT NULL DEFAULT 0 COMMENT '是否关键件 1是',
  tax_rate     DECIMAL(5,2) NOT NULL DEFAULT 13.00 COMMENT '默认税率(%)',
  inspect_required TINYINT   NOT NULL DEFAULT 0 COMMENT '是否需要检验 1是',
  safety_stock DECIMAL(18,4) DEFAULT 0 COMMENT '安全库存',
  remark       VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_material_code (code, deleted),
  KEY idx_srm_material_category (category_id)
) ENGINE=InnoDB COMMENT='物料档案';

DROP TABLE IF EXISTS srm_price_book;
CREATE TABLE srm_price_book (
  id          BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  material_id BIGINT        NOT NULL COMMENT '物料id',
  supplier_id BIGINT        NOT NULL COMMENT '供应商id',
  price       DECIMAL(18,4) NOT NULL COMMENT '协议价(含税)',
  tax_rate    DECIMAL(5,2)  NOT NULL DEFAULT 13.00 COMMENT '税率(%)',
  currency    VARCHAR(10)   NOT NULL DEFAULT 'CNY' COMMENT '币种',
  start_date  DATE          NOT NULL COMMENT '生效日期',
  end_date    DATE          NOT NULL COMMENT '失效日期',
  status      TINYINT       NOT NULL DEFAULT 1 COMMENT '状态 1启用 0停用',
  remark      VARCHAR(500)  DEFAULT NULL COMMENT '备注',
  create_time DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_price_book_material (material_id),
  KEY idx_srm_price_book_supplier (supplier_id),
  KEY idx_srm_price_book_period (start_date, end_date)
) ENGINE=InnoDB COMMENT='采购价目表';

-- =============================================================
-- 三、采购申请
-- =============================================================

DROP TABLE IF EXISTS srm_purchase_request;
CREATE TABLE srm_purchase_request (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  request_no    VARCHAR(32)  NOT NULL COMMENT '申请单号 PR+日期+4位流水',
  title         VARCHAR(150) NOT NULL COMMENT '申请标题',
  dept_name     VARCHAR(50)  DEFAULT NULL COMMENT '申请部门',
  dept_id       BIGINT       DEFAULT NULL COMMENT '申请部门id',
  applicant_id  BIGINT       NOT NULL COMMENT '申请人id',
  applicant_name VARCHAR(50) DEFAULT NULL COMMENT '申请人姓名',
  buyer_id      BIGINT       DEFAULT NULL COMMENT '负责采购员id',
  status        VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT '状态 DRAFT草稿 APPROVING待审批 APPROVED已通过 CONVERTED已转询价 REJECTED已驳回',
  estimated_total DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '预估总额',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  approve_user_id BIGINT     DEFAULT NULL COMMENT '审批人id',
  approve_time  DATETIME     DEFAULT NULL COMMENT '审批时间',
  approve_remark VARCHAR(255) DEFAULT NULL COMMENT '审批意见',
  inquiry_id    BIGINT       DEFAULT NULL COMMENT '转成的询价单id',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_pr_no (request_no, deleted),
  KEY idx_srm_pr_applicant (applicant_id),
  KEY idx_srm_pr_buyer (buyer_id),
  KEY idx_srm_pr_status (status)
) ENGINE=InnoDB COMMENT='采购申请单';

DROP TABLE IF EXISTS srm_purchase_request_item;
CREATE TABLE srm_purchase_request_item (
  id            BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  request_id    BIGINT        NOT NULL COMMENT '申请单id',
  material_id   BIGINT        NOT NULL COMMENT '物料id',
  material_code VARCHAR(50)   DEFAULT NULL COMMENT '物料编码快照',
  material_name VARCHAR(150)  DEFAULT NULL COMMENT '物料名称快照',
  spec          VARCHAR(150)  DEFAULT NULL COMMENT '规格快照',
  unit          VARCHAR(20)   DEFAULT NULL COMMENT '单位快照',
  quantity      DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '数量',
  require_date  DATE          DEFAULT NULL COMMENT '需求日期',
  est_price     DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '预估含税单价',
  line_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '行金额(后端计算)',
  remark        VARCHAR(255)  DEFAULT NULL COMMENT '备注',
  sort          INT           NOT NULL DEFAULT 0 COMMENT '排序',
  create_time   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_pr_item_request (request_id)
) ENGINE=InnoDB COMMENT='采购申请明细';

-- =============================================================
-- 四、询价 / 报价 / 定标
-- =============================================================

DROP TABLE IF EXISTS srm_inquiry;
CREATE TABLE srm_inquiry (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  inquiry_no    VARCHAR(32)  NOT NULL COMMENT '询价单号 RFQ+日期+4位流水',
  title         VARCHAR(150) NOT NULL COMMENT '询价标题',
  source_type   VARCHAR(20)  NOT NULL DEFAULT 'REQUEST' COMMENT '来源 REQUEST来自申请 COMPARE比价采购',
  request_id    BIGINT       DEFAULT NULL COMMENT '来源采购申请id',
  buyer_id      BIGINT       DEFAULT NULL COMMENT '负责采购员id',
  buyer_name    VARCHAR(50)  DEFAULT NULL COMMENT '负责采购员姓名',
  status        VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT '状态 DRAFT草稿 QUOTING报价中 CLOSED已截止 AWARDED已定标 FAILED流标 CANCELLED关闭',
  deadline      DATETIME     DEFAULT NULL COMMENT '报价截止时间',
  invite_reason VARCHAR(500) DEFAULT NULL COMMENT '邀请不足2家时的原因说明',
  award_supplier_id BIGINT   DEFAULT NULL COMMENT '中标供应商id',
  award_supplier_name VARCHAR(150) DEFAULT NULL COMMENT '中标供应商名称快照',
  award_amount  DECIMAL(18,2) DEFAULT NULL COMMENT '中标金额',
  award_quote_id BIGINT     DEFAULT NULL COMMENT '中标报价id',
  fail_reason   VARCHAR(500) DEFAULT NULL COMMENT '流标原因',
  close_reason  VARCHAR(500) DEFAULT NULL COMMENT '关闭原因',
  contract_id   BIGINT       DEFAULT NULL COMMENT '生成的合同id',
  order_id      BIGINT       DEFAULT NULL COMMENT '生成的订单id',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_inquiry_no (inquiry_no, deleted),
  KEY idx_srm_inquiry_buyer (buyer_id),
  KEY idx_srm_inquiry_status (status),
  KEY idx_srm_inquiry_request (request_id)
) ENGINE=InnoDB COMMENT='询价单';

DROP TABLE IF EXISTS srm_inquiry_item;
CREATE TABLE srm_inquiry_item (
  id            BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  inquiry_id    BIGINT        NOT NULL COMMENT '询价单id',
  material_id   BIGINT        NOT NULL COMMENT '物料id',
  material_code VARCHAR(50)   DEFAULT NULL COMMENT '物料编码快照',
  material_name VARCHAR(150)  DEFAULT NULL COMMENT '物料名称快照',
  spec          VARCHAR(150)  DEFAULT NULL COMMENT '规格快照',
  unit          VARCHAR(20)   DEFAULT NULL COMMENT '单位快照',
  quantity      DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '数量',
  target_price  DECIMAL(18,4) DEFAULT 0 COMMENT '目标价',
  require_date  DATE          DEFAULT NULL COMMENT '需求日期',
  line_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '行金额(后端计算)',
  remark        VARCHAR(255)  DEFAULT NULL COMMENT '备注',
  sort          INT           NOT NULL DEFAULT 0 COMMENT '排序',
  create_time   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_inquiry_item_inquiry (inquiry_id)
) ENGINE=InnoDB COMMENT='询价明细';

DROP TABLE IF EXISTS srm_inquiry_invite;
CREATE TABLE srm_inquiry_invite (
  id            BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  inquiry_id    BIGINT      NOT NULL COMMENT '询价单id',
  supplier_id   BIGINT      NOT NULL COMMENT '受邀供应商id',
  supplier_name VARCHAR(150) DEFAULT NULL COMMENT '供应商名称快照',
  supplier_code VARCHAR(50) DEFAULT NULL COMMENT '供应商编码快照',
  invited       TINYINT     NOT NULL DEFAULT 0 COMMENT '是否已响应报价 1是',
  quote_id      BIGINT      DEFAULT NULL COMMENT '对应报价id',
  create_time   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_inquiry_invite_inquiry (inquiry_id),
  KEY idx_srm_inquiry_invite_supplier (supplier_id)
) ENGINE=InnoDB COMMENT='询价邀请供应商';

DROP TABLE IF EXISTS srm_quote;
CREATE TABLE srm_quote (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  quote_no      VARCHAR(32)  NOT NULL COMMENT '报价单号 Q+日期+4位流水',
  inquiry_id    BIGINT       NOT NULL COMMENT '询价单id',
  inquiry_no    VARCHAR(32)  DEFAULT NULL COMMENT '询价单号快照',
  supplier_id   BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name VARCHAR(150) DEFAULT NULL COMMENT '供应商名称快照',
  source        VARCHAR(20)  NOT NULL DEFAULT 'PHONE' COMMENT '来源 PHONE电话 EMAIL邮件 ONSITE现场',
  total_amount  DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '报价总额(后端计算)',
  delivery_days INT         DEFAULT NULL COMMENT '交期(天)',
  is_winner     TINYINT      NOT NULL DEFAULT 0 COMMENT '是否中标 1是',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_quote_no (quote_no, deleted),
  KEY idx_srm_quote_inquiry (inquiry_id),
  KEY idx_srm_quote_supplier (supplier_id)
) ENGINE=InnoDB COMMENT='供应商报价';

DROP TABLE IF EXISTS srm_quote_item;
CREATE TABLE srm_quote_item (
  id            BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  quote_id      BIGINT        NOT NULL COMMENT '报价id',
  inquiry_item_id BIGINT      DEFAULT NULL COMMENT '询价明细id',
  material_id   BIGINT        NOT NULL COMMENT '物料id',
  material_code VARCHAR(50)   DEFAULT NULL COMMENT '物料编码快照',
  material_name VARCHAR(150)  DEFAULT NULL COMMENT '物料名称快照',
  spec          VARCHAR(150)  DEFAULT NULL COMMENT '规格快照',
  unit          VARCHAR(20)   DEFAULT NULL COMMENT '单位快照',
  quantity      DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '数量快照',
  price         DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '含税单价',
  delivery_date DATE          DEFAULT NULL COMMENT '承诺交货日期',
  delivery_days INT           DEFAULT NULL COMMENT '承诺交期(天)',
  line_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '行金额(后端计算)',
  create_time   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_quote_item_quote (quote_id)
) ENGINE=InnoDB COMMENT='报价明细';

-- =============================================================
-- 五、合同
-- =============================================================

DROP TABLE IF EXISTS srm_contract;
CREATE TABLE srm_contract (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  contract_no   VARCHAR(32)  NOT NULL COMMENT '合同单号 CT+日期+4位流水',
  name          VARCHAR(150) NOT NULL COMMENT '合同名称',
  inquiry_id    BIGINT       DEFAULT NULL COMMENT '来源询价id',
  supplier_id   BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name VARCHAR(150) DEFAULT NULL COMMENT '供应商名称快照',
  amount        DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '合同金额',
  status        VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT '状态 DRAFT草稿 APPROVING审批中 SIGNING待签署 EFFECTIVE已生效 TERMINATED终止 VOIDED作废',
  sign_date     DATE         DEFAULT NULL COMMENT '签署日期',
  start_date    DATE         DEFAULT NULL COMMENT '合同起始日',
  end_date      DATE         DEFAULT NULL COMMENT '合同截止日',
  owner_id      BIGINT       DEFAULT NULL COMMENT '合同负责人id',
  owner_name    VARCHAR(50)  DEFAULT NULL COMMENT '合同负责人姓名',
  approve_user_id BIGINT     DEFAULT NULL COMMENT '审批人id',
  approve_time  DATETIME     DEFAULT NULL COMMENT '审批时间',
  terminate_reason VARCHAR(255) DEFAULT NULL COMMENT '终止原因',
  void_reason   VARCHAR(255) DEFAULT NULL COMMENT '作废原因',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_contract_no (contract_no, deleted),
  KEY idx_srm_contract_supplier (supplier_id),
  KEY idx_srm_contract_status (status)
) ENGINE=InnoDB COMMENT='采购合同';

DROP TABLE IF EXISTS srm_contract_file;
CREATE TABLE srm_contract_file (
  id          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  contract_id BIGINT       NOT NULL COMMENT '合同id',
  name        VARCHAR(100) DEFAULT NULL COMMENT '附件名称',
  file_name   VARCHAR(255) DEFAULT NULL COMMENT '原文件名',
  file_path   VARCHAR(500) NOT NULL COMMENT '文件存储路径',
  file_size   BIGINT       DEFAULT NULL COMMENT '文件大小(字节)',
  create_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_contract_file_contract (contract_id)
) ENGINE=InnoDB COMMENT='合同附件';

-- =============================================================
-- 六、采购订单
-- =============================================================

DROP TABLE IF EXISTS srm_purchase_order;
CREATE TABLE srm_purchase_order (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  order_no      VARCHAR(32)  NOT NULL COMMENT '订单单号 PO+日期+4位流水',
  title         VARCHAR(150) NOT NULL COMMENT '订单标题',
  inquiry_id    BIGINT       DEFAULT NULL COMMENT '来源询价id',
  contract_id   BIGINT       DEFAULT NULL COMMENT '关联合同id',
  contract_no   VARCHAR(32)  DEFAULT NULL COMMENT '关联合同号快照',
  supplier_id   BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name VARCHAR(150) DEFAULT NULL COMMENT '供应商名称快照',
  buyer_id      BIGINT       DEFAULT NULL COMMENT '负责采购员id',
  buyer_name    VARCHAR(50)  DEFAULT NULL COMMENT '负责采购员姓名',
  status        VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' COMMENT '状态 DRAFT草稿 APPROVING待审批 TO_SHIP待发货 PARTIAL部分到货 COMPLETED已完成 CLOSED关闭 CANCELLED取消',
  total_amount  DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '订单总额',
  approve_user_id BIGINT     DEFAULT NULL COMMENT '审批人id',
  approve_time  DATETIME     DEFAULT NULL COMMENT '审批时间',
  approve_remark VARCHAR(255) DEFAULT NULL COMMENT '审批意见',
  close_reason  VARCHAR(255) DEFAULT NULL COMMENT '关闭原因',
  cancel_reason VARCHAR(255) DEFAULT NULL COMMENT '取消原因',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_po_no (order_no, deleted),
  KEY idx_srm_po_supplier (supplier_id),
  KEY idx_srm_po_buyer (buyer_id),
  KEY idx_srm_po_status (status)
) ENGINE=InnoDB COMMENT='采购订单';

DROP TABLE IF EXISTS srm_purchase_order_item;
CREATE TABLE srm_purchase_order_item (
  id            BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  order_id      BIGINT        NOT NULL COMMENT '订单id',
  inquiry_item_id BIGINT      DEFAULT NULL COMMENT '来源询价明细id',
  material_id   BIGINT        NOT NULL COMMENT '物料id',
  material_code VARCHAR(50)   DEFAULT NULL COMMENT '物料编码快照',
  material_name VARCHAR(150)  DEFAULT NULL COMMENT '物料名称快照',
  spec          VARCHAR(150)  DEFAULT NULL COMMENT '规格快照',
  unit          VARCHAR(20)   DEFAULT NULL COMMENT '单位快照',
  quantity      DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '订购数量',
  price         DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '含税单价',
  received_qty  DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '累计收货数量',
  line_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '行金额(后端计算)',
  delivery_date DATE          DEFAULT NULL COMMENT '要求交货日期',
  remark        VARCHAR(255)  DEFAULT NULL COMMENT '备注',
  sort          INT           NOT NULL DEFAULT 0 COMMENT '排序',
  create_time   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_po_item_order (order_id)
) ENGINE=InnoDB COMMENT='采购订单明细';

-- =============================================================
-- 七、收货
-- =============================================================

DROP TABLE IF EXISTS srm_receipt;
CREATE TABLE srm_receipt (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  receipt_no    VARCHAR(32)  NOT NULL COMMENT '收货单号 GR+日期+4位流水',
  order_id      BIGINT       NOT NULL COMMENT '订单id',
  order_no      VARCHAR(32)  DEFAULT NULL COMMENT '订单号快照',
  supplier_id   BIGINT       NOT NULL COMMENT '供应商id',
  supplier_name VARCHAR(150) DEFAULT NULL COMMENT '供应商名称快照',
  receiver_id   BIGINT       NOT NULL COMMENT '收货人id',
  receiver_name VARCHAR(50)  DEFAULT NULL COMMENT '收货人姓名',
  status        VARCHAR(20)  NOT NULL DEFAULT 'RECEIVED' COMMENT '状态 RECEIVED已收货',
  total_amount  DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '收货金额合计',
  remark        VARCHAR(500) DEFAULT NULL COMMENT '备注',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_receipt_no (receipt_no, deleted),
  KEY idx_srm_receipt_order (order_id)
) ENGINE=InnoDB COMMENT='收货单';

DROP TABLE IF EXISTS srm_receipt_item;
CREATE TABLE srm_receipt_item (
  id            BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  receipt_id    BIGINT        NOT NULL COMMENT '收货单id',
  order_item_id BIGINT        NOT NULL COMMENT '订单明细id',
  material_id   BIGINT        NOT NULL COMMENT '物料id',
  material_code VARCHAR(50)   DEFAULT NULL COMMENT '物料编码快照',
  material_name VARCHAR(150)  DEFAULT NULL COMMENT '物料名称快照',
  spec          VARCHAR(150)  DEFAULT NULL COMMENT '规格快照',
  unit          VARCHAR(20)   DEFAULT NULL COMMENT '单位快照',
  quantity      DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '本次收货数量',
  price         DECIMAL(18,4) NOT NULL DEFAULT 0 COMMENT '单价快照',
  line_amount   DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '行金额(后端计算)',
  create_time   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_receipt_item_receipt (receipt_id)
) ENGINE=InnoDB COMMENT='收货明细';

-- =============================================================
-- 八、AI 会话(替代 LangGraph checkpointer)
-- =============================================================

DROP TABLE IF EXISTS ai_session;
CREATE TABLE ai_session (
  id          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  user_id     BIGINT      NOT NULL COMMENT '用户id',
  title       VARCHAR(150) NOT NULL DEFAULT '新会话' COMMENT '会话标题',
  model       VARCHAR(50) DEFAULT NULL COMMENT '使用的模型',
  status      TINYINT     NOT NULL DEFAULT 1 COMMENT '状态 1正常 0归档',
  create_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_ai_session_user (user_id)
) ENGINE=InnoDB COMMENT='AI 会话';

DROP TABLE IF EXISTS ai_message;
CREATE TABLE ai_message (
  id          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  session_id  BIGINT      NOT NULL COMMENT '会话id',
  role        VARCHAR(20) NOT NULL COMMENT '角色 user/assistant/system',
  content     MEDIUMTEXT  NOT NULL COMMENT '消息内容',
  trace       JSON        DEFAULT NULL COMMENT '执行轨迹(route/confirm/tool 调用记录)',
  create_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_ai_message_session (session_id)
) ENGINE=InnoDB COMMENT='AI 消息';

DROP TABLE IF EXISTS ai_pending_action;
CREATE TABLE ai_pending_action (
  id           BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  session_id   BIGINT      NOT NULL COMMENT '会话id',
  message_id   BIGINT      DEFAULT NULL COMMENT '产生该卡片的助手消息id',
  user_id      BIGINT      NOT NULL COMMENT '用户id',
  action_code  VARCHAR(40) NOT NULL COMMENT '动作编号 SUBMIT_REQUEST/REQUEST_TO_INQUIRY/PUBLISH_INQUIRY/AWARD_INQUIRY/INQUIRY_TO_ORDER/SUBMIT_ORDER',
  action_name  VARCHAR(50) NOT NULL COMMENT '动作名称',
  title        VARCHAR(150) NOT NULL COMMENT '卡片标题',
  summary      VARCHAR(500) NOT NULL COMMENT '一句话影响说明',
  params       JSON        NOT NULL COMMENT '执行参数',
  status       TINYINT     NOT NULL DEFAULT 0 COMMENT '状态 0待确认 1已执行 2已取消 3执行失败',
  result       VARCHAR(1000) DEFAULT NULL COMMENT '执行结果说明',
  error_msg    VARCHAR(1000) DEFAULT NULL COMMENT '失败原因',
  exec_time    DATETIME    DEFAULT NULL COMMENT '执行时间',
  create_time  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted   DATETIME    DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_ai_pending_action_session (session_id),
  KEY idx_ai_pending_action_user (user_id),
  KEY idx_ai_pending_action_status (status)
) ENGINE=InnoDB COMMENT='AI 待确认动作卡片';

-- =============================================================
-- 九、平台运维与扩展表（P0 审计/登录安全/待办通知/绩效）
-- =============================================================

DROP TABLE IF EXISTS sys_oper_log;
CREATE TABLE sys_oper_log (
  id          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  user_id     BIGINT       DEFAULT NULL COMMENT '操作人id',
  username    VARCHAR(50)  DEFAULT NULL COMMENT '操作人账号',
  nickname    VARCHAR(50)  DEFAULT NULL COMMENT '操作人姓名',
  module      VARCHAR(50)  DEFAULT NULL COMMENT '业务模块',
  action      VARCHAR(100) DEFAULT NULL COMMENT '动作描述',
  method      VARCHAR(10)  DEFAULT NULL COMMENT 'HTTP 方法',
  url         VARCHAR(255) DEFAULT NULL COMMENT '请求路径',
  ip          VARCHAR(50)  DEFAULT NULL COMMENT '来源 IP',
  params      TEXT         DEFAULT NULL COMMENT '请求参数（已脱敏）',
  result      VARCHAR(20)  NOT NULL DEFAULT 'SUCCESS' COMMENT 'SUCCESS / FAIL',
  error_msg   VARCHAR(1000) DEFAULT NULL COMMENT '失败原因',
  cost_ms     INT          NOT NULL DEFAULT 0 COMMENT '耗时毫秒',
  create_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
  PRIMARY KEY (id),
  KEY idx_sys_oper_log_user (user_id),
  KEY idx_sys_oper_log_module (module),
  KEY idx_sys_oper_log_result (result),
  KEY idx_sys_oper_log_time (create_time)
) ENGINE=InnoDB COMMENT='操作审计日志';

DROP TABLE IF EXISTS sys_login_log;
CREATE TABLE sys_login_log (
  id         BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  user_id    BIGINT       DEFAULT NULL COMMENT '用户id（账号不存在时为空）',
  username   VARCHAR(50)  DEFAULT NULL COMMENT '登录账号',
  ip         VARCHAR(50)  DEFAULT NULL COMMENT '来源 IP',
  user_agent VARCHAR(500) DEFAULT NULL COMMENT '浏览器 UA',
  status     TINYINT      NOT NULL DEFAULT 1 COMMENT '1成功 0失败',
  message    VARCHAR(255) DEFAULT NULL COMMENT '结果说明',
  login_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '登录时间',
  PRIMARY KEY (id),
  KEY idx_sys_login_log_user (user_id),
  KEY idx_sys_login_log_username (username),
  KEY idx_sys_login_log_time (login_time)
) ENGINE=InnoDB COMMENT='登录日志';

DROP TABLE IF EXISTS srm_notification;
CREATE TABLE srm_notification (
  id          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  user_id     BIGINT       NOT NULL COMMENT '接收人id',
  title       VARCHAR(150) NOT NULL COMMENT '通知标题',
  content     VARCHAR(1000) DEFAULT NULL COMMENT '通知内容',
  type        VARCHAR(30)  NOT NULL DEFAULT 'SYSTEM' COMMENT 'APPROVE审批提醒/QUOTE_DEADLINE报价截止预警/TODO待办/SYSTEM系统通知/RECEIPT到货通知/EVALUATION绩效到期',
  biz_type    VARCHAR(30)  DEFAULT NULL COMMENT 'REQUEST/INQUIRY/ORDER/CONTRACT/RECEIPT/SUPPLIER',
  biz_id      BIGINT       DEFAULT NULL COMMENT '关联业务id',
  biz_no      VARCHAR(32)  DEFAULT NULL COMMENT '关联单号',
  read_status TINYINT      NOT NULL DEFAULT 0 COMMENT '0未读 1已读',
  read_time   DATETIME     DEFAULT NULL COMMENT '阅读时间',
  create_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted     DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_notification_user (user_id, read_status)
) ENGINE=InnoDB COMMENT='站内通知';

DROP TABLE IF EXISTS srm_supplier_evaluation;
CREATE TABLE srm_supplier_evaluation (
  id                BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  supplier_id       BIGINT       NOT NULL COMMENT '供应商id',
  evaluation_period VARCHAR(20)  NOT NULL COMMENT '评估周期，如 2026Q1',
  quality_score     DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '质量得分',
  delivery_score    DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '交付得分',
  price_score       DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '价格得分',
  service_score     DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '服务得分',
  total_score       DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '综合得分',
  grade             VARCHAR(20)  DEFAULT NULL COMMENT 'A/B/C/D 等级',
  evaluator_id      BIGINT       DEFAULT NULL COMMENT '评估人id',
  evaluator_name    VARCHAR(50)  DEFAULT NULL COMMENT '评估人',
  remark            VARCHAR(500) DEFAULT NULL COMMENT '评估说明',
  create_time       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  deleted           DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_srm_supplier_evaluation_supplier (supplier_id),
  KEY idx_srm_supplier_evaluation_period (evaluation_period)
) ENGINE=InnoDB COMMENT='供应商绩效评估';

DROP TABLE IF EXISTS sys_config;
CREATE TABLE sys_config (
  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  config_key    VARCHAR(100) NOT NULL COMMENT '参数键',
  config_value  VARCHAR(500) DEFAULT NULL COMMENT '参数值',
  config_name   VARCHAR(100) DEFAULT NULL COMMENT '参数名称',
  config_group  VARCHAR(50)  DEFAULT NULL COMMENT '参数分组',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_sys_config_key (config_key)
) ENGINE=InnoDB COMMENT='系统参数';

DROP TABLE IF EXISTS srm_supplier_account;
CREATE TABLE srm_supplier_account (  id            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  supplier_id   BIGINT       NOT NULL COMMENT '供应商id',
  username      VARCHAR(50)  NOT NULL COMMENT '登录账号',
  password      VARCHAR(100) NOT NULL COMMENT 'BCrypt 密码散列',
  contact_name  VARCHAR(50)  DEFAULT NULL COMMENT '联系人',
  phone         VARCHAR(20)  DEFAULT NULL COMMENT '联系电话',
  email         VARCHAR(100) DEFAULT NULL COMMENT '邮箱',
  status        TINYINT      NOT NULL DEFAULT 1 COMMENT '1启用 0停用',
  last_login_at DATETIME     DEFAULT NULL COMMENT '最后登录时间',
  create_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted       DATETIME     DEFAULT NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_supplier_account_username (username, deleted),
  KEY idx_srm_supplier_account_supplier (supplier_id)
) ENGINE=InnoDB COMMENT='供应商门户账号';

-- 单号序列表：保证并发下单时流水号不重复
DROP TABLE IF EXISTS srm_no_sequence;
CREATE TABLE srm_no_sequence (
  id          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键',
  seq_key     VARCHAR(40) NOT NULL COMMENT '序号键 = 前缀+日期，如 PR20261210',
  prefix      VARCHAR(10) NOT NULL COMMENT '单号前缀',
  biz_date    VARCHAR(8)  NOT NULL COMMENT '业务日期 yyyyMMdd',
  current_seq INT         NOT NULL DEFAULT 0 COMMENT '当前流水号',
  create_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_srm_no_sequence_key (seq_key)
) ENGINE=InnoDB COMMENT='单号流水序列表';

SET FOREIGN_KEY_CHECKS = 1;

-- =============================================================
-- 十、演示数据
-- =============================================================

-- 密码均为 bcrypt("123456")，前端登录页会提示
INSERT INTO sys_dept (id, parent_id, name, code, sort) VALUES
(1, 0, '采购部', 'PUR', 1),
(2, 0, '生产部', 'PRD', 2),
(3, 0, '技术部', 'TEC', 3),
(4, 0, '财务部', 'FIN', 4);

-- bcrypt hash of 123456
INSERT INTO sys_user (id, username, password, nickname, phone, email, dept_id, status, is_admin, remark) VALUES
(1, 'admin',   '$2a$10$kpiLvM2X56wIhwoNN54KFu6rPATuRO2GZ4siOakPXjar2Gf5/cW.W', '系统管理员', '13800000001', 'admin@srm.com',   1, 1, 1, '超级管理员'),
(2, 'buyer01', '$2a$10$kpiLvM2X56wIhwoNN54KFu6rPATuRO2GZ4siOakPXjar2Gf5/cW.W', '张采购',   '13800000002', 'buyer01@srm.com', 1, 1, 0, '采购员'),
(3, 'buyer02', '$2a$10$kpiLvM2X56wIhwoNN54KFu6rPATuRO2GZ4siOakPXjar2Gf5/cW.W', '李采购',   '13800000003', 'buyer02@srm.com', 1, 1, 0, '采购员'),
(4, 'user01',  '$2a$10$kpiLvM2X56wIhwoNN54KFu6rPATuRO2GZ4siOakPXjar2Gf5/cW.W', '王生产',   '13800000004', 'user01@srm.com',  2, 1, 0, '普通用户');

INSERT INTO sys_role (id, name, code, sort, remark) VALUES
(1, '超级管理员', 'admin', 1, '拥有全部权限'),
(2, '采购员',     'buyer', 2, '负责供应商/寻源/履约作业'),
(3, '普通用户',   'user',  3, '仅提交采购申请与查看');

INSERT INTO sys_menu (id, parent_id, name, path, component, icon, sort, type, permission) VALUES
(1,  0, '采购多Agent', '/ai',        'Layout',                 'mdi:creation',  1, 1, 'ai:chat'),
(2,  0, '供应商管理', '/supplier',  'Layout',                 'mdi:truck',      2, 1, 'srm:supplier:list'),
(3,  0, '物料管理',   '/material',  'Layout',                 'mdi:package',    3, 1, 'srm:material:list'),
(4,  0, '采购寻源',   '/sourcing',  'Layout',                 'mdi:cart',       4, 1, NULL),
(5,  0, '合同管理',   '/contract',  'Layout',                 'mdi:file-document', 5, 1, 'srm:contract:list'),
(6,  0, '订单管理',   '/order',     'Layout',                 'mdi:clipboard',  6, 1, 'srm:order:list'),
(7,  0, '收货管理',   '/receipt',   'Layout',                 'mdi:truck-delivery', 7, 1, 'srm:receipt:list'),
(8,  0, '系统管理',   '/system',    'Layout',                 'mdi:cog',        8, 1, NULL),
-- 二级菜单
(9,  4, '采购申请', '/sourcing/request', 'sourcing/Request', 'mdi:file-document-outline', 1, 2, 'srm:request:list'),
(10, 4, '询价管理', '/sourcing/inquiry', 'sourcing/Inquiry', 'mdi:cart-outline',            2, 2, 'srm:inquiry:list'),
(11, 2, '供应商档案', '/supplier/list', 'supplier/List', 'mdi:domain',   1, 2, 'srm:supplier:list'),
(12, 3, '物料档案',   '/material/list', 'material/List', 'mdi:package-variant', 1, 2, 'srm:material:list'),
(13, 3, '价目表',     '/material/price', 'material/Price', 'mdi:table',   2, 2, 'srm:price:list'),
(14, 5, '合同台账',   '/contract/list',  'contract/List',  'mdi:file-certificate', 1, 2, 'srm:contract:list'),
(15, 6, '订单台账',   '/order/list',     'order/List',     'mdi:clipboard-text', 1, 2, 'srm:order:list'),
(16, 7, '收货台账',   '/receipt/list',   'receipt/List',   'mdi:package-down', 1, 2, 'srm:receipt:list'),
(17, 8, '用户管理',   '/system/user',    'system/User',    'mdi:account',   1, 2, 'system:user:list'),
(18, 8, '角色管理',   '/system/role',    'system/Role',    'mdi:shield',    2, 2, 'system:role:list'),
(19, 8, '菜单管理',   '/system/menu',    'system/Menu',    'mdi:menu',      3, 2, 'system:menu:list'),
(20, 8, '部门管理',   '/system/dept',    'system/Dept',    'mdi:domain',    4, 2, 'system:dept:list'),
(21, 8, '文件管理',   '/system/file',    'system/File',    'mdi:folder',    5, 2, 'system:file:list'),
(22, 1, 'AI 对话',    '/ai/chat',        'ai/Chat',        'mdi:robot',     1, 2, 'ai:chat'),
-- P0/P1 新增：工作台 / 前台 / 待办 / 通知 / 看板 / 绩效 / 审计
(23, 0, '工作台',     '/dashboard',      'Dashboard',      'mdi:view-dashboard', 9, 1, 'dashboard:view'),
(24, 23,'采购看板',   '/dashboard/board','dashboard/Board','mdi:chart-bar',   1, 2, 'dashboard:view'),
(25, 0, '用户前台',   '/portal',         'portal/Home',    'mdi:home-account', 10, 1, 'portal:view'),
(26, 23,'我的待办',   '/portal/todo',    'portal/Todo',    'mdi:clipboard-check', 2, 2, 'portal:todo'),
(27, 23,'通知中心',   '/portal/notice',  'portal/Notice',  'mdi:bell',       3, 2, 'portal:notice'),
(28, 23,'个人中心',   '/portal/profile', 'portal/Profile', 'mdi:account-circle', 4, 2, 'portal:profile'),
(29, 2, '供应商绩效', '/supplier/evaluation', 'supplier/Evaluation', 'mdi:chart-box', 2, 2, 'srm:evaluation:list'),
(30, 8, '操作审计',   '/system/oper-log','system/OperLog', 'mdi:shield-check', 6, 2, 'system:operlog:list'),
(31, 8, '登录日志',   '/system/login-log','system/LoginLog','mdi:login-variant', 7, 2, 'system:loginlog:list'),
(32, 4, '询价邀请记录','/sourcing/inquiry-invite','sourcing/Invite','mdi:email-fast', 3, 2, 'srm:inquiry:list');

INSERT INTO sys_user_role (user_id, role_id) VALUES
(1,1),(2,2),(3,2),(4,3);

-- 超级管理员拥有全部菜单
INSERT INTO sys_role_menu (role_id, menu_id) SELECT 1, id FROM sys_menu;
-- 采购员：全部业务 + 工作台 + 绩效 + 审计
INSERT INTO sys_role_menu (role_id, menu_id) VALUES
(2,1),(2,22),(2,2),(2,11),(2,3),(2,12),(2,13),(2,4),(2,9),(2,10),(2,32),(2,5),(2,14),(2,6),(2,15),(2,7),(2,16),
(2,23),(2,24),(2,25),(2,26),(2,27),(2,28),(2,29);
-- 普通用户：AI 对话 + 采购申请 + 用户前台 + 待办 + 通知 + 个人中心 + 看板
INSERT INTO sys_role_menu (role_id, menu_id) VALUES
(3,1),(3,22),(3,4),(3,9),(3,23),(3,24),(3,25),(3,26),(3,27),(3,28);

-- 供应商
INSERT INTO srm_supplier (id, code, name, short_name, level, status, contact, phone, email, address, tax_no, bank_name, bank_account, tags, buyer_id, qualify_date, expire_date, remark) VALUES
(1,'SUP0001','宁波精工机械制造有限公司','宁波精工','STRATEGIC','QUALIFIED','王建国','0574-88880001','sales@nbjg.com','浙江省宁波市北仑区临港工业区兴业路8号','91330206MA2AB1234X','中国银行宁波北仑支行','6217001234567890123','精密加工,战略合作',2,'2024-01-15','2027-01-14','长期战略合作供应商'),
(2,'SUP0002','苏州华瑞电子科技有限公司','苏州华瑞','STRATEGIC','QUALIFIED','李敏','0512-88880002','info@huarui-elec.com','江苏省苏州市工业园区星湖街328号','91320594MA1BC5678Y','招商银行苏州分行','6217002234567890124','电子元件,战略合作',2,'2023-06-01','2026-12-31','芯片与被动元件主供'),
(3,'SUP0003','深圳联创五金制品有限公司','深圳联创','CORE','QUALIFIED','陈志强','0755-88880003','sales@lchardware.com','广东省深圳市宝安区西乡镇固戍一路5号','91440306MA5DE9012Z','中国银行深圳宝安支行','6217003234567890125','五金件',3,'2024-03-20','2027-03-19',''),
(4,'SUP0004','上海鼎盛包装材料有限公司','上海鼎盛','CORE','QUALIFIED','周颖','021-88880004','ding@ds-pack.com','上海市嘉定区马陆镇丰功路188号','91310114MA1FG3456A','交通银行上海嘉定支行','6217004234567890126','包装材料',3,'2024-05-10','2027-05-09',''),
(5,'SUP0005','青岛海联化工材料有限公司','青岛海联','GENERAL','SUSPENDED','刘洋','0532-88880005','hl@qdhl.com','山东省青岛市李沧区重庆中路99号','91370213MA3KL7890B','工商银行青岛李沧支行','6217005234567890127','化工原料',2,'2023-09-01','2026-08-31','环保检查未通过，暂停合作'),
(6,'SUP0006','广州恒通橡塑制品有限公司','广州恒通','GENERAL','QUALIFIED','吴静','020-88880006','ht@gzht.com','广东省广州市白云区石井街石槎路200号','91440101MA9MN2345C','建设银行广州白云支行','6217006234567890128','橡塑件',3,'2024-08-01','2027-07-31',''),
(7,'SUP0007','天津华信仪表有限公司','天津华信','ALTERNATE','QUALIFIED','郑浩','022-88880007','hx@tjhx.com','天津市北辰区双街镇汉沟路6号','91120116MA0PQ6789D','中国银行天津北辰支行','6217007234567890129','仪器仪表',2,'2025-02-18','2028-02-17','备用供应商'),
(8,'SUP0008','杭州锐驰轴承有限公司','杭州锐驰','GENERAL','ELIMINATED','孙丽','0571-88880008','rc@hzrc.com','浙江省杭州市萧山区宁围街道市心北路99号','91330109MA2RS9012E','招商银行杭州萧山支行','6217008234567890130','轴承',3,'2022-11-11','2025-11-10','交期屡次延误，考核不合格已淘汰');

-- 物料分类
INSERT INTO srm_material_category (id, parent_id, name, code, sort) VALUES
(1,0,'原材料','RAW',1),
(2,0,'电子元器件','ELEC',2),
(3,0,'五金件','HW',3),
(4,0,'包装材料','PACK',4),
(5,1,'钢材','RAW01',1),
(6,1,'塑料粒','RAW02',2),
(7,2,'集成电路','ELEC01',1),
(8,2,'连接器','ELEC02',2),
(9,3,'轴承','HW01',1),
(10,4,'纸箱','PACK01',1);

-- 物料
INSERT INTO srm_material (id, code, name, category_id, spec, unit, material_type, is_key, tax_rate, inspect_required, safety_stock) VALUES
(1,'MAT2026112','打灯机芯',5,'281*279mm 组装','套','FINISHED',1,13.00,1,100),
(2,'MAT2026115','铝挤型材 100*100*2000mm','XXX 100*80mm 三系','根','RAW',0,13.00,0,500),
(3,'MAT2026118','驱动电源 24V 5A','240*65*30mm 三系','个','FINISHED',1,13.00,1,200),
(4,'MAT2026119','导光板 281*279mm','281*279mm 三系','片','RAW',1,13.00,0,300),
(5,'MAT2026125','硅胶密封条 241*278mm','241*278mm 三系','条','RAW',0,13.00,0,1000),
(6,'MAT2026128','MCU 控制芯片 STM32F103','LQFP48 三系','片','FINISHED',1,13.00,1,500),
(7,'MAT2026129','LED 灯珠 2835','2835 暖白 三系','颗','RAW',0,13.00,0,5000),
(8,'MAT2026130','铝基板 281*279mm','281*279mm 三系','片','RAW',0,13.00,0,400),
(9,'MAT2026131','不锈钢面板 241*278mm','241*278mm 三系','片','RAW',0,13.00,0,300),
(10,'MAT2026120','瓦楞纸箱 60*40*50cm','60*40*50cm 五层','个','PACKAGING',0,13.00,0,500),
(11,'MAT2026121','EPE 珍珠棉内衬','定制 三系','套','PACKAGING',0,13.00,0,800),
(12,'MAT2026122','深沟球轴承 6204-2RS','6204-2RS','个','FINISHED',1,13.00,1,1000);

-- 价目表
INSERT INTO srm_price_book (id, material_id, supplier_id, price, tax_rate, start_date, end_date, status, remark) VALUES
(1,1,1,18.00,13.00,'2026-01-01','2026-12-31',1,'年度框架协议价'),
(2,4,1,6.50,13.00,'2026-01-01','2026-12-31',1,''),
(3,3,1,45.00,13.00,'2026-01-01','2026-12-31',1,''),
(4,6,2,22.50,13.00,'2026-03-01','2027-02-28',1,''),
(5,7,2,1.80,13.00,'2026-03-01','2027-02-28',1,''),
(6,9,3,12.80,13.00,'2026-02-01','2027-01-31',1,''),
(7,12,7,8.60,13.00,'2026-06-01','2027-05-31',1,'备选供应商价'),
(8,10,4,6.20,13.00,'2026-01-01','2026-12-31',1,''),
(9,2,1,28.00,13.00,'2025-01-01','2025-12-31',1,'已过期协议价'),
(10,11,4,3.20,13.00,'2026-12-01','2027-11-30',1,'尚未生效');

-- 采购申请
INSERT INTO srm_purchase_request (id, request_no, title, dept_name, dept_id, applicant_id, applicant_name, buyer_id, status, estimated_total, remark, approve_user_id, approve_time, create_time) VALUES
(1,'PR2026120200001','生产用物料采购','生产部',2,1,'系统管理员',2,'APPROVED',602500.00,'生产用度',1,'2026-12-02 14:51:16','2026-12-02 13:22:14'),
(2,'PR2026120200002','生产用物料采购','生产部',2,1,'系统管理员',2,'DRAFT',602500.00,'生产用度',NULL,NULL,'2026-12-02 14:52:16'),
(3,'PR2026120100001','办公耗材采购','行政部',1,1,'系统管理员',2,'CONVERTED',190000.00,'办公用度',1,'2026-12-01 10:20:00','2026-12-01 09:10:00'),
(4,'PR2026113000001','设备备件采购','技术部',3,1,'系统管理员',3,'APPROVED',120000.00,'设备维护',1,'2026-11-30 17:00:00','2026-11-30 16:10:00');

INSERT INTO srm_purchase_request_item (id, request_id, material_id, material_code, material_name, spec, unit, quantity, require_date, est_price, line_amount, remark, sort) VALUES
(1,1,1,'MAT2026112','打灯机芯','281*279mm 组装','套',5000,'2026-12-31',20.00,100000.00,'',1),
(2,1,1,'MAT2026112','打灯机芯','281*279mm 组装','套',5000,'2026-12-31',18.00,90000.00,'',2),
(3,2,3,'MAT2026118','驱动电源 24V 5A','240*65*30mm 三系','个',3000,'2027-01-01',35.00,105000.00,'',1),
(4,2,6,'MAT2026128','MCU 控制芯片 STM32F103','LQFP48 三系','片',2000,'2027-01-01',25.00,50000.00,'',2),
(5,3,10,'MAT2026120','瓦楞纸箱 60*40*50cm','60*40*50cm 五层','个',10000,'2027-01-01',6.00,60000.00,'',1),
(6,3,11,'MAT2026121','EPE 珍珠棉内衬','定制 三系','套',10000,'2027-01-01',0.50,5000.00,'',2),
(7,4,12,'MAT2026122','深沟球轴承 6204-2RS','6204-2RS','个',5000,'2027-01-15',8.00,40000.00,'',1),
(8,4,9,'MAT2026130','不锈钢面板 241*278mm','241*278mm 三系','片',2000,'2027-01-15',12.00,24000.00,'',2);

-- 询价
INSERT INTO srm_inquiry (id, inquiry_no, title, source_type, request_id, buyer_id, buyer_name, status, deadline, invite_reason, award_supplier_id, award_supplier_name, award_amount, award_quote_id, create_time) VALUES
(1,'RFQ2026120100001','工具量具询价报价','REQUEST',3,2,'张采购','QUOTING','2026-12-04 15:51:35',NULL,NULL,NULL,NULL,NULL,'2026-12-01 15:51:35'),
(2,'RFQ2026120100002','生产物料采购询价','REQUEST',1,2,'张采购','AWARDED','2026-12-10 18:00:00',NULL,1,'宁波精工机械制造有限公司',190000.00,1,'2026-12-01 17:00:51'),
(3,'RFQ2026120100003','PR2026113000001询价','REQUEST',4,3,'李采购','CLOSED','2026-12-01 18:00:00',NULL,NULL,NULL,NULL,NULL,'2026-11-30 16:54:40');

INSERT INTO srm_inquiry_item (id, inquiry_id, material_id, material_code, material_name, spec, unit, quantity, target_price, require_date, line_amount, sort) VALUES
(1,1,12,'MAT2026122','深沟球轴承 6204-2RS','6204-2RS','个',5000,8.00,'2027-01-15',40000.00,1),
(2,1,9,'MAT2026130','不锈钢面板 241*278mm','241*278mm 三系','片',2000,12.00,'2027-01-15',24000.00,2),
(3,2,1,'MAT2026112','打灯机芯','281*279mm 组装','套',5000,20.00,'2026-12-31',100000.00,1),
(4,2,3,'MAT2026118','驱动电源 24V 5A','240*65*30mm 三系','个',3000,35.00,'2027-01-01',105000.00,2),
(5,3,12,'MAT2026122','深沟球轴承 6204-2RS','6204-2RS','个',5000,8.00,'2027-01-15',40000.00,1),
(6,3,9,'MAT2026130','不锈钢面板 241*278mm','241*278mm 三系','片',2000,12.00,'2027-01-15',24000.00,2);

INSERT INTO srm_inquiry_invite (id, inquiry_id, supplier_id, supplier_name, supplier_code, invited) VALUES
(1,1,7,'天津华信仪表有限公司','SUP0007',0),
(2,1,3,'深圳联创五金制品有限公司','SUP0003',0),
(3,2,1,'宁波精工机械制造有限公司','SUP0001',1),
(4,2,3,'深圳联创五金制品有限公司','SUP0003',1),
(5,2,6,'广州恒通橡塑制品有限公司','SUP0006',0),
(6,3,3,'深圳联创五金制品有限公司','SUP0003',1),
(7,3,7,'天津华信仪表有限公司','SUP0007',0);

-- 报价
INSERT INTO srm_quote (id, quote_no, inquiry_id, inquiry_no, supplier_id, supplier_name, source, total_amount, delivery_days, is_winner) VALUES
(1,'Q2026120100001',2,'RFQ2026120100002',1,'宁波精工机械制造有限公司','PHONE',190000.00,15,1),
(2,'Q2026120100002',2,'RFQ2026120100002',3,'深圳联创五金制品有限公司','EMAIL',198500.00,20,0),
(3,'Q2026120100003',1,'RFQ2026120100001',7,'天津华信仪表有限公司','ONSITE',72500.00,10,0);

INSERT INTO srm_quote_item (id, quote_id, inquiry_item_id, material_id, material_code, material_name, spec, unit, quantity, price, delivery_days, line_amount) VALUES
(1,1,3,1,'MAT2026112','打灯机芯','281*279mm 组装','套',5000,20.00,15,100000.00),
(2,1,4,3,'MAT2026118','驱动电源 24V 5A','240*65*30mm 三系','个',3000,30.00,15,90000.00),
(3,2,3,1,'MAT2026112','打灯机芯','281*279mm 组装','套',5000,22.00,20,110000.00),
(4,2,4,3,'MAT2026118','驱动电源 24V 5A','240*65*30mm 三系','个',3000,29.50,20,88500.00),
(5,3,1,12,'MAT2026122','深沟球轴承 6204-2RS','6204-2RS','个',5000,9.00,10,45000.00),
(6,3,2,9,'MAT2026130','不锈钢面板 241*278mm','241*278mm 三系','片',2000,13.75,10,27500.00);

-- 合同
INSERT INTO srm_contract (id, contract_no, name, inquiry_id, supplier_id, supplier_name, amount, status, sign_date, start_date, end_date, owner_id, owner_name, approve_user_id, approve_time, create_time) VALUES
(1,'CT2026120200001','生产物料采购合同',2,1,'宁波精工机械制造有限公司',190000.00,'EFFECTIVE','2026-12-02','2026-12-02','2027-12-01',2,'张采购',1,'2026-12-02 15:00:00','2026-12-02 14:40:00'),
(2,'CT2026120300001','办公用品年度合同',NULL,4,'上海鼎盛包装材料有限公司',86000.00,'DRAFT',NULL,NULL,NULL,2,'张采购',NULL,NULL,'2026-12-03 09:20:00');

-- 订单
INSERT INTO srm_purchase_order (id, order_no, title, inquiry_id, contract_id, contract_no, supplier_id, supplier_name, buyer_id, buyer_name, status, total_amount, approve_user_id, approve_time, create_time) VALUES
(1,'PO2026120200001','打灯机芯与驱动电源采购',2,1,'CT2026120200001',1,'宁波精工机械制造有限公司',2,'张采购','TO_SHIP',190000.00,1,'2026-12-02 16:00:00','2026-12-02 15:30:00'),
(2,'PO2026120100001','轴承与面板采购',3,NULL,NULL,3,'深圳联创五金制品有限公司',3,'李采购','COMPLETED',64000.00,1,'2026-12-01 17:30:00','2026-12-01 16:00:00'),
(3,'PO2026120300001','纸箱与内衬采购',NULL,NULL,NULL,4,'上海鼎盛包装材料有限公司',2,'张采购','DRAFT',65000.00,NULL,NULL,'2026-12-03 10:00:00');

INSERT INTO srm_purchase_order_item (id, order_id, inquiry_item_id, material_id, material_code, material_name, spec, unit, quantity, price, received_qty, line_amount, delivery_date, sort) VALUES
(1,1,3,1,'MAT2026112','打灯机芯','281*279mm 组装','套',5000,20.00,0,100000.00,'2026-12-31',1),
(2,1,4,3,'MAT2026118','驱动电源 24V 5A','240*65*30mm 三系','个',3000,30.00,0,90000.00,'2027-01-01',2),
(3,2,5,12,'MAT2026122','深沟球轴承 6204-2RS','6204-2RS','个',5000,9.00,5000,45000.00,'2027-01-15',1),
(4,2,6,9,'MAT2026130','不锈钢面板 241*278mm','241*278mm 三系','片',2000,13.75,2000,27500.00,'2027-01-15',2),
(5,3,NULL,10,'MAT2026120','瓦楞纸箱 60*40*50cm','60*40*50cm 五层','个',10000,6.00,0,60000.00,'2027-01-01',1),
(6,3,NULL,11,'MAT2026121','EPE 珍珠棉内衬','定制 三系','套',10000,0.50,0,5000.00,'2027-01-01',2);

-- 收货
INSERT INTO srm_receipt (id, receipt_no, order_id, order_no, supplier_id, supplier_name, receiver_id, receiver_name, status, total_amount, remark, create_time) VALUES
(1,'GR2026120300001',2,'PO2026120100001',3,'深圳联创五金制品有限公司',1,'系统管理员','RECEIVED',72500.00,'全部到货','2026-12-03 10:30:00');

INSERT INTO srm_receipt_item (id, receipt_id, order_item_id, material_id, material_code, material_name, spec, unit, quantity, price, line_amount) VALUES
(1,1,3,12,'MAT2026122','深沟球轴承 6204-2RS','6204-2RS','个',5000,9.00,45000.00),
(2,1,4,9,'MAT2026130','不锈钢面板 241*278mm','241*278mm 三系','片',2000,13.75,27500.00);

-- AI 会话演示数据
INSERT INTO ai_session (id, user_id, title, model, status) VALUES
(1,1,'询价定标与转订单','deepseek-chat',1);

INSERT INTO ai_message (id, session_id, role, content, create_time) VALUES
(1,1,'user','已截止的询价里，帮我找综合得分最高的那家定标，然后转成订单草稿。','2026-12-09 10:00:00'),
(2,1,'assistant','已把询价单 RFQ2026120100002 定标给 宁波精工机械制造有限公司，中标金额 190000.00 元。','2026-12-09 10:00:15');

INSERT INTO ai_pending_action (id, session_id, message_id, user_id, action_code, action_name, title, summary, params, status, result, exec_time, create_time) VALUES
(1,1,2,1,'AWARD_INQUIRY','询价定标','定标 RFQ2026120100002','将询价单 RFQ2026120100002 定标给「宁波精工机械制造有限公司」，中标金额 190000.00 元','{"inquiryId":2,"supplierId":1,"amount":190000.00,"quoteId":1}',1,'定标成功，询价单 RFQ2026120100002 状态更新为「已定标」','2026-12-09 10:00:20','2026-12-09 10:00:18');

-- 业务扩展模块（供应商准入/IQC/ASN/仓库盘点/框架协议/请购合并/合同签章/
-- 风险合规/发票OCR/供应商协同）共 20 张表与新菜单，见：
--   migrations/V3__business_modules.sql
-- 本机建库时请紧接着执行：
--   mysql -u root -p srm < srm/migrations/V3__business_modules.sql
-- Docker 部署由 init/03-business.sql 自动执行，无需手动处理。

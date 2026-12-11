/**
 * 全局常量：单号前缀、状态机、字典项
 */

/** 单号前缀 */
export const NO_PREFIX = {
  REQUEST: 'PR',
  INQUIRY: 'RFQ',
  QUOTE: 'Q',
  CONTRACT: 'CT',
  ORDER: 'PO',
  RECEIPT: 'GR',
  RETURN: 'RT',
  QUALITY: 'QI',
  INVOICE: 'IV',
  PAYMENT: 'PM',
  RECON: 'RC',
  PLAN: 'PL',
  BUDGET: 'BG',
  AUCTION: 'AU',
  CONTRACT_CHANGE: 'CC',
  ORDER_CHANGE: 'OC',
  FLOW_INSTANCE: 'FI',
  INVENTORY_TXN: 'IT',
} as const;

/** 采购申请状态 */
export const PR_STATUS = {
  DRAFT: '草稿',
  APPROVING: '待审批',
  APPROVED: '已通过',
  CONVERTED: '已转询价',
  REJECTED: '已驳回',
} as const;

/** 询价状态 */
export const INQUIRY_STATUS = {
  DRAFT: '草稿',
  QUOTING: '报价中',
  CLOSED: '已截止',
  AWARDED: '已定标',
  FAILED: '流标',
  CANCELLED: '关闭',
} as const;

/** 合同状态 */
export const CONTRACT_STATUS = {
  DRAFT: '草稿',
  APPROVING: '审批中',
  SIGNING: '待签署',
  EFFECTIVE: '已生效',
  TERMINATED: '终止',
  VOIDED: '作废',
} as const;

/** 订单状态 */
export const ORDER_STATUS = {
  DRAFT: '草稿',
  APPROVING: '待审批',
  TO_SHIP: '待发货',
  PARTIAL: '部分到货',
  COMPLETED: '已完成',
  CLOSED: '关闭',
  CANCELLED: '取消',
} as const;

/** 供应商等级 */
export const SUPPLIER_LEVEL = {
  STRATEGIC: '战略',
  CORE: '核心',
  GENERAL: '一般',
  ALTERNATE: '备选',
} as const;

/** 供应商状态 */
export const SUPPLIER_STATUS = {
  QUALIFIED: '合格',
  SUSPENDED: '暂停',
  ELIMINATED: '淘汰',
  BLACKLIST: '黑名单',
} as const;

/** 报价来源 */
export const QUOTE_SOURCE = {
  PHONE: '电话',
  EMAIL: '邮件',
  ONSITE: '现场',
} as const;

/** 退货单状态 */
export const RETURN_STATUS = {
  DRAFT: '草稿',
  APPROVING: '审批中',
  APPROVED: '已通过',
  COMPLETED: '已完成',
  REJECTED: '已驳回',
  CANCELLED: '已取消',
} as const;

/** 质量异常状态 */
export const QUALITY_STATUS = {
  OPEN: '待处理',
  INVESTIGATING: '处理中',
  CONFIRMED: '已确认',
  CLOSED: '已关闭',
} as const;

/** 发票状态 */
export const INVOICE_STATUS = {
  DRAFT: '待录入',
  SUBMITTED: '待审核',
  VERIFIED: '已查验',
  MATCHED: '已匹配',
  REJECTED: '已驳回',
} as const;

/** 付款单状态 */
export const PAYMENT_STATUS = {
  DRAFT: '草稿',
  APPROVING: '审批中',
  APPROVED: '已批准',
  PAID: '已支付',
  CANCELLED: '已取消',
} as const;

/** 对账单状态 */
export const RECON_STATUS = {
  DRAFT: '草稿',
  SENT: '已发送',
  CONFIRMED: '已确认',
  DISPUTED: '存在争议',
  SETTLED: '已结清',
} as const;

/** 采购计划状态 */
export const PLAN_STATUS = {
  DRAFT: '草稿',
  APPROVING: '审批中',
  APPROVED: '已通过',
  EXECUTING: '执行中',
  CLOSED: '已关闭',
} as const;

/** 审批流实例状态 */
export const FLOW_STATUS = {
  RUNNING: '审批中',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  CANCELLED: '已撤销',
} as const;

/** 审批流任务状态 */
export const FLOW_TASK_STATUS = {
  PENDING: '待处理',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  RETURNED: '已退回',
  TRANSFERRED: '已转办',
  ADD_SIGN: '已加签',
  SKIPPED: '已跳过',
  CANCELLED: '已取消',
} as const;

/** 字典：前端下拉用 */
export const DICT = {
  supplierLevel: SUPPLIER_LEVEL,
  supplierStatus: SUPPLIER_STATUS,
  requestStatus: PR_STATUS,
  inquiryStatus: INQUIRY_STATUS,
  contractStatus: CONTRACT_STATUS,
  orderStatus: ORDER_STATUS,
  quoteSource: QUOTE_SOURCE,
  returnStatus: RETURN_STATUS,
  qualityStatus: QUALITY_STATUS,
  invoiceStatus: INVOICE_STATUS,
  paymentStatus: PAYMENT_STATUS,
  reconStatus: RECON_STATUS,
  planStatus: PLAN_STATUS,
} as const;

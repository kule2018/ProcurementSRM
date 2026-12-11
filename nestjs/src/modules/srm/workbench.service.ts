import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoginUser } from '../../common/current-user.decorator';

/**
 * 统一工作流视图（D2）。
 *
 * 把散落在各模块的「待办」统一到一个视图里：
 * - 审批流引擎产生的待办（srm_flow_task）；
 * - 业务表里状态为「待审批」的存量单据（没有接流程引擎的老数据）；
 * - 报价待办、收货待办、付款待办、对账待确认、质量异常待处理。
 *
 * 每个条目都带统一的结构：
 * ```
 * {
 *   source: 'FLOW' | 'BUSINESS',
 *   group:  'approval' | 'quote' | 'receive' | 'finance' | 'quality' | 'plan',
 *   groupName: '待审批',
 *   bizType, bizId, bizNo, title,
 *   status, statusName,
 *   amount,        // 金额类待办才有
 *   nodeName,      // 当前环节
 *   ownerName,     // 发起人/负责人
 *   deadline,      // 超时时间
 *   overdue,       // 是否超时
 *   createTime,
 *   canHandle,
 *   action,
 *   actionUrl      // 前端跳转地址
 * }
 * ```
 */
/**
 * 工作台条目。
 *
 * 6 组待办（审批/报价/收货/结算/质量/计划）来源不同，
 * 但对前端是同一套结构，所以统一用这个接口描述。
 */
export interface WorkbenchItem {
  source: string;
  group: string;
  groupName: string;
  /** 流程任务 id：只有流程引擎产生的待办才有 */
  taskId: number | null;
  /** 流程实例 id：只有流程引擎产生的待办才有 */
  instanceId: number | null;
  bizType: string;
  bizId: number;
  bizNo: string | null;
  title: string | null;
  status: string | null;
  statusName: string;
  amount: number | null;
  nodeName: string | null;
  ownerName: string | null;
  opinion: string | null;
  deadline: string | null;
  overdue: boolean;
  createTime: string | null;
  /** 最后处理时间 */
  actionTime?: string | null;
  canHandle: boolean;
  action: string;
  actionUrl: string;
}

@Injectable()
export class WorkbenchService {
  private readonly logger = new Logger('Workbench');

  constructor(private readonly dataSource: DataSource) {}

  /**
   * 我的工作台。
   *
   * @param scope 'todo' 只看待办 / 'done' 已办 / 'all' 全部
   */
  async workbench(user: LoginUser, scope: 'todo' | 'done' | 'all' = 'todo') {
    const [approvals, quotes, receives, finances, qualities, plans] = await Promise.all([
      this.approvalTodos(user, scope),
      this.quoteTodos(user, scope),
      this.receiveTodos(user, scope),
      this.financeTodos(user, scope),
      this.qualityTodos(user, scope),
      this.planTodos(user, scope),
    ]);

    const groups = [
      { key: 'approval', name: '待审批', items: approvals },
      { key: 'quote', name: '待报价', items: quotes },
      { key: 'receive', name: '待收货', items: receives },
      { key: 'finance', name: '待结算', items: finances },
      { key: 'quality', name: '待处理', items: qualities },
      { key: 'plan', name: '待执行', items: plans },
    ];

    const all = groups.flatMap((g) => g.items);
    return {
      total: all.length,
      scope,
      groups: groups.map((g) => ({
        key: g.key,
        name: g.name,
        count: g.items.length,
        items: g.items,
      })),
      items: all,
    };
  }

  // ---------------------------------------------------------------
  // 1. 审批待办（流程引擎 + 存量单据）
  // ---------------------------------------------------------------

  private async approvalTodos(user: LoginUser, scope: 'todo' | 'done' | 'all') {
    // 1.1 流程引擎的待办
    const flowRows: any[] = await this.raw(
      `SELECT t.id AS taskId, t.instance_id AS instanceId, t.node_name AS nodeName,
              t.status AS taskStatus, t.action_time AS actionTime, t.opinion AS opinion,
              i.biz_type AS bizType, i.biz_id AS bizId, i.biz_no AS bizNo,
              i.biz_amount AS amount, i.submit_user_name AS submitUserName,
              i.submit_time AS submitTime, i.status AS instanceStatus
         FROM srm_flow_task t
         JOIN srm_flow_instance i ON i.id = t.instance_id AND i.deleted IS NULL
        WHERE t.deleted IS NULL
          ${scope === 'todo' ? "AND t.status = 'PENDING'" : ''}
          ${scope === 'done' ? "AND t.status IN ('APPROVED','REJECTED','RETURNED')" : ''}
          ${user.isAdmin ? '' : 'AND t.approver_id = :userId'}
        ORDER BY t.id DESC
        LIMIT 200`,
      { userId: user.userId },
    );

    const items: WorkbenchItem[] = flowRows.map((r) => ({
      source: 'FLOW',
      group: 'approval',
      groupName: '待审批',
      taskId: Number(r.taskId),
      instanceId: Number(r.instanceId),
      bizType: r.bizType,
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.bizNo,
      status: r.taskStatus,
      statusName: this.statusName('FLOW_TASK', r.taskStatus),
      amount: r.amount != null ? Number(r.amount) : null,
      nodeName: r.nodeName,
      ownerName: r.submitUserName,
      opinion: r.opinion,
      deadline: null,
      overdue: false,
      createTime: r.submitTime,
      actionTime: r.actionTime,
      canHandle: r.taskStatus === 'PENDING',
      action: r.taskStatus === 'PENDING' ? '去审批' : '查看',
      actionUrl: this.actionUrl(r.bizType, r.bizId),
    }));

    // 1.2 存量单据（状态 APPROVING 且没走流程引擎）
    const legacyRows: any[] = await this.raw(
      `SELECT 'REQUEST' AS bizType, id AS bizId, request_no AS bizNo, title AS title,
              status, estimated_total AS amount, applicant_name AS ownerName,
              create_time AS createTime
         FROM srm_purchase_request
        WHERE deleted IS NULL AND status = 'APPROVING'
          ${user.isAdmin ? '' : 'AND (buyer_id = :userId OR applicant_id = :userId)'}
        UNION ALL
        SELECT 'ORDER' AS bizType, id AS bizId, order_no AS bizNo, title AS title,
              status, total_amount AS amount, buyer_name AS ownerName, create_time AS createTime
         FROM srm_purchase_order
        WHERE deleted IS NULL AND status = 'APPROVING'
          ${user.isAdmin ? '' : 'AND buyer_id = :userId'}
        UNION ALL
        SELECT 'CONTRACT' AS bizType, id AS bizId, contract_no AS bizNo, name AS title,
              status, NULL AS amount, owner_name AS ownerName, create_time AS createTime
         FROM srm_contract
        WHERE deleted IS NULL AND status = 'APPROVING'
          ${user.isAdmin ? '' : 'AND owner_id = :userId'}
        LIMIT 200`,
      { userId: user.userId },
    );

    for (const r of legacyRows) {
      items.push({
        source: 'BUSINESS',
        group: 'approval',
        groupName: '待审批',
        taskId: null,
        instanceId: null,
        bizType: r.bizType,
        bizId: Number(r.bizId),
        bizNo: r.bizNo,
        title: r.title,
        status: r.status,
        statusName: this.statusName(r.bizType, r.status),
        amount: r.amount != null ? Number(r.amount) : null,
        nodeName: null,
        ownerName: r.ownerName,
        opinion: null,
        deadline: null,
        overdue: false,
        createTime: r.createTime,
        canHandle: user.isAdmin,
        action: '去审批',
        actionUrl: this.actionUrl(r.bizType, r.bizId),
      });
    }

    return items;
  }

  // ---------------------------------------------------------------
  // 2. 报价待办
  // ---------------------------------------------------------------

  private async quoteTodos(user: LoginUser, scope: 'todo' | 'done' | 'all') {
    if (scope === 'done') return [];
    const rows: any[] = await this.raw(
      `SELECT i.id AS bizId, i.inquiry_no AS bizNo, i.title AS title, i.status,
              i.deadline AS deadline, i.buyer_name AS ownerName, i.create_time AS createTime,
              (SELECT COUNT(*) FROM srm_inquiry_invite v
                WHERE v.inquiry_id = i.id AND v.deleted IS NULL) AS inviteCount,
              (SELECT COUNT(*) FROM srm_inquiry_invite v
                JOIN srm_quote qt ON qt.id = v.quote_id AND qt.deleted IS NULL
                WHERE v.inquiry_id = i.id AND v.deleted IS NULL) AS quotedCount
         FROM srm_inquiry i
        WHERE i.deleted IS NULL AND i.status = 'QUOTING'
          ${user.isAdmin ? '' : 'AND i.buyer_id = :userId'}
        ORDER BY i.deadline ASC
        LIMIT 100`,
      { userId: user.userId },
    );
    return rows.map((r) => ({
      source: 'BUSINESS',
      group: 'quote',
      groupName: '待报价',
      bizType: 'INQUIRY',
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.title,
      status: r.status,
      statusName: '报价中',
      amount: null,
      nodeName: null,
      ownerName: r.ownerName,
      opinion: `已邀请 ${r.inviteCount} 家，已报价 ${r.quotedCount} 家`,
      deadline: r.deadline,
      overdue: r.deadline ? new Date(r.deadline).getTime() < Date.now() : false,
      createTime: r.createTime,
      canHandle: true,
      action: '录入报价',
      actionUrl: `/sourcing/inquiry`,
    }));
  }

  // ---------------------------------------------------------------
  // 3. 收货待办
  // ---------------------------------------------------------------

  private async receiveTodos(user: LoginUser, scope: 'todo' | 'done' | 'all') {
    if (scope === 'done') return [];
    const rows: any[] = await this.raw(
      `SELECT o.id AS bizId, o.order_no AS bizNo, o.title AS title, o.status,
              o.supplier_name AS ownerName, o.create_time AS createTime,
              (SELECT MIN(i.delivery_date) FROM srm_purchase_order_item i
                WHERE i.order_id = o.id AND i.deleted IS NULL
                  AND i.received_qty < i.quantity) AS deadline
         FROM srm_purchase_order o
        WHERE o.deleted IS NULL AND o.status IN ('TO_SHIP','PARTIAL')
          ${user.isAdmin ? '' : 'AND o.buyer_id = :userId'}
        ORDER BY deadline ASC
        LIMIT 100`,
      { userId: user.userId },
    );
    return rows.map((r) => ({
      source: 'BUSINESS',
      group: 'receive',
      groupName: '待收货',
      bizType: 'ORDER',
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.title,
      status: r.status,
      statusName: this.statusName('ORDER', r.status),
      amount: null,
      nodeName: null,
      ownerName: r.ownerName,
      opinion: null,
      deadline: r.deadline,
      overdue: r.deadline ? new Date(r.deadline).getTime() < Date.now() : false,
      createTime: r.createTime,
      canHandle: true,
      action: '登记收货',
      actionUrl: `/receipt/list`,
    }));
  }

  // ---------------------------------------------------------------
  // 4. 结算待办（付款 / 对账）
  // ---------------------------------------------------------------

  private async financeTodos(user: LoginUser, scope: 'todo' | 'done' | 'all') {
    if (scope === 'done') return [];
    const rows: any[] = await this.raw(
      `SELECT 'PAYMENT' AS bizType, id AS bizId, payment_no AS bizNo,
              supplier_name AS title, status, amount, create_time AS createTime
         FROM srm_payment
        WHERE deleted IS NULL AND status IN ('APPROVING','APPROVED')
          ${user.isAdmin ? '' : 'AND apply_user_id = :userId'}
        UNION ALL
        SELECT 'RECONCILIATION' AS bizType, id AS bizId, recon_no AS bizNo,
              supplier_name AS title, status, receipt_amount AS amount, create_time AS createTime
         FROM srm_reconciliation
        WHERE deleted IS NULL AND status = 'SENT'
          ${user.isAdmin ? '' : 'AND create_user_id = :userId'}
        LIMIT 100`,
      { userId: user.userId },
    );
    return rows.map((r) => ({
      source: 'BUSINESS',
      group: 'finance',
      groupName: '待结算',
      bizType: r.bizType,
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.title,
      status: r.status,
      statusName: this.statusName(r.bizType, r.status),
      amount: r.amount != null ? Number(r.amount) : null,
      nodeName: null,
      ownerName: null,
      opinion: null,
      deadline: null,
      overdue: false,
      createTime: r.createTime,
      canHandle: true,
      action: r.bizType === 'PAYMENT' ? '处理付款' : '确认对账',
      actionUrl: '/finance',
    }));
  }

  // ---------------------------------------------------------------
  // 5. 质量异常待处理
  // ---------------------------------------------------------------

  private async qualityTodos(user: LoginUser, scope: 'todo' | 'done' | 'all') {
    if (scope === 'done') return [];
    const rows: any[] = await this.raw(
      `SELECT id AS bizId, issue_no AS bizNo, description AS title, status,
              supplier_name AS ownerName, create_time AS createTime
         FROM srm_quality_issue
        WHERE deleted IS NULL AND status IN ('OPEN','INVESTIGATING')
          ${user.isAdmin ? '' : 'AND report_user_id = :userId'}
        ORDER BY id DESC
        LIMIT 100`,
      { userId: user.userId },
    );
    return rows.map((r) => ({
      source: 'BUSINESS',
      group: 'quality',
      groupName: '待处理',
      bizType: 'QUALITY',
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.title,
      status: r.status,
      statusName: this.statusName('QUALITY', r.status),
      amount: null,
      nodeName: null,
      ownerName: r.ownerName,
      opinion: null,
      deadline: null,
      overdue: false,
      createTime: r.createTime,
      canHandle: true,
      action: '处理异常',
      actionUrl: '/inventory',
    }));
  }

  // ---------------------------------------------------------------
  // 6. 计划执行待办
  // ---------------------------------------------------------------

  private async planTodos(user: LoginUser, scope: 'todo' | 'done' | 'all') {
    if (scope === 'done') return [];
    const rows: any[] = await this.raw(
      `SELECT id AS bizId, plan_no AS bizNo, plan_name AS title, status,
              total_amount AS amount, owner_name AS ownerName, create_time AS createTime
         FROM srm_purchase_plan
        WHERE deleted IS NULL AND status IN ('APPROVING','APPROVED','EXECUTING')
          ${user.isAdmin ? '' : 'AND owner_id = :userId'}
        ORDER BY id DESC
        LIMIT 100`,
      { userId: user.userId },
    );
    return rows.map((r) => ({
      source: 'BUSINESS',
      group: 'plan',
      groupName: '待执行',
      bizType: 'PLAN',
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.title,
      status: r.status,
      statusName: this.statusName('PLAN', r.status),
      amount: r.amount != null ? Number(r.amount) : null,
      nodeName: null,
      ownerName: r.ownerName,
      opinion: null,
      deadline: null,
      overdue: false,
      createTime: r.createTime,
      canHandle: true,
      action: '执行计划',
      actionUrl: '/plan',
    }));
  }

  // ---------------------------------------------------------------
  // 辅助
  // ---------------------------------------------------------------

  /**
   * 执行原生 SQL。
   *
   * 底层 mysql2 未开启 `namedPlaceholders`，所以这里把 SQL 里的
   * `:name` 命名占位符改写成 `?`，并按出现顺序把参数展开成数组。
   * 这样调用点可以继续写可读的命名参数，运行时又能正确绑定。
   */
  private async raw(sql: string, params: Record<string, any>): Promise<any[]> {
    try {
      const ordered: any[] = [];
      const rewritten = sql.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (match, name) => {
        if (!Object.prototype.hasOwnProperty.call(params, name)) return match;
        ordered.push(params[name]);
        return '?';
      });
      const rows = await this.dataSource.query(rewritten, ordered);
      return Array.isArray(rows) ? rows : [];
    } catch (e) {
      this.logger.warn(`工作台查询失败：${(e as Error).message}`);
      return [];
    }
  }

  private statusName(bizType: string, status?: string): string {
    if (!status) return '-';
    const map: Record<string, Record<string, string>> = {
      FLOW_TASK: {
        PENDING: '待处理',
        APPROVED: '已通过',
        REJECTED: '已驳回',
        RETURNED: '已退回',
        TRANSFERRED: '已转办',
        ADD_SIGN: '已加签',
        CANCELLED: '已取消',
      },
      REQUEST: { APPROVING: '待审批', APPROVED: '已通过', REJECTED: '已驳回' },
      ORDER: {
        APPROVING: '待审批',
        TO_SHIP: '待发货',
        PARTIAL: '部分到货',
        COMPLETED: '已完成',
      },
      CONTRACT: { APPROVING: '审批中', SIGNING: '待签署', EFFECTIVE: '已生效' },
      PAYMENT: { APPROVING: '审批中', APPROVED: '待支付', PAID: '已支付' },
      RECONCILIATION: { SENT: '待确认', CONFIRMED: '已确认', DISPUTED: '有争议' },
      QUALITY: { OPEN: '待处理', INVESTIGATING: '处理中', CONFIRMED: '已确认' },
      PLAN: { APPROVING: '审批中', APPROVED: '待执行', EXECUTING: '执行中' },
    };
    return map[bizType]?.[status] ?? status;
  }

  private actionUrl(bizType: string, bizId: number): string {
    switch (bizType) {
      case 'REQUEST':
        return `/sourcing/request`;
      case 'INQUIRY':
        return `/sourcing/inquiry`;
      case 'CONTRACT':
        return `/contract/list`;
      case 'ORDER':
        return `/order/list`;
      case 'RECEIPT':
        return `/receipt/list`;
      case 'INVOICE':
      case 'PAYMENT':
      case 'RECONCILIATION':
        return '/finance';
      case 'RETURN':
      case 'QUALITY':
        return '/inventory';
      case 'PLAN':
        return '/plan';
      default:
        return '/';
    }
  }
}

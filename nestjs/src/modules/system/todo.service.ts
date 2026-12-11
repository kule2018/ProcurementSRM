import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LoginUser } from '../../common/current-user.decorator';
import { SrmNotification } from './entities/srm-notification.entity';

/**
 * 待办中心服务。
 *
 * 采购系统的核心体验：登录后第一眼看到「我该处理什么」。
 * 管理员看到待审批，普通用户看到自己提交后的进度。
 */
@Injectable()
export class TodoService {
  constructor(
    @InjectRepository(SrmNotification)
    private readonly notificationRepo: Repository<SrmNotification>,
  ) {}

  /** 待办列表 */
  async list(user: LoginUser) {
    const groups = await Promise.all([
      this.approvalTodos(user),
      this.quotingTodos(user),
      this.receivingTodos(user),
      this.myProgressTodos(user),
    ]);

    const todos = groups.flat();
    return {
      total: todos.length,
      todos,
      groups: groups.map((g, i) => ({
        key: ['approval', 'quoting', 'receiving', 'progress'][i],
        name: ['待审批', '待报价', '待收货', '我的进度'][i],
        count: g.length,
      })),
    };
  }

  /** 待审批：管理员看全部，普通用户只看与自己相关的 */
  private async approvalTodos(user: LoginUser) {
    const sql = `
      SELECT 'REQUEST' AS bizType, id AS bizId, request_no AS bizNo, title AS title,
             status, create_time AS createTime, applicant_name AS applicantName
      FROM srm_purchase_request
      WHERE deleted IS NULL AND status = 'APPROVING'
        ${user.isAdmin ? '' : 'AND applicant_id = :userId'}
      UNION ALL
      SELECT 'ORDER' AS bizType, id AS bizId, order_no AS bizNo, title AS title,
             status, create_time AS createTime, buyer_name AS applicantName
      FROM srm_purchase_order
      WHERE deleted IS NULL AND status = 'APPROVING'
        ${user.isAdmin ? '' : 'AND buyer_id = :userId'}
      UNION ALL
      SELECT 'CONTRACT' AS bizType, id AS bizId, contract_no AS bizNo, name AS title,
             status, create_time AS createTime, owner_name AS applicantName
      FROM srm_contract
      WHERE deleted IS NULL AND status = 'APPROVING'
        ${user.isAdmin ? '' : 'AND owner_id = :userId'}
      ORDER BY createTime DESC
      LIMIT 100
    `;
    const rows = await this.raw(sql, { userId: user.userId });
    return rows.map((r: any) => ({
      bizType: r.bizType,
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.title,
      status: r.status,
      category: 'approval',
      categoryName: '待审批',
      person: r.applicantName,
      createTime: r.createTime,
      canHandle: user.isAdmin,
      action: r.bizType === 'REQUEST' ? '审批采购申请' : r.bizType === 'ORDER' ? '审批采购订单' : '审批合同',
    }));
  }

  /** 待报价：报价中且临近截止 */
  private async quotingTodos(user: LoginUser) {
    const sql = `
      SELECT id AS bizId, inquiry_no AS bizNo, title AS title, status,
             deadline, buyer_name AS buyerName
      FROM srm_inquiry
      WHERE deleted IS NULL AND status = 'QUOTING'
        ${user.isAdmin ? '' : 'AND buyer_id = :userId'}
      ORDER BY deadline ASC
      LIMIT 50
    `;
    const rows = await this.raw(sql, { userId: user.userId });
    return rows.map((r: any) => ({
      bizType: 'INQUIRY',
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.title,
      status: r.status,
      category: 'quoting',
      categoryName: '待报价',
      person: r.buyerName,
      deadline: r.deadline,
      createTime: null,
      canHandle: true,
      action: '录入供应商报价',
    }));
  }

  /** 待收货 */
  private async receivingTodos(user: LoginUser) {
    const sql = `
      SELECT id AS bizId, order_no AS bizNo, title AS title, status,
             supplier_name AS supplierName, buyer_name AS buyerName
      FROM srm_purchase_order
      WHERE deleted IS NULL AND status IN ('TO_SHIP','PARTIAL')
        ${user.isAdmin ? '' : 'AND buyer_id = :userId'}
      ORDER BY id DESC
      LIMIT 50
    `;
    const rows = await this.raw(sql, { userId: user.userId });
    return rows.map((r: any) => ({
      bizType: 'ORDER',
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.title,
      status: r.status,
      category: 'receiving',
      categoryName: '待收货',
      person: r.supplierName,
      createTime: null,
      canHandle: true,
      action: '登记收货',
    }));
  }

  /** 我的进度：自己提交的单据当前处于什么状态 */
  private async myProgressTodos(user: LoginUser) {
    const sql = `
      SELECT 'REQUEST' AS bizType, id AS bizId, request_no AS bizNo, title AS title,
             status, create_time AS createTime
      FROM srm_purchase_request
      WHERE deleted IS NULL AND applicant_id = :userId AND status IN ('DRAFT','REJECTED','APPROVED','CONVERTED')
      UNION ALL
      SELECT 'INQUIRY' AS bizType, id AS bizId, inquiry_no AS bizNo, title AS title,
             status, create_time AS createTime
      FROM srm_inquiry
      WHERE deleted IS NULL AND buyer_id = :userId AND status IN ('DRAFT','CLOSED','AWARDED','FAILED')
      ORDER BY createTime DESC
      LIMIT 50
    `;
    const rows = await this.raw(sql, { userId: user.userId });
    return rows.map((r: any) => ({
      bizType: r.bizType,
      bizId: Number(r.bizId),
      bizNo: r.bizNo,
      title: r.title,
      status: r.status,
      category: 'progress',
      categoryName: '我的进度',
      person: null,
      createTime: r.createTime,
      canHandle: false,
      action: '查看详情',
    }));
  }

  // ---------------------------------------------------------------- 通知

  async notifications(user: LoginUser, onlyUnread = false) {
    const qb = this.notificationRepo
      .createQueryBuilder('n')
      .where('n.userId = :userId', { userId: user.userId })
      .andWhere('n.deleted IS NULL');
    if (onlyUnread) {
      qb.andWhere('n.readStatus = 0');
    }
    return qb.orderBy('n.id', 'DESC').take(100).getMany();
  }

  async unreadCount(user: LoginUser) {
    return this.notificationRepo.count({
      where: { userId: user.userId, readStatus: 0 },
    });
  }

  async readNotification(user: LoginUser, id: number) {
    const n = await this.notificationRepo.findOne({ where: { id, userId: user.userId } });
    if (!n) return false;
    n.readStatus = 1;
    n.readTime = new Date();
    await this.notificationRepo.save(n);
    return true;
  }

  async readAll(user: LoginUser) {
    const result = await this.notificationRepo
      .createQueryBuilder()
      .update(SrmNotification)
      .set({ readStatus: 1, readTime: new Date() })
      .where('userId = :userId AND readStatus = 0', { userId: user.userId })
      .execute();
    return result.affected ?? 0;
  }

  /** 发送通知（供业务模块在关键节点调用） */
  async notify(params: {
    userId: number;
    title: string;
    content?: string;
    type?: string;
    bizType?: string;
    bizId?: number;
    bizNo?: string;
  }) {
    return this.notificationRepo.save(
      this.notificationRepo.create({
        userId: params.userId,
        title: params.title,
        content: params.content ?? null,
        type: params.type ?? 'SYSTEM',
        bizType: params.bizType ?? null,
        bizId: params.bizId ?? null,
        bizNo: params.bizNo ?? null,
        readStatus: 0,
      }),
    );
  }

  /** 批量发送 */
  async notifyMany(userIds: number[], params: Omit<Parameters<TodoService['notify']>[0], 'userId'>) {
    if (!userIds.length) return [];
    return this.notificationRepo.save(
      userIds.map((userId) =>
        this.notificationRepo.create({
          userId,
          title: params.title,
          content: params.content ?? null,
          type: params.type ?? 'SYSTEM',
          bizType: params.bizType ?? null,
          bizId: params.bizId ?? null,
          bizNo: params.bizNo ?? null,
          readStatus: 0,
        }),
      ),
    );
  }

  /** 原始 SQL 查询（表名与列名均为内部常量，不接受外部输入） */
  private async raw(sql: string, params: Record<string, any>): Promise<any[]> {
    const conn = this.notificationRepo.manager.connection as any;
    // TypeORM 的 connection.query() 在 MySQL 上只接受位置参数（?），
    // 不会解析 :name 命名参数；直接传对象会让 :userId 原样进入 SQL 并报语法错误。
    // 这里按占位符出现顺序转换成 ? 与值数组，同时保持参数化（不拼接用户输入）。
    const values: any[] = [];
    const prepared = sql.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (match, key: string) => {
      if (!(key in params)) return match;
      values.push(params[key]);
      return '?';
    });
    const rows = await conn.query(prepared, values);
    return Array.isArray(rows) ? rows : [];
  }
}

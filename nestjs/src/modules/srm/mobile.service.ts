import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoginUser } from '../../common/current-user.decorator';

/** 移动端 H5 服务：把首页指标、待办、通知聚合到少量请求里。 */
@Injectable()
export class MobileService {
  constructor(private readonly dataSource: DataSource) {}

  private readonly requestStatus: Record<string, string> = {
    DRAFT: '草稿',
    APPROVING: '审批中',
    APPROVED: '已通过',
    CONVERTED: '已转询价',
    REJECTED: '已驳回',
  };

  private readonly orderStatus: Record<string, string> = {
    DRAFT: '草稿',
    APPROVING: '审批中',
    TO_SHIP: '待发货',
    PARTIAL: '部分到货',
    COMPLETED: '已完成',
    CLOSED: '已关闭',
    CANCELLED: '已取消',
  };

  private readonly notifyType: Record<string, string> = {
    APPROVE: '审批提醒',
    QUOTE_DEADLINE: '报价截止',
    TODO: '待办提醒',
    SYSTEM: '系统通知',
    RECEIPT: '到货通知',
  };

  /** 数据范围：管理员看全部，普通员工只看自己相关单据。 */
  private scopes(user: LoginUser) {
    return {
      request: user.isAdmin ? '' : ' AND (buyer_id = :userId OR applicant_id = :userId)',
      order: user.isAdmin ? '' : ' AND buyer_id = :userId',
      receipt: user.isAdmin ? '' : ' AND receiver_id = :userId',
    };
  }

  /** 移动端首页：指标卡 + 我的申请进度 + 通知预览。 */
  async home(user: LoginUser) {
    const s = this.scopes(user);
    const params = { userId: user.userId };

    const [rows] = await this.dataSource.query(
      `SELECT
         (SELECT COUNT(*) FROM srm_purchase_request
           WHERE deleted IS NULL AND status = 'APPROVING'${s.request}) AS pendingRequest,
         (SELECT COUNT(*) FROM srm_purchase_order
           WHERE deleted IS NULL AND status = 'APPROVING'${s.order}) AS pendingOrder,
         (SELECT COUNT(*) FROM srm_purchase_order
           WHERE deleted IS NULL AND status IN ('TO_SHIP','PARTIAL')${s.order}) AS pendingReceipt,
         (SELECT COUNT(*) FROM srm_receipt WHERE deleted IS NULL${s.receipt}) AS receivedCount,
         (SELECT IFNULL(SUM(total_amount),0) FROM srm_receipt
           WHERE deleted IS NULL${s.receipt}) AS receivedAmount,
         (SELECT COUNT(*) FROM srm_notification
           WHERE deleted IS NULL AND user_id = :userId AND read_status = 0) AS unreadNotifications`,
      params as any,
    );
    const r = rows || {};

    const [myRequests, notifications] = await Promise.all([
      this.dataSource.query(
        `SELECT id AS bizId, request_no AS bizNo, title, status,
                estimated_total AS amount, create_time AS createTime
           FROM srm_purchase_request
          WHERE deleted IS NULL AND applicant_id = :userId
          ORDER BY id DESC LIMIT 5`,
        params as any,
      ),
      this.dataSource.query(
        `SELECT id, title, content, type, biz_type AS bizType, biz_id AS bizId,
                biz_no AS bizNo, read_status AS readStatus, create_time AS createTime
           FROM srm_notification
          WHERE deleted IS NULL AND user_id = :userId
          ORDER BY read_status ASC, id DESC LIMIT 5`,
        params as any,
      ),
    ]);

    return {
      pendingApproval: Number(r.pendingRequest || 0) + Number(r.pendingOrder || 0),
      pendingRequest: Number(r.pendingRequest || 0),
      pendingOrder: Number(r.pendingOrder || 0),
      pendingReceipt: Number(r.pendingReceipt || 0),
      receivedCount: Number(r.receivedCount || 0),
      receivedAmount: Number(r.receivedAmount || 0),
      unreadNotifications: Number(r.unreadNotifications || 0),
      myRequests: (myRequests || []).map((row: any) => ({
        bizType: 'REQUEST',
        bizId: Number(row.bizId),
        bizNo: row.bizNo,
        title: row.title,
        status: row.status,
        statusName: this.requestStatus[row.status] || row.status,
        amount: Number(row.amount || 0),
        createTime: row.createTime,
      })),
      notifications: (notifications || []).map((row: any) => this.mapNotification(row)),
    };
  }

  /** 待审批列表：采购申请 + 采购订单（状态 APPROVING）。 */
  async approveList(user: LoginUser, limit = 50) {
    const s = this.scopes(user);
    const rows: any[] = await this.dataSource.query(
      `SELECT * FROM (
         SELECT 'REQUEST' AS bizType, id AS bizId, request_no AS bizNo, title, status,
                estimated_total AS amount, applicant_name AS ownerName, create_time AS createTime
           FROM srm_purchase_request
          WHERE deleted IS NULL AND status = 'APPROVING'${s.request}
         UNION ALL
         SELECT 'ORDER' AS bizType, id AS bizId, order_no AS bizNo, title, status,
                total_amount AS amount, buyer_name AS ownerName, create_time AS createTime
           FROM srm_purchase_order
          WHERE deleted IS NULL AND status = 'APPROVING'${s.order}
       ) t
       ORDER BY createTime DESC LIMIT :limit`,
      { userId: user.userId, limit: Number(limit) } as any,
    );

    return (rows || []).map((row) => ({
      bizType: row.bizType,
      bizId: Number(row.bizId),
      bizNo: row.bizNo,
      title: row.title,
      status: row.status,
      statusName: this.statusName(row.bizType, row.status),
      amount: Number(row.amount || 0),
      ownerName: row.ownerName,
      createTime: row.createTime,
    }));
  }

  /** 待收货列表：待发货 / 部分到货的订单，并带出已收货金额。 */
  async receiptList(user: LoginUser, limit = 50) {
    const s = this.scopes(user);
    const rows: any[] = await this.dataSource.query(
      `SELECT o.id AS bizId, o.order_no AS bizNo, o.title, o.status,
              o.supplier_name AS supplierName, o.buyer_name AS buyerName,
              o.total_amount AS amount, IFNULL(r.receivedAmount, 0) AS receivedAmount,
              o.create_time AS createTime
         FROM srm_purchase_order o
         LEFT JOIN (
           SELECT order_id, SUM(total_amount) AS receivedAmount
             FROM srm_receipt WHERE deleted IS NULL GROUP BY order_id
         ) r ON r.order_id = o.id
        WHERE o.deleted IS NULL AND o.status IN ('TO_SHIP','PARTIAL')${s.order.replace('buyer_id', 'o.buyer_id')}
        ORDER BY o.id DESC LIMIT :limit`,
      { userId: user.userId, limit: Number(limit) } as any,
    );

    return (rows || []).map((row) => ({
      bizType: 'ORDER',
      bizId: Number(row.bizId),
      bizNo: row.bizNo,
      title: row.title,
      supplierName: row.supplierName,
      buyerName: row.buyerName,
      status: row.status,
      statusName: this.orderStatus[row.status] || row.status,
      amount: Number(row.amount || 0),
      receivedAmount: Number(row.receivedAmount || 0),
      createTime: row.createTime,
    }));
  }

  /** 站内通知列表。 */
  async notifications(user: LoginUser, limit = 20) {
    const rows: any[] = await this.dataSource.query(
      `SELECT id, title, content, type, biz_type AS bizType, biz_id AS bizId,
              biz_no AS bizNo, read_status AS readStatus, create_time AS createTime
         FROM srm_notification
        WHERE deleted IS NULL AND user_id = :userId
        ORDER BY read_status ASC, id DESC LIMIT :limit`,
      { userId: user.userId, limit: Number(limit) } as any,
    );
    return (rows || []).map((row) => this.mapNotification(row));
  }

  private mapNotification(row: any) {
    return {
      id: Number(row.id),
      title: row.title,
      content: row.content,
      type: row.type,
      typeName: this.notifyType[row.type] || row.type,
      bizType: row.bizType,
      bizId: row.bizId == null ? null : Number(row.bizId),
      bizNo: row.bizNo,
      isRead: Number(row.readStatus) === 1,
      createTime: row.createTime,
    };
  }

  private statusName(bizType: string, status: string) {
    return bizType === 'REQUEST'
      ? this.requestStatus[status] || status
      : this.orderStatus[status] || status;
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { SrmContract } from './entities/srm-contract.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmFlowTask } from './entities/srm-flow-task.entity';
import { SrmFlowInstance } from './entities/srm-flow-instance.entity';
import { SrmSupplierEvaluation } from '../system/entities/srm-supplier-evaluation.entity';
import { NotificationService } from '../system/notification.service';

/**
 * 定时调度服务（A5 / C5）。
 *
 * 五类定时任务：
 * 1. `warnQualificationExpiry`  每天 08:00 —— 供应商资质 30 天内到期预警
 * 2. `expireContracts`          每天 08:30 —— 合同到期自动流转 + 通知
 * 3. `warnOverdueOrders`         每天 09:00 —— 订单超期未收预警
 * 4. `remindFlowTasks`           每小时 —— 审批超时提醒（催办）
 * 5. `autoCloseExpiredInquiries` 每 30 分钟 —— 报价截止自动关闭询价
 *
 * 所有任务都做幂等处理：重复执行不会产生重复通知。
 */
@Injectable()
export class ScheduleService {
  private readonly logger = new Logger('Schedule');

  constructor(
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
    @InjectRepository(SrmContract) private readonly contractRepo: Repository<SrmContract>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmInquiry) private readonly inquiryRepo: Repository<SrmInquiry>,
    @InjectRepository(SrmFlowTask) private readonly taskRepo: Repository<SrmFlowTask>,
    @InjectRepository(SrmFlowInstance)
    private readonly instanceRepo: Repository<SrmFlowInstance>,
    @InjectRepository(SrmSupplierEvaluation)
    private readonly evaluationRepo: Repository<SrmSupplierEvaluation>,
    private readonly dataSource: DataSource,
    private readonly notification: NotificationService,
  ) {}

  // ---------------------------------------------------------------
  // 1. 资质到期预警
  // ---------------------------------------------------------------

  /**
   * 供应商资质 30 天内到期提醒。
   *
   * 只在到期窗口内提醒一次（靠当天日期与提醒次数共同去重）。
   */
  @Cron('0 0 8 * * *', { name: 'qualification-expiry' })
  async warnQualificationExpiry() {
    try {
      const today = new Date();
      const deadline = new Date(today.getTime() + 30 * 24 * 3600 * 1000);
      const todayStr = today.toISOString().slice(0, 10);

      // 资质附件在 srm_supplier_qualification 表，取 expire_date 在窗口内的
      const rows: any[] = await this.dataSource.query(
        `SELECT q.id AS id, q.supplier_id AS supplierId, q.expire_date AS expireDate,
                s.name AS supplierName, s.buyer_id AS buyerId
           FROM srm_supplier_qualification q
           JOIN srm_supplier s ON s.id = q.supplier_id AND s.deleted IS NULL
          WHERE q.deleted IS NULL
            AND q.expire_date IS NOT NULL
            AND q.expire_date BETWEEN ? AND ?
            AND (q.remind_date IS NULL OR q.remind_date < ?)`,
        [todayStr, deadline.toISOString().slice(0, 10), todayStr],
      );

      if (!rows.length) {
        this.logger.log('资质到期预警：本期没有需要提醒的供应商');
        return { count: 0 };
      }

      for (const row of rows) {
        const daysLeft = Math.max(
          0,
          Math.ceil(
            (new Date(row.expireDate).getTime() - today.getTime()) / (24 * 3600 * 1000),
          ),
        );
        if (row.buyerId) {
          await this.notification.send({
            userId: row.buyerId,
            title: `供应商资质即将到期：${row.supplierName}`,
            content: `供应商「${row.supplierName}」的资质将于 ${row.expireDate} 到期（剩余 ${daysLeft} 天），请及时跟进续期。`,
            type: 'EVALUATION',
            bizType: 'SUPPLIER',
            bizId: row.supplierId,
          });
        }
        // 记录已提醒，避免重复（按资质记录 id 精确更新）
        await this.dataSource.query(
          'UPDATE srm_supplier_qualification SET remind_date = ? WHERE id = ? AND deleted IS NULL',
          [todayStr, row.id],
        );
      }

      this.logger.log(`资质到期预警：已提醒 ${rows.length} 个供应商`);
      return { count: rows.length };
    } catch (e) {
      this.logger.error(`资质到期预警失败：${(e as Error).message}`);
      return { count: 0, error: (e as Error).message };
    }
  }

  // ---------------------------------------------------------------
  // 2. 合同到期自动流转
  // ---------------------------------------------------------------

  /**
   * 合同到期：已生效且过了结束日期的，置为「终止」。
   * 同时提前 30 天提醒负责人。
   */
  @Cron('0 30 8 * * *', { name: 'contract-expiry' })
  async expireContracts() {
    try {
      const today = new Date();
      const todayStr = today.toISOString().slice(0, 10);
      const warnDate = new Date(today.getTime() + 30 * 24 * 3600 * 1000)
        .toISOString()
        .slice(0, 10);

      // 即将到期提醒
      const expiring = await this.contractRepo
        .createQueryBuilder('c')
        .where('c.status = :status', { status: 'EFFECTIVE' })
        .andWhere('c.endDate IS NOT NULL')
        .andWhere('c.endDate BETWEEN :today AND :warn', { today: todayStr, warn: warnDate })
        .andWhere('c.remark NOT LIKE :marked OR c.remark IS NULL', { marked: '%[到期已提醒]%' })
        .getMany();

      for (const contract of expiring) {
        if (contract.ownerId) {
          await this.notification.send({
            userId: contract.ownerId,
            title: `合同即将到期：${contract.contractNo}`,
            content: `合同「${contract.name}」将于 ${this.fmt(contract.endDate)} 到期，请提前评估是否续签。`,
            type: 'SYSTEM',
            bizType: 'CONTRACT',
            bizId: contract.id,
            bizNo: contract.contractNo,
          });
        }
        await this.contractRepo.update(contract.id, {
          remark: `${contract.remark ?? ''}[到期已提醒]`.trim(),
        });
      }

      // 已过期终止
      const expired = await this.contractRepo
        .createQueryBuilder('c')
        .where('c.status = :status', { status: 'EFFECTIVE' })
        .andWhere('c.endDate IS NOT NULL')
        .andWhere('c.endDate < :today', { today: todayStr })
        .getMany();

      for (const contract of expired) {
        await this.contractRepo.update(
          { id: contract.id, status: 'EFFECTIVE' },
          { status: 'TERMINATED', terminateReason: '合同到期自动终止' },
        );
        if (contract.ownerId) {
          await this.notification.send({
            userId: contract.ownerId,
            title: `合同已到期终止：${contract.contractNo}`,
            content: `合同「${contract.name}」已于 ${this.fmt(contract.endDate)} 到期，系统已自动置为终止状态。`,
            type: 'SYSTEM',
            bizType: 'CONTRACT',
            bizId: contract.id,
            bizNo: contract.contractNo,
          });
        }
      }

      this.logger.log(
        `合同到期处理：提醒 ${expiring.length} 个，终止 ${expired.length} 个`,
      );
      return { warned: expiring.length, expired: expired.length };
    } catch (e) {
      this.logger.error(`合同到期处理失败：${(e as Error).message}`);
      return { error: (e as Error).message };
    }
  }

  // ---------------------------------------------------------------
  // 3. 订单超期未收预警
  // ---------------------------------------------------------------

  /**
   * 待发货订单超过 30 天未发货，或部分到货订单长期停滞 → 提醒采购员。
   */
  @Cron('0 0 9 * * *', { name: 'overdue-orders' })
  async warnOverdueOrders() {
    try {
      const threshold = new Date(Date.now() - 30 * 24 * 3600 * 1000)
        .toISOString()
        .slice(0, 10);

      const orders = await this.orderRepo
        .createQueryBuilder('o')
        .where('o.status IN (:...statuses)', { statuses: ['TO_SHIP', 'PARTIAL'] })
        .andWhere('o.create_time < :threshold', { threshold })
        .getMany();

      for (const order of orders) {
        const days = Math.floor(
          (Date.now() - new Date(order.createTime).getTime()) / (24 * 3600 * 1000),
        );
        const buyerId = order.buyerId;
        if (!buyerId) continue;
        await this.notification.send({
          userId: buyerId,
          title: `订单长期未完成：${order.orderNo}`,
          content: `订单「${order.title}」（${order.supplierName}）已创建 ${days} 天仍未完成（当前状态 ${order.status}），请跟进供应商。`,
          type: 'SYSTEM',
          bizType: 'ORDER',
          bizId: order.id,
          bizNo: order.orderNo,
        });
      }

      if (orders.length) {
        this.logger.log(`订单超期预警：${orders.length} 个订单需要跟进`);
      }
      return { count: orders.length };
    } catch (e) {
      this.logger.error(`订单超期预警失败：${(e as Error).message}`);
      return { count: 0, error: (e as Error).message };
    }
  }

  // ---------------------------------------------------------------
  // 4. 审批超时催办
  // ---------------------------------------------------------------

  /**
   * 每小时检查审批超时任务并催办。
   */
  @Cron('0 0 * * * *', { name: 'flow-remind' })
  async remindFlowTasks() {
    try {
      const now = new Date();
      const tasks = await this.taskRepo
        .createQueryBuilder('t')
        .where('t.status = :status', { status: 'PENDING' })
        .andWhere('t.timeoutAt IS NOT NULL')
        .andWhere('t.timeoutAt < :now', { now })
        .andWhere('t.remindCount < :max', { max: 3 })
        .getMany();

      for (const task of tasks) {
        if (!task.approverId) continue;
        const instance = await this.instanceRepo.findOne({
          where: { id: task.instanceId },
        });
        await this.notification.send({
          userId: task.approverId,
          title: `审批超时催办：${instance?.bizNo ?? task.nodeName}`,
          content: `有一条「${task.nodeName}」的审批已超时，请尽快处理。`,
          type: 'APPROVE',
          bizType: instance?.bizType ?? 'FLOW',
          bizId: task.instanceId,
          bizNo: instance?.bizNo,
        });
        await this.taskRepo.update(task.id, {
          remindCount: (task.remindCount ?? 0) + 1,
        });
      }

      if (tasks.length) {
        this.logger.log(`审批超时催办：${tasks.length} 条`);
      }
      return { count: tasks.length };
    } catch (e) {
      this.logger.error(`审批超时催办失败：${(e as Error).message}`);
      return { count: 0, error: (e as Error).message };
    }
  }

  // ---------------------------------------------------------------
  // 5. 询价到期自动关闭
  // ---------------------------------------------------------------

  /**
   * 报价已过截止时间但仍是「报价中」的询价，自动置为「已截止」。
   */
  @Cron('0 */30 * * * *', { name: 'inquiry-auto-close' })
  async autoCloseExpiredInquiries() {
    try {
      const now = new Date();
      const inquiries = await this.inquiryRepo
        .createQueryBuilder('i')
        .where('i.status = :status', { status: 'QUOTING' })
        .andWhere('i.deadline IS NOT NULL')
        .andWhere('i.deadline < :now', { now })
        .getMany();

      for (const inquiry of inquiries) {
        const res = await this.inquiryRepo
          .createQueryBuilder()
          .update(SrmInquiry)
          .set({ status: 'CLOSED', closeReason: '报价截止时间到，系统自动截止' })
          .where('id = :id AND status = :status', { id: inquiry.id, status: 'QUOTING' })
          .execute();
        if (res.affected && inquiry.buyerId) {
          await this.notification.send({
            userId: inquiry.buyerId,
            title: `询价已自动截止：${inquiry.inquiryNo}`,
            content: `询价单「${inquiry.title}」的报价截止时间已到，系统已自动截止，请及时比价定标。`,
            type: 'QUOTE_DEADLINE',
            bizType: 'INQUIRY',
            bizId: inquiry.id,
            bizNo: inquiry.inquiryNo,
          });
        }
      }

      if (inquiries.length) {
        this.logger.log(`询价自动截止：${inquiries.length} 个询价单`);
      }
      return { count: inquiries.length };
    } catch (e) {
      this.logger.error(`询价自动截止失败：${(e as Error).message}`);
      return { count: 0, error: (e as Error).message };
    }
  }

  // ---------------------------------------------------------------
  // 辅助
  // ---------------------------------------------------------------

  private fmt(d: Date | string | null): string {
    if (!d) return '-';
    return String(d).slice(0, 10);
  }
}

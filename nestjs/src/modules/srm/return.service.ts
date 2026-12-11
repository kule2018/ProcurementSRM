import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { SrmReturn } from './entities/srm-return.entity';
import { SrmReturnItem } from './entities/srm-return-item.entity';
import { SrmQualityIssue } from './entities/srm-quality-issue.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmPurchaseOrderItem } from './entities/srm-purchase-order-item.entity';
import { SrmReceipt } from './entities/srm-receipt.entity';
import { SrmReceiptItem } from './entities/srm-receipt-item.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';
import { NotificationService } from '../system/notification.service';
import { InventoryService } from './inventory.service';

/**
 * 退货与质量异常服务（B2）。
 *
 * 链路：
 *   收货 → 发现质量问题 → 登记质量异常 → 发起退货 → 退货审批 → 退货完成（库存回退）
 *
 * 退货数量校验：不能超过该订单明细的「已收数量 - 已退数量」。
 */
@Injectable()
export class ReturnService {
  constructor(
    @InjectRepository(SrmReturn) private readonly returnRepo: Repository<SrmReturn>,
    @InjectRepository(SrmReturnItem) private readonly itemRepo: Repository<SrmReturnItem>,
    @InjectRepository(SrmQualityIssue)
    private readonly issueRepo: Repository<SrmQualityIssue>,
    @InjectRepository(SrmPurchaseOrder) private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmPurchaseOrderItem)
    private readonly orderItemRepo: Repository<SrmPurchaseOrderItem>,
    @InjectRepository(SrmReceipt) private readonly receiptRepo: Repository<SrmReceipt>,
    @InjectRepository(SrmReceiptItem)
    private readonly receiptItemRepo: Repository<SrmReceiptItem>,
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
    private readonly inventory: InventoryService,
    private readonly notification: NotificationService,
  ) {}

  // ---------------------------------------------------------------
  // 一、退货单
  // ---------------------------------------------------------------

  async returnPage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    supplierId?: number;
    orderId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.returnRepo.createQueryBuilder('r');
    if (query.keyword) {
      qb.andWhere('(r.returnNo LIKE :kw OR r.orderNo LIKE :kw OR r.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    if (query.supplierId) {
      qb.andWhere('r.supplierId = :supplierId', { supplierId: query.supplierId });
    }
    if (query.orderId) qb.andWhere('r.orderId = :orderId', { orderId: query.orderId });
    const [list, total] = await qb
      .orderBy('r.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async returnDetail(id: number) {
    const ret = await this.returnRepo.findOne({ where: { id } });
    if (!ret) throw new NotFoundException('退货单不存在');
    const items = await this.itemRepo.find({
      where: { returnId: id },
      order: { sort: 'ASC', id: 'ASC' },
    });
    return { ...ret, items };
  }

  /** 可退数量：某订单各明细的「已收 - 已退」 */
  async returnableItems(orderId: number) {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');

    const orderItems = await this.orderItemRepo.find({
      where: { orderId },
      order: { sort: 'ASC' },
    });

    // 已退数量汇总
    const returned = await this.itemRepo
      .createQueryBuilder('ri')
      .innerJoin(SrmReturn, 'r', 'r.id = ri.returnId')
      .where('r.orderId = :orderId', { orderId })
      .andWhere("r.status IN ('APPROVED','COMPLETED')")
      .select('ri.orderItemId', 'orderItemId')
      .addSelect('COALESCE(SUM(ri.returnQty), 0)', 'returnedQty')
      .groupBy('ri.orderItemId')
      .getRawMany();
    const returnedMap = new Map(
      returned.map((r) => [Number(r.orderItemId), Number(r.returnedQty)]),
    );

    return orderItems.map((it) => {
      const received = Number(it.receivedQty ?? 0);
      const alreadyReturned = returnedMap.get(it.id) ?? 0;
      return {
        orderItemId: it.id,
        materialId: it.materialId,
        materialCode: it.materialCode,
        materialName: it.materialName,
        spec: it.spec,
        unit: it.unit,
        quantity: Number(it.quantity),
        receivedQty: received,
        returnedQty: alreadyReturned,
        returnableQty: Math.max(0, received - alreadyReturned),
        price: Number(it.price ?? 0),
      };
    });
  }

  /** 创建退货单 */
  async create(data: any, user: LoginUser) {
    const order = await this.orderRepo.findOne({ where: { id: data.orderId } });
    if (!order) throw new NotFoundException('订单不存在');
    if (!['TO_SHIP', 'PARTIAL', 'COMPLETED'].includes(order.status)) {
      throw new BusinessException('只有已发货或已完成的订单可以发起退货');
    }

    const items = Array.isArray(data.items) ? data.items : [];
    if (!items.length) throw new BusinessException('退货明细不能为空');

    const returnNo = await this.noGen.generate(
      NO_PREFIX.RETURN,
      'srm_return',
      'return_no',
    );

    return this.dataSource.transaction(async (manager) => {
      const snapshots: any[] = [];
      let totalQty = 0;
      let totalAmount = 0;

      for (const item of items) {
        const orderItem = await manager.findOne(SrmPurchaseOrderItem, {
          where: { id: item.orderItemId },
        });
        if (!orderItem) {
          throw new BusinessException(`订单明细不存在（id=${item.orderItemId}）`);
        }
        const returnQty = Number(item.returnQty ?? 0);
        if (returnQty <= 0) {
          throw new BusinessException(`物料「${orderItem.materialName}」的退货数量必须大于 0`);
        }
        const received = Number(orderItem.receivedQty ?? 0);
        if (returnQty > received) {
          throw new BusinessException(
            `物料「${orderItem.materialName}」退货数量 ${returnQty} 超过已收数量 ${received}`,
          );
        }

        const price = Number(orderItem.price ?? 0);
        const lineAmount = Math.round(returnQty * price * 100) / 100;
        totalQty += returnQty;
        totalAmount += lineAmount;

        snapshots.push({
          orderItemId: orderItem.id,
          materialId: orderItem.materialId,
          materialCode: orderItem.materialCode,
          materialName: orderItem.materialName,
          spec: orderItem.spec,
          unit: orderItem.unit,
          returnQty,
          price,
          lineAmount,
          reason: item.reason ?? data.reason ?? null,
          sort: snapshots.length + 1,
        });
      }

      const saved = await manager.save(
        SrmReturn,
        manager.create(SrmReturn, {
          returnNo,
          orderId: order.id,
          orderNo: order.orderNo,
          receiptId: data.receiptId ?? null,
          receiptNo: data.receiptNo ?? null,
          supplierId: order.supplierId,
          supplierName: order.supplierName,
          reasonType: data.reasonType ?? 'OTHER',
          reason: data.reason ?? null,
          totalQty,
          totalAmount: Math.round(totalAmount * 100) / 100,
          status: 'DRAFT',
          claimAmount: Number(data.claimAmount ?? 0),
          applyUserId: user.userId,
          applyUserName: user.nickname,
          remark: data.remark ?? null,
        }),
      );

      await manager.save(
        SrmReturnItem,
        snapshots.map((s) => manager.create(SrmReturnItem, { ...s, returnId: saved.id })),
      );

      return this.returnDetail(saved.id);
    });
  }

  /** 提交退货审批 */
  async submit(id: number, user: LoginUser) {
    const ret = await this.returnRepo.findOne({ where: { id } });
    if (!ret) throw new NotFoundException('退货单不存在');
    if (ret.status !== 'DRAFT' && ret.status !== 'REJECTED') {
      throw new BusinessException('只有草稿或已驳回的退货单可以提交');
    }
    const count = await this.itemRepo.count({ where: { returnId: id } });
    if (count === 0) throw new BusinessException('退货明细为空，无法提交');

    await this.returnRepo.update(
      { id, status: ret.status },
      { status: 'APPROVING' },
    );
    await this.notification.notifyAdmins({
      title: `退货待审批：${ret.returnNo}`,
      content: `${user.nickname} 发起退货「${ret.returnNo}」，供应商 ${ret.supplierName}，金额 ¥${Number(ret.totalAmount).toFixed(2)}，请审批。`,
      type: 'APPROVE',
      bizType: 'RETURN',
      bizId: id,
      bizNo: ret.returnNo,
    });
    return this.returnDetail(id);
  }

  /** 退货审批 */
  async approve(id: number, user: LoginUser, approved: boolean, remark?: string) {
    const ret = await this.returnRepo.findOne({ where: { id } });
    if (!ret) throw new NotFoundException('退货单不存在');
    if (ret.status !== 'APPROVING') {
      throw new BusinessException('只有审批中的退货单可以审批');
    }
    await this.returnRepo.update(
      { id, status: 'APPROVING' },
      {
        status: approved ? 'APPROVED' : 'REJECTED',
        approveUserId: user.userId,
        approveTime: new Date(),
        approveRemark: remark ?? null,
      },
    );
    if (!approved) {
      await this.notification.send({
        userId: ret.applyUserId ?? 0,
        title: `退货被驳回：${ret.returnNo}`,
        content: `退货单「${ret.returnNo}」被驳回。${remark ?? ''}`,
        type: 'APPROVE',
        bizType: 'RETURN',
        bizId: id,
        bizNo: ret.returnNo,
      });
    }
    return this.returnDetail(id);
  }

  /**
   * 退货完成：库存回退（出库），并回写订单明细的已收数量。
   */
  async complete(id: number, user: LoginUser) {
    const ret = await this.returnRepo.findOne({ where: { id } });
    if (!ret) throw new NotFoundException('退货单不存在');
    if (ret.status !== 'APPROVED') {
      throw new BusinessException('只有已通过的退货单可以完成');
    }

    const items = await this.itemRepo.find({
      where: { returnId: id },
      order: { sort: 'ASC' },
    });
    if (!items.length) throw new BusinessException('退货明细为空');

    await this.dataSource.transaction(async (manager) => {
      for (const it of items) {
        // 库存出库
        await this.inventory.changeStock({
          materialId: it.materialId,
          quantity: Number(it.returnQty),
          direction: 'OUT',
          bizType: 'RETURN',
          bizId: id,
          bizNo: ret.returnNo,
          unitPrice: it.price,
          operatorId: user.userId,
          operatorName: user.nickname,
          remark: `退货单 ${ret.returnNo} 出库`,
        });

        // 回写订单明细已收数量
        if (it.orderItemId) {
          const orderItem = await manager.findOne(SrmPurchaseOrderItem, {
            where: { id: it.orderItemId },
          });
          if (orderItem) {
            const newReceived = Math.max(
              0,
              Number(orderItem.receivedQty ?? 0) - Number(it.returnQty),
            );
            await manager.update(SrmPurchaseOrderItem, orderItem.id, {
              receivedQty: newReceived,
            });
          }
        }
      }

      await manager.update(SrmReturn, id, {
        status: 'COMPLETED',
        finishTime: new Date(),
      });
    });

    // 订单可能因退货回到「部分到货」
    await this.refreshOrderStatus(ret.orderId);
    return this.returnDetail(id);
  }

  /** 退货后刷新订单状态 */
  private async refreshOrderStatus(orderId?: number) {
    if (!orderId) return;
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) return;
    const items = await this.orderItemRepo.find({ where: { orderId } });
    if (!items.length) return;
    const allReceived = items.every(
      (it) => Number(it.receivedQty ?? 0) >= Number(it.quantity),
    );
    const anyReceived = items.some((it) => Number(it.receivedQty ?? 0) > 0);
    const nextStatus = allReceived ? 'COMPLETED' : anyReceived ? 'PARTIAL' : 'TO_SHIP';
    await this.orderRepo.update(
      { id: orderId, status: In(['TO_SHIP', 'PARTIAL', 'COMPLETED']) },
      { status: nextStatus },
    );
  }

  // ---------------------------------------------------------------
  // 二、质量异常
  // ---------------------------------------------------------------

  async issuePage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    severity?: string;
    supplierId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.issueRepo.createQueryBuilder('q');
    if (query.keyword) {
      qb.andWhere('(q.issueNo LIKE :kw OR q.materialName LIKE :kw OR q.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('q.status = :status', { status: query.status });
    if (query.severity) qb.andWhere('q.severity = :severity', { severity: query.severity });
    if (query.supplierId) {
      qb.andWhere('q.supplierId = :supplierId', { supplierId: query.supplierId });
    }
    const [list, total] = await qb
      .orderBy('q.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async issueDetail(id: number) {
    const issue = await this.issueRepo.findOne({ where: { id } });
    if (!issue) throw new NotFoundException('质量异常单不存在');
    return issue;
  }

  /** 登记质量异常 */
  async createIssue(data: any, user: LoginUser) {
    const issueNo = await this.noGen.generate(
      NO_PREFIX.QUALITY,
      'srm_quality_issue',
      'issue_no',
    );
    const issue = await this.issueRepo.save(
      this.issueRepo.create({
        issueNo,
        receiptId: data.receiptId ?? null,
        receiptNo: data.receiptNo ?? null,
        orderId: data.orderId ?? null,
        materialId: data.materialId,
        materialCode: data.materialCode ?? null,
        materialName: data.materialName ?? null,
        supplierId: data.supplierId,
        supplierName: data.supplierName ?? null,
        issueType: data.issueType ?? 'QUALITY',
        severity: data.severity ?? 'MEDIUM',
        description: data.description ?? null,
        quantity: data.quantity ?? null,
        status: 'OPEN',
        responsibility: data.responsibility ?? null,
        claimAmount: Number(data.claimAmount ?? 0),
        reportUserId: user.userId,
        reportUserName: user.nickname,
      }),
    );

    // 通知供应商负责人采购员
    const supplier = await this.supplierRepo.findOne({
      where: { id: issue.supplierId },
    });
    if (supplier?.buyerId) {
      await this.notification.send({
        userId: supplier.buyerId,
        title: `质量异常待处理：${issue.issueNo}`,
        content: `供应商「${supplier.name}」的物料「${issue.materialName}」出现质量问题（${issue.severity}），请跟进处理。`,
        type: 'QUALITY',
        bizType: 'QUALITY',
        bizId: issue.id,
        bizNo: issue.issueNo,
      });
    }
    return this.issueDetail(issue.id);
  }

  /** 处理质量异常 */
  async handleIssue(
    id: number,
    data: { status?: string; responsibility?: string; claimAmount?: number; solution?: string },
    user: LoginUser,
  ) {
    const issue = await this.issueRepo.findOne({ where: { id } });
    if (!issue) throw new NotFoundException('质量异常单不存在');
    if (issue.status === 'CLOSED') {
      throw new BusinessException('质量异常单已关闭');
    }
    const nextStatus = data.status ?? 'INVESTIGATING';
    await this.issueRepo.update(
      { id, status: issue.status },
      {
        status: nextStatus,
        responsibility: data.responsibility ?? issue.responsibility,
        claimAmount:
          data.claimAmount !== undefined ? Number(data.claimAmount) : issue.claimAmount,
        solution: data.solution ?? issue.solution,
        closeTime: nextStatus === 'CLOSED' ? new Date() : null,
      },
    );
    return this.issueDetail(id);
  }

  /**
   * 质量异常统计：按供应商与问题类型。
   * 这是供应商绩效（质量分）的数据来源。
   */
  async issueStatistics(query: { startDate?: string; endDate?: string }) {
    const qb = this.issueRepo.createQueryBuilder('q');
    if (query.startDate) {
      qb.andWhere('q.create_time >= :start', { start: query.startDate });
    }
    if (query.endDate) {
      qb.andWhere('q.create_time <= :end', { end: query.endDate });
    }
    const bySupplier = await qb
      .select('q.supplierId', 'supplierId')
      .addSelect('q.supplierName', 'supplierName')
      .addSelect('COUNT(*) AS cnt')
      .addSelect(
        "SUM(CASE WHEN q.severity = 'HIGH' THEN 1 ELSE 0 END)",
        'highCount',
      )
      .addSelect('COALESCE(SUM(q.claimAmount), 0)', 'claimAmount')
      .groupBy('q.supplierId')
      .addGroupBy('q.supplierName')
      .orderBy('cnt', 'DESC')
      .getRawMany();

    const byType = await this.issueRepo
      .createQueryBuilder('q')
      .select('q.issueType', 'issueType')
      .addSelect('COUNT(*) AS cnt')
      .groupBy('q.issueType')
      .orderBy('cnt', 'DESC')
      .getRawMany();

    return { bySupplier, byType };
  }
}

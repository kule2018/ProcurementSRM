import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { SrmReceipt } from './entities/srm-receipt.entity';
import { SrmReceiptItem } from './entities/srm-receipt-item.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmPurchaseOrderItem } from './entities/srm-purchase-order-item.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';
import { buildExcel } from '../../common/excel-export';
import { round2 } from './purchase-request.service';
import { DataScopeService } from '../../common/data-scope';

@Injectable()
export class ReceiptService {
  constructor(
    @InjectRepository(SrmReceipt) private readonly repo: Repository<SrmReceipt>,
    @InjectRepository(SrmReceiptItem) private readonly itemRepo: Repository<SrmReceiptItem>,
    @InjectRepository(SrmPurchaseOrder) private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmPurchaseOrderItem)
    private readonly orderItemRepo: Repository<SrmPurchaseOrderItem>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
    private readonly dataScope: DataScopeService,
  ) {}

  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    orderId?: number;
  }, user?: LoginUser) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.repo.createQueryBuilder('r');
    if (query.keyword) {
      qb.andWhere('(r.receiptNo LIKE :kw OR r.orderNo LIKE :kw OR r.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.orderId) qb.andWhere('r.orderId = :orderId', { orderId: query.orderId });
    if (user) {
      this.dataScope.apply(qb, 'r', user, ['receiver_id']);
    }
    const [list, total] = await qb
      .orderBy('r.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 导出收货台账 */
  async exportExcel(query: {
    keyword?: string;
    orderId?: number;
    ids?: number[];
  }, user?: LoginUser) {
    const qb = this.repo.createQueryBuilder('r');
    if (query.keyword) {
      qb.andWhere('(r.receiptNo LIKE :kw OR r.orderNo LIKE :kw OR r.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.orderId) qb.andWhere('r.orderId = :orderId', { orderId: query.orderId });
    // 按勾选的 id 批量导出
    if (query.ids?.length) {
      qb.andWhere('r.id IN (:...ids)', { ids: query.ids });
    }
    // 导出同样受数据权限约束
    if (user) {
      this.dataScope.apply(qb, 'r', user, ['receiver_id']);
    }
    const list = await qb.orderBy('r.id', 'DESC').getMany();

    return buildExcel(
      '收货台账',
      [
        { header: '收货单号', key: 'receiptNo', width: 18 },
        { header: '订单单号', key: 'orderNo', width: 18 },
        { header: '供应商', key: 'supplierName', width: 26 },
        { header: '收货人', key: 'receiverName', width: 12 },
        { header: '收货金额', key: 'totalAmount', width: 14 },
        { header: '收货时间', key: 'createTime', width: 20 },
        { header: '备注', key: 'remark', width: 30 },
      ],
      list,
      '收货台账',
    );
  }

  async detail(id: number, user?: LoginUser) {
    const receipt = await this.repo.findOne({ where: { id } });
    if (!receipt) throw new NotFoundException('收货单不存在');
    if (user && !this.dataScope.canOperate(user, [receipt.receiverId])) {
      throw new NotFoundException('收货单不存在');
    }
    const items = await this.itemRepo.find({
      where: { receiptId: id },
      order: { id: 'ASC' },
    });
    return { ...receipt, items };
  }

  /**
   * 登记收货。
   *
   * - 只能对「待发货 / 部分到货」的订单登记收货
   * - 整单收货即一次收完剩余未收数量
   * - 收货明细写入物料与价格快照
   * - 回写订单明细累计收货数量
   * - 全部收齐自动把订单置为「已完成」，否则置为「部分到货」
   * - 主表、明细、订单状态三处更新放在同一个事务里
   */
  async create(data: any, user: LoginUser) {
    const orderId = data.orderId;
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('采购订单不存在');
    if (!['TO_SHIP', 'PARTIAL'].includes(order.status)) {
      throw new BusinessException(
        '只有「待发货」或「部分到货」状态的订单可以登记收货',
      );
    }

    const orderItems = await this.orderItemRepo.find({
      where: { orderId },
      order: { sort: 'ASC', id: 'ASC' },
    });
    if (!orderItems.length) {
      throw new BusinessException('该订单没有明细，无法收货');
    }

    // 传入的收货明细：orderItemId + quantity；不传则整单收货剩余数量
    let inputItems: Array<{ orderItemId: number; quantity: number }> = [];
    if (Array.isArray(data.items) && data.items.length) {
      inputItems = data.items.map((it: any) => ({
        orderItemId: Number(it.orderItemId),
        quantity: Number(it.quantity ?? 0),
      }));
    } else {
      inputItems = orderItems.map((it) => ({
        orderItemId: it.id,
        quantity: Number(it.quantity) - Number(it.receivedQty ?? 0),
      }));
    }

    for (const item of inputItems) {
      if (item.quantity <= 0) {
        throw new BusinessException('收货数量必须大于 0');
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const receiptNo = await this.noGen.generate(
        NO_PREFIX.RECEIPT,
        'srm_receipt',
        'receipt_no',
      );

      // 逐行校验并准备快照
      const snapshots: any[] = [];
      let total = 0;
      const newReceived = new Map<number, number>();

      for (const item of inputItems) {
        const orderItem = orderItems.find((i) => i.id === item.orderItemId);
        if (!orderItem) {
          throw new BusinessException('收货明细与订单明细不匹配');
        }
        const received = Number(orderItem.receivedQty ?? 0);
        const remain = Number(orderItem.quantity) - received;
        if (item.quantity > remain) {
          throw new BusinessException(
            `物料「${orderItem.materialName}」收货数量超出未收数量（未收 ${remain}）`,
          );
        }
        const lineAmount = round2(item.quantity * Number(orderItem.price));
        total += lineAmount;
        newReceived.set(orderItem.id, received + item.quantity);
        snapshots.push({
          orderItemId: orderItem.id,
          materialId: orderItem.materialId,
          materialCode: orderItem.materialCode,
          materialName: orderItem.materialName,
          spec: orderItem.spec,
          unit: orderItem.unit,
          quantity: item.quantity,
          price: orderItem.price,
          lineAmount,
        });
      }

      const receipt = await manager.save(
        SrmReceipt,
        manager.create(SrmReceipt, {
          receiptNo,
          orderId,
          orderNo: order.orderNo,
          supplierId: order.supplierId,
          supplierName: order.supplierName,
          receiverId: user.userId,
          receiverName: user.nickname,
          status: 'RECEIVED',
          totalAmount: round2(total),
          remark: data.remark ?? null,
        }),
      );

      await manager.save(
        SrmReceiptItem,
        snapshots.map((s) => manager.create(SrmReceiptItem, { ...s, receiptId: receipt.id })),
      );

      // 回写订单明细累计收货数量
      for (const [orderItemId, qty] of newReceived.entries()) {
        await manager.update(SrmPurchaseOrderItem, orderItemId, { receivedQty: qty });
      }

      // 判断订单状态：全部收齐 → 已完成，否则 → 部分到货
      let allDone = true;
      for (const orderItem of orderItems) {
        const received = newReceived.get(orderItem.id) ?? Number(orderItem.receivedQty ?? 0);
        if (received < Number(orderItem.quantity)) {
          allDone = false;
          break;
        }
      }
      const nextStatus = allDone ? 'COMPLETED' : 'PARTIAL';
      await manager.update(SrmPurchaseOrder, orderId, { status: nextStatus });

      return {
        receiptId: receipt.id,
        receiptNo,
        orderId,
        orderStatus: nextStatus,
        totalAmount: round2(total),
      };
    });
  }

  async remove(id: number) {
    const receipt = await this.repo.findOne({ where: { id } });
    if (!receipt) throw new NotFoundException('收货单不存在');
    await this.repo.softDelete(id);
  }
}

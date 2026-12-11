import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmAsn } from './entities/srm-asn.entity';
import { SrmAsnItem } from './entities/srm-asn-item.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmPurchaseOrderItem } from './entities/srm-purchase-order-item.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';

/** ASN 单号前缀（constants.ts 为共享文件，此处不改动） */
const ASN_NO_PREFIX = 'ASN';
/** 允许创建 / 发货的订单状态：待发货、部分到货 */
const SHIPPABLE_ORDER_STATUS = ['TO_SHIP', 'PARTIAL'];

function round4(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

function toDate(value: any): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * 发货通知单（ASN）与物流跟踪。
 *
 * - 创建时校验采购订单状态与订单明细剩余可发数量（扣除已收货、其它未取消 ASN 的占用）；
 * - 发货登记写入承运商/运单号/发货时间，并回写明细已发数量；
 * - 到货确认写入明细已收数量并把单据置为已到货（不重复写收货单/库存，避免双计）；
 * - 已取消单据不可再发货 / 到货。
 */
@Injectable()
export class AsnService {
  constructor(
    @InjectRepository(SrmAsn)
    private readonly asnRepo: Repository<SrmAsn>,
    @InjectRepository(SrmAsnItem)
    private readonly asnItemRepo: Repository<SrmAsnItem>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmPurchaseOrderItem)
    private readonly orderItemRepo: Repository<SrmPurchaseOrderItem>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
  ) {}

  /** 通知单分页 */
  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    orderId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.asnRepo.createQueryBuilder('a');
    if (query.keyword) {
      qb.andWhere(
        '(a.asnNo LIKE :kw OR a.orderNo LIKE :kw OR a.supplierName LIKE :kw OR a.trackingNo LIKE :kw)',
        { kw: `%${query.keyword}%` },
      );
    }
    if (query.status) qb.andWhere('a.status = :status', { status: query.status });
    if (query.orderId) qb.andWhere('a.orderId = :orderId', { orderId: Number(query.orderId) });
    const [list, total] = await qb
      .orderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 通知单详情（含明细） */
  async detail(id: number) {
    const asn = await this.findAsn(id);
    const items = await this.asnItemRepo.find({
      where: { asnId: id },
      order: { id: 'ASC' },
    });
    return { ...asn, items };
  }

  /**
   * 创建发货通知单。
   * data.items 不传时，按订单明细的未收数量整单生成。
   */
  async create(data: any, user?: LoginUser) {
    const orderId = Number(data?.orderId);
    if (!orderId) throw new BusinessException('请选择采购订单');

    const order = await this.assertOrderShippable(orderId);
    const orderItems = await this.orderItemRepo.find({
      where: { orderId },
      order: { sort: 'ASC', id: 'ASC' },
    });
    if (!orderItems.length) throw new BusinessException('该订单没有明细，无法创建发货通知');

    let inputItems: Array<{ orderItemId: number; quantity: number }> = [];
    if (Array.isArray(data.items) && data.items.length) {
      inputItems = data.items.map((it: any) => ({
        orderItemId: Number(it.orderItemId),
        quantity: Number(it.quantity ?? 0),
      }));
    } else {
      inputItems = orderItems
        .map((it) => ({
          orderItemId: it.id,
          quantity: round4(Number(it.quantity ?? 0) - Number(it.receivedQty ?? 0)),
        }))
        .filter((it) => it.quantity > 0);
    }
    if (!inputItems.length) throw new BusinessException('没有需要发货的明细');

    // 同一订单其它未取消 ASN 已通知的数量，避免重复通知
    const plannedRows = await this.asnItemRepo
      .createQueryBuilder('ai')
      .innerJoin(SrmAsn, 'a', 'a.id = ai.asnId')
      .select('ai.orderItemId', 'orderItemId')
      .addSelect('COALESCE(SUM(ai.quantity), 0)', 'plannedQty')
      .where('a.orderId = :orderId', { orderId })
      .andWhere('a.status <> :cancelled', { cancelled: 'CANCELLED' })
      .groupBy('ai.orderItemId')
      .getRawMany();
    const plannedMap = new Map<number, number>();
    for (const row of plannedRows) {
      plannedMap.set(Number(row.orderItemId), Number(row.plannedQty ?? 0));
    }

    const snapshots: SrmAsnItem[] = [];
    for (const input of inputItems) {
      const orderItem = orderItems.find((it) => it.id === input.orderItemId);
      if (!orderItem) throw new BusinessException('发货明细与采购订单明细不匹配');
      if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
        throw new BusinessException('发货数量必须大于 0');
      }
      const remain = round4(
        Number(orderItem.quantity ?? 0) -
          Number(orderItem.receivedQty ?? 0) -
          (plannedMap.get(orderItem.id) ?? 0),
      );
      if (input.quantity > remain) {
        throw new BusinessException(
          `物料「${orderItem.materialName || orderItem.materialCode}」超出可通知数量（剩余 ${remain}）`,
        );
      }
      snapshots.push(
        this.asnItemRepo.create({
          orderItemId: orderItem.id,
          materialCode: orderItem.materialCode ?? null,
          materialName: orderItem.materialName ?? null,
          quantity: round4(input.quantity),
          shippedQty: 0,
          receivedQty: 0,
        }),
      );
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      const asnNo = await this.noGen.generate(ASN_NO_PREFIX, 'srm_asn', 'asn_no');
      const asn = await manager.save(
        SrmAsn,
        manager.create(SrmAsn, {
          asnNo,
          orderId,
          orderNo: order.orderNo,
          supplierId: order.supplierId,
          supplierName: order.supplierName ?? null,
          status: 'PENDING',
          carrier: data.carrier ?? null,
          trackingNo: data.trackingNo ?? null,
          expectedArrival: toDate(data.expectedArrival),
          remark: data.remark ?? null,
          tenantId: user?.tenantId ?? 0,
        }),
      );
      await manager.save(
        SrmAsnItem,
        snapshots.map((it) => {
          it.asnId = asn.id;
          it.tenantId = user?.tenantId ?? 0;
          return it;
        }),
      );
      return asn;
    });
    return this.detail(saved.id);
  }

  /** 发货登记：承运商 / 运单号 / 发货时间 */
  async ship(id: number, data: any, user?: LoginUser) {
    const asn = await this.findAsn(id);
    if (asn.status !== 'PENDING') {
      throw new BusinessException('只有「待发货」的发货通知单可以登记发货');
    }
    await this.assertOrderShippable(asn.orderId);

    const carrier = String(data?.carrier ?? asn.carrier ?? '').trim();
    const trackingNo = String(data?.trackingNo ?? asn.trackingNo ?? '').trim();
    if (!carrier || !trackingNo) throw new BusinessException('请填写承运商和物流运单号');

    const items = await this.asnItemRepo.find({ where: { asnId: id }, order: { id: 'ASC' } });
    if (!items.length) throw new BusinessException('发货通知单没有明细');

    const shipQtyMap = new Map<number, number>();
    if (Array.isArray(data?.items) && data.items.length) {
      for (const it of data.items) {
        const itemId = Number(it.id ?? it.asnItemId ?? it.orderItemId);
        const matched = items.find(
          (x) => x.id === itemId || x.orderItemId === itemId,
        );
        if (!matched) throw new BusinessException('发货明细不属于该通知单');
        shipQtyMap.set(matched.id, Number(it.shippedQty ?? it.quantity ?? 0));
      }
    } else {
      for (const it of items) shipQtyMap.set(it.id, Number(it.quantity ?? 0));
    }

    for (const it of items) {
      const qty = shipQtyMap.get(it.id) ?? 0;
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new BusinessException('发货数量必须大于 0');
      }
      if (qty > Number(it.quantity ?? 0)) {
        throw new BusinessException(
          `物料「${it.materialName || it.materialCode}」发货数量超出通知数量`,
        );
      }
    }

    await this.dataSource.transaction(async (manager) => {
      for (const it of items) {
        await manager.update(SrmAsnItem, it.id, { shippedQty: round4(shipQtyMap.get(it.id)) });
      }
      await manager.update(SrmAsn, id, {
        status: 'SHIPPED',
        carrier,
        trackingNo,
        shippedAt: toDate(data?.shippedAt) ?? new Date(),
        expectedArrival: data?.expectedArrival ? toDate(data.expectedArrival) : asn.expectedArrival,
        remark: data?.remark ?? asn.remark,
      });
    });
    return this.detail(id);
  }

  /** 到货确认：写明细已收数量；不重复生成收货单 / 库存流水 */
  async arrive(id: number, data: any, user?: LoginUser) {
    const asn = await this.findAsn(id);
    if (asn.status !== 'SHIPPED') {
      throw new BusinessException('只有「已发货」的发货通知单可以到货确认');
    }
    const items = await this.asnItemRepo.find({ where: { asnId: id }, order: { id: 'ASC' } });

    const receivedMap = new Map<number, number>();
    if (Array.isArray(data?.items) && data.items.length) {
      for (const it of data.items) {
        const itemId = Number(it.id ?? it.asnItemId ?? it.orderItemId);
        const matched = items.find(
          (x) => x.id === itemId || x.orderItemId === itemId,
        );
        if (!matched) throw new BusinessException('到货明细不属于该通知单');
        receivedMap.set(matched.id, Number(it.receivedQty ?? matched.shippedQty ?? 0));
      }
    } else {
      for (const it of items) receivedMap.set(it.id, Number(it.shippedQty ?? 0));
    }

    for (const it of items) {
      const qty = receivedMap.get(it.id) ?? 0;
      if (!Number.isFinite(qty) || qty < 0) throw new BusinessException('到货数量不能小于 0');
      if (qty > Number(it.shippedQty ?? 0)) {
        throw new BusinessException(
          `物料「${it.materialName || it.materialCode}」到货数量超出已发货数量`,
        );
      }
    }

    await this.dataSource.transaction(async (manager) => {
      for (const it of items) {
        await manager.update(SrmAsnItem, it.id, { receivedQty: round4(receivedMap.get(it.id) ?? 0) });
      }
      await manager.update(SrmAsn, id, {
        status: 'ARRIVED',
        remark: data?.remark ?? asn.remark,
      });
    });
    return this.detail(id);
  }

  /** 取消通知单（待发货 / 已发货可取消，已到货不可取消） */
  async cancel(id: number, data?: any, user?: LoginUser) {
    const asn = await this.findAsn(id);
    if (!['PENDING', 'SHIPPED'].includes(asn.status)) {
      throw new BusinessException('当前状态不能取消发货通知单');
    }
    const reason = String(data?.reason ?? data?.remark ?? '').trim();
    await this.asnRepo.update(id, {
      status: 'CANCELLED',
      remark: reason ? `${asn.remark ? `${asn.remark}；` : ''}取消原因：${reason}` : asn.remark,
    });
    return this.detail(id);
  }

  private async findAsn(id: number): Promise<SrmAsn> {
    const asn = await this.asnRepo.findOne({ where: { id } });
    if (!asn) throw new BusinessException('发货通知单不存在');
    return asn;
  }

  private async assertOrderShippable(orderId: number): Promise<SrmPurchaseOrder> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new BusinessException('采购订单不存在');
    if (!SHIPPABLE_ORDER_STATUS.includes(order.status)) {
      throw new BusinessException('只有「待发货」或「部分到货」状态的订单可以创建 / 登记发货');
    }
    return order;
  }
}

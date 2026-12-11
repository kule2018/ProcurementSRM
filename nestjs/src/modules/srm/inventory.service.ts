import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmInventory } from './entities/srm-inventory.entity';
import { SrmInventoryTxn } from './entities/srm-inventory-txn.entity';
import { SrmMaterial } from './entities/srm-material.entity';
import { SrmPurchaseOrderItem } from './entities/srm-purchase-order-item.entity';
import { BusinessException } from '../../common/business.exception';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';

/**
 * 库存服务（B3）。
 *
 * 核心规则：
 * - 库存变动必须在事务里完成，且「写流水」与「改台账」同时提交；
 * - 流水记录变动前后数量，便于追溯；
 * - 台账行不存在时自动创建（首次入库场景）；
 * - 占用（LOCK）与释放（UNLOCK）用于订单已下未收的量。
 */
@Injectable()
export class InventoryService {
  private readonly logger = new Logger('Inventory');

  constructor(
    @InjectRepository(SrmInventory)
    private readonly inventoryRepo: Repository<SrmInventory>,
    @InjectRepository(SrmInventoryTxn)
    private readonly txnRepo: Repository<SrmInventoryTxn>,
    @InjectRepository(SrmMaterial)
    private readonly materialRepo: Repository<SrmMaterial>,
    @InjectRepository(SrmPurchaseOrderItem)
    private readonly orderItemRepo: Repository<SrmPurchaseOrderItem>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
  ) {}

  /** 库存台账分页 */
  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    warehouse?: string;
    onlyShortage?: boolean;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.inventoryRepo.createQueryBuilder('i');
    if (query.keyword) {
      qb.andWhere('(i.materialCode LIKE :kw OR i.materialName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.warehouse) qb.andWhere('i.warehouse = :wh', { wh: query.warehouse });
    // 只看低于安全库存的
    if (query.onlyShortage) {
      qb.andWhere('i.quantity < i.safetyStock');
    }
    const [list, total] = await qb
      .orderBy('i.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 库存流水分页 */
  async txnPage(query: {
    page?: number;
    pageSize?: number;
    materialId?: number;
    bizType?: string;
    bizId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.txnRepo.createQueryBuilder('t');
    if (query.materialId) {
      qb.andWhere('t.materialId = :materialId', { materialId: query.materialId });
    }
    if (query.bizType) qb.andWhere('t.bizType = :bizType', { bizType: query.bizType });
    if (query.bizId) qb.andWhere('t.bizId = :bizId', { bizId: query.bizId });
    const [list, total] = await qb
      .orderBy('t.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 某物料的库存 */
  async detail(materialId: number, warehouse = '默认仓库') {
    const row = await this.inventoryRepo.findOne({
      where: { materialId, warehouse },
    });
    if (!row) {
      const material = await this.materialRepo.findOne({ where: { id: materialId } });
      if (!material) throw new NotFoundException('物料不存在');
      return {
        ...material,
        materialId,
        warehouse,
        quantity: 0,
        lockedQty: 0,
        availableQty: 0,
        unit: material.unit,
        safetyStock: material.safetyStock ?? 0,
      };
    }
    return row;
  }

  /**
   * 库存变动（通用入口）。
   *
   * @param direction IN入库 OUT出库 LOCK占用 UNLOCK释放
   */
  async changeStock(params: {
    materialId: number;
    quantity: number;
    direction: 'IN' | 'OUT' | 'LOCK' | 'UNLOCK';
    bizType: string;
    bizId?: number;
    bizNo?: string;
    unitPrice?: number;
    operatorId?: number;
    operatorName?: string;
    warehouse?: string;
    remark?: string;
  }) {
    const qty = Number(params.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new BusinessException('库存变动数量必须大于 0');
    }
    const warehouse = params.warehouse ?? '默认仓库';

    const material = await this.materialRepo.findOne({
      where: { id: params.materialId },
    });
    if (!material) throw new BusinessException(`物料不存在（id=${params.materialId}）`);

    return this.dataSource.transaction(async (manager) => {
      // 行锁：避免并发读写导致数量算错
      const rows = await manager.query(
        `SELECT id, quantity, locked_qty FROM srm_inventory
         WHERE material_id = ? AND warehouse = ? AND deleted IS NULL
         FOR UPDATE`,
        [params.materialId, warehouse],
      );

      let inventoryId: number;
      let beforeQty = 0;
      let beforeLocked = 0;

      if (rows.length) {
        inventoryId = rows[0].id;
        beforeQty = Number(rows[0].quantity ?? 0);
        beforeLocked = Number(rows[0].locked_qty ?? 0);
      } else {
        // 首次：建台账行
        const saved = await manager.save(
          SrmInventory,
          manager.create(SrmInventory, {
            materialId: params.materialId,
            materialCode: material.code,
            materialName: material.name,
            warehouse,
            quantity: 0,
            lockedQty: 0,
            availableQty: 0,
            unit: material.unit,
            safetyStock: material.safetyStock ?? 0,
          }),
        );
        inventoryId = saved.id;
      }

      let afterQty = beforeQty;
      let afterLocked = beforeLocked;

      switch (params.direction) {
        case 'IN':
          afterQty = beforeQty + qty;
          break;
        case 'OUT':
          if (beforeQty - beforeLocked < qty) {
            throw new BusinessException(
              `物料「${material.name}」可用库存不足：可用 ${(beforeQty - beforeLocked).toFixed(3)}，本次出库 ${qty}`,
            );
          }
          afterQty = beforeQty - qty;
          break;
        case 'LOCK':
          if (beforeQty - beforeLocked < qty) {
            throw new BusinessException(
              `物料「${material.name}」可用库存不足，无法占用 ${qty}`,
            );
          }
          afterLocked = beforeLocked + qty;
          break;
        case 'UNLOCK':
          if (beforeLocked < qty) {
            throw new BusinessException(
              `物料「${material.name}」占用量不足，无法释放 ${qty}`,
            );
          }
          afterLocked = beforeLocked - qty;
          break;
        default:
          throw new BusinessException(`不支持的库存方向：${params.direction}`);
      }

      const afterAvailable = afterQty - afterLocked;

      await manager.update(SrmInventory, inventoryId, {
        quantity: afterQty,
        lockedQty: afterLocked,
        availableQty: afterAvailable,
        lastInTime: params.direction === 'IN' ? new Date() : undefined,
        lastOutTime: params.direction === 'OUT' ? new Date() : undefined,
      });

      const txnNo = await this.noGen.generate(
        NO_PREFIX.INVENTORY_TXN,
        'srm_inventory_txn',
        'txn_no',
      );
      await manager.save(
        SrmInventoryTxn,
        manager.create(SrmInventoryTxn, {
          txnNo,
          materialId: params.materialId,
          materialCode: material.code,
          materialName: material.name,
          warehouse,
          bizType: params.bizType,
          bizId: params.bizId ?? null,
          bizNo: params.bizNo ?? null,
          direction: params.direction,
          quantity: qty,
          beforeQty,
          afterQty,
          unitPrice: params.unitPrice ?? null,
          amount:
            params.unitPrice !== undefined && params.unitPrice !== null
              ? Math.round(qty * Number(params.unitPrice) * 100) / 100
              : null,
          operatorId: params.operatorId ?? null,
          operatorName: params.operatorName ?? null,
          remark: params.remark ?? null,
        }),
      );

      return {
        inventoryId,
        materialId: params.materialId,
        materialName: material.name,
        warehouse,
        beforeQty,
        afterQty,
        lockedQty: afterLocked,
        availableQty: afterAvailable,
      };
    });
  }

  /**
   * 收货入库：按收货明细逐条入库。
   */
  async inByReceipt(
    receiptId: number,
    receiptNo: string,
    items: Array<{ materialId: number; quantity: number; price?: number }>,
    operatorId?: number,
    operatorName?: string,
  ) {
    for (const it of items) {
      await this.changeStock({
        materialId: it.materialId,
        quantity: Number(it.quantity),
        direction: 'IN',
        bizType: 'RECEIPT',
        bizId: receiptId,
        bizNo: receiptNo,
        unitPrice: it.price,
        operatorId,
        operatorName,
        remark: `收货单 ${receiptNo} 入库`,
      });
    }
  }

  /**
   * 订单提交时占用库存。
   */
  async lockByOrder(
    orderId: number,
    orderNo: string,
    items: Array<{ materialId: number; quantity: number; price?: number }>,
    operatorId?: number,
    operatorName?: string,
  ) {
    for (const it of items) {
      await this.changeStock({
        materialId: it.materialId,
        quantity: Number(it.quantity),
        direction: 'LOCK',
        bizType: 'ORDER_LOCK',
        bizId: orderId,
        bizNo: orderNo,
        unitPrice: it.price,
        operatorId,
        operatorName,
        remark: `订单 ${orderNo} 占用库存`,
      });
    }
  }

  /**
   * 订单关闭/取消时释放占用。
   */
  async unlockByOrder(
    orderId: number,
    orderNo: string,
    items: Array<{ materialId: number; quantity: number }>,
    operatorId?: number,
    operatorName?: string,
  ) {
    for (const it of items) {
      await this.changeStock({
        materialId: it.materialId,
        quantity: Number(it.quantity),
        direction: 'UNLOCK',
        bizType: 'ORDER_UNLOCK',
        bizId: orderId,
        bizNo: orderNo,
        operatorId,
        operatorName,
        remark: `订单 ${orderNo} 释放库存占用`,
      });
    }
  }

  /** 库存预警：低于安全库存的物料 */
  async shortageList(limit = 50) {
    const qb = this.inventoryRepo
      .createQueryBuilder('i')
      .where('i.quantity < i.safetyStock')
      .orderBy('(i.safety_stock - i.quantity)', 'DESC')
      .take(limit);
    return qb.getMany();
  }

  /**
   * 某物料的可用库存（现有库存 - 已占用）。
   * 没有库存记录时返回 0。
   */
  async availableQty(materialId: number, warehouse = '默认仓库'): Promise<number> {
    const row = await this.inventoryRepo.findOne({
      where: { materialId, warehouse },
    });
    if (!row) return 0;
    return Number(row.quantity ?? 0) - Number(row.lockedQty ?? 0);
  }

  /** 盘点调整 */
  async adjust(
    materialId: number,
    targetQuantity: number,
    operatorId?: number,
    operatorName?: string,
    remark?: string,
  ) {
    const current = await this.inventoryRepo.findOne({
      where: { materialId, warehouse: '默认仓库' },
    });
    const before = Number(current?.quantity ?? 0);
    const target = Number(targetQuantity);
    if (!Number.isFinite(target) || target < 0) {
      throw new BusinessException('盘点后的库存数量不能小于 0');
    }
    const diff = target - before;
    if (diff === 0) {
      return { materialId, before, after: before, diff: 0 };
    }
    // 用 IN/OUT 表达调整，保证流水完整
    await this.changeStock({
      materialId,
      quantity: Math.abs(diff),
      direction: diff > 0 ? 'IN' : 'OUT',
      bizType: 'ADJUST',
      operatorId,
      operatorName,
      remark: remark ?? `盘点调整：${before} → ${target}`,
    });
    return { materialId, before, after: target, diff };
  }
}

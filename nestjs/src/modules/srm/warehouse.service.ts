import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmWarehouse } from './entities/srm-warehouse.entity';
import { SrmWarehouseLocation } from './entities/srm-warehouse-location.entity';
import { SrmStockCount } from './entities/srm-stock-count.entity';
import { SrmStockCountItem } from './entities/srm-stock-count-item.entity';
import { SrmInventory } from './entities/srm-inventory.entity';
import { SrmMaterial } from './entities/srm-material.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';

/** 盘点单号前缀（constants.ts 为共享文件，此处不改动） */
const COUNT_NO_PREFIX = 'SC';

function round4(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

/**
 * 仓库/库位主数据 + 盘点 + 安全库存预警。
 *
 * - 仓库、库位均软删除；仓库下有库位时禁止直接删除仓库；
 * - 盘点单从草稿开始，添加明细时按账面库存生成 bookQty / difference；
 * - 提交盘点在事务中按差异更新 srm_inventory（数量以实盘为准，同时重算可用量）。
 */
@Injectable()
export class WarehouseService {
  constructor(
    @InjectRepository(SrmWarehouse)
    private readonly warehouseRepo: Repository<SrmWarehouse>,
    @InjectRepository(SrmWarehouseLocation)
    private readonly locationRepo: Repository<SrmWarehouseLocation>,
    @InjectRepository(SrmStockCount)
    private readonly countRepo: Repository<SrmStockCount>,
    @InjectRepository(SrmStockCountItem)
    private readonly countItemRepo: Repository<SrmStockCountItem>,
    @InjectRepository(SrmInventory)
    private readonly inventoryRepo: Repository<SrmInventory>,
    @InjectRepository(SrmMaterial)
    private readonly materialRepo: Repository<SrmMaterial>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------
  // 仓库
  // ---------------------------------------------------------------

  async pageWarehouses(query: { page?: number; pageSize?: number; keyword?: string; status?: string }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.warehouseRepo.createQueryBuilder('w');
    if (query.keyword) {
      qb.andWhere('(w.code LIKE :kw OR w.name LIKE :kw OR w.address LIKE :kw OR w.manager LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('w.status = :status', { status: query.status });
    const [list, total] = await qb
      .orderBy('w.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async warehouseDetail(id: number) {
    return this.findWarehouse(id);
  }

  async createWarehouse(data: any, user?: LoginUser) {
    const code = String(data?.code ?? '').trim();
    if (!code) throw new BusinessException('仓库编码不能为空');
    if (!String(data?.name ?? '').trim()) throw new BusinessException('仓库名称不能为空');
    if (await this.warehouseRepo.findOne({ where: { code } })) {
      throw new BusinessException(`仓库编码「${code}」已存在`);
    }
    return this.warehouseRepo.save(
      this.warehouseRepo.create({
        code,
        name: String(data.name).trim(),
        address: data.address ?? null,
        manager: data.manager ?? null,
        status: data.status ?? 'ENABLED',
        remark: data.remark ?? null,
        tenantId: user?.tenantId ?? 0,
      }),
    );
  }

  async updateWarehouse(id: number, data: any) {
    const warehouse = await this.findWarehouse(id);
    const code = data?.code === undefined ? warehouse.code : String(data.code).trim();
    if (!code) throw new BusinessException('仓库编码不能为空');
    if (code !== warehouse.code) {
      const exists = await this.warehouseRepo.findOne({ where: { code } });
      if (exists && exists.id !== id) throw new BusinessException(`仓库编码「${code}」已存在`);
    }
    await this.warehouseRepo.update(id, {
      code,
      name: data?.name === undefined ? warehouse.name : String(data.name).trim(),
      address: data?.address ?? warehouse.address,
      manager: data?.manager ?? warehouse.manager,
      status: data?.status ?? warehouse.status,
      remark: data?.remark ?? warehouse.remark,
    });
    return this.warehouseRepo.findOne({ where: { id } });
  }

  async removeWarehouse(id: number) {
    await this.findWarehouse(id);
    const locationCount = await this.locationRepo.count({ where: { warehouseId: id } });
    if (locationCount > 0) throw new BusinessException('仓库下存在库位，请先删除库位');
    await this.warehouseRepo.softDelete(id);
    return { removed: true };
  }

  // ---------------------------------------------------------------
  // 库位
  // ---------------------------------------------------------------

  async pageLocations(warehouseId: number, query: { page?: number; pageSize?: number; keyword?: string; status?: string }) {
    await this.findWarehouse(warehouseId);
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.locationRepo.createQueryBuilder('l');
    qb.where('l.warehouseId = :warehouseId', { warehouseId });
    if (query.keyword) {
      qb.andWhere('(l.code LIKE :kw OR l.name LIKE :kw)', { kw: `%${query.keyword}%` });
    }
    if (query.status) qb.andWhere('l.status = :status', { status: query.status });
    const [list, total] = await qb
      .orderBy('l.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async locationDetail(warehouseId: number, locationId: number) {
    const location = await this.locationRepo.findOne({ where: { id: locationId, warehouseId } });
    if (!location) throw new BusinessException('库位不存在');
    return location;
  }

  async createLocation(warehouseId: number, data: any, user?: LoginUser) {
    await this.findWarehouse(warehouseId);
    const code = String(data?.code ?? '').trim();
    if (!code) throw new BusinessException('库位编码不能为空');
    if (await this.locationRepo.findOne({ where: { warehouseId, code } })) {
      throw new BusinessException(`库位编码「${code}」在该仓库下已存在`);
    }
    return this.locationRepo.save(
      this.locationRepo.create({
        warehouseId,
        code,
        name: data?.name ?? null,
        status: data?.status ?? 'ENABLED',
        remark: data?.remark ?? null,
        tenantId: user?.tenantId ?? 0,
      }),
    );
  }

  async updateLocation(warehouseId: number, locationId: number, data: any) {
    const location = await this.locationDetail(warehouseId, locationId);
    const code = data?.code === undefined ? location.code : String(data.code).trim();
    if (!code) throw new BusinessException('库位编码不能为空');
    if (code !== location.code) {
      const exists = await this.locationRepo.findOne({ where: { warehouseId, code } });
      if (exists && exists.id !== locationId) {
        throw new BusinessException(`库位编码「${code}」在该仓库下已存在`);
      }
    }
    await this.locationRepo.update(locationId, {
      code,
      name: data?.name ?? location.name,
      status: data?.status ?? location.status,
      remark: data?.remark ?? location.remark,
    });
    return this.locationDetail(warehouseId, locationId);
  }

  async removeLocation(warehouseId: number, locationId: number) {
    await this.locationDetail(warehouseId, locationId);
    await this.locationRepo.softDelete(locationId);
    return { removed: true };
  }

  // ---------------------------------------------------------------
  // 盘点单
  // ---------------------------------------------------------------

  async pageStockCounts(query: { page?: number; pageSize?: number; keyword?: string; status?: string; warehouse?: string }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.countRepo.createQueryBuilder('c');
    if (query.keyword) {
      qb.andWhere('(c.countNo LIKE :kw OR c.warehouse LIKE :kw)', { kw: `%${query.keyword}%` });
    }
    if (query.status) qb.andWhere('c.status = :status', { status: query.status });
    if (query.warehouse) qb.andWhere('c.warehouse = :warehouse', { warehouse: query.warehouse });
    const [list, total] = await qb
      .orderBy('c.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async stockCountDetail(id: number) {
    const count = await this.findCount(id);
    const items = await this.countItemRepo.find({ where: { countId: id }, order: { id: 'ASC' } });
    return { ...count, items };
  }

  async createStockCount(data: any, user?: LoginUser) {
    let warehouse = String(data?.warehouse ?? '').trim();
    if (!warehouse && data?.warehouseId) {
      const wh = await this.findWarehouse(Number(data.warehouseId));
      warehouse = wh.code;
    }
    if (!warehouse) throw new BusinessException('请选择仓库');
    if (!(await this.warehouseRepo.findOne({ where: { code: warehouse } }))) {
      throw new BusinessException(`仓库编码「${warehouse}」不存在`);
    }
    const countNo = await this.noGen.generate(COUNT_NO_PREFIX, 'srm_stock_count', 'count_no');
    return this.countRepo.save(
      this.countRepo.create({
        countNo,
        warehouse,
        status: 'DRAFT',
        operatorId: user?.userId ?? data?.operatorId ?? null,
        countTime: null,
        remark: data?.remark ?? null,
        tenantId: user?.tenantId ?? 0,
      }),
    );
  }

  async updateStockCount(id: number, data: any) {
    const count = await this.findCount(id);
    if (count.status === 'DONE') throw new BusinessException('已完成的盘点单不能修改');
    if (data?.status && !['DRAFT', 'COUNTING'].includes(data.status)) {
      throw new BusinessException('请使用提交接口完成盘点');
    }
    await this.countRepo.update(id, {
      warehouse: data?.warehouse ?? count.warehouse,
      status: data?.status ?? count.status,
      remark: data?.remark ?? count.remark,
    });
    return this.findCount(id);
  }

  async removeStockCount(id: number) {
    const count = await this.findCount(id);
    if (count.status === 'DONE') throw new BusinessException('已完成的盘点单不能删除');
    await this.dataSource.transaction(async (manager) => {
      await manager.softDelete(SrmStockCountItem, { countId: id });
      await manager.softDelete(SrmStockCount, id);
    });
    return { removed: true };
  }

  /** 添加盘点明细：bookQty 默认取当前库存；difference = actualQty - bookQty */
  async addItems(id: number, items: any[], user?: LoginUser) {
    const count = await this.findCount(id);
    if (count.status === 'DONE') throw new BusinessException('已完成的盘点单不能添加明细');
    if (!Array.isArray(items) || !items.length) throw new BusinessException('请至少添加一条盘点明细');

    const prepared: SrmStockCountItem[] = [];
    for (const it of items) {
      const materialCode = String(it?.materialCode ?? '').trim();
      const materialId = it?.materialId ? Number(it.materialId) : null;
      if (!materialCode && !materialId) throw new BusinessException('请填写物料编码');

      const material = await this.materialRepo.findOne({
        where: materialId ? { id: materialId } : { code: materialCode },
      });
      if (!material) throw new BusinessException(`物料不存在：${materialCode || materialId}`);

      let inventory = await this.inventoryRepo.findOne({
        where: { materialId: material.id, warehouse: count.warehouse },
      });
      if (!inventory) {
        inventory = await this.inventoryRepo.findOne({
          where: { materialCode: material.code, warehouse: count.warehouse },
        });
      }

      const actualQty = Number(it?.actualQty ?? 0);
      if (!Number.isFinite(actualQty) || actualQty < 0) {
        throw new BusinessException(`物料「${material.name}」实盘数量不能小于 0`);
      }
      const bookQty =
        it?.bookQty === undefined || it?.bookQty === null || it?.bookQty === ''
          ? Number(inventory?.quantity ?? 0)
          : Number(it.bookQty);
      if (!Number.isFinite(bookQty) || bookQty < 0) {
        throw new BusinessException(`物料「${material.name}」账面数量不能小于 0`);
      }

      prepared.push(
        this.countItemRepo.create({
          countId: id,
          materialId: material.id,
          materialCode: material.code,
          materialName: String(it?.materialName || material.name),
          location: it?.location ?? inventory?.location ?? null,
          bookQty: round4(bookQty),
          actualQty: round4(actualQty),
          difference: round4(actualQty - bookQty),
          remark: it?.remark ?? null,
          tenantId: user?.tenantId ?? 0,
        }),
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.save(SrmStockCountItem, prepared);
      if (count.status === 'DRAFT') {
        await manager.update(SrmStockCount, id, { status: 'COUNTING' });
      }
    });
    return this.stockCountDetail(id);
  }

  /** 提交盘点：事务内按差异更新库存台账 */
  async submit(id: number, user?: LoginUser) {
    return this.dataSource.transaction(async (manager) => {
      const count = await manager.getRepository(SrmStockCount).findOne({ where: { id } });
      if (!count) throw new BusinessException('盘点单不存在');
      if (count.status === 'DONE') throw new BusinessException('该盘点单已提交');

      const items = await manager.getRepository(SrmStockCountItem).find({
        where: { countId: id },
        order: { id: 'ASC' },
      });
      if (!items.length) throw new BusinessException('盘点单没有明细，不能提交');

      let updatedCount = 0;
      for (const item of items) {
        const bookQty = Number(item.bookQty ?? 0);
        const actualQty = Number(item.actualQty ?? 0);
        const diff = round4(actualQty - bookQty);
        await manager.update(SrmStockCountItem, item.id, { difference: diff });
        if (Math.abs(diff) < 1e-9) continue;

        let inventory = await manager.getRepository(SrmInventory).findOne({
          where: { materialId: item.materialId, warehouse: count.warehouse },
        });
        if (!inventory && item.materialCode) {
          inventory = await manager.getRepository(SrmInventory).findOne({
            where: { materialCode: item.materialCode, warehouse: count.warehouse },
          });
        }
        if (!inventory) {
          const material = await manager.getRepository(SrmMaterial).findOne({
            where: { id: item.materialId },
          });
          if (!material) throw new BusinessException(`物料「${item.materialName}」不存在`);
          inventory = await manager.save(
            SrmInventory,
            manager.create(SrmInventory, {
              materialId: item.materialId,
              materialCode: material.code,
              materialName: material.name,
              warehouse: count.warehouse,
              location: item.location ?? null,
              quantity: 0,
              lockedQty: 0,
              availableQty: 0,
              unit: material.unit,
              safetyStock: material.safetyStock ?? 0,
            }),
          );
        }

        const lockedQty = Number(inventory.lockedQty ?? 0);
        await manager.update(SrmInventory, inventory.id, {
          quantity: round4(actualQty),
          availableQty: round4(actualQty - lockedQty),
          location: item.location ?? inventory.location,
          lastInTime: diff > 0 ? new Date() : inventory.lastInTime,
          lastOutTime: diff < 0 ? new Date() : inventory.lastOutTime,
        });
        updatedCount += 1;
      }

      await manager.update(SrmStockCount, id, {
        status: 'DONE',
        countTime: new Date(),
        operatorId: user?.userId ?? count.operatorId ?? null,
      });
      return {
        countId: id,
        countNo: count.countNo,
        itemCount: items.length,
        updatedCount,
      };
    });
  }

  /** 安全库存预警：现有库存 <= 安全库存 */
  async lowStock(limit = 100) {
    const take = Math.max(1, Math.min(Number(limit) || 100, 1000));
    return this.inventoryRepo
      .createQueryBuilder('i')
      .where('i.quantity <= i.safetyStock')
      .orderBy('(i.safety_stock - i.quantity)', 'DESC')
      .take(take)
      .getMany();
  }

  private async findWarehouse(id: number): Promise<SrmWarehouse> {
    const warehouse = await this.warehouseRepo.findOne({ where: { id } });
    if (!warehouse) throw new BusinessException('仓库不存在');
    return warehouse;
  }

  private async findCount(id: number): Promise<SrmStockCount> {
    const count = await this.countRepo.findOne({ where: { id } });
    if (!count) throw new BusinessException('盘点单不存在');
    return count;
  }
}

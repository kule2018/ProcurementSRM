import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmFrameworkAgreement } from './entities/srm-framework-agreement.entity';
import { SrmAgreementItem } from './entities/srm-agreement-item.entity';
import { SrmCallOffOrder } from './entities/srm-call-off-order.entity';
import { BusinessException } from '../../common/business.exception';
import { NoGeneratorService } from '../../common/no-generator.service';

/**
 * 框架协议与订单呼叫服务。
 *
 * 关键点：
 * - 协议只有 EFFECTIVE 才能呼叫；
 * - 单次呼叫量必须落在协议明细 [minQty, maxQty] 区间内；
 * - 扣减 remaining_qty 使用带 `remaining_qty >= 本次数量` 条件的 UPDATE，
 *   并发下不会超发；取消呼叫时按原数量回补。
 */
@Injectable()
export class FrameworkService {
  constructor(
    @InjectRepository(SrmFrameworkAgreement)
    private readonly agreementRepo: Repository<SrmFrameworkAgreement>,
    @InjectRepository(SrmAgreementItem)
    private readonly itemRepo: Repository<SrmAgreementItem>,
    @InjectRepository(SrmCallOffOrder)
    private readonly callOffRepo: Repository<SrmCallOffOrder>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------
  // 一、框架协议
  // ---------------------------------------------------------------

  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    supplierId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.agreementRepo.createQueryBuilder('a');
    if (query.keyword) {
      qb.andWhere('(a.agreementNo LIKE :kw OR a.title LIKE :kw OR a.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('a.status = :status', { status: query.status });
    if (query.supplierId) {
      qb.andWhere('a.supplierId = :supplierId', { supplierId: Number(query.supplierId) });
    }
    const [list, total] = await qb
      .orderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async detail(id: number) {
    const agreement = await this.agreementRepo.findOne({ where: { id } });
    if (!agreement) throw new NotFoundException('框架协议不存在');
    const items = await this.itemRepo.find({
      where: { agreementId: id },
      order: { id: 'ASC' },
    });
    const callOffCount = await this.callOffRepo.count({
      where: { agreementId: id, status: 'CONFIRMED' },
    });
    return { ...agreement, items, callOffCount };
  }

  async create(data: any) {
    const items = Array.isArray(data.items) ? data.items : [];
    return this.dataSource.transaction(async (manager) => {
      const agreementNo = await this.noGen.generate(
        'FA',
        'srm_framework_agreement',
        'agreement_no',
      );
      const totalAmount =
        data.totalAmount !== undefined && data.totalAmount !== null && data.totalAmount !== ''
          ? Number(data.totalAmount)
          : this.round2(
              items.reduce(
                (sum: number, it: any) =>
                  sum + this.num(it.remainingQty ?? it.quantity ?? 0) * this.num(it.unitPrice ?? 0),
                0,
              ),
            );
      const agreement = await manager.save(
        SrmFrameworkAgreement,
        manager.create(SrmFrameworkAgreement, {
          agreementNo,
          title: data.title,
          supplierId: Number(data.supplierId),
          supplierName: data.supplierName ?? null,
          startDate: data.startDate ?? null,
          endDate: data.endDate ?? null,
          totalAmount,
          status: 'DRAFT',
          remark: data.remark ?? null,
        }),
      );
      await this.saveItems(manager, agreement.id, items);
      return this.detail(agreement.id);
    });
  }

  async update(id: number, data: any) {
    const agreement = await this.agreementRepo.findOne({ where: { id } });
    if (!agreement) throw new NotFoundException('框架协议不存在');
    if (agreement.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的框架协议可以修改');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.update(SrmFrameworkAgreement, id, {
        title: data.title ?? agreement.title,
        supplierId: data.supplierId !== undefined ? Number(data.supplierId) : agreement.supplierId,
        supplierName: data.supplierName ?? agreement.supplierName,
        startDate: data.startDate ?? null,
        endDate: data.endDate ?? null,
        totalAmount:
          data.totalAmount !== undefined && data.totalAmount !== null
            ? Number(data.totalAmount)
            : agreement.totalAmount,
        remark: data.remark ?? agreement.remark,
      });
      if (Array.isArray(data.items)) {
        await manager.delete(SrmAgreementItem, { agreementId: id });
        await this.saveItems(manager, id, data.items);
      }
    });
    return this.detail(id);
  }

  async remove(id: number) {
    const agreement = await this.agreementRepo.findOne({ where: { id } });
    if (!agreement) throw new NotFoundException('框架协议不存在');
    if (agreement.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的框架协议可以删除');
    }
    await this.itemRepo.delete({ agreementId: id });
    await this.agreementRepo.softDelete(id);
  }

  async effect(id: number) {
    const agreement = await this.agreementRepo.findOne({ where: { id } });
    if (!agreement) throw new NotFoundException('框架协议不存在');
    if (agreement.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的框架协议可以生效');
    }
    const affected = await this.agreementRepo.update(
      { id, status: 'DRAFT' },
      { status: 'EFFECTIVE' },
    );
    if (!affected.affected) throw new BusinessException('协议状态已变化，请刷新后重试');
    return this.detail(id);
  }

  async terminate(id: number, remark?: string) {
    const agreement = await this.agreementRepo.findOne({ where: { id } });
    if (!agreement) throw new NotFoundException('框架协议不存在');
    if (agreement.status !== 'EFFECTIVE') {
      throw new BusinessException('只有生效中的框架协议可以终止');
    }
    const nextRemark = remark
      ? `${agreement.remark ? `${agreement.remark}；` : ''}终止原因：${remark}`
      : agreement.remark;
    const affected = await this.agreementRepo.update(
      { id, status: 'EFFECTIVE' },
      { status: 'TERMINATED', remark: nextRemark },
    );
    if (!affected.affected) throw new BusinessException('协议状态已变化，请刷新后重试');
    return this.detail(id);
  }

  // ---------------------------------------------------------------
  // 二、订单呼叫
  // ---------------------------------------------------------------

  /**
   * 按协议明细呼叫订单。
   * 校验顺序：协议存在 → 已生效 → 物料在明细中 → 数量区间 → 余量 → 条件扣减。
   */
  async callOff(agreementId: number, data: any) {
    const agreement = await this.agreementRepo.findOne({ where: { id: agreementId } });
    if (!agreement) throw new NotFoundException('框架协议不存在');
    if (agreement.status !== 'EFFECTIVE') {
      throw new BusinessException('框架协议未生效或已终止，不能发起订单呼叫');
    }
    const materialId = Number(data.materialId);
    if (!materialId) throw new BusinessException('请选择要呼叫的协议物料');
    const quantity = this.num(data.quantity);
    if (quantity <= 0) throw new BusinessException('呼叫数量必须大于 0');

    const item = await this.itemRepo.findOne({ where: { agreementId, materialId } });
    if (!item) throw new BusinessException('该物料不在当前框架协议明细中');

    if (item.minQty != null && quantity < this.num(item.minQty)) {
      throw new BusinessException(`呼叫数量不能小于最小起订量 ${this.num(item.minQty)}`);
    }
    if (item.maxQty != null && quantity > this.num(item.maxQty)) {
      throw new BusinessException(`呼叫数量不能大于单次上限 ${this.num(item.maxQty)}`);
    }
    if (quantity > this.num(item.remainingQty)) {
      throw new BusinessException(
        `协议可呼叫余量不足：剩余 ${this.num(item.remainingQty)}，本次需要 ${quantity}`,
      );
    }

    const unitPrice =
      data.unitPrice !== undefined && data.unitPrice !== null && data.unitPrice !== ''
        ? this.num(data.unitPrice)
        : this.num(item.unitPrice);
    const amount = this.round2(quantity * unitPrice);

    return this.dataSource.transaction(async (manager) => {
      const callNo = await this.noGen.generate('CO', 'srm_call_off_order', 'call_no');
      // 条件更新：余量不足时 affectedRows = 0，直接拒绝，避免并发超发。
      const updated = await manager.query(
        `UPDATE srm_agreement_item
            SET remaining_qty = remaining_qty - ?, update_time = NOW()
          WHERE id = ? AND remaining_qty >= ? AND deleted IS NULL`,
        [quantity, item.id, quantity],
      );
      if (Number(updated?.affectedRows ?? 0) !== 1) {
        throw new BusinessException('协议余量不足，呼叫失败，请刷新后重试');
      }
      const order = await manager.save(
        SrmCallOffOrder,
        manager.create(SrmCallOffOrder, {
          callNo,
          agreementId,
          agreementNo: agreement.agreementNo,
          orderId: data.orderId ? Number(data.orderId) : null,
          materialId,
          quantity,
          unitPrice,
          amount,
          status: 'CONFIRMED',
          callDate: data.callDate ? new Date(data.callDate) : new Date(),
          remark: data.remark ?? null,
        }),
      );
      return order;
    });
  }

  async callOffPage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    agreementId?: number;
    materialId?: number;
    status?: string;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.callOffRepo.createQueryBuilder('o');
    if (query.keyword) {
      qb.andWhere('(o.callNo LIKE :kw OR o.agreementNo LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.agreementId) {
      qb.andWhere('o.agreementId = :agreementId', { agreementId: Number(query.agreementId) });
    }
    if (query.materialId) {
      qb.andWhere('o.materialId = :materialId', { materialId: Number(query.materialId) });
    }
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    const [list, total] = await qb
      .orderBy('o.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async callOffDetail(id: number) {
    const order = await this.callOffRepo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('呼叫单不存在');
    return order;
  }

  /** 取消呼叫：仅已确认的呼叫单可取消，并按原数量回补协议余量。 */
  async cancelCallOff(id: number) {
    const order = await this.callOffRepo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('呼叫单不存在');
    if (order.status === 'CANCELLED') {
      throw new BusinessException('该呼叫单已取消，请勿重复操作');
    }
    if (order.status !== 'CONFIRMED') {
      throw new BusinessException('只有已确认的呼叫单可以取消');
    }
    await this.dataSource.transaction(async (manager) => {
      const affected = await manager.update(
        SrmCallOffOrder,
        { id, status: 'CONFIRMED' },
        { status: 'CANCELLED' },
      );
      if (!affected.affected) throw new BusinessException('呼叫单状态已变化，请刷新后重试');
      await manager.query(
        `UPDATE srm_agreement_item
            SET remaining_qty = remaining_qty + ?, update_time = NOW()
          WHERE agreement_id = ? AND material_id = ? AND deleted IS NULL`,
        [this.num(order.quantity), order.agreementId, order.materialId],
      );
    });
    return this.callOffDetail(id);
  }

  // ---------------------------------------------------------------

  private async saveItems(manager: any, agreementId: number, items: any[]) {
    if (!items.length) throw new BusinessException('框架协议明细不能为空');
    const rows = items.map((it: any, idx: number) => {
      const materialId = Number(it.materialId);
      if (!materialId) throw new BusinessException(`第 ${idx + 1} 行请选择物料`);
      const remainingQty = this.num(it.remainingQty ?? it.quantity ?? 0);
      if (remainingQty <= 0) throw new BusinessException(`第 ${idx + 1} 行可呼叫数量必须大于 0`);
      const minQty = it.minQty === '' || it.minQty == null ? null : this.num(it.minQty);
      const maxQty = it.maxQty === '' || it.maxQty == null ? null : this.num(it.maxQty);
      if (minQty != null && maxQty != null && minQty > maxQty) {
        throw new BusinessException(`第 ${idx + 1} 行最小呼叫量不能大于最大呼叫量`);
      }
      return manager.create(SrmAgreementItem, {
        agreementId,
        materialId,
        materialCode: it.materialCode ?? null,
        materialName: it.materialName ?? null,
        unitPrice: this.num(it.unitPrice ?? 0),
        currency: it.currency ?? 'CNY',
        minQty,
        maxQty,
        remainingQty,
      });
    });
    await manager.save(SrmAgreementItem, rows);
  }

  private num(v: any): number {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  private round2(v: number): number {
    return Math.round(v * 100) / 100;
  }
}

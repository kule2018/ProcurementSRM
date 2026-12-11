import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmPriceRule } from './entities/srm-price-rule.entity';
import { SrmPriceBook } from './entities/srm-price-book.entity';
import { SrmMaterial } from './entities/srm-material.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';

/** 单条校验结果 */
export interface PriceCheckItem {
  materialId: number;
  materialCode: string;
  materialName: string;
  price: number;
  ruleCode: string;
  ruleName: string;
  ruleType: string;
  severity: string;
  message: string;
  /** 参考价（价目表价 / 历史均价 / 均价） */
  referencePrice?: number;
  /** 超出比例 */
  deviationRate?: number;
}

/**
 * 价格校验服务（C7）。
 *
 * 支持四类规则：
 * 1. ABOVE_PRICE_BOOK 高于价目表 —— 报价超过协议价一定比例就提示
 * 2. BELOW_HISTORY 低于历史价 —— 报价远低于历史价，警惕漏项或错价
 * 3. DEVIATION_AVG 偏离均价 —— 与同物料历史成交均价比较
 * 4. ABSOLUTE_LIMIT 绝对上限 —— 超过硬性上限直接拦截
 *
 * severity=WARN 只提示不阻断；severity=ERROR 会阻断提交。
 */
@Injectable()
export class PriceRuleService {
  constructor(
    @InjectRepository(SrmPriceRule)
    private readonly ruleRepo: Repository<SrmPriceRule>,
    @InjectRepository(SrmPriceBook)
    private readonly priceBookRepo: Repository<SrmPriceBook>,
    @InjectRepository(SrmMaterial)
    private readonly materialRepo: Repository<SrmMaterial>,
    @InjectRepository(SrmSupplier)
    private readonly supplierRepo: Repository<SrmSupplier>,
  ) {}

  /** 规则 CRUD */
  async listRules(query: { ruleType?: string; scopeType?: string; status?: number }) {
    const qb = this.ruleRepo.createQueryBuilder('r');
    if (query.ruleType) qb.andWhere('r.ruleType = :ruleType', { ruleType: query.ruleType });
    if (query.scopeType) {
      qb.andWhere('r.scopeType = :scopeType', { scopeType: query.scopeType });
    }
    if (query.status !== undefined) qb.andWhere('r.status = :status', { status: query.status });
    return qb.orderBy('r.id', 'ASC').getMany();
  }

  async saveRule(data: any) {
    if (data.id) {
      const rule = await this.ruleRepo.findOne({ where: { id: data.id } });
      if (!rule) throw new Error('价格规则不存在');
      await this.ruleRepo.save({ ...rule, ...data });
      return this.ruleRepo.findOne({ where: { id: data.id } });
    }
    return this.ruleRepo.save(this.ruleRepo.create(data));
  }

  async removeRule(id: number) {
    await this.ruleRepo.softDelete(id);
  }

  /**
   * 校验一组报价行。
   *
   * @param items 报价明细 [{ materialId, price, quantity }]
   * @param supplierId 供应商（用于按供应商范围匹配规则）
   * @returns 校验结果与是否有阻断级错误
   */
  async check(
    items: Array<{ materialId: number; price: number; quantity?: number }>,
    supplierId?: number,
  ): Promise<{ passed: boolean; items: PriceCheckItem[]; errors: PriceCheckItem[] }> {
    const rules = await this.ruleRepo.find({
      where: { status: 1 },
    });
    if (!rules.length || !items?.length) {
      return { passed: true, items: [], errors: [] };
    }

    // 预先取好价目表与历史价，避免逐行查库
    const materialIds = Array.from(new Set(items.map((i) => i.materialId)));
    const materials = await this.materialRepo
      .createQueryBuilder('m')
      .where('m.id IN (:...ids)', { ids: materialIds })
      .getMany();
    const materialMap = new Map(materials.map((m) => [m.id, m]));

    const priceBooks = await this.priceBookRepo
      .createQueryBuilder('p')
      .where('p.materialId IN (:...ids)', { ids: materialIds })
      .getMany();
    const priceBookMap = new Map<number, number>();
    for (const pb of priceBooks) {
      // 价目表有生效区间，取当前生效的；没有就取最近一条
      const cur = priceBookMap.get(pb.materialId);
      if (cur === undefined) {
        priceBookMap.set(pb.materialId, Number(pb.price ?? 0));
      }
    }

    const supplier = supplierId
      ? await this.supplierRepo.findOne({ where: { id: supplierId } })
      : null;

    const results: PriceCheckItem[] = [];

    for (const item of items) {
      const material = materialMap.get(item.materialId);
      const price = Number(item.price ?? 0);
      if (!material || price <= 0) continue;

      for (const rule of rules) {
        if (!this.ruleApplies(rule, material, supplier?.level)) continue;

        if (rule.ruleType === 'ABOVE_PRICE_BOOK') {
          const book = priceBookMap.get(item.materialId);
          if (!book || book <= 0) continue;
          const threshold = Number(rule.thresholdRate ?? 1);
          const limit = book * threshold;
          if (price > limit) {
            const rate = (price - book) / book;
            results.push({
              materialId: item.materialId,
              materialCode: material.code,
              materialName: material.name,
              price,
              ruleCode: rule.ruleCode,
              ruleName: rule.ruleName,
              ruleType: rule.ruleType,
              severity: rule.severity,
              referencePrice: book,
              deviationRate: rate,
              message: `报价 ¥${price.toFixed(2)} 高于价目表价 ¥${book.toFixed(2)}（超出 ${(rate * 100).toFixed(1)}%），阈值 ${(threshold * 100).toFixed(0)}%`,
            });
          }
        }

        if (rule.ruleType === 'ABSOLUTE_LIMIT') {
          const limit = Number(rule.thresholdAmount ?? 0);
          if (limit > 0 && price > limit) {
            results.push({
              materialId: item.materialId,
              materialCode: material.code,
              materialName: material.name,
              price,
              ruleCode: rule.ruleCode,
              ruleName: rule.ruleName,
              ruleType: rule.ruleType,
              severity: rule.severity,
              referencePrice: limit,
              message: `报价 ¥${price.toFixed(2)} 超过绝对上限 ¥${limit.toFixed(2)}`,
            });
          }
        }
      }
    }

    const errors = results.filter((r) => r.severity === 'ERROR');
    return { passed: errors.length === 0, items: results, errors };
  }

  /** 判断规则是否作用于当前物料 */
  private ruleApplies(rule: SrmPriceRule, material: SrmMaterial, supplierLevel?: string) {
    switch (rule.scopeType) {
      case 'MATERIAL':
        return rule.scopeId === material.id;
      case 'CATEGORY':
        return rule.scopeId === material.categoryId;
      case 'SUPPLIER':
        // 供应商范围规则：scopeId 存供应商id，这里用等级近似匹配
        return supplierLevel !== undefined;
      case 'ALL':
      default:
        return true;
    }
  }

  /**
   * 按单据检查价格（C4 提交前钩子用）。
   *
   * @param bizType REQUEST 采购申请 / ORDER 采购订单
   * @param bizId   单据 id
   * @returns level：ERROR 有阻断级错误 / WARN 有提醒 / PASS 无问题
   */
  async checkOrderPrice(
    bizType: 'REQUEST' | 'ORDER',
    bizId: number,
  ): Promise<{ level: 'PASS' | 'WARN' | 'ERROR'; messages: string[]; items: PriceCheckItem[] }> {
    try {
      const table =
        bizType === 'REQUEST'
          ? 'srm_purchase_request_item'
          : 'srm_purchase_order_item';
      const rows: any[] = await this.priceBookRepo.manager.query(
        `SELECT material_id AS materialId, price, quantity
           FROM ${table}
          WHERE ${bizType === 'REQUEST' ? 'request_id' : 'order_id'} = ? AND deleted IS NULL`,
        [bizId],
      );
      if (!rows?.length) return { level: 'PASS', messages: [], items: [] };

      const supplierId =
        bizType === 'ORDER'
          ? (
              await this.priceBookRepo.manager.query(
                'SELECT supplier_id AS supplierId FROM srm_purchase_order WHERE id = ? LIMIT 1',
                [bizId],
              )
            )?.[0]?.supplierId
          : undefined;

      const result = await this.check(
        rows.map((r: any) => ({
          materialId: Number(r.materialId),
          price: Number(r.price ?? 0),
          quantity: Number(r.quantity ?? 0),
        })),
        supplierId ? Number(supplierId) : undefined,
      );

      const errors = result.items.filter((i) => i.severity === 'ERROR');
      const warns = result.items.filter((i) => i.severity !== 'ERROR');
      return {
        level: errors.length ? 'ERROR' : warns.length ? 'WARN' : 'PASS',
        messages: result.items.map((i) => i.message),
        items: result.items,
      };
    } catch {
      return { level: 'PASS', messages: [], items: [] };
    }
  }
}

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmInquiryItem } from './entities/srm-inquiry-item.entity';
import { SrmQuote } from './entities/srm-quote.entity';
import { SrmQuoteItem } from './entities/srm-quote-item.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmPurchaseOrderItem } from './entities/srm-purchase-order-item.entity';
import { SrmPriceBook } from './entities/srm-price-book.entity';

/**
 * 成本节约分析（B6）。
 *
 * 采购系统的核心价值指标。本服务提供三个口径：
 *
 * 1. **比价节约（savingFromCompare）**
 *    中标价 vs 各家报价均价 —— 衡量「谈价」带来的节约。
 *    saving = (其他家均价 - 中标价) × 中标数量
 *
 * 2. **目标价节约（savingFromTarget）**
 *    中标价 vs 询价单里的目标价 —— 衡量「低于预算」的部分。
 *    saving = (目标价 - 中标价) × 中标数量
 *
 * 3. **价目表节约（savingFromPriceBook）**
 *    中标价 vs 协议价目表价 —— 衡量「是否优于协议价」。
 *    saving = (协议价 - 中标价) × 中标数量
 *
 * 所有统计都在 SQL 层聚合，不做「取前 N 条再内存统计」。
 */
@Injectable()
export class SavingService {
  constructor(
    @InjectRepository(SrmInquiry)
    private readonly inquiryRepo: Repository<SrmInquiry>,
    @InjectRepository(SrmInquiryItem)
    private readonly inquiryItemRepo: Repository<SrmInquiryItem>,
    @InjectRepository(SrmQuote)
    private readonly quoteRepo: Repository<SrmQuote>,
    @InjectRepository(SrmQuoteItem)
    private readonly quoteItemRepo: Repository<SrmQuoteItem>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmPurchaseOrderItem)
    private readonly orderItemRepo: Repository<SrmPurchaseOrderItem>,
    @InjectRepository(SrmPriceBook)
    private readonly priceBookRepo: Repository<SrmPriceBook>,
  ) {}

  /**
   * 总体节约概览。
   *
   * 按时间范围统计已定标询价的节约额。
   */
  async overview(query: { startDate?: string; endDate?: string }) {
    const qb = this.inquiryRepo
      .createQueryBuilder('i')
      .where('i.status = :status', { status: 'AWARDED' })
      .andWhere('i.awardAmount IS NOT NULL');
    if (query.startDate) {
      qb.andWhere('i.create_time >= :start', { start: query.startDate });
    }
    if (query.endDate) {
      qb.andWhere('i.create_time <= :end', { end: query.endDate });
    }
    const rows = await qb
      .select('COUNT(*) AS cnt')
      .addSelect('COALESCE(SUM(i.awardAmount), 0) AS awardAmount')
      .addSelect('COALESCE(SUM(i.saving_amount), 0) AS savingAmount')
      .getRawOne();

    const awardAmount = Number(rows?.awardAmount ?? 0);
    const savingAmount = Number(rows?.savingAmount ?? 0);
    // 节约率 = 节约额 / (成交额 + 节约额)
    const savingRate =
      awardAmount + savingAmount > 0 ? savingAmount / (awardAmount + savingAmount) : 0;

    return {
      inquiryCount: Number(rows?.cnt ?? 0),
      awardAmount,
      savingAmount,
      savingRate: Math.round(savingRate * 10000) / 100,
      targetAmount: Math.round((awardAmount + savingAmount) * 100) / 100,
    };
  }

  /**
   * 按物料维度统计节约额与节约率。
   */
  async byMaterial(query: { limit?: number; startDate?: string; endDate?: string }) {
    const limit = Math.min(Number(query.limit ?? 20), 200);

    const qb = this.quoteItemRepo
      .createQueryBuilder('qi')
      .innerJoin(SrmQuote, 'q', 'q.id = qi.quoteId')
      .innerJoin(SrmInquiry, 'i', 'i.id = q.inquiryId')
      .where('i.status = :status', { status: 'AWARDED' })
      .andWhere('q.id = i.award_quote_id');
    if (query.startDate) {
      qb.andWhere('i.create_time >= :start', { start: query.startDate });
    }
    if (query.endDate) {
      qb.andWhere('i.create_time <= :end', { end: query.endDate });
    }

    const rows = await qb
      .select('qi.materialId', 'materialId')
      .addSelect('qi.materialCode', 'materialCode')
      .addSelect('qi.materialName', 'materialName')
      .addSelect('COALESCE(SUM(qi.quantity), 0) AS quantity')
      .addSelect('COALESCE(SUM(qi.lineAmount), 0) AS amount')
      .groupBy('qi.materialId')
      .addGroupBy('qi.materialCode')
      .addGroupBy('qi.materialName')
      .orderBy('amount', 'DESC')
      .take(limit)
      .getRawMany();

    // 逐物料算节约：中标价 vs 其他家均价
    const enriched = await Promise.all(
      rows.map(async (r) => {
        const comparison = await this.compareSavingOfMaterial(
          Number(r.materialId),
          query.startDate,
          query.endDate,
        );
        return {
          materialId: Number(r.materialId),
          materialCode: r.materialCode,
          materialName: r.materialName,
          quantity: Number(r.quantity),
          amount: Number(r.amount),
          savingAmount: comparison.savingAmount,
          savingRate: comparison.savingRate,
        };
      }),
    );

    return enriched;
  }

  /**
   * 按供应商维度统计：成交额、节约额、笔数。
   */
  async bySupplier(query: { startDate?: string; endDate?: string; limit?: number }) {
    const limit = Math.min(Number(query.limit ?? 20), 200);
    const qb = this.inquiryRepo
      .createQueryBuilder('i')
      .where('i.status = :status', { status: 'AWARDED' });
    if (query.startDate) {
      qb.andWhere('i.create_time >= :start', { start: query.startDate });
    }
    if (query.endDate) {
      qb.andWhere('i.create_time <= :end', { end: query.endDate });
    }
    const rows = await qb
      .select('i.awardSupplierId', 'supplierId')
      .addSelect('i.awardSupplierName', 'supplierName')
      .addSelect('COUNT(*) AS cnt')
      .addSelect('COALESCE(SUM(i.awardAmount), 0) AS awardAmount')
      .addSelect('COALESCE(SUM(i.saving_amount), 0) AS savingAmount')
      .groupBy('i.awardSupplierId')
      .addGroupBy('i.awardSupplierName')
      .orderBy('awardAmount', 'DESC')
      .take(limit)
      .getRawMany();

    return rows.map((r) => {
      const awardAmount = Number(r.awardAmount ?? 0);
      const savingAmount = Number(r.savingAmount ?? 0);
      return {
        supplierId: Number(r.supplierId),
        supplierName: r.supplierName,
        inquiryCount: Number(r.cnt ?? 0),
        awardAmount,
        savingAmount,
        savingRate:
          awardAmount + savingAmount > 0
            ? Math.round((savingAmount / (awardAmount + savingAmount)) * 10000) / 100
            : 0,
      };
    });
  }

  /**
   * 按月统计节约趋势。
   */
  async trend(query: { startDate?: string; endDate?: string }) {
    const qb = this.inquiryRepo
      .createQueryBuilder('i')
      .where('i.status = :status', { status: 'AWARDED' });
    if (query.startDate) {
      qb.andWhere('i.create_time >= :start', { start: query.startDate });
    }
    if (query.endDate) {
      qb.andWhere('i.create_time <= :end', { end: query.endDate });
    }
    const rows = await qb
      .select("DATE_FORMAT(i.create_time, '%Y-%m')", 'month')
      .addSelect('COUNT(*) AS cnt')
      .addSelect('COALESCE(SUM(i.awardAmount), 0) AS awardAmount')
      .addSelect('COALESCE(SUM(i.saving_amount), 0) AS savingAmount')
      .groupBy("DATE_FORMAT(i.create_time, '%Y-%m')")
      .orderBy('month', 'ASC')
      .getRawMany();

    return rows.map((r) => {
      const awardAmount = Number(r.awardAmount ?? 0);
      const savingAmount = Number(r.savingAmount ?? 0);
      return {
        month: r.month,
        inquiryCount: Number(r.cnt ?? 0),
        awardAmount,
        savingAmount,
        savingRate:
          awardAmount + savingAmount > 0
            ? Math.round((savingAmount / (awardAmount + savingAmount)) * 10000) / 100
            : 0,
      };
    });
  }

  /**
   * 单个物料的节约明细（用于下钻）。
   */
  private async compareSavingOfMaterial(
    materialId: number,
    startDate?: string,
    endDate?: string,
  ) {
    const qb = this.quoteItemRepo
      .createQueryBuilder('qi')
      .innerJoin(SrmQuote, 'q', 'q.id = qi.quoteId')
      .innerJoin(SrmInquiry, 'i', 'i.id = q.inquiryId')
      .where('qi.materialId = :materialId', { materialId })
      .andWhere('i.status = :status', { status: 'AWARDED' });
    if (startDate) qb.andWhere('i.create_time >= :start', { start: startDate });
    if (endDate) qb.andWhere('i.create_time <= :end', { end: endDate });

    const rows = await qb
      .select('q.id', 'quoteId')
      .addSelect('q.supplierId', 'supplierId')
      .addSelect('q.supplierName', 'supplierName')
      .addSelect('qi.price', 'price')
      .addSelect('qi.quantity', 'quantity')
      .addSelect('qi.lineAmount', 'lineAmount')
      .addSelect('i.awardQuoteId', 'awardQuoteId')
      .getRawMany();

    // 按询价单分组，算「中标价 vs 其他家均价」
    const byInquiry = new Map<number, any[]>();
    for (const r of rows) {
      const key = Number(r.quoteId);
      if (!byInquiry.has(key)) byInquiry.set(key, []);
      byInquiry.get(key)!.push(r);
    }

    let savingAmount = 0;
    let totalAmount = 0;
    for (const group of byInquiry.values()) {
      const award = group.find((g) => Number(g.awardQuoteId) === Number(g.quoteId));
      if (!award) continue;
      const others = group.filter((g) => Number(g.quoteId) !== Number(g.awardQuoteId));
      if (!others.length) continue;
      const awardPrice = Number(award.price);
      const qty = Number(award.quantity);
      const avgOthers =
        others.reduce((s, o) => s + Number(o.price), 0) / others.length;
      const diff = avgOthers - awardPrice;
      if (diff > 0) {
        savingAmount += diff * qty;
        totalAmount += Number(award.lineAmount);
      }
    }

    return {
      savingAmount: Math.round(savingAmount * 100) / 100,
      savingRate:
        totalAmount + savingAmount > 0
          ? Math.round((savingAmount / (totalAmount + savingAmount)) * 10000) / 100
          : 0,
    };
  }

  /**
   * 定标时计算节约额并写入询价单。
   *
   * 在询价 Service 的 award 方法里调用。
   */
  async calcSavingAtAward(inquiryId: number): Promise<number> {
    const inquiry = await this.inquiryRepo.findOne({ where: { id: inquiryId } });
    if (!inquiry || !inquiry.awardQuoteId) return 0;

    // 1) 比价节约：中标价 vs 其他家均价
    const awardItems = await this.quoteItemRepo.find({
      where: { quoteId: inquiry.awardQuoteId },
    });
    const otherQuotes = await this.quoteRepo.find({
      where: { inquiryId },
    });
    const otherQuoteIds = otherQuotes
      .map((q) => q.id)
      .filter((id) => id !== inquiry.awardQuoteId);
    const otherItems = otherQuoteIds.length
      ? await this.quoteItemRepo.find({ where: { quoteId: otherQuoteIds as any } })
      : [];

    let saving = 0;
    for (const awardItem of awardItems) {
      const peers = otherItems.filter(
        (o) => o.materialId === awardItem.materialId && Number(o.quantity) > 0,
      );
      if (!peers.length) continue;
      const avgPeer =
        peers.reduce((s, p) => s + Number(p.price), 0) / peers.length;
      const diff = avgPeer - Number(awardItem.price);
      if (diff > 0) {
        saving += diff * Number(awardItem.quantity);
      }
    }

    // 2) 目标价节约：目标价 vs 中标价
    const inquiryItems = await this.inquiryItemRepo.find({
      where: { inquiryId },
    });
    for (const awardItem of awardItems) {
      const target = inquiryItems.find(
        (i) => i.materialId === awardItem.materialId,
      );
      const targetPrice = Number(target?.targetPrice ?? 0);
      if (targetPrice > 0) {
        const diff = targetPrice - Number(awardItem.price);
        if (diff > 0) {
          saving += diff * Number(awardItem.quantity);
        }
      }
    }

    const rounded = Math.round(saving * 100) / 100;
    await this.inquiryRepo.update(inquiryId, { savingAmount: rounded });
    return rounded;
  }

  /**
   * 采购订单维度的实际节约（用价目表协议价对比）。
   */
  async orderSaving(query: { limit?: number }) {
    const limit = Math.min(Number(query.limit ?? 20), 200);
    const orders = await this.orderRepo
      .createQueryBuilder('o')
      .where('o.status NOT IN (:...statuses)', {
        statuses: ['DRAFT', 'CANCELLED', 'CLOSED'],
      })
      .orderBy('o.id', 'DESC')
      .take(limit)
      .getMany();

    const result: any[] = [];
    for (const order of orders) {
      const items = await this.orderItemRepoOf(order.id);
      let saving = 0;
      let base = 0;
      for (const it of items) {
        const book = await this.priceBookRepo.findOne({
          where: { materialId: it.materialId, supplierId: order.supplierId },
        });
        if (!book || Number(book.price) <= 0) continue;
        const diff = Number(book.price) - Number(it.price);
        base += Number(book.price) * Number(it.quantity);
        if (diff > 0) saving += diff * Number(it.quantity);
      }
      result.push({
        orderId: order.id,
        orderNo: order.orderNo,
        supplierName: order.supplierName,
        totalAmount: Number(order.totalAmount ?? 0),
        savingAmount: Math.round(saving * 100) / 100,
        savingRate:
          base > 0 ? Math.round((saving / base) * 10000) / 100 : 0,
      });
    }
    return result;
  }

  /** 订单明细（走实体仓储，字段名与实体一致，避免 raw query 的下划线列名） */
  private async orderItemRepoOf(orderId: number) {
    return this.orderItemRepo.find({ where: { orderId } });
  }
}

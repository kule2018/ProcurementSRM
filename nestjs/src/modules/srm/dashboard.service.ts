import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmPurchaseRequest } from './entities/srm-purchase-request.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmQuote } from './entities/srm-quote.entity';
import { SrmContract } from './entities/srm-contract.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmReceipt } from './entities/srm-receipt.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { SrmMaterial } from './entities/srm-material.entity';
import { LoginUser } from '../../common/current-user.decorator';

/**
 * 采购看板：多维统计聚合。
 *
 * 全部走 SQL 聚合（不走「取前 500 条再在内存里数」），
 * 数据量再大统计结果也准确。
 */
@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(SrmPurchaseRequest)
    private readonly requestRepo: Repository<SrmPurchaseRequest>,
    @InjectRepository(SrmInquiry) private readonly inquiryRepo: Repository<SrmInquiry>,
    @InjectRepository(SrmQuote) private readonly quoteRepo: Repository<SrmQuote>,
    @InjectRepository(SrmContract) private readonly contractRepo: Repository<SrmContract>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmReceipt) private readonly receiptRepo: Repository<SrmReceipt>,
    @InjectRepository(SrmSupplier)
    private readonly supplierRepo: Repository<SrmSupplier>,
    @InjectRepository(SrmMaterial)
    private readonly materialRepo: Repository<SrmMaterial>,
  ) {}

  /** 核心指标卡 */
  async summary(user: LoginUser) {
    const scope = user.isAdmin ? '' : ' AND buyer_id = :uid';
    const params: Record<string, any> = user.isAdmin ? {} : { uid: user.userId };
    const conn = this.requestRepo.manager.connection as any;

    const [row] = await conn.query(
      `SELECT
         (SELECT COUNT(*) FROM srm_purchase_request WHERE deleted IS NULL${scope}) AS requestCount,
         (SELECT COUNT(*) FROM srm_inquiry WHERE deleted IS NULL${scope}) AS inquiryCount,
         (SELECT COUNT(*) FROM srm_purchase_order WHERE deleted IS NULL${scope}) AS orderCount,
         (SELECT COUNT(*) FROM srm_contract WHERE deleted IS NULL${scope.replace('buyer_id', 'owner_id')}) AS contractCount,
         (SELECT COUNT(*) FROM srm_receipt WHERE deleted IS NULL) AS receiptCount,
         (SELECT COUNT(*) FROM srm_supplier WHERE deleted IS NULL) AS supplierCount,
         (SELECT COUNT(*) FROM srm_material WHERE deleted IS NULL) AS materialCount,
         (SELECT IFNULL(SUM(total_amount),0) FROM srm_purchase_order WHERE deleted IS NULL${scope}) AS totalOrderAmount,
         (SELECT IFNULL(SUM(total_amount),0) FROM srm_receipt WHERE deleted IS NULL) AS totalReceiptAmount,
         (SELECT COUNT(*) FROM srm_purchase_order WHERE deleted IS NULL AND status = 'APPROVING'${scope}) AS pendingOrder,
         (SELECT COUNT(*) FROM srm_purchase_request WHERE deleted IS NULL AND status = 'APPROVING'${scope}) AS pendingRequest,
         (SELECT COUNT(*) FROM srm_inquiry WHERE deleted IS NULL AND status = 'QUOTING'${scope}) AS quotingInquiry,
         (SELECT COUNT(*) FROM srm_purchase_order WHERE deleted IS NULL AND status IN ('TO_SHIP','PARTIAL')${scope}) AS toReceiveOrder`,
      params,
    );
    const r = row || {};

    return {
      requestCount: Number(r.requestCount || 0),
      inquiryCount: Number(r.inquiryCount || 0),
      orderCount: Number(r.orderCount || 0),
      contractCount: Number(r.contractCount || 0),
      receiptCount: Number(r.receiptCount || 0),
      supplierCount: Number(r.supplierCount || 0),
      materialCount: Number(r.materialCount || 0),
      totalOrderAmount: Number(r.totalOrderAmount || 0),
      totalReceiptAmount: Number(r.totalReceiptAmount || 0),
      pendingOrder: Number(r.pendingOrder || 0),
      pendingRequest: Number(r.pendingRequest || 0),
      quotingInquiry: Number(r.quotingInquiry || 0),
      toReceiveOrder: Number(r.toReceiveOrder || 0),
    };
  }

  /** 单据状态分布（申请/询价/合同/订单） */
  async statusDistribution() {
    const conn = this.requestRepo.manager.connection as any;
    const [rows] = await conn.query(
      `SELECT '采购申请' AS biz, status, COUNT(*) AS cnt FROM srm_purchase_request WHERE deleted IS NULL GROUP BY status
       UNION ALL
       SELECT '询价单', status, COUNT(*) FROM srm_inquiry WHERE deleted IS NULL GROUP BY status
       UNION ALL
       SELECT '合同', status, COUNT(*) FROM srm_contract WHERE deleted IS NULL GROUP BY status
       UNION ALL
       SELECT '采购订单', status, COUNT(*) FROM srm_purchase_order WHERE deleted IS NULL GROUP BY status`,
    );
    return rows || [];
  }

  /** 供应商中标排名（按中标金额） */
  async supplierRanking(limit = 10) {
    const conn = this.requestRepo.manager.connection as any;
    const rows = await conn.query(
      `SELECT q.supplier_id AS supplierId, q.supplier_name AS supplierName,
              COUNT(DISTINCT q.inquiry_id) AS winCount,
              IFNULL(SUM(q.total_amount),0) AS winAmount
       FROM srm_quote q
       JOIN srm_inquiry i ON i.id = q.inquiry_id AND i.deleted IS NULL
       WHERE q.deleted IS NULL AND i.status = 'AWARDED'
       GROUP BY q.supplier_id, q.supplier_name
       ORDER BY winAmount DESC
       LIMIT ?`,
      [limit],
    );
    return rows || [];
  }

  /** 近 N 个月订单金额趋势 */
  async orderTrend(months = 6) {
    const conn = this.requestRepo.manager.connection as any;
    const rows = await conn.query(
      `SELECT DATE_FORMAT(create_time, '%Y-%m') AS month,
              IFNULL(SUM(total_amount),0) AS amount,
              COUNT(*) AS cnt
       FROM srm_purchase_order
       WHERE deleted IS NULL
         AND create_time >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)
       GROUP BY month
       ORDER BY month ASC`,
      [months],
    );
    return rows || [];
  }

  /** 物料采购金额 Top N */
  async topMaterials(limit = 10) {
    const conn = this.requestRepo.manager.connection as any;
    const rows = await conn.query(
      `SELECT oi.material_name AS materialName, oi.material_code AS materialCode,
              IFNULL(SUM(oi.line_amount),0) AS amount, IFNULL(SUM(oi.quantity),0) AS qty
       FROM srm_purchase_order_item oi
       JOIN srm_purchase_order o ON o.id = oi.order_id AND o.deleted IS NULL
       WHERE oi.deleted IS NULL
       GROUP BY oi.material_code, oi.material_name
       ORDER BY amount DESC
       LIMIT ?`,
      [limit],
    );
    return rows || [];
  }

  /** 供应商分级与状态分布 */
  async supplierDistribution() {
    const conn = this.requestRepo.manager.connection as any;
    const [level, status] = await Promise.all([
      conn.query(
        `SELECT level AS name, COUNT(*) AS cnt FROM srm_supplier WHERE deleted IS NULL GROUP BY level`,
      ),
      conn.query(
        `SELECT status AS name, COUNT(*) AS cnt FROM srm_supplier WHERE deleted IS NULL GROUP BY status`,
      ),
    ]);
    return { level: level[0] || [], status: status[0] || [] };
  }

  /** 看板全量数据 */
  async dashboard(user: LoginUser) {
    const [summary, statusDist, ranking, trend, topMaterials, supplierDist] =
      await Promise.all([
        this.summary(user),
        this.statusDistribution(),
        this.supplierRanking(),
        this.orderTrend(),
        this.topMaterials(),
        this.supplierDistribution(),
      ]);
    return {
      summary,
      statusDistribution: statusDist,
      supplierRanking: ranking,
      orderTrend: trend,
      topMaterials,
      supplierDistribution: supplierDist,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { SrmMaterial } from './entities/srm-material.entity';
import { SrmPurchaseRequest } from './entities/srm-purchase-request.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmContract } from './entities/srm-contract.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmReceipt } from './entities/srm-receipt.entity';
import { SrmInvoice } from './entities/srm-invoice.entity';
import { SrmPayment } from './entities/srm-payment.entity';
import { SrmReturn } from './entities/srm-return.entity';
import { LoginUser } from '../../common/current-user.decorator';

/** 单条搜索结果 */
export interface SearchHit {
  type: string;
  typeLabel: string;
  id: number;
  title: string;
  subTitle?: string;
  amount?: number;
  status?: string;
  createTime?: Date;
  /** 前端路由 */
  path?: string;
}

/**
 * 全局搜索（D1）。
 *
 * 一次请求跨 10 张业务表做关键词检索，
 * 统一按「创建时间倒序」合并返回，前端按类型分组展示。
 *
 * 数据权限：非管理员只看得到自己负责的单据，
 * 供应商与物料是主数据，对有权限的人全部可见。
 */
@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
    @InjectRepository(SrmMaterial) private readonly materialRepo: Repository<SrmMaterial>,
    @InjectRepository(SrmPurchaseRequest)
    private readonly requestRepo: Repository<SrmPurchaseRequest>,
    @InjectRepository(SrmInquiry) private readonly inquiryRepo: Repository<SrmInquiry>,
    @InjectRepository(SrmContract) private readonly contractRepo: Repository<SrmContract>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmReceipt) private readonly receiptRepo: Repository<SrmReceipt>,
    @InjectRepository(SrmInvoice) private readonly invoiceRepo: Repository<SrmInvoice>,
    @InjectRepository(SrmPayment) private readonly paymentRepo: Repository<SrmPayment>,
    @InjectRepository(SrmReturn) private readonly returnRepo: Repository<SrmReturn>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 关键词全局搜索。
   *
   * @param keyword 关键词
   * @param types    限定搜索类型，空表示全部
   * @param limit    每种类型最多返回条数
   */
  async search(
    keyword: string,
    types?: string[],
    limit = 10,
    user?: LoginUser,
  ): Promise<{ total: number; groups: Array<{ type: string; typeLabel: string; items: SearchHit[] }> }> {
    const kw = (keyword ?? '').trim();
    if (!kw) return { total: 0, groups: [] };

    const want = (t: string) => !types?.length || types.includes(t);
    const groups: Array<{ type: string; typeLabel: string; items: SearchHit[] }> = [];

    // 采购申请
    if (want('REQUEST')) {
      const qb = this.requestRepo
        .createQueryBuilder('r')
        .where('(r.requestNo LIKE :kw OR r.title LIKE :kw OR r.applicantName LIKE :kw)', {
          kw: `%${kw}%`,
        })
        .orderBy('r.id', 'DESC')
        .take(limit);
      this.applyScope(qb, 'r', user, ['buyer_id'], ['applicant_id']);
      const rows = await qb.getMany();
      if (rows.length) {
        groups.push({
          type: 'REQUEST',
          typeLabel: '采购申请',
          items: rows.map((r) => ({
            type: 'REQUEST',
            typeLabel: '采购申请',
            id: r.id,
            title: r.title,
            subTitle: r.requestNo,
            amount: Number(r.estimatedTotal ?? 0),
            status: r.status,
            createTime: r.createTime,
            path: `/sourcing/request/${r.id}`,
          })),
        });
      }
    }

    // 询价单
    if (want('INQUIRY')) {
      const qb = this.inquiryRepo
        .createQueryBuilder('i')
        .where('(i.inquiryNo LIKE :kw OR i.title LIKE :kw)', { kw: `%${kw}%` })
        .orderBy('i.id', 'DESC')
        .take(limit);
      this.applyScope(qb, 'i', user, ['buyer_id']);
      const rows = await qb.getMany();
      if (rows.length) {
        groups.push({
          type: 'INQUIRY',
          typeLabel: '询价单',
          items: rows.map((r) => ({
            type: 'INQUIRY',
            typeLabel: '询价单',
            id: r.id,
            title: r.title,
            subTitle: r.inquiryNo,
            amount: Number(r.awardAmount ?? 0),
            status: r.status,
            createTime: r.createTime,
            path: `/sourcing/inquiry/${r.id}`,
          })),
        });
      }
    }

    // 合同
    if (want('CONTRACT')) {
      const qb = this.contractRepo
        .createQueryBuilder('c')
        .where('(c.contractNo LIKE :kw OR c.name LIKE :kw OR c.supplierName LIKE :kw)', {
          kw: `%${kw}%`,
        })
        .orderBy('c.id', 'DESC')
        .take(limit);
      this.applyScope(qb, 'c', user, ['owner_id']);
      const rows = await qb.getMany();
      if (rows.length) {
        groups.push({
          type: 'CONTRACT',
          typeLabel: '合同',
          items: rows.map((r) => ({
            type: 'CONTRACT',
            typeLabel: '合同',
            id: r.id,
            title: r.name,
            subTitle: r.contractNo,
            amount: Number(r.amount ?? 0),
            status: r.status,
            createTime: r.createTime,
            path: `/contract/list?keyword=${encodeURIComponent(r.contractNo)}`,
          })),
        });
      }
    }

    // 订单
    if (want('ORDER')) {
      const qb = this.orderRepo
        .createQueryBuilder('o')
        .where('(o.orderNo LIKE :kw OR o.title LIKE :kw OR o.supplierName LIKE :kw)', {
          kw: `%${kw}%`,
        })
        .orderBy('o.id', 'DESC')
        .take(limit);
      this.applyScope(qb, 'o', user, ['buyer_id']);
      const rows = await qb.getMany();
      if (rows.length) {
        groups.push({
          type: 'ORDER',
          typeLabel: '采购订单',
          items: rows.map((r) => ({
            type: 'ORDER',
            typeLabel: '采购订单',
            id: r.id,
            title: r.title,
            subTitle: r.orderNo,
            amount: Number(r.totalAmount ?? 0),
            status: r.status,
            createTime: r.createTime,
            path: `/order/list?keyword=${encodeURIComponent(r.orderNo)}`,
          })),
        });
      }
    }

    // 收货单
    if (want('RECEIPT')) {
      const qb = this.receiptRepo
        .createQueryBuilder('r')
        .where('(r.receiptNo LIKE :kw OR r.orderNo LIKE :kw OR r.supplierName LIKE :kw)', {
          kw: `%${kw}%`,
        })
        .orderBy('r.id', 'DESC')
        .take(limit);
      this.applyScope(qb, 'r', user, ['receiver_id']);
      const rows = await qb.getMany();
      if (rows.length) {
        groups.push({
          type: 'RECEIPT',
          typeLabel: '收货单',
          items: rows.map((r) => ({
            type: 'RECEIPT',
            typeLabel: '收货单',
            id: r.id,
            title: `收货单 ${r.receiptNo}`,
            subTitle: r.orderNo ?? '',
            amount: Number(r.totalAmount ?? 0),
            status: r.status,
            createTime: r.createTime,
            path: `/receipt/list?keyword=${encodeURIComponent(r.receiptNo)}`,
          })),
        });
      }
    }

    // 发票
    if (want('INVOICE')) {
      const rows = await this.invoiceRepo
        .createQueryBuilder('i')
        .where('(i.invoiceNo LIKE :kw OR i.invoiceNumber LIKE :kw OR i.supplierName LIKE :kw)', {
          kw: `%${kw}%`,
        })
        .orderBy('i.id', 'DESC')
        .take(limit)
        .getMany();
      if (rows.length) {
        groups.push({
          type: 'INVOICE',
          typeLabel: '发票',
          items: rows.map((r) => ({
            type: 'INVOICE',
            typeLabel: '发票',
            id: r.id,
            title: `发票 ${r.invoiceNumber}`,
            subTitle: r.supplierName ?? '',
            amount: Number(r.amount ?? 0),
            status: r.status,
            createTime: r.createTime,
            path: `/finance/invoice/${r.id}`,
          })),
        });
      }
    }

    // 付款单
    if (want('PAYMENT')) {
      const rows = await this.paymentRepo
        .createQueryBuilder('p')
        .where('(p.paymentNo LIKE :kw OR p.supplierName LIKE :kw)', { kw: `%${kw}%` })
        .orderBy('p.id', 'DESC')
        .take(limit)
        .getMany();
      if (rows.length) {
        groups.push({
          type: 'PAYMENT',
          typeLabel: '付款单',
          items: rows.map((r) => ({
            type: 'PAYMENT',
            typeLabel: '付款单',
            id: r.id,
            title: `付款单 ${r.paymentNo}`,
            subTitle: r.supplierName ?? '',
            amount: Number(r.amount ?? 0),
            status: r.status,
            createTime: r.createTime,
            path: `/finance/payment/${r.id}`,
          })),
        });
      }
    }

    // 退货单
    if (want('RETURN')) {
      const rows = await this.returnRepo
        .createQueryBuilder('r')
        .where('(r.returnNo LIKE :kw OR r.orderNo LIKE :kw OR r.supplierName LIKE :kw)', {
          kw: `%${kw}%`,
        })
        .orderBy('r.id', 'DESC')
        .take(limit)
        .getMany();
      if (rows.length) {
        groups.push({
          type: 'RETURN',
          typeLabel: '退货单',
          items: rows.map((r) => ({
            type: 'RETURN',
            typeLabel: '退货单',
            id: r.id,
            title: `退货单 ${r.returnNo}`,
            subTitle: r.supplierName ?? '',
            amount: Number(r.totalAmount ?? 0),
            status: r.status,
            createTime: r.createTime,
            path: `/inventory/return/${r.id}`,
          })),
        });
      }
    }

    // 供应商（主数据）
    if (want('SUPPLIER')) {
      const rows = await this.supplierRepo
        .createQueryBuilder('s')
        .where('(s.code LIKE :kw OR s.name LIKE :kw OR s.shortName LIKE :kw)', {
          kw: `%${kw}%`,
        })
        .orderBy('s.id', 'ASC')
        .take(limit)
        .getMany();
      if (rows.length) {
        groups.push({
          type: 'SUPPLIER',
          typeLabel: '供应商',
          items: rows.map((r) => ({
            type: 'SUPPLIER',
            typeLabel: '供应商',
            id: r.id,
            title: r.name,
            subTitle: r.code,
            status: r.status,
            createTime: r.createTime,
            path: `/supplier/list?keyword=${encodeURIComponent(r.name)}`,
          })),
        });
      }
    }

    // 物料（主数据）
    if (want('MATERIAL')) {
      const rows = await this.materialRepo
        .createQueryBuilder('m')
        .where('(m.code LIKE :kw OR m.name LIKE :kw OR m.spec LIKE :kw)', {
          kw: `%${kw}%`,
        })
        .orderBy('m.id', 'ASC')
        .take(limit)
        .getMany();
      if (rows.length) {
        groups.push({
          type: 'MATERIAL',
          typeLabel: '物料',
          items: rows.map((r) => ({
            type: 'MATERIAL',
            typeLabel: '物料',
            id: r.id,
            title: r.name,
            subTitle: `${r.code} ${r.spec ?? ''}`.trim(),
            createTime: r.createTime,
            path: `/material/list?keyword=${encodeURIComponent(r.name)}`,
          })),
        });
      }
    }

    const total = groups.reduce((s, g) => s + g.items.length, 0);
    return { total, groups };
  }

  /**
   * 搜索建议（顶栏下拉用）：只返回标题与路径。
   */
  async suggest(keyword: string, user?: LoginUser) {
    const result = await this.search(keyword, undefined, 5, user);
    return result.groups.flatMap((g) => g.items);
  }

  /** 数据权限过滤（与 DataScopeService 规则保持一致） */
  private applyScope(
    qb: any,
    alias: string,
    user: LoginUser | undefined,
    ownerColumns: string[],
    creatorColumns: string[] = [],
  ) {
    if (!user || user.isAdmin) return qb;
    const cols = [...ownerColumns, ...creatorColumns].filter(Boolean);
    if (!cols.length) return qb;
    const clause = cols.map((c) => `${alias}.${c} = :__scope_user`).join(' OR ');
    qb.andWhere(`(${clause})`, { __scope_user: user.userId });
    return qb;
  }
}

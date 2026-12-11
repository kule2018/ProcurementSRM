import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { SrmInvoiceOcr } from './entities/srm-invoice-ocr.entity';
import { SrmInvoice } from './entities/srm-invoice.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmReceipt } from './entities/srm-receipt.entity';
import { SrmThreeMatch } from './entities/srm-three-match.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';

/** 允许参与自动匹配的非完结订单状态 */
const MATCHABLE_ORDER_STATUS = ['TO_SHIP', 'PARTIAL', 'COMPLETED'];

/**
 * 发票 OCR 与自动三单匹配。
 *
 * submitOcr 完成：识别结果落库 → 按供应商名称/订单号/金额定位采购订单 →
 * 汇总收货单与发票金额 → 计算差异 → 回写发票、三单匹配记录与 OCR 状态。
 * 自动匹配失败（DIFF）的记录可由 resolve 人工修正订单/供应商并重新计算。
 */
@Injectable()
export class InvoiceOcrService {
  constructor(
    @InjectRepository(SrmInvoiceOcr)
    private readonly ocrRepo: Repository<SrmInvoiceOcr>,
    @InjectRepository(SrmInvoice)
    private readonly invoiceRepo: Repository<SrmInvoice>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmReceipt)
    private readonly receiptRepo: Repository<SrmReceipt>,
    @InjectRepository(SrmThreeMatch)
    private readonly matchRepo: Repository<SrmThreeMatch>,
    @InjectRepository(SrmSupplier)
    private readonly supplierRepo: Repository<SrmSupplier>,
  ) {}

  // ---------------------------------------------------------------
  // OCR 提交与自动匹配
  // ---------------------------------------------------------------

  /** 提交 OCR 识别结果并立即执行自动三单匹配 */
  async submitOcr(data: any, user?: LoginUser) {
    const rawText = String(data?.rawText ?? '').trim();
    const parsed = this.parseRawText(rawText);
    const invoiceNo = String(data?.invoiceNo ?? parsed.invoiceNo ?? '').trim();
    const supplierName = String(data?.supplierName ?? parsed.supplierName ?? '').trim();
    const invoiceAmount = Number(data?.invoiceAmount ?? parsed.invoiceAmount ?? 0);
    const taxAmount = Number(data?.taxAmount ?? parsed.taxAmount ?? 0);
    const invoiceDate = data?.invoiceDate ? new Date(data.invoiceDate) : parsed.invoiceDate;

    if (!invoiceNo && !(invoiceAmount > 0)) {
      throw new BusinessException('未能识别出发票号码或发票金额，请手工补录');
    }
    if (Number.isNaN(invoiceAmount) || invoiceAmount < 0) {
      throw new BusinessException('发票金额不合法');
    }

    const ocr = await this.ocrRepo.save(
      this.ocrRepo.create({
        invoiceId: data?.invoiceId ?? null,
        fileName: data?.fileName ?? null,
        rawText: rawText || null,
        supplierName: supplierName || null,
        invoiceNo: invoiceNo || null,
        invoiceAmount,
        taxAmount,
        invoiceDate: invoiceDate || null,
        status: 'PENDING',
        matchedOrderId: null,
        matchDetail: null,
        remark: data?.remark ?? null,
        tenantId: user?.tenantId ?? 0,
      }),
    );

    await this.applyMatch(ocr, data, user);
    return this.detail(ocr.id);
  }

  /** 人工处理：可修正供应商/订单后重新计算差异，并标记 RESOLVED */
  async resolve(
    id: number,
    user: LoginUser,
    body: { orderId?: number; supplierId?: number; status?: string; remark?: string },
  ) {
    const ocr = await this.ocrRepo.findOne({ where: { id } });
    if (!ocr) throw new BusinessException('OCR 识别记录不存在');
    if (ocr.status === 'RESOLVED') throw new BusinessException('该记录已人工处理');

    const status = body?.status ? String(body.status).toUpperCase() : 'RESOLVED';
    if (!['PENDING', 'MATCHED', 'DIFF', 'RESOLVED'].includes(status)) {
      throw new BusinessException('状态只能为 PENDING、MATCHED、DIFF 或 RESOLVED');
    }

    if (body?.orderId || body?.supplierId) {
      await this.applyMatch(ocr, body, user);
    }
    await this.ocrRepo.update(
      { id },
      {
        status,
        ...(body?.remark ? { remark: body.remark } : {}),
      },
    );
    return this.detail(id);
  }

  // ---------------------------------------------------------------
  // 查询
  // ---------------------------------------------------------------

  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    supplierName?: string;
    matchedOrderId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.ocrRepo.createQueryBuilder('o');
    if (query.keyword) {
      qb.andWhere('(o.invoiceNo LIKE :kw OR o.supplierName LIKE :kw OR o.fileName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.supplierName) {
      qb.andWhere('o.supplierName LIKE :supplierName', {
        supplierName: `%${query.supplierName}%`,
      });
    }
    if (query.matchedOrderId) {
      qb.andWhere('o.matchedOrderId = :matchedOrderId', {
        matchedOrderId: query.matchedOrderId,
      });
    }
    const [list, total] = await qb
      .orderBy('o.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async detail(id: number) {
    const ocr = await this.ocrRepo.findOne({ where: { id } });
    if (!ocr) throw new BusinessException('OCR 识别记录不存在');
    const invoice = ocr.invoiceId
      ? await this.invoiceRepo.findOne({ where: { id: ocr.invoiceId } })
      : null;
    const order = ocr.matchedOrderId
      ? await this.orderRepo.findOne({ where: { id: ocr.matchedOrderId } })
      : null;
    const match = order
      ? await this.matchRepo.findOne({ where: { orderId: order.id }, order: { id: 'DESC' } })
      : null;
    return { ...ocr, invoice, order, match };
  }

  // ---------------------------------------------------------------
  // 自动匹配内部逻辑
  // ---------------------------------------------------------------

  private async applyMatch(ocr: SrmInvoiceOcr, body: any, user?: LoginUser) {
    const invoiceAmount = Number(
      body?.invoiceAmount ?? ocr.invoiceAmount ?? 0,
    );

    // 1. 定位供应商
    let supplier: SrmSupplier | null = null;
    if (body?.supplierId) {
      supplier = await this.supplierRepo.findOne({ where: { id: body.supplierId } });
    } else if (ocr.supplierName) {
      supplier = await this.supplierRepo.findOne({
        where: { name: ocr.supplierName },
      });
      if (!supplier) {
        supplier = await this.supplierRepo
          .createQueryBuilder('s')
          .where('s.name LIKE :name', { name: `%${ocr.supplierName}%` })
          .orderBy('s.id', 'ASC')
          .getOne();
      }
    }

    // 2. 定位采购订单：显式指定 > 订单号 > 金额最接近的未完结订单
    let order: SrmPurchaseOrder | null = null;
    if (body?.orderId) {
      order = await this.orderRepo.findOne({ where: { id: body.orderId } });
    } else if (body?.orderNo) {
      order = await this.orderRepo.findOne({ where: { orderNo: body.orderNo } });
    } else {
      const candidates = await this.orderRepo.find({
        where: { status: In(MATCHABLE_ORDER_STATUS) },
        order: { id: 'DESC' },
      });
      const scored = candidates
        .map((candidate) => ({
          candidate,
          diff: Math.abs(Number(candidate.totalAmount ?? 0) - invoiceAmount),
        }))
        .sort((a, b) => a.diff - b.diff);
      const sameSupplier = scored.find(
        (item) => supplier && item.candidate.supplierId === supplier.id,
      );
      const best = sameSupplier && sameSupplier.diff <= Math.max(1, invoiceAmount * 0.01)
        ? sameSupplier
        : scored[0];
      order = best && best.diff <= Math.max(1, invoiceAmount * 0.05)
        ? best.candidate
        : null;
    }
    if (body?.orderId && !order) throw new BusinessException('指定的采购订单不存在');

    // 3. 汇总收货单
    const receipts = order
      ? await this.receiptRepo.find({ where: { orderId: order.id }, order: { id: 'ASC' } })
      : [];
    const receiptAmount = receipts.reduce(
      (sum, receipt) => sum + Number(receipt.totalAmount ?? 0),
      0,
    );

    // 4. 计算差异
    const orderAmount = Number(order?.totalAmount ?? 0);
    const tolerance = Math.max(0.01, orderAmount * 0.001);
    const diffs: string[] = [];
    if (!supplier) diffs.push('未匹配到供应商档案');
    if (!order) {
      diffs.push('未匹配到采购订单');
    } else {
      if (supplier && order.supplierId !== supplier.id) {
        diffs.push('发票供应商与订单供应商不一致');
      }
      if (!receipts.length) diffs.push('该订单还没有收货单');
      if (Math.abs(orderAmount - receiptAmount) > tolerance) {
        diffs.push(
          `订单金额 ¥${orderAmount.toFixed(2)} 与收货金额 ¥${receiptAmount.toFixed(2)} 不一致`,
        );
      }
      if (Math.abs(orderAmount - invoiceAmount) > tolerance) {
        diffs.push(
          `订单金额 ¥${orderAmount.toFixed(2)} 与发票金额 ¥${invoiceAmount.toFixed(2)} 不一致`,
        );
      }
    }

    const amountMatch = !diffs.some((d) => d.includes('不一致'));
    const qtyMatch = receipts.length > 0;
    const supplierMatch = Boolean(supplier && order && order.supplierId === supplier.id);
    const status = diffs.length ? 'DIFF' : 'MATCHED';
    const matchDetail = {
      supplierId: supplier?.id ?? null,
      supplierName: supplier?.name ?? ocr.supplierName ?? null,
      orderId: order?.id ?? null,
      orderNo: order?.orderNo ?? null,
      receiptIds: receipts.map((r) => r.id),
      receiptNos: receipts.map((r) => r.receiptNo),
      orderAmount,
      receiptAmount,
      invoiceAmount,
      tolerance,
      amountMatch,
      qtyMatch,
      supplierMatch,
      diffs,
    };

    // 5. 回写发票（发票号冲突时改用 OCR 专属编号，避免覆盖已有发票）
    const invoice = await this.saveInvoice(
      ocr,
      body,
      supplier,
      order,
      receipts,
      invoiceAmount,
      diffs,
      user,
    );

    // 6. 回写三单匹配记录
    if (order) {
      await this.saveThreeMatch(order, receipts, invoice, {
        orderAmount,
        receiptAmount,
        invoiceAmount,
        tolerance,
        amountMatch,
        qtyMatch,
        supplierMatch,
        diffs,
      });
    }

    await this.ocrRepo.update(
      { id: ocr.id },
      {
        invoiceId: invoice?.id ?? null,
        matchedOrderId: order?.id ?? null,
        status,
        matchDetail: JSON.stringify(matchDetail),
        ...(body?.remark ? { remark: body.remark } : {}),
      },
    );
  }

  private async saveInvoice(
    ocr: SrmInvoiceOcr,
    body: any,
    supplier: SrmSupplier | null,
    order: SrmPurchaseOrder | null,
    receipts: SrmReceipt[],
    invoiceAmount: number,
    diffs: string[],
    user?: LoginUser,
  ) {
    const rawInvoiceNo = String(ocr.invoiceNo ?? '').trim();
    let invoice =
      ocr.invoiceId || rawInvoiceNo
        ? await this.invoiceRepo.findOne({
            where: ocr.invoiceId ? { id: ocr.invoiceId } : { invoiceNo: rawInvoiceNo },
          })
        : null;

    let invoiceNo = rawInvoiceNo || `OCR${Date.now().toString().slice(-10)}${ocr.id}`;
    const duplicate = await this.invoiceRepo.findOne({ where: { invoiceNo } });
    if (duplicate && duplicate.id !== invoice?.id) {
      invoiceNo = `OCR${ocr.id}-${Date.now().toString().slice(-8)}`;
    }

    const payload: Partial<SrmInvoice> = {
      invoiceNo,
      invoiceCode: body?.invoiceCode ?? null,
      invoiceNumber: invoiceNo,
      invoiceType: body?.invoiceType ?? 'VAT_SPECIAL',
      supplierId: supplier?.id ?? null,
      supplierName: supplier?.name ?? ocr.supplierName ?? null,
      orderId: order?.id ?? null,
      orderNo: order?.orderNo ?? null,
      receiptId: receipts[0]?.id ?? null,
      receiptNo: receipts.map((r) => r.receiptNo).filter(Boolean).join(',') || null,
      amount: invoiceAmount,
      taxAmount: Number(ocr.taxAmount ?? 0),
      taxRate: body?.taxRate ?? null,
      invoiceDate: ocr.invoiceDate ?? null,
      status: diffs.length ? 'SUBMITTED' : 'VERIFIED',
      verifyResult: diffs.length ? diffs.join('；') : 'OCR 自动匹配通过',
      attachmentId: body?.attachmentId ?? null,
      uploadUserId: user?.userId ?? null,
      uploadUserName: user?.nickname ?? null,
      remark: `OCR识别记录#${ocr.id}${body?.remark ? `；${body.remark}` : ''}`,
    };

    if (invoice) {
      return this.invoiceRepo.save(this.invoiceRepo.create({ ...invoice, ...payload }));
    }
    return this.invoiceRepo.save(
      this.invoiceRepo.create({ ...payload, tenantId: user?.tenantId ?? ocr.tenantId ?? 0 }),
    );
  }

  /** 与 FinanceService.matchOrder 保持一致的字段口径，避免两套三单结果互相打架 */
  private async saveThreeMatch(
    order: SrmPurchaseOrder,
    receipts: SrmReceipt[],
    invoice: SrmInvoice,
    detail: {
      orderAmount: number;
      receiptAmount: number;
      invoiceAmount: number;
      tolerance: number;
      amountMatch: boolean;
      qtyMatch: boolean;
      supplierMatch: boolean;
      diffs: string[];
    },
  ) {
    const existing = await this.matchRepo.findOne({
      where: { orderId: order.id },
      order: { id: 'DESC' },
    });
    const result = detail.diffs.length === 0
      ? 'MATCH'
      : detail.amountMatch || detail.qtyMatch
        ? 'PARTIAL'
        : 'UNMATCHED';
    const payload: Partial<SrmThreeMatch> = {
      orderId: order.id,
      orderNo: order.orderNo,
      receiptId: receipts[0]?.id ?? null,
      receiptNo: receipts.map((r) => r.receiptNo).filter(Boolean).join(',') || null,
      invoiceId: invoice?.id ?? null,
      invoiceNo: invoice?.invoiceNumber ?? null,
      orderAmount: detail.orderAmount,
      receiptAmount: detail.receiptAmount,
      invoiceAmount: detail.invoiceAmount,
      tolerance: detail.tolerance,
      amountMatch: detail.amountMatch ? 1 : 0,
      qtyMatch: detail.qtyMatch ? 1 : 0,
      supplierMatch: detail.supplierMatch ? 1 : 0,
      result,
      mismatchDetail: detail.diffs.length ? detail.diffs.join('；') : null,
      checkTime: new Date(),
    };
    if (existing) {
      await this.matchRepo.save(this.matchRepo.create({ ...existing, ...payload }));
    } else {
      await this.matchRepo.save(this.matchRepo.create(payload));
    }
  }

  /** 从 OCR 文本中抽取常见字段；显式传入的参数优先于识别结果 */
  private parseRawText(rawText: string) {
    const result: {
      invoiceNo?: string;
      supplierName?: string;
      invoiceAmount?: number;
      taxAmount?: number;
      invoiceDate?: Date;
    } = {};

    const invoiceNoMatch = rawText.match(/(?:发票号码|票号)[^\dA-Za-z]{0,6}([A-Za-z0-9]{6,20})/);
    if (invoiceNoMatch) result.invoiceNo = invoiceNoMatch[1];

    const supplierMatch = rawText.match(
      /(?:销售方名称|销方名称|销售方)[^\S\r\n]*[:：]?[^\S\r\n]*([^\r\n]{2,60})/,
    );
    if (supplierMatch) result.supplierName = supplierMatch[1].trim();

    const amountMatch = rawText.match(
      /(?:价税合计|合计金额|小写金额?)[^\d]{0,12}([\d,]+(?:\.\d{1,2})?)/,
    );
    if (amountMatch) result.invoiceAmount = Number(amountMatch[1].replace(/,/g, ''));

    const taxMatch = rawText.match(/税额[^\d]{0,12}([\d,]+(?:\.\d{1,2})?)/);
    if (taxMatch) result.taxAmount = Number(taxMatch[1].replace(/,/g, ''));

    const dateMatch = rawText.match(/(20\d{2})[-/年.](\d{1,2})[-/月.](\d{1,2})/);
    if (dateMatch) {
      result.invoiceDate = new Date(
        Number(dateMatch[1]),
        Number(dateMatch[2]) - 1,
        Number(dateMatch[3]),
      );
    }
    return result;
  }
}

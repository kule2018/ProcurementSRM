import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmInvoice } from './entities/srm-invoice.entity';
import { SrmPayment } from './entities/srm-payment.entity';
import { SrmReconciliation } from './entities/srm-reconciliation.entity';
import { SrmReconciliationItem } from './entities/srm-reconciliation-item.entity';
import { SrmThreeMatch } from './entities/srm-three-match.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmReceipt } from './entities/srm-receipt.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';
import { NotificationService } from '../system/notification.service';

/**
 * 付款 / 发票 / 对账 / 三单匹配服务（B1 / C8）。
 *
 * 业务链路：
 *   收货完成 → 供应商开票 → 录入发票 → 三单匹配 → 付款申请 → 付款审批 → 已支付 → 对账结清
 *
 * 关键校验：
 * - 发票金额不得超过收货金额（除非有明确的容差配置）
 * - 付款必须挂在已匹配的发票上
 * - 已付款的发票不允许重复付款
 */
@Injectable()
export class FinanceService {
  constructor(
    @InjectRepository(SrmInvoice) private readonly invoiceRepo: Repository<SrmInvoice>,
    @InjectRepository(SrmPayment) private readonly paymentRepo: Repository<SrmPayment>,
    @InjectRepository(SrmReconciliation)
    private readonly reconRepo: Repository<SrmReconciliation>,
    @InjectRepository(SrmReconciliationItem)
    private readonly reconItemRepo: Repository<SrmReconciliationItem>,
    @InjectRepository(SrmThreeMatch)
    private readonly matchRepo: Repository<SrmThreeMatch>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmReceipt) private readonly receiptRepo: Repository<SrmReceipt>,
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
    private readonly notification: NotificationService,
  ) {}

  // ---------------------------------------------------------------
  // 一、发票
  // ---------------------------------------------------------------

  async invoicePage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    supplierId?: number;
    orderId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.invoiceRepo.createQueryBuilder('i');
    if (query.keyword) {
      qb.andWhere('(i.invoiceNo LIKE :kw OR i.invoiceNumber LIKE :kw OR i.orderNo LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('i.status = :status', { status: query.status });
    if (query.supplierId) {
      qb.andWhere('i.supplierId = :supplierId', { supplierId: query.supplierId });
    }
    if (query.orderId) qb.andWhere('i.orderId = :orderId', { orderId: query.orderId });
    const [list, total] = await qb
      .orderBy('i.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async invoiceDetail(id: number) {
    const invoice = await this.invoiceRepo.findOne({ where: { id } });
    if (!invoice) throw new NotFoundException('发票不存在');
    const payments = await this.paymentRepo.find({
      where: { invoiceId: id },
      order: { id: 'ASC' },
    });
    return { ...invoice, payments };
  }

  /** 录入发票 */
  async createInvoice(data: any, user: LoginUser) {
    const supplier = await this.supplierRepo.findOne({
      where: { id: data.supplierId },
    });
    if (!supplier) throw new BusinessException('供应商不存在');

    // 校验金额与收货金额是否匹配
    let receiptAmount: number | null = null;
    if (data.receiptId) {
      const receipt = await this.receiptRepo.findOne({ where: { id: data.receiptId } });
      if (!receipt) throw new BusinessException('关联的收货单不存在');
      receiptAmount = Number(receipt.totalAmount ?? 0);
      if (receipt.supplierId !== supplier.id) {
        throw new BusinessException('发票供应商与收货单供应商不一致');
      }
    }

    const amount = Number(data.amount ?? 0);
    if (amount <= 0) throw new BusinessException('发票金额必须大于 0');
    if (receiptAmount !== null && amount > receiptAmount) {
      throw new BusinessException(
        `发票金额 ¥${amount.toFixed(2)} 超过收货金额 ¥${receiptAmount.toFixed(2)}`,
      );
    }

    const invoiceNo = await this.noGen.generate(
      NO_PREFIX.INVOICE,
      'srm_invoice',
      'invoice_no',
    );
    const taxAmount = Number(data.taxAmount ?? 0);
    const invoice = await this.invoiceRepo.save(
      this.invoiceRepo.create({
        invoiceNo,
        invoiceCode: data.invoiceCode ?? null,
        invoiceNumber: data.invoiceNumber,
        invoiceType: data.invoiceType ?? 'VAT_SPECIAL',
        supplierId: supplier.id,
        supplierName: supplier.name,
        orderId: data.orderId ?? null,
        orderNo: data.orderNo ?? null,
        receiptId: data.receiptId ?? null,
        receiptNo: data.receiptNo ?? null,
        amount,
        taxAmount,
        taxRate: data.taxRate ?? null,
        invoiceDate: data.invoiceDate ?? null,
        status: 'SUBMITTED',
        attachmentId: data.attachmentId ?? null,
        uploadUserId: user.userId,
        uploadUserName: user.nickname,
        remark: data.remark ?? null,
      }),
    );

    // 有订单则自动跑一次三单匹配
    if (invoice.orderId) {
      await this.matchOrder(invoice.orderId);
    }
    return this.invoiceDetail(invoice.id);
  }

  /** 审核发票 */
  async verifyInvoice(id: number, user: LoginUser, approved: boolean, remark?: string) {
    const invoice = await this.invoiceRepo.findOne({ where: { id } });
    if (!invoice) throw new NotFoundException('发票不存在');
    if (invoice.status !== 'SUBMITTED') {
      throw new BusinessException('只有待审核的发票可以查验');
    }
    await this.invoiceRepo.update(
      { id, status: 'SUBMITTED' },
      {
        status: approved ? 'VERIFIED' : 'REJECTED',
        verifyResult: remark ?? (approved ? '查验通过' : '查验不通过'),
      },
    );
    return this.invoiceDetail(id);
  }

  // ---------------------------------------------------------------
  // 二、付款
  // ---------------------------------------------------------------

  async paymentPage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    supplierId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.paymentRepo.createQueryBuilder('p');
    if (query.keyword) {
      qb.andWhere('(p.paymentNo LIKE :kw OR p.supplierName LIKE :kw OR p.orderNo LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('p.status = :status', { status: query.status });
    if (query.supplierId) {
      qb.andWhere('p.supplierId = :supplierId', { supplierId: query.supplierId });
    }
    const [list, total] = await qb
      .orderBy('p.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async paymentDetail(id: number) {
    const payment = await this.paymentRepo.findOne({ where: { id } });
    if (!payment) throw new NotFoundException('付款单不存在');
    return payment;
  }

  /** 申请付款 */
  async createPayment(data: any, user: LoginUser) {
    const supplier = await this.supplierRepo.findOne({
      where: { id: data.supplierId },
    });
    if (!supplier) throw new BusinessException('供应商不存在');

    const amount = Number(data.amount ?? 0);
    if (amount <= 0) throw new BusinessException('付款金额必须大于 0');

    // 挂发票时做金额与重复付款校验
    if (data.invoiceId) {
      const invoice = await this.invoiceRepo.findOne({ where: { id: data.invoiceId } });
      if (!invoice) throw new BusinessException('关联的发票不存在');
      if (invoice.status !== 'MATCHED' && invoice.status !== 'VERIFIED') {
        throw new BusinessException(
          '只有已查验或已匹配的发票才能申请付款',
        );
      }
      if (amount > Number(invoice.amount)) {
        throw new BusinessException(
          `付款金额 ¥${amount.toFixed(2)} 超过发票金额 ¥${Number(invoice.amount).toFixed(2)}`,
        );
      }
      const paid = await this.paymentRepo
        .createQueryBuilder('p')
        .where('p.invoiceId = :invoiceId', { invoiceId: invoice.id })
        .andWhere('p.status IN (:...statuses)', {
          statuses: ['APPROVING', 'APPROVED', 'PAID'],
        })
        .getCount();
      if (paid > 0) {
        throw new BusinessException('该发票已有在途或已完成的付款单');
      }
    }

    const paymentNo = await this.noGen.generate(
      NO_PREFIX.PAYMENT,
      'srm_payment',
      'payment_no',
    );
    const payment = await this.paymentRepo.save(
      this.paymentRepo.create({
        paymentNo,
        supplierId: supplier.id,
        supplierName: supplier.name,
        invoiceId: data.invoiceId ?? null,
        invoiceNo: data.invoiceNo ?? null,
        orderId: data.orderId ?? null,
        orderNo: data.orderNo ?? null,
        contractId: data.contractId ?? null,
        contractNo: data.contractNo ?? null,
        paymentType: data.paymentType ?? 'FINAL',
        amount,
        currency: data.currency ?? 'CNY',
        payDate: data.payDate ?? null,
        status: 'APPROVING',
        payMethod: data.payMethod ?? null,
        payeeAccount: data.payeeAccount ?? supplier.bankAccount ?? null,
        payeeBank: data.payeeBank ?? supplier.bankName ?? null,
        applyUserId: user.userId,
        applyUserName: user.nickname,
        remark: data.remark ?? null,
      }),
    );

    await this.notification.notifyAdmins({
      title: `付款待审批：${paymentNo}`,
      content: `${user.nickname} 申请付款「${supplier.name}」¥${amount.toFixed(2)}，请审批。`,
      type: 'APPROVE',
      bizType: 'PAYMENT',
      bizId: payment.id,
      bizNo: paymentNo,
    });
    return this.paymentDetail(payment.id);
  }

  /** 付款审批 */
  async approvePayment(id: number, user: LoginUser, approved: boolean, remark?: string) {
    const payment = await this.paymentRepo.findOne({ where: { id } });
    if (!payment) throw new NotFoundException('付款单不存在');
    if (payment.status !== 'APPROVING') {
      throw new BusinessException('只有审批中的付款单可以审批');
    }
    await this.paymentRepo.update(
      { id, status: 'APPROVING' },
      {
        status: approved ? 'APPROVED' : 'CANCELLED',
        approveUserId: user.userId,
        approveTime: new Date(),
        approveRemark: remark ?? null,
      },
    );
    if (approved && payment.invoiceId) {
      await this.invoiceRepo.update(
        { id: payment.invoiceId },
        { status: 'MATCHED' },
      );
    }
    if (!approved) {
      await this.notification.send({
        userId: payment.applyUserId ?? 0,
        title: `付款被驳回：${payment.paymentNo}`,
        content: `付款申请「${payment.paymentNo}」被驳回。${remark ?? ''}`,
        type: 'APPROVE',
        bizType: 'PAYMENT',
        bizId: payment.id,
        bizNo: payment.paymentNo,
      });
    }
    return this.paymentDetail(id);
  }

  /** 确认付款 */
  async pay(id: number, data: { payDate?: string; voucherNo?: string; remark?: string }) {
    const payment = await this.paymentRepo.findOne({ where: { id } });
    if (!payment) throw new NotFoundException('付款单不存在');
    if (payment.status !== 'APPROVED') {
      throw new BusinessException('只有已批准的付款单可以支付');
    }
    await this.paymentRepo.update(
      { id, status: 'APPROVED' },
      {
        status: 'PAID',
        payDate: data?.payDate ?? new Date(),
        voucherNo: data?.voucherNo ?? null,
        payTime: new Date(),
        remark: data?.remark ?? payment.remark,
      },
    );
    return this.paymentDetail(id);
  }

  // ---------------------------------------------------------------
  // 三、三单匹配（C8）
  // ---------------------------------------------------------------

  /**
   * 对某订单跑一次三单匹配：订单 ↔ 收货 ↔ 发票。
   */
  async matchOrder(orderId: number) {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');

    // 取该订单下所有收货单汇总
    const receipts = await this.receiptRepo.find({
      where: { orderId },
    });
    const receiptAmount = receipts.reduce(
      (s, r) => s + Number(r.totalAmount ?? 0),
      0,
    );
    const receiptNo = receipts.map((r) => r.receiptNo).filter(Boolean).join(',');

    // 取该订单下所有发票汇总
    const invoices = await this.invoiceRepo.find({
      where: { orderId },
    });
    const invoiceAmount = invoices.reduce(
      (s, i) => s + Number(i.amount ?? 0),
      0,
    );

    const orderAmount = Number(order.totalAmount ?? 0);
    const tolerance = Math.max(0.01, orderAmount * 0.001);

    const amountMatch =
      Math.abs(orderAmount - receiptAmount) <= tolerance &&
      Math.abs(orderAmount - invoiceAmount) <= tolerance;
    const supplierMatch = invoices.every(
      (i) => i.supplierId === order.supplierId,
    );
    const qtyMatch = receipts.length > 0;

    const mismatches: string[] = [];
    if (Math.abs(orderAmount - receiptAmount) > tolerance) {
      mismatches.push(
        `订单金额 ¥${orderAmount.toFixed(2)} 与收货金额 ¥${receiptAmount.toFixed(2)} 不一致`,
      );
    }
    if (Math.abs(orderAmount - invoiceAmount) > tolerance) {
      mismatches.push(
        `订单金额 ¥${orderAmount.toFixed(2)} 与发票金额 ¥${invoiceAmount.toFixed(2)} 不一致`,
      );
    }
    if (!supplierMatch) {
      mismatches.push('发票供应商与订单供应商不一致');
    }
    if (!receipts.length) {
      mismatches.push('该订单还没有收货单');
    }

    const result = mismatches.length === 0 ? 'MATCH' : amountMatch || qtyMatch ? 'PARTIAL' : 'UNMATCHED';

    const existing = await this.matchRepo.findOne({
      where: { orderId },
      order: { id: 'DESC' },
    });
    const payload = {
      orderId,
      orderNo: order.orderNo,
      receiptId: receipts[0]?.id ?? null,
      receiptNo: receiptNo || null,
      invoiceId: invoices[0]?.id ?? null,
      invoiceNo: invoices[0]?.invoiceNumber ?? null,
      orderAmount,
      receiptAmount,
      invoiceAmount,
      tolerance,
      amountMatch: amountMatch ? 1 : 0,
      qtyMatch: qtyMatch ? 1 : 0,
      supplierMatch: supplierMatch ? 1 : 0,
      result,
      mismatchDetail: mismatches.length ? mismatches.join('；') : null,
      checkTime: new Date(),
    };

    if (existing) {
      await this.matchRepo.save({ ...existing, ...payload });
    } else {
      await this.matchRepo.save(this.matchRepo.create(payload));
    }
    return { ...payload, id: existing?.id };
  }

  /** 三单匹配列表 */
  async matchPage(query: { page?: number; pageSize?: number; result?: string }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.matchRepo.createQueryBuilder('m');
    if (query.result) qb.andWhere('m.result = :result', { result: query.result });
    const [list, total] = await qb
      .orderBy('m.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  // ---------------------------------------------------------------
  // 四、对账
  // ---------------------------------------------------------------

  /**
   * 生成对账单：按供应商 + 期间汇总订单、收货、发票、付款。
   */
  async generateReconciliation(data: {
    supplierId: number;
    periodStart: string;
    periodEnd: string;
    remark?: string;
  }, user: LoginUser) {
    const supplier = await this.supplierRepo.findOne({
      where: { id: data.supplierId },
    });
    if (!supplier) throw new BusinessException('供应商不存在');

    const reconNo = await this.noGen.generate(
      NO_PREFIX.RECON,
      'srm_reconciliation',
      'recon_no',
    );

    return this.dataSource.transaction(async (manager) => {
      // 期间内该供应商的订单
      const orders = await manager.query(
        `SELECT o.id, o.order_no, o.total_amount, o.supplier_id
           FROM srm_purchase_order o
          WHERE o.supplier_id = ? AND o.deleted IS NULL
            AND o.create_time BETWEEN ? AND ?
          ORDER BY o.id ASC`,
        [data.supplierId, data.periodStart, data.periodEnd],
      );

      const items: any[] = [];
      let receiptTotal = 0;
      let invoiceTotal = 0;

      for (const order of orders) {
        const receipts = await manager.query(
          `SELECT receipt_no, total_amount FROM srm_receipt
            WHERE order_id = ? AND deleted IS NULL`,
          [order.id],
        );
        const invoices = await manager.query(
          `SELECT invoice_number, amount FROM srm_invoice
            WHERE order_id = ? AND deleted IS NULL`,
          [order.id],
        );
        const receiptAmount = receipts.reduce(
          (s: number, r: any) => s + Number(r.total_amount ?? 0),
          0,
        );
        const invoiceAmount = invoices.reduce(
          (s: number, i: any) => s + Number(i.amount ?? 0),
          0,
        );
        receiptTotal += receiptAmount;
        invoiceTotal += invoiceAmount;

        const diff = receiptAmount - invoiceAmount;
        const matchResult =
          Math.abs(diff) <= 0.01 ? 'MATCH' : invoiceAmount > 0 ? 'PARTIAL' : 'UNMATCHED';

        items.push({
          orderId: order.id,
          orderNo: order.order_no,
          receiptNo: receipts.map((r: any) => r.receipt_no).filter(Boolean).join(','),
          invoiceNo: invoices.map((i: any) => i.invoice_number).filter(Boolean).join(','),
          orderAmount: Number(order.total_amount ?? 0),
          receiptAmount,
          invoiceAmount,
          differenceAmount: Math.round(diff * 100) / 100,
          matchResult,
          remark: matchResult === 'MATCH' ? null : '收货与发票金额存在差异',
        });
      }

      const payments = await manager.query(
        `SELECT COALESCE(SUM(amount), 0) AS paid
           FROM srm_payment
          WHERE supplier_id = ? AND status = 'PAID' AND deleted IS NULL`,
        [data.supplierId],
      );
      const paymentAmount = Number(payments?.[0]?.paid ?? 0);

      const recon = await manager.save(
        SrmReconciliation,
        manager.create(SrmReconciliation, {
          reconNo,
          supplierId: supplier.id,
          supplierName: supplier.name,
          periodStart: data.periodStart,
          periodEnd: data.periodEnd,
          orderCount: orders.length,
          receiptAmount: Math.round(receiptTotal * 100) / 100,
          invoiceAmount: Math.round(invoiceTotal * 100) / 100,
          paymentAmount: Math.round(paymentAmount * 100) / 100,
          differenceAmount: Math.round((receiptTotal - invoiceTotal) * 100) / 100,
          status: 'DRAFT',
          createUserId: user.userId,
          createUserName: user.nickname,
          remark: data.remark ?? null,
        }),
      );

      if (items.length) {
        await manager.save(
          SrmReconciliationItem,
          items.map((i) => manager.create(SrmReconciliationItem, { ...i, reconId: recon.id })),
        );
      }

      return this.reconDetail(recon.id);
    });
  }

  async reconPage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    supplierId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.reconRepo.createQueryBuilder('r');
    if (query.keyword) {
      qb.andWhere('(r.reconNo LIKE :kw OR r.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    if (query.supplierId) {
      qb.andWhere('r.supplierId = :supplierId', { supplierId: query.supplierId });
    }
    const [list, total] = await qb
      .orderBy('r.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async reconDetail(id: number) {
    const recon = await this.reconRepo.findOne({ where: { id } });
    if (!recon) throw new NotFoundException('对账单不存在');
    const items = await this.reconItemRepo.find({
      where: { reconId: id },
      order: { id: 'ASC' },
    });
    return { ...recon, items };
  }

  /** 发送对账单给供应商（站内通知 + 邮件） */
  async sendReconciliation(id: number) {
    const recon = await this.reconDetail(id);
    if (recon.status !== 'DRAFT' && recon.status !== 'DISPUTED') {
      throw new BusinessException('只有草稿或存在争议的对账单可以发送');
    }
    await this.reconRepo.update(
      { id, status: recon.status },
      { status: 'SENT' },
    );

    const supplier = await this.supplierRepo.findOne({
      where: { id: recon.supplierId },
    });
    const content = [
      `对账单号：${recon.reconNo}`,
      `对账期间：${recon.periodStart} ~ ${recon.periodEnd}`,
      `订单笔数：${recon.orderCount}`,
      `收货金额：¥${Number(recon.receiptAmount).toFixed(2)}`,
      `发票金额：¥${Number(recon.invoiceAmount).toFixed(2)}`,
      `差异金额：¥${Number(recon.differenceAmount).toFixed(2)}`,
    ].join('\n');

    if (supplier?.email) {
      await this.notification.sendEmail({
        to: [supplier.email],
        subject: `【SRM】对账单 ${recon.reconNo}`,
        content,
      });
    }
    return this.reconDetail(id);
  }

  /** 供应商确认对账单 */
  async confirmReconciliation(id: number, agreed: boolean, reply?: string) {
    const recon = await this.reconRepo.findOne({ where: { id } });
    if (!recon) throw new NotFoundException('对账单不存在');
    if (recon.status !== 'SENT') {
      throw new BusinessException('只有已发送的对账单可以确认');
    }
    await this.reconRepo.update(
      { id, status: 'SENT' },
      {
        status: agreed ? 'CONFIRMED' : 'DISPUTED',
        supplierReply: reply ?? null,
        confirmTime: new Date(),
      },
    );
    return this.reconDetail(id);
  }

  /** 对账单结清 */
  async settleReconciliation(id: number) {
    const recon = await this.reconRepo.findOne({ where: { id } });
    if (!recon) throw new NotFoundException('对账单不存在');
    if (recon.status !== 'CONFIRMED') {
      throw new BusinessException('只有供应商已确认的对账单可以结清');
    }
    await this.reconRepo.update({ id, status: 'CONFIRMED' }, { status: 'SETTLED' });
    return this.reconDetail(id);
  }
}

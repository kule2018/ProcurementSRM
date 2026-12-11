import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmContractSignature } from './entities/srm-contract-signature.entity';
import { SrmContract } from './entities/srm-contract.entity';
import { SrmInvoice } from './entities/srm-invoice.entity';
import { SrmPayment } from './entities/srm-payment.entity';
import { BusinessException } from '../../common/business.exception';
import { NoGeneratorService } from '../../common/no-generator.service';

/**
 * 合同签章归档与履约预警服务。
 * - recordSignature：登记签章记录（上传件 / 外部电子签）；
 * - archive：为签章记录生成归档编号与归档地址；
 * - expiring：到期预警（默认 30 天内到期的生效合同）；
 * - longUnbilled / risk：履约风险（长期未开票、超合同额付款）。
 */
@Injectable()
export class ContractLifecycleService {
  constructor(
    @InjectRepository(SrmContractSignature)
    private readonly signatureRepo: Repository<SrmContractSignature>,
    @InjectRepository(SrmContract)
    private readonly contractRepo: Repository<SrmContract>,
    @InjectRepository(SrmInvoice)
    private readonly invoiceRepo: Repository<SrmInvoice>,
    @InjectRepository(SrmPayment)
    private readonly paymentRepo: Repository<SrmPayment>,
    private readonly noGen: NoGeneratorService,
  ) {}

  // ---------------------------------------------------------------
  // 一、签章与归档
  // ---------------------------------------------------------------

  async signaturePage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    contractId?: number;
    status?: string;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.signatureRepo.createQueryBuilder('s');
    if (query.keyword) {
      qb.andWhere('(s.contractNo LIKE :kw OR s.signerName LIKE :kw OR s.archiveNo LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.contractId) {
      qb.andWhere('s.contractId = :contractId', { contractId: Number(query.contractId) });
    }
    if (query.status) qb.andWhere('s.status = :status', { status: query.status });
    const [list, total] = await qb
      .orderBy('s.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 登记一条签章记录；合同号缺省时从合同主表补齐。 */
  async recordSignature(data: any) {
    const contractId = Number(data.contractId);
    if (!contractId) throw new BusinessException('请选择要签章的合同');
    const contract = await this.contractRepo.findOne({ where: { id: contractId } });
    if (!contract) throw new BusinessException('合同不存在');
    const method = data.signMethod ?? 'UPLOAD';
    if (!['UPLOAD', 'EXTERNAL'].includes(method)) {
      throw new BusinessException('签署方式仅支持 UPLOAD / EXTERNAL');
    }
    const status = data.status ?? 'SIGNED';
    if (!['PENDING', 'SIGNED', 'VOID'].includes(status)) {
      throw new BusinessException('签章状态仅支持 PENDING / SIGNED / VOID');
    }
    const record = await this.signatureRepo.save(
      this.signatureRepo.create({
        contractId,
        contractNo: data.contractNo ?? contract.contractNo,
        signerName: data.signerName ?? null,
        signerUserId: data.signerUserId ?? null,
        signMethod: method,
        signFileUrl: data.signFileUrl ?? null,
        signedAt: data.signedAt ? new Date(data.signedAt) : new Date(),
        status,
        remark: data.remark ?? null,
      }),
    );
    return record;
  }

  /** 归档：生成归档编号（已有编号则复用），可补充归档文件地址。 */
  async archive(id: number, data: any) {
    const record = await this.signatureRepo.findOne({ where: { id } });
    if (!record) throw new NotFoundException('签章记录不存在');
    if (record.status === 'VOID') {
      throw new BusinessException('已作废的签章记录不能归档');
    }
    const archiveNo =
      record.archiveNo ||
      (await this.noGen.generate('AR', 'srm_contract_signature', 'archive_no'));
    const affected = await this.signatureRepo.update(id, {
      archiveNo,
      archiveUrl: data?.archiveUrl ?? record.archiveUrl ?? null,
      remark: data?.remark ?? record.remark ?? null,
    });
    if (!affected.affected) throw new BusinessException('归档失败，请重试');
    return this.signatureRepo.findOne({ where: { id } });
  }

  // ---------------------------------------------------------------
  // 二、到期与履约预警
  // ---------------------------------------------------------------

  /** 到期预警：default 30 天内到期的生效合同，按到期日升序。 */
  async expiring(query: { days?: number; page?: number; pageSize?: number }) {
    const days = Number(query.days ?? 30);
    const today = this.startOfDay(new Date());
    const upper = new Date(today);
    upper.setDate(upper.getDate() + days);
    const [list, total] = await this.contractRepo
      .createQueryBuilder('c')
      .where("c.status = 'EFFECTIVE'")
      .andWhere('c.endDate IS NOT NULL')
      .andWhere('c.endDate >= :from', { from: this.dateStr(today) })
      .andWhere('c.endDate <= :to', { to: this.dateStr(upper) })
      .orderBy('c.endDate', 'ASC')
      .skip((Number(query.page ?? 1) - 1) * Number(query.pageSize ?? 10))
      .take(Number(query.pageSize ?? 10))
      .getManyAndCount();
    return {
      list: list.map((c) => ({
        ...c,
        daysLeft: Math.round(
          (new Date(c.endDate).setHours(0, 0, 0, 0) - today.getTime()) / 86400000,
        ),
      })),
      total,
      days,
    };
  }

  /**
   * 长期未开票：生效超过 N 天且在其后没有任何有效发票的合同。
   * 发票表无 contract_id，按供应商 + 合同生效日之后开票记录近似匹配。
   */
  async longUnbilled(query: { days?: number }) {
    const days = Number(query.days ?? 60);
    const cutoff = this.startOfDay(new Date());
    cutoff.setDate(cutoff.getDate() - days);
    const contracts = await this.contractRepo
      .createQueryBuilder('c')
      .where("c.status IN ('EFFECTIVE', 'SIGNING')")
      .andWhere('c.startDate IS NOT NULL')
      .andWhere('c.startDate <= :cutoff', { cutoff: this.dateStr(cutoff) })
      .orderBy('c.startDate', 'ASC')
      .getMany();

    const list: any[] = [];
    for (const c of contracts) {
      const invoices = await this.invoiceRepo
        .createQueryBuilder('i')
        .where('i.supplierId = :supplierId', { supplierId: c.supplierId })
        .andWhere('i.status <> :rejected', { rejected: 'REJECTED' })
        .andWhere('i.createTime >= :start', { start: c.startDate })
        .getMany();
      if (invoices.length) continue;
      const paidAmount = await this.paidAmount(c.id);
      list.push({
        contractId: c.id,
        contractNo: c.contractNo,
        contractName: c.name,
        supplierName: c.supplierName,
        startDate: c.startDate,
        endDate: c.endDate,
        amount: c.amount,
        billedAmount: 0,
        paidAmount,
        riskType: 'LONG_UNBILLED',
        riskLabel: '长期未开票',
        reason: `合同生效已超过 ${days} 天，仍未匹配到供应商发票`,
      });
    }
    return { list, total: list.length, days };
  }

  /** 履约风险汇总：长期未开票 + 累计付款超过合同额。 */
  async risk(query: { days?: number }) {
    const unbilled = await this.longUnbilled(query);
    const contracts = await this.contractRepo.find({
      where: [{ status: 'EFFECTIVE' }, { status: 'SIGNING' }],
    });
    const overpaid: any[] = [];
    for (const c of contracts) {
      const paidAmount = await this.paidAmount(c.id);
      const amount = Number(c.amount ?? 0);
      if (amount > 0 && paidAmount > amount) {
        overpaid.push({
          contractId: c.id,
          contractNo: c.contractNo,
          contractName: c.name,
          supplierName: c.supplierName,
          startDate: c.startDate,
          endDate: c.endDate,
          amount,
          billedAmount: null,
          paidAmount,
          riskType: 'OVERPAID',
          riskLabel: '付款超合同额',
          reason: `累计付款 ¥${paidAmount.toFixed(2)} 已超过合同金额 ¥${amount.toFixed(2)}`,
        });
      }
    }
    const list = [...unbilled.list, ...overpaid];
    return {
      list,
      total: list.length,
      longUnbilledCount: unbilled.total,
      overpaidCount: overpaid.length,
    };
  }

  private async paidAmount(contractId: number): Promise<number> {
    const payments = await this.paymentRepo.find({ where: { contractId } });
    return this.round2(
      payments
        .filter((p) => p.status !== 'CANCELLED')
        .reduce((sum, p) => sum + Number(p.amount ?? 0), 0),
    );
  }

  private startOfDay(d: Date): Date {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }

  private dateStr(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
  }

  private round2(v: number): number {
    return Math.round(v * 100) / 100;
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmInspection } from './entities/srm-inspection.entity';
import { SrmInspectionItem } from './entities/srm-inspection-item.entity';
import { SrmReceipt } from './entities/srm-receipt.entity';
import { SrmReceiptItem } from './entities/srm-receipt-item.entity';
import { SrmQualityIssue } from './entities/srm-quality-issue.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../auth/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';

/** 生成检验单时预置的常规检验项目 */
const DEFAULT_CHECKS = [
  { itemName: '外观检查', standard: '包装完好，物料无明显破损、变形、锈蚀' },
  { itemName: '规格型号', standard: '与采购订单及收货单一致' },
  { itemName: '数量核对', standard: '送检数量与收货数量一致' },
];

const RESULT_LABEL: Record<string, string> = {
  PASS: '合格',
  CONCEDED: '让步接收',
  REJECT: '退货',
};

/**
 * 来料检验（IQC）。
 *
 * 链路：收货单 → 按明细生成检验单 → 填写项目结果 → 提交检验结论；
 * 判定为退货或存在 NG 项目时，自动写入 srm_quality_issue。
 */
@Injectable()
export class InspectionService {
  constructor(
    @InjectRepository(SrmInspection)
    private readonly inspectionRepo: Repository<SrmInspection>,
    @InjectRepository(SrmInspectionItem)
    private readonly itemRepo: Repository<SrmInspectionItem>,
    @InjectRepository(SrmReceipt)
    private readonly receiptRepo: Repository<SrmReceipt>,
    @InjectRepository(SrmReceiptItem)
    private readonly receiptItemRepo: Repository<SrmReceiptItem>,
    @InjectRepository(SrmQualityIssue)
    private readonly issueRepo: Repository<SrmQualityIssue>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------
  // 检验单生成与提交
  // ---------------------------------------------------------------

  /** 从收货单明细生成检验单（一条收货明细一张检验单） */
  async createFromReceipt(receiptId: number, user?: LoginUser) {
    const receipt = await this.receiptRepo.findOne({ where: { id: receiptId } });
    if (!receipt) throw new NotFoundException('收货单不存在');

    const exists = await this.inspectionRepo.count({ where: { receiptId } });
    if (exists) throw new BusinessException('该收货单已生成检验单，请勿重复生成');

    const receiptItems = await this.receiptItemRepo.find({
      where: { receiptId },
      order: { id: 'ASC' },
    });
    if (!receiptItems.length) throw new BusinessException('收货单没有明细，无法生成检验单');

    // 单号在事务外分配，避免与单号生成器的独立事务互相等待
    const nos: string[] = [];
    for (let i = 0; i < receiptItems.length; i += 1) {
      nos.push(await this.noGen.generate('IQC', 'srm_inspection', 'inspect_no'));
    }

    const created = await this.dataSource.transaction(async (manager) => {
      const inspections: SrmInspection[] = [];
      const items: SrmInspectionItem[] = [];

      for (let i = 0; i < receiptItems.length; i += 1) {
        const it = receiptItems[i];
        const inspection = await manager.save(
          SrmInspection,
          manager.create(SrmInspection, {
            inspectNo: nos[i],
            receiptId: receipt.id,
            receiptNo: receipt.receiptNo,
            supplierId: receipt.supplierId,
            supplierName: receipt.supplierName,
            materialId: it.materialId,
            materialCode: it.materialCode,
            materialName: it.materialName,
            inspectQty: Number(it.quantity ?? 0),
            sampleQty: 0,
            result: 'PENDING',
            tenantId: receipt.tenantId ?? user?.tenantId ?? 0,
          }),
        );
        inspections.push(inspection);

        for (const check of DEFAULT_CHECKS) {
          items.push(
            manager.create(SrmInspectionItem, {
              inspectionId: inspection.id,
              itemName: check.itemName,
              standard: check.standard,
              sampleQty: 0,
              result: null,
              tenantId: inspection.tenantId ?? 0,
            }),
          );
        }
      }

      await manager.save(SrmInspectionItem, items);
      return inspections;
    });

    return {
      receiptId,
      receiptNo: receipt.receiptNo,
      total: created.length,
      list: created.map((row) => ({ id: row.id, inspectNo: row.inspectNo })),
    };
  }

  /** 提交检验结果；不合格时自动登记质量异常 */
  async submit(id: number, data: any, user: LoginUser) {
    const inspection = await this.inspectionRepo.findOne({ where: { id } });
    if (!inspection) throw new NotFoundException('检验单不存在');
    if (inspection.result !== 'PENDING') {
      throw new BusinessException('该检验单已提交检验结果');
    }

    const result = String(data?.result ?? '').toUpperCase();
    if (!['PASS', 'CONCEDED', 'REJECT'].includes(result)) {
      throw new BusinessException('检验结论必须是 PASS / CONCEDED / REJECT');
    }

    const incoming = Array.isArray(data?.items) && data.items.length ? data.items : null;
    for (const row of incoming ?? []) {
      const itemResult = row?.result ? String(row.result).toUpperCase() : null;
      if (itemResult && !['OK', 'NG'].includes(itemResult)) {
        throw new BusinessException(`检验项目「${row?.itemName ?? ''}」的结果只能是 OK 或 NG`);
      }
    }

    const oldItems = await this.itemRepo.find({ where: { inspectionId: id } });
    const hasNg = incoming
      ? incoming.some((row) => String(row?.result ?? '').toUpperCase() === 'NG')
      : oldItems.some((row) => String(row?.result ?? '').toUpperCase() === 'NG');
    const needIssue = result === 'REJECT' || hasNg;

    const sampleQty = incoming
      ? incoming.reduce((sum, row) => sum + Number(row?.sampleQty ?? 0), 0)
      : Number(inspection.sampleQty ?? 0);
    const ngNames = (incoming ?? oldItems)
      .filter((row) => String(row?.result ?? '').toUpperCase() === 'NG')
      .map((row) => row?.itemName)
      .filter(Boolean)
      .join('、');
    const description =
      `来料检验单 ${inspection.inspectNo} 判定为${RESULT_LABEL[result]}` +
      (ngNames ? `，不合格项目：${ngNames}` : '') +
      (data?.remark ? `；检验备注：${data.remark}` : '');

    const issueNo = needIssue
      ? await this.noGen.generate(NO_PREFIX.QUALITY, 'srm_quality_issue', 'issue_no')
      : null;

    await this.dataSource.transaction(async (manager) => {
      if (incoming) {
        await manager.softDelete(SrmInspectionItem, { inspectionId: id });
        await manager.save(
          SrmInspectionItem,
          incoming.map((row, index) =>
            manager.create(SrmInspectionItem, {
              inspectionId: id,
              itemName: row?.itemName ?? `检验项目${index + 1}`,
              standard: row?.standard ?? null,
              sampleQty: Number(row?.sampleQty ?? 0),
              actualValue: row?.actualValue ?? null,
              result: row?.result ? String(row.result).toUpperCase() : null,
              remark: row?.remark ?? null,
              tenantId: inspection.tenantId ?? 0,
            }),
          ),
        );
      }

      await manager.update(
        SrmInspection,
        { id, result: 'PENDING' },
        {
          result,
          sampleQty: Math.round(sampleQty * 10000) / 10000,
          inspectorId: user?.userId ?? null,
          inspectTime: new Date(),
          remark: data?.remark ?? inspection.remark ?? null,
        },
      );

      if (needIssue) {
        await manager.save(
          SrmQualityIssue,
          manager.create(SrmQualityIssue, {
            issueNo,
            receiptId: inspection.receiptId,
            receiptNo: inspection.receiptNo,
            materialId: inspection.materialId,
            materialCode: inspection.materialCode,
            materialName: inspection.materialName,
            supplierId: inspection.supplierId,
            supplierName: inspection.supplierName,
            issueType: 'QUALITY',
            severity: result === 'REJECT' ? 'HIGH' : 'MEDIUM',
            description,
            quantity: inspection.inspectQty,
            status: 'OPEN',
            reportUserId: user?.userId ?? null,
            reportUserName: user?.nickname ?? null,
          }),
        );
      }
    });

    const qualityIssue = issueNo
      ? await this.issueRepo.findOne({ where: { issueNo } })
      : null;
    return { ...(await this.detail(id)), qualityIssue };
  }

  // ---------------------------------------------------------------
  // 查询
  // ---------------------------------------------------------------

  /** 检验单分页 */
  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    result?: string;
    supplierId?: number;
    receiptId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.inspectionRepo.createQueryBuilder('i');
    if (query.keyword) {
      qb.andWhere(
        '(i.inspectNo LIKE :kw OR i.receiptNo LIKE :kw OR i.supplierName LIKE :kw OR i.materialName LIKE :kw)',
        { kw: `%${query.keyword}%` },
      );
    }
    if (query.result) qb.andWhere('i.result = :result', { result: query.result });
    if (query.supplierId) {
      qb.andWhere('i.supplierId = :supplierId', { supplierId: query.supplierId });
    }
    if (query.receiptId) {
      qb.andWhere('i.receiptId = :receiptId', { receiptId: query.receiptId });
    }
    const [list, total] = await qb
      .orderBy('i.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 检验单详情（含检验项目） */
  async detail(id: number) {
    const inspection = await this.inspectionRepo.findOne({ where: { id } });
    if (!inspection) throw new NotFoundException('检验单不存在');
    const items = await this.itemRepo.find({
      where: { inspectionId: id },
      order: { id: 'ASC' },
    });
    return { ...inspection, items };
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmRequestMerge } from './entities/srm-request-merge.entity';
import { SrmRequestMergeItem } from './entities/srm-request-merge-item.entity';
import { SrmPurchaseRequest } from './entities/srm-purchase-request.entity';
import { SrmPurchaseRequestItem } from './entities/srm-purchase-request-item.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmInquiryItem } from './entities/srm-inquiry-item.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';

/**
 * 需求汇总请购合并服务。
 *
 * 规则：仅「已通过（APPROVED）且未转询价（inquiryId 为空）」的采购申请可参与合并；
 * mergeIntoInquiry 会直接生成询价单及明细快照，并把来源申请标记为 CONVERTED。
 * 这里不依赖也不修改 InquiryService。
 */
@Injectable()
export class RequestMergeService {
  constructor(
    @InjectRepository(SrmRequestMerge)
    private readonly mergeRepo: Repository<SrmRequestMerge>,
    @InjectRepository(SrmRequestMergeItem)
    private readonly itemRepo: Repository<SrmRequestMergeItem>,
    @InjectRepository(SrmPurchaseRequest)
    private readonly requestRepo: Repository<SrmPurchaseRequest>,
    @InjectRepository(SrmPurchaseRequestItem)
    private readonly requestItemRepo: Repository<SrmPurchaseRequestItem>,
    @InjectRepository(SrmInquiryItem)
    private readonly inquiryItemRepo: Repository<SrmInquiryItem>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------
  // 一、汇总单 CRUD
  // ---------------------------------------------------------------

  async page(query: { page?: number; pageSize?: number; keyword?: string; status?: string }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.mergeRepo.createQueryBuilder('m');
    if (query.keyword) {
      qb.andWhere('(m.mergeNo LIKE :kw OR m.title LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('m.status = :status', { status: query.status });
    const [list, total] = await qb
      .orderBy('m.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async detail(id: number) {
    const merge = await this.mergeRepo.findOne({ where: { id } });
    if (!merge) throw new NotFoundException('需求汇总单不存在');
    const items = await this.itemRepo.find({
      where: { mergeId: id },
      order: { id: 'ASC' },
    });
    return { ...merge, items };
  }

  async create(data: any, user?: LoginUser) {
    const mergeNo = await this.noGen.generate('RM', 'srm_request_merge', 'merge_no');
    const merge = await this.mergeRepo.save(
      this.mergeRepo.create({
        mergeNo,
        title: data.title ?? '采购需求汇总',
        status: 'DRAFT',
        creatorId: user?.userId ?? data.creatorId ?? null,
        remark: data.remark ?? null,
      }),
    );
    return this.detail(merge.id);
  }

  async update(id: number, data: any) {
    const merge = await this.mergeRepo.findOne({ where: { id } });
    if (!merge) throw new NotFoundException('需求汇总单不存在');
    if (merge.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的需求汇总单可以修改');
    }
    await this.mergeRepo.update(id, {
      title: data.title ?? merge.title,
      remark: data.remark ?? merge.remark,
    });
    return this.detail(id);
  }

  async remove(id: number) {
    const merge = await this.mergeRepo.findOne({ where: { id } });
    if (!merge) throw new NotFoundException('需求汇总单不存在');
    if (merge.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的需求汇总单可以删除');
    }
    await this.itemRepo.delete({ mergeId: id });
    await this.mergeRepo.softDelete(id);
  }

  /** 取消草稿汇总单（已合并转询价的不允许取消）。 */
  async cancel(id: number) {
    const merge = await this.mergeRepo.findOne({ where: { id } });
    if (!merge) throw new NotFoundException('需求汇总单不存在');
    if (merge.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的需求汇总单可以取消');
    }
    await this.itemRepo.delete({ mergeId: id });
    const affected = await this.mergeRepo.update({ id, status: 'DRAFT' }, { status: 'CANCELLED' });
    if (!affected.affected) throw new BusinessException('汇总单状态已变化，请刷新后重试');
    return this.detail(id);
  }

  // ---------------------------------------------------------------
  // 二、合并转询价
  // ---------------------------------------------------------------

  /**
   * 合并多个已通过、未转询价的申请明细，生成询价单快照并将汇总单标记为 MERGED。
   * @param id 汇总单 id
   * @param data.requestIds 本次参与合并的申请 id 列表；不传时取草稿快照中已选的申请
   */
  async mergeIntoInquiry(id: number, data: any, user?: LoginUser) {
    const merge = await this.mergeRepo.findOne({ where: { id } });
    if (!merge) throw new NotFoundException('需求汇总单不存在');
    if (merge.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的需求汇总单可以合并转询价');
    }

    const existingItems = await this.itemRepo.find({ where: { mergeId: id } });
    const rawIds = Array.isArray(data?.requestIds)
      ? data.requestIds
      : existingItems.map((it) => it.requestId);
    const requestIds = Array.from(
      new Set(
        rawIds
          .map((v: any) => Number(v))
          .filter((v: number) => Number.isFinite(v) && v > 0),
      ),
    );
    if (!requestIds.length) throw new BusinessException('请选择要合并的采购申请');

    const requests = await this.requestRepo
      .createQueryBuilder('r')
      .where('r.id IN (:...ids)', { ids: requestIds })
      .andWhere('r.status = :status', { status: 'APPROVED' })
      .andWhere('(r.inquiryId IS NULL OR r.inquiryId = 0)')
      .getMany();
    if (requests.length !== requestIds.length) {
      throw new BusinessException('所选申请中包含已转询价或未审批通过的申请，无法合并');
    }

    const requestItems = await this.requestItemRepo.find({
      where: requests.map((r) => ({ requestId: r.id })),
      order: { id: 'ASC' },
    });
    if (!requestItems.length) throw new BusinessException('所选采购申请没有可合并的明细');

    return this.dataSource.transaction(async (manager) => {
      const inquiryNo = await this.noGen.generate(
        NO_PREFIX.INQUIRY,
        'srm_inquiry',
        'inquiry_no',
      );
      const inquiry = await manager.save(
        SrmInquiry,
        manager.create(SrmInquiry, {
          inquiryNo,
          title: merge.title || `需求合并-${merge.mergeNo}`,
          sourceType: 'REQUEST',
          requestId: requests[0].id,
          buyerId: user?.userId ?? merge.creatorId ?? null,
          buyerName: user?.nickname ?? null,
          status: 'DRAFT',
          remark: merge.remark ?? null,
        }),
      );

      const requestMap = new Map(requests.map((r) => [r.id, r]));
      const inquiryItems: SrmInquiryItem[] = [];
      const mergeItems: SrmRequestMergeItem[] = [];
      requestItems.forEach((it: any, idx: number) => {
        const qty = this.num(it.quantity);
        const price = this.num(it.estPrice);
        inquiryItems.push(
          manager.create(SrmInquiryItem, {
            inquiryId: inquiry.id,
            materialId: it.materialId,
            materialCode: it.materialCode ?? null,
            materialName: it.materialName ?? null,
            spec: it.spec ?? null,
            unit: it.unit ?? null,
            quantity: qty,
            targetPrice: price,
            requireDate: it.requireDate ?? null,
            lineAmount: this.round2(qty * price),
            remark: it.remark ?? null,
            sort: idx + 1,
          }),
        );
        mergeItems.push(
          manager.create(SrmRequestMergeItem, {
            mergeId: id,
            requestId: it.requestId,
            requestNo: requestMap.get(it.requestId)?.requestNo ?? null,
            materialId: it.materialId,
            materialCode: it.materialCode ?? null,
            materialName: it.materialName ?? null,
            quantity: qty,
            unit: it.unit ?? null,
            needDate: it.requireDate ?? null,
            estimatedPrice: price,
          }),
        );
      });
      await manager.save(SrmInquiryItem, inquiryItems);
      await manager.delete(SrmRequestMergeItem, { mergeId: id });
      await manager.save(SrmRequestMergeItem, mergeItems);

      for (const rid of requestIds) {
        await manager.update(SrmPurchaseRequest, rid, {
          status: 'CONVERTED',
          inquiryId: inquiry.id,
        });
      }
      await manager.update(SrmRequestMerge, id, { status: 'MERGED' });

      return {
        mergeId: id,
        mergeNo: merge.mergeNo,
        status: 'MERGED',
        inquiryId: inquiry.id,
        inquiryNo,
        requestCount: requestIds.length,
        itemCount: mergeItems.length,
      };
    });
  }

  private num(v: any): number {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  private round2(v: number): number {
    return Math.round(v * 100) / 100;
  }
}

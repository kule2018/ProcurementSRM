import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { SrmPurchaseRequest } from './entities/srm-purchase-request.entity';
import { SrmPurchaseRequestItem } from './entities/srm-purchase-request-item.entity';
import { SrmMaterial } from './entities/srm-material.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmInquiryItem } from './entities/srm-inquiry-item.entity';
import { SrmInquiryInvite } from './entities/srm-inquiry-invite.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';
import { DataScopeService } from '../../common/data-scope';
import { NotificationService } from '../system/notification.service';
import { runBatch } from '../../common/batch';

@Injectable()
export class PurchaseRequestService {
  constructor(
    @InjectRepository(SrmPurchaseRequest) private readonly repo: Repository<SrmPurchaseRequest>,
    @InjectRepository(SrmPurchaseRequestItem)
    private readonly itemRepo: Repository<SrmPurchaseRequestItem>,
    @InjectRepository(SrmMaterial) private readonly materialRepo: Repository<SrmMaterial>,
    @InjectRepository(SrmInquiry) private readonly inquiryRepo: Repository<SrmInquiry>,
    @InjectRepository(SrmInquiryItem)
    private readonly inquiryItemRepo: Repository<SrmInquiryItem>,
    @InjectRepository(SrmInquiryInvite)
    private readonly inviteRepo: Repository<SrmInquiryInvite>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
    private readonly dataScope: DataScopeService,
    private readonly notification: NotificationService,
  ) {}

  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    deptName?: string;
    applicantId?: number;
  }, user?: LoginUser) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.repo.createQueryBuilder('r');
    if (query.keyword) {
      qb.andWhere('(r.requestNo LIKE :kw OR r.title LIKE :kw)', { kw: `%${query.keyword}%` });
    }
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    if (query.deptName) qb.andWhere('r.deptName = :deptName', { deptName: query.deptName });
    if (query.applicantId) {
      qb.andWhere('r.applicantId = :aid', { aid: query.applicantId });
    }
    if (user) {
      this.dataScope.apply(qb, 'r', user, ['buyer_id'], ['applicant_id']);
    }
    const [list, total] = await qb
      .orderBy('r.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async detail(id: number, user?: LoginUser) {
    const request = await this.repo.findOne({ where: { id } });
    if (!request) throw new NotFoundException('采购申请不存在');
    if (user && !this.dataScope.canOperate(user, [request.buyerId, request.applicantId])) {
      throw new NotFoundException('采购申请不存在');
    }
    const items = await this.itemRepo.find({
      where: { requestId: id },
      order: { sort: 'ASC', id: 'ASC' },
    });
    return { ...request, items };
  }

  async create(data: any, user: LoginUser) {
    const items = data.items ?? [];
    if (!items.length) {
      throw new BusinessException('申请明细不能为空');
    }
    const requestNo = await this.noGen.generate(
      NO_PREFIX.REQUEST,
      'srm_purchase_request',
      'request_no',
    );
    const total = await this.saveWithItems(requestNo, data, items, user);
    return this.detail(total.id);
  }

  async update(id: number, data: any, user: LoginUser) {
    const request = await this.repo.findOne({ where: { id } });
    if (!request) throw new NotFoundException('采购申请不存在');
    if (!['DRAFT', 'REJECTED'].includes(request.status)) {
      throw new BusinessException('只有草稿或已驳回状态的申请可以修改');
    }
    const items = data.items ?? [];
    if (!items.length) {
      throw new BusinessException('申请明细不能为空');
    }
    await this.saveWithItems(request.requestNo, data, items, user, id);
    return this.detail(id);
  }

  /** 新增与修改共用的落库逻辑，行金额由后端计算 */
  private async saveWithItems(
    requestNo: string,
    data: any,
    items: any[],
    user: LoginUser,
    id?: number,
  ) {
    return this.dataSource.transaction(async (manager) => {
      let request = id
        ? await manager.findOne(SrmPurchaseRequest, { where: { id } })
        : null;

      const snapshots = [];
      for (const item of items) {
        const material = await manager.findOne(SrmMaterial, {
          where: { id: item.materialId },
        });
        if (!material) {
          throw new BusinessException(`物料不存在（id=${item.materialId}）`);
        }
        const quantity = Number(item.quantity ?? 0);
        if (quantity <= 0) {
          throw new BusinessException(`物料「${material.name}」的数量必须大于 0`);
        }
        const estPrice = Number(item.estPrice ?? 0);
        snapshots.push({
          materialId: material.id,
          materialCode: material.code,
          materialName: material.name,
          spec: material.spec,
          unit: material.unit,
          quantity,
          requireDate: item.requireDate ?? null,
          estPrice,
          lineAmount: round2(quantity * estPrice),
          remark: item.remark ?? null,
          sort: item.sort ?? snapshots.length + 1,
        });
      }

      const estimatedTotal = round2(
        snapshots.reduce((sum, s) => sum + s.lineAmount, 0),
      );

      const payload = {
        title: data.title,
        deptName: data.deptName ?? null,
        deptId: data.deptId ?? null,
        applicantId: id ? request!.applicantId : user.userId,
        applicantName: id ? request!.applicantName : user.nickname,
        buyerId: data.buyerId ?? user.userId,
        status: 'DRAFT',
        estimatedTotal,
        remark: data.remark ?? null,
      };

      if (id) {
        await manager.update(SrmPurchaseRequest, id, payload);
        await manager.delete(SrmPurchaseRequestItem, { requestId: id });
        await manager.save(
          SrmPurchaseRequestItem,
          snapshots.map((s) => manager.create(SrmPurchaseRequestItem, { ...s, requestId: id })),
        );
      } else {
        const saved = await manager.save(
          SrmPurchaseRequest,
          manager.create(SrmPurchaseRequest, { ...payload, requestNo }),
        );
        await manager.save(
          SrmPurchaseRequestItem,
          snapshots.map((s) =>
            manager.create(SrmPurchaseRequestItem, { ...s, requestId: saved.id }),
          ),
        );
        request = saved;
      }

      return this.detail(request!.id);
    });
  }

  /** 提交审批：草稿/已驳回 → 待审批 */
  async submit(id: number, user: LoginUser) {
    const request = await this.repo.findOne({ where: { id } });
    if (!request) throw new NotFoundException('采购申请不存在');
    if (!['DRAFT', 'REJECTED'].includes(request.status)) {
      throw new BusinessException('只有草稿或已驳回状态的申请可以提交审批');
    }
    const count = await this.itemRepo.count({ where: { requestId: id } });
    if (count === 0) {
      throw new BusinessException('申请明细为空，无法提交');
    }
    const result = await this.repo
      .createQueryBuilder()
      .update(SrmPurchaseRequest)
      .set({ status: 'APPROVING' })
      .where('id = :id AND status IN (:...statuses)', {
        id,
        statuses: ['DRAFT', 'REJECTED'],
      })
      .execute();
    if (result.affected === 0) {
      throw new BusinessException('申请状态已变更，请刷新后重试');
    }
    await this.notification.notifyAdmins({
      title: `采购申请待审批：${request.requestNo}`,
      content: `${request.applicantName ?? user.nickname} 提交了「${request.title}」，预估金额 ¥${Number(request.estimatedTotal ?? 0).toFixed(2)}，请及时审批。`,
      type: 'APPROVE',
      bizType: 'REQUEST',
      bizId: id,
      bizNo: request.requestNo,
    });
    return this.detail(id);
  }

  /** 审批通过：待审批 → 已通过（仅管理员） */
  async approve(id: number, remark: string, user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以审批采购申请');
    }
    const request = await this.repo.findOne({ where: { id } });
    if (!request) throw new NotFoundException('采购申请不存在');
    if (request.status !== 'APPROVING') {
      throw new BusinessException('只有待审批状态的申请可以审批');
    }
    const result = await this.repo
      .createQueryBuilder()
      .update(SrmPurchaseRequest)
      .set({
        status: 'APPROVED',
        approveUserId: user.userId,
        approveTime: new Date(),
        approveRemark: remark ?? null,
      })
      .where('id = :id AND status = :status', { id, status: 'APPROVING' })
      .execute();
    if (result.affected === 0) {
      throw new BusinessException('申请状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 驳回：待审批 → 已驳回（退回草稿可修改） */
  async reject(id: number, remark: string, user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以驳回采购申请');
    }
    const request = await this.repo.findOne({ where: { id } });
    if (!request) throw new NotFoundException('采购申请不存在');
    if (request.status !== 'APPROVING') {
      throw new BusinessException('只有待审批状态的申请可以驳回');
    }
    const result = await this.repo
      .createQueryBuilder()
      .update(SrmPurchaseRequest)
      .set({
        status: 'REJECTED',
        approveUserId: user.userId,
        approveTime: new Date(),
        approveRemark: remark ?? null,
      })
      .where('id = :id AND status = :status', { id, status: 'APPROVING' })
      .execute();
    if (result.affected === 0) {
      throw new BusinessException('申请状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 批量提交审批：逐条处理，失败不影响其它单据 */
  async batchSubmit(ids: number[], user: LoginUser) {
    return runBatch(ids, (id) => this.submit(id, user));
  }

  /** 批量审批通过（仅管理员） */
  async batchApprove(ids: number[], remark: string, user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以审批采购申请');
    }
    return runBatch(ids, (id) => this.approve(id, remark, user));
  }

  /** 批量驳回（仅管理员） */
  async batchReject(ids: number[], remark: string, user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以驳回采购申请');
    }
    return runBatch(ids, (id) => this.reject(id, remark, user));
  }

  /**
   * 整单转询价：已通过 → 已转询价，同时生成询价草稿。
   * 同一张申请只能转一次。
   */  async convertToInquiry(id: number, data: any, user: LoginUser) {
    const request = await this.repo.findOne({ where: { id } });
    if (!request) throw new NotFoundException('采购申请不存在');
    if (request.status === 'CONVERTED') {
      throw new BusinessException('该采购申请已经转过询价，不能重复转换');
    }
    if (request.status !== 'APPROVED') {
      throw new BusinessException('只有已通过的采购申请可以转询价');
    }

    const items = await this.itemRepo.find({
      where: { requestId: id },
      order: { sort: 'ASC', id: 'ASC' },
    });
    if (!items.length) throw new BusinessException('申请明细为空，无法转询价');

    const inviteSupplierIds: number[] = Array.isArray(data?.inviteSupplierIds)
      ? data.inviteSupplierIds
      : [];
    const inviteReason = data?.inviteReason ?? null;

    // 邀请不足 2 家必须写明原因
    if (inviteSupplierIds.length < 2 && !inviteReason) {
      throw new BusinessException('邀请供应商不足 2 家，必须填写邀请不足的原因说明');
    }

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
          title: data?.title ?? request.title,
          sourceType: 'REQUEST',
          requestId: id,
          buyerId: request.buyerId ?? user.userId,
          buyerName: request.applicantName ?? user.nickname,
          status: 'DRAFT',
          deadline: data?.deadline ?? null,
          inviteReason,
          remark: data?.remark ?? request.remark,
        }),
      );

      const inquiryItems = items.map((it, idx) => ({
        inquiryId: inquiry.id,
        materialId: it.materialId,
        materialCode: it.materialCode,
        materialName: it.materialName,
        spec: it.spec,
        unit: it.unit,
        quantity: it.quantity,
        targetPrice: it.estPrice,
        requireDate: it.requireDate,
        lineAmount: it.lineAmount,
        remark: it.remark,
        sort: idx + 1,
      }));
      await manager.save(
        SrmInquiryItem,
        inquiryItems.map((i) => manager.create(SrmInquiryItem, i)),
      );

      if (inviteSupplierIds.length) {
        const suppliers = await manager.query(
          'SELECT id, name, code FROM srm_supplier WHERE id IN (?) AND deleted IS NULL',
          [inviteSupplierIds],
        );
        await manager.save(
          SrmInquiryInvite,
          suppliers.map((s: any) =>
            manager.create(SrmInquiryInvite, {
              inquiryId: inquiry.id,
              supplierId: s.id,
              supplierName: s.name,
              supplierCode: s.code,
              invited: 0,
            }),
          ),
        );
      }

      // 申请单置为「已转询价」
      const res = await manager
        .createQueryBuilder()
        .update(SrmPurchaseRequest)
        .set({ status: 'CONVERTED', inquiryId: inquiry.id })
        .where('id = :id AND status = :status', { id, status: 'APPROVED' })
        .execute();
      if (res.affected === 0) {
        throw new BusinessException('申请状态已变更，请刷新后重试');
      }

      return {
        inquiryId: inquiry.id,
        inquiryNo: inquiry.inquiryNo,
        requestId: id,
      };
    });
  }

  async remove(id: number) {
    const request = await this.repo.findOne({ where: { id } });
    if (!request) throw new NotFoundException('采购申请不存在');
    if (request.status === 'CONVERTED') {
      throw new BusinessException('已转询价的申请不能删除');
    }
    await this.repo.softDelete(id);
  }
}

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

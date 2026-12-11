import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { SrmContract } from './entities/srm-contract.entity';
import { SrmContractFile } from './entities/srm-contract-file.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmQuoteItem } from './entities/srm-quote-item.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';
import { buildExcel } from '../../common/excel-export';
import { round2 } from './purchase-request.service';
import { DataScopeService } from '../../common/data-scope';
import { NotificationService } from '../system/notification.service';
import { runBatch } from '../../common/batch';

@Injectable()
export class ContractService {
  constructor(
    @InjectRepository(SrmContract) private readonly repo: Repository<SrmContract>,
    @InjectRepository(SrmContractFile) private readonly fileRepo: Repository<SrmContractFile>,
    @InjectRepository(SrmInquiry) private readonly inquiryRepo: Repository<SrmInquiry>,
    @InjectRepository(SrmQuoteItem) private readonly quoteItemRepo: Repository<SrmQuoteItem>,
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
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
    supplierId?: number;
  }, user?: LoginUser) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.repo.createQueryBuilder('c');
    if (query.keyword) {
      qb.andWhere('(c.contractNo LIKE :kw OR c.name LIKE :kw OR c.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('c.status = :status', { status: query.status });
    if (query.supplierId) qb.andWhere('c.supplierId = :sid', { sid: query.supplierId });
    if (user) {
      this.dataScope.apply(qb, 'c', user, ['owner_id']);
    }
    const [list, total] = await qb
      .orderBy('c.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 导出合同台账 */
  async exportExcel(query: {
    keyword?: string;
    status?: string;
    supplierId?: number;
    ids?: number[];
  }, user?: LoginUser) {
    const qb = this.repo.createQueryBuilder('c');
    if (query.keyword) {
      qb.andWhere('(c.contractNo LIKE :kw OR c.name LIKE :kw OR c.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('c.status = :status', { status: query.status });
    if (query.supplierId) qb.andWhere('c.supplierId = :sid', { sid: query.supplierId });
    // 按勾选的 id 批量导出
    if (query.ids?.length) {
      qb.andWhere('c.id IN (:...ids)', { ids: query.ids });
    }
    // 导出同样受数据权限约束
    if (user) {
      this.dataScope.apply(qb, 'c', user, ['owner_id']);
    }
    const list = await qb.orderBy('c.id', 'DESC').getMany();

    const statusMap: Record<string, string> = {
      DRAFT: '草稿',
      APPROVING: '审批中',
      SIGNING: '待签署',
      EFFECTIVE: '已生效',
      TERMINATED: '终止',
      VOIDED: '作废',
    };

    return buildExcel(
      '合同台账',
      [
        { header: '合同单号', key: 'contractNo', width: 18 },
        { header: '合同名称', key: 'name', width: 28 },
        { header: '供应商', key: 'supplierName', width: 26 },
        { header: '合同金额', key: 'amount', width: 14 },
        { header: '状态', key: 'status', width: 10, value: (r) => statusMap[r.status] ?? r.status },
        { header: '负责人', key: 'ownerName', width: 12 },
        { header: '签署日期', key: 'signDate', width: 14 },
        { header: '合同起始日', key: 'startDate', width: 14 },
        { header: '合同截止日', key: 'endDate', width: 14 },
        { header: '审批时间', key: 'approveTime', width: 20 },
        { header: '创建时间', key: 'createTime', width: 20 },
      ],
      list,
      '采购合同台账',
    );
  }

  async detail(id: number, user?: LoginUser) {
    const contract = await this.repo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (user && !this.dataScope.canOperate(user, [contract.ownerId])) {
      throw new NotFoundException('合同不存在');
    }
    const files = await this.fileRepo.find({
      where: { contractId: id },
      order: { id: 'DESC' },
    });
    return { ...contract, files };
  }

  /** 由已定标询价一键生成合同草稿（一家一份，带出中标供应商与中标金额） */
  async createFromInquiry(inquiryId: number, data: any, user: LoginUser) {
    const inquiry = await this.inquiryRepo.findOne({ where: { id: inquiryId } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (inquiry.status !== 'AWARDED') {
      throw new BusinessException('只有已定标的询价单才能生成合同');
    }
    if (inquiry.contractId) {
      throw new BusinessException('该询价单已经生成过合同，不能重复生成');
    }
    if (!inquiry.awardSupplierId) {
      throw new BusinessException('询价单缺少中标供应商信息');
    }
    const supplier = await this.supplierRepo.findOne({
      where: { id: inquiry.awardSupplierId },
    });
    if (!supplier) throw new BusinessException('中标供应商不存在');

    return this.dataSource.transaction(async (manager) => {
      const contractNo = await this.noGen.generate(
        NO_PREFIX.CONTRACT,
        'srm_contract',
        'contract_no',
      );
      const contract = await manager.save(
        SrmContract,
        manager.create(SrmContract, {
          contractNo,
          name: data?.name ?? `${inquiry.title}采购合同`,
          inquiryId,
          supplierId: supplier.id,
          supplierName: supplier.name,
          amount: inquiry.awardAmount ?? 0,
          status: 'DRAFT',
          startDate: data?.startDate ?? null,
          endDate: data?.endDate ?? null,
          ownerId: inquiry.buyerId ?? user.userId,
          ownerName: inquiry.buyerName ?? user.nickname,
          remark: data?.remark ?? null,
        }),
      );
      await manager.update(SrmInquiry, inquiryId, { contractId: contract.id });
      return this.detail(contract.id);
    });
  }

  /** 手工新建合同 */
  async create(data: any, user: LoginUser) {
    const supplier = await this.supplierRepo.findOne({
      where: { id: data.supplierId },
    });
    if (!supplier) throw new BusinessException('供应商不存在');
    const contractNo = await this.noGen.generate(
      NO_PREFIX.CONTRACT,
      'srm_contract',
      'contract_no',
    );
    const saved = await this.repo.save(
      this.repo.create({
        ...data,
        contractNo,
        supplierName: supplier.name,
        status: 'DRAFT',
        amount: data.amount ?? 0,
        ownerId: data.ownerId ?? user.userId,
        ownerName: data.ownerName ?? user.nickname,
      } as Partial<SrmContract>),
    );
    return this.detail(saved.id);
  }

  async update(id: number, data: any) {
    const contract = await this.repo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (!['DRAFT', 'APPROVING'].includes(contract.status)) {
      throw new BusinessException('当前状态的合同不能修改');
    }
    await this.repo.save({ ...contract, ...data });
    return this.detail(id);
  }

  /** 提交审批：草稿 → 审批中 */
  async submit(id: number, user: LoginUser) {
    const contract = await this.repo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (contract.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的合同可以提交审批');
    }
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmContract)
      .set({ status: 'APPROVING', approveUserId: user.userId })
      .where('id = :id AND status = :status', { id, status: 'DRAFT' })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('合同状态已变更，请刷新后重试');
    }
    await this.notification.notifyAdmins({
      title: `合同待审批：${contract.contractNo}`,
      content: `${contract.ownerName ?? user.nickname} 提交了「${contract.name}」，供应商 ${contract.supplierName}，金额 ¥${Number(contract.amount ?? 0).toFixed(2)}，请及时审批。`,
      type: 'APPROVE',
      bizType: 'CONTRACT',
      bizId: id,
      bizNo: contract.contractNo,
    });
    return this.detail(id);
  }

  /** 审批通过：审批中 → 待签署 */
  async approve(id: number, user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以审批合同');
    }
    const contract = await this.repo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (contract.status !== 'APPROVING') {
      throw new BusinessException('只有审批中的合同可以审批通过');
    }
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmContract)
      .set({ status: 'SIGNING', approveUserId: user.userId, approveTime: new Date() })
      .where('id = :id AND status = :status', { id, status: 'APPROVING' })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('合同状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 批量提交审批 */
  async batchSubmit(ids: number[], user: LoginUser) {
    return runBatch(ids, (id) => this.submit(id, user));
  }

  /** 批量审批通过（仅管理员） */
  async batchApprove(ids: number[], user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以审批合同');
    }
    return runBatch(ids, (id) => this.approve(id, user));
  }

  /** 批量签署生效 */
  async batchSign(ids: number[], data: any) {
    return runBatch(ids, (id) => this.sign(id, data));
  }

  /** 签署生效：待签署 → 已生效 */
  async sign(id: number, data: any) {
    const contract = await this.repo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (contract.status !== 'SIGNING') {
      throw new BusinessException('只有待签署的合同可以签署生效');
    }
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmContract)
      .set({
        status: 'EFFECTIVE',
        signDate: data?.signDate ?? new Date(),
        startDate: data?.startDate ?? contract.startDate,
        endDate: data?.endDate ?? contract.endDate,
      })
      .where('id = :id AND status = :status', { id, status: 'SIGNING' })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('合同状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 终止合同（需填原因） */
  async terminate(id: number, reason: string) {
    const contract = await this.repo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (!['DRAFT', 'APPROVING', 'SIGNING', 'EFFECTIVE'].includes(contract.status)) {
      throw new BusinessException('当前状态的合同不能终止');
    }
    if (!reason) throw new BusinessException('请填写终止原因');
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmContract)
      .set({ status: 'TERMINATED', terminateReason: reason })
      .where('id = :id AND status IN (:...statuses)', {
        id,
        statuses: ['DRAFT', 'APPROVING', 'SIGNING', 'EFFECTIVE'],
      })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('合同状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 作废合同（需填原因） */
  async void(id: number, reason: string) {
    const contract = await this.repo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (!['DRAFT', 'APPROVING', 'SIGNING'].includes(contract.status)) {
      throw new BusinessException('只有未生效的合同可以作废');
    }
    if (!reason) throw new BusinessException('请填写作废原因');
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmContract)
      .set({ status: 'VOIDED', voidReason: reason })
      .where('id = :id AND status IN (:...statuses)', {
        id,
        statuses: ['DRAFT', 'APPROVING', 'SIGNING'],
      })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('合同状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  async addFile(id: number, data: any) {
    const contract = await this.repo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    return this.fileRepo.save(this.fileRepo.create({ ...data, contractId: id }));
  }

  async removeFile(fileId: number) {
    await this.fileRepo.softDelete(fileId);
  }

  async remove(id: number) {
    const contract = await this.repo.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (!['DRAFT', 'VOIDED', 'TERMINATED'].includes(contract.status)) {
      throw new BusinessException('当前状态的合同不能删除');
    }
    await this.repo.softDelete(id);
  }
}

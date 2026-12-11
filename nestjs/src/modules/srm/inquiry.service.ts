import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmInquiryItem } from './entities/srm-inquiry-item.entity';
import { SrmInquiryInvite } from './entities/srm-inquiry-invite.entity';
import { SrmQuote } from './entities/srm-quote.entity';
import { SrmQuoteItem } from './entities/srm-quote-item.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { SrmMaterial } from './entities/srm-material.entity';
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
export class InquiryService {
  constructor(
    @InjectRepository(SrmInquiry) private readonly repo: Repository<SrmInquiry>,
    @InjectRepository(SrmInquiryItem) private readonly itemRepo: Repository<SrmInquiryItem>,
    @InjectRepository(SrmInquiryInvite) private readonly inviteRepo: Repository<SrmInquiryInvite>,
    @InjectRepository(SrmQuote) private readonly quoteRepo: Repository<SrmQuote>,
    @InjectRepository(SrmQuoteItem) private readonly quoteItemRepo: Repository<SrmQuoteItem>,
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
    @InjectRepository(SrmMaterial) private readonly materialRepo: Repository<SrmMaterial>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly dataScope: DataScopeService,
    private readonly notification: NotificationService,
  ) {}

  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    buyerId?: number;
  }, user?: LoginUser) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.repo.createQueryBuilder('i');
    if (query.keyword) {
      qb.andWhere('(i.inquiryNo LIKE :kw OR i.title LIKE :kw)', { kw: `%${query.keyword}%` });
    }
    if (query.status) qb.andWhere('i.status = :status', { status: query.status });
    if (query.buyerId) qb.andWhere('i.buyerId = :buyerId', { buyerId: query.buyerId });
    if (user) {
      this.dataScope.apply(qb, 'i', user, ['buyer_id']);
    }
    const [list, total] = await qb
      .orderBy('i.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 导出询价单列表 */
  async exportExcel(query: {
    keyword?: string;
    status?: string;
    buyerId?: number;
    ids?: number[];
  }, user?: LoginUser) {
    const qb = this.repo.createQueryBuilder('i');
    if (query.keyword) {
      qb.andWhere('(i.inquiryNo LIKE :kw OR i.title LIKE :kw)', { kw: `%${query.keyword}%` });
    }
    if (query.status) qb.andWhere('i.status = :status', { status: query.status });
    if (query.buyerId) qb.andWhere('i.buyerId = :buyerId', { buyerId: query.buyerId });
    // 按勾选的 id 批量导出
    if (query.ids?.length) {
      qb.andWhere('i.id IN (:...ids)', { ids: query.ids });
    }
    // 导出同样受数据权限约束
    if (user) {
      this.dataScope.apply(qb, 'i', user, ['buyer_id']);
    }
    const list = await qb.orderBy('i.id', 'DESC').getMany();

    const statusMap: Record<string, string> = {
      DRAFT: '草稿',
      QUOTING: '报价中',
      CLOSED: '已截止',
      AWARDED: '已定标',
      FAILED: '流标',
      CANCELLED: '关闭',
    };

    return buildExcel(
      '询价单',
      [
        { header: '询价单号', key: 'inquiryNo', width: 18 },
        { header: '询价标题', key: 'title', width: 28 },
        { header: '来源', key: 'sourceType', width: 12, value: (r) => (r.sourceType === 'REQUEST' ? '采购申请转询价' : '比价采购') },
        { header: '状态', key: 'status', width: 10, value: (r) => statusMap[r.status] ?? r.status },
        { header: '负责采购员', key: 'buyerName', width: 12 },
        { header: '报价截止时间', key: 'deadline', width: 20 },
        { header: '中标供应商', key: 'awardSupplierName', width: 24 },
        { header: '中标金额', key: 'awardAmount', width: 14 },
        { header: '创建时间', key: 'createTime', width: 20 },
      ],
      list,
      '询价单台账',
    );
  }

  async detail(id: number, user?: LoginUser) {
    const inquiry = await this.repo.findOne({ where: { id } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (user && !this.dataScope.canOperate(user, [inquiry.buyerId])) {
      throw new NotFoundException('询价单不存在');
    }
    const items = await this.itemRepo.find({
      where: { inquiryId: id },
      order: { sort: 'ASC', id: 'ASC' },
    });
    const invites = await this.inviteRepo.find({
      where: { inquiryId: id },
      order: { id: 'ASC' },
    });
    const quotes = await this.quoteRepo.find({
      where: { inquiryId: id },
      order: { id: 'ASC' },
    });
    const quoteIds = quotes.map((q) => q.id);
    const quoteItems = quoteIds.length
      ? await this.quoteItemRepo.find({
          where: quoteIds.map((qid) => ({ quoteId: qid })),
          order: { id: 'ASC' },
        })
      : [];
    return { ...inquiry, items, invites, quotes, quoteItems };
  }

  async create(data: any, user: LoginUser) {
    const items = data.items ?? [];
    if (!items.length) {
      throw new BusinessException('询价明细不能为空');
    }
    const inviteSupplierIds: number[] = Array.isArray(data.inviteSupplierIds)
      ? data.inviteSupplierIds
      : [];
    const inviteReason = data.inviteReason ?? null;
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
          title: data.title,
          sourceType: data.sourceType ?? 'COMPARE',
          requestId: data.requestId ?? null,
          buyerId: data.buyerId ?? user.userId,
          buyerName: user.nickname,
          status: 'DRAFT',
          deadline: data.deadline ?? null,
          inviteReason,
          remark: data.remark ?? null,
        }),
      );
      await this.saveItems(manager, inquiry.id, items);
      await this.saveInvites(manager, inquiry.id, inviteSupplierIds);
      return this.detail(inquiry.id);
    });
  }

  async update(id: number, data: any, user: LoginUser) {
    const inquiry = await this.repo.findOne({ where: { id } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (inquiry.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的询价单可以修改');
    }
    const items = data.items ?? [];
    if (!items.length) {
      throw new BusinessException('询价明细不能为空');
    }
    const inviteSupplierIds: number[] = Array.isArray(data.inviteSupplierIds)
      ? data.inviteSupplierIds
      : [];
    const inviteReason = data.inviteReason ?? null;
    if (inviteSupplierIds.length < 2 && !inviteReason) {
      throw new BusinessException('邀请供应商不足 2 家，必须填写邀请不足的原因说明');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.update(SrmInquiry, id, {
        title: data.title,
        deadline: data.deadline ?? null,
        inviteReason,
        remark: data.remark ?? null,
      });
      await manager.delete(SrmInquiryItem, { inquiryId: id });
      await this.saveItems(manager, id, items);
      await manager.delete(SrmInquiryInvite, { inquiryId: id });
      await this.saveInvites(manager, id, inviteSupplierIds);
    });
    return this.detail(id);
  }

  private async saveItems(manager: any, inquiryId: number, items: any[]) {
    const snapshots = [];
    for (const [idx, item] of items.entries()) {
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
      const targetPrice = Number(item.targetPrice ?? 0);
      snapshots.push({
        inquiryId,
        materialId: material.id,
        materialCode: material.code,
        materialName: material.name,
        spec: material.spec,
        unit: material.unit,
        quantity,
        targetPrice,
        requireDate: item.requireDate ?? null,
        lineAmount: round2(quantity * targetPrice),
        remark: item.remark ?? null,
        sort: idx + 1,
      });
    }
    await manager.save(
      SrmInquiryItem,
      snapshots.map((s) => manager.create(SrmInquiryItem, s)),
    );
  }

  private async saveInvites(manager: any, inquiryId: number, supplierIds: number[]) {
    if (!supplierIds.length) return;
    const suppliers = await manager.query(
      'SELECT id, name, code FROM srm_supplier WHERE id IN (?) AND deleted IS NULL',
      [supplierIds],
    );
    await manager.save(
      SrmInquiryInvite,
      suppliers.map((s: any) =>
        manager.create(SrmInquiryInvite, {
          inquiryId,
          supplierId: s.id,
          supplierName: s.name,
          supplierCode: s.code,
          invited: 0,
        }),
      ),
    );
  }

  /** 发布询价：草稿 → 报价中，发布时复核明细、邀请名单与截止时间 */
  async publish(id: number, user: LoginUser) {
    const inquiry = await this.repo.findOne({ where: { id } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (inquiry.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的询价单可以发布');
    }
    const itemCount = await this.itemRepo.count({ where: { inquiryId: id } });
    if (itemCount === 0) {
      throw new BusinessException('询价明细为空，无法发布');
    }
    const inviteCount = await this.inviteRepo.count({ where: { inquiryId: id } });
    if (inviteCount < 2 && !inquiry.inviteReason) {
      throw new BusinessException('邀请供应商不足 2 家，必须填写邀请不足的原因说明');
    }
    if (!inquiry.deadline) {
      throw new BusinessException('请先设置报价截止时间');
    }
    if (new Date(inquiry.deadline).getTime() <= Date.now()) {
      throw new BusinessException('报价截止时间必须晚于当前时间');
    }

    const res = await this.repo
      .createQueryBuilder()
      .update(SrmInquiry)
      .set({ status: 'QUOTING' })
      .where('id = :id AND status = :status', { id, status: 'DRAFT' })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('询价单状态已变更，请刷新后重试');
    }
    await this.notifyPublished(inquiry);
    return this.detail(id);
  }

  /**
   * 发布询价后通知：
   * - 站内通知给负责采购员与系统管理员（待办提醒）
   * - 邮件邀请受邀供应商报价
   */
  private async notifyPublished(inquiry: SrmInquiry) {
    const invites = await this.inviteRepo.find({
      where: { inquiryId: inquiry.id },
    });

    // 1) 站内通知：给采购员本人
    if (inquiry.buyerId) {
      await this.notification.send({
        userId: inquiry.buyerId,
        title: `询价单 ${inquiry.inquiryNo} 已发布`,
        content: `报价截止时间：${inquiry.deadline ? new Date(inquiry.deadline).toLocaleString('zh-CN') : '未设置'}，已邀请 ${invites.length} 家供应商，请跟进报价。`,
        type: 'TODO',
        bizType: 'INQUIRY',
        bizId: inquiry.id,
        bizNo: inquiry.inquiryNo,
      });
    }

    // 2) 邮件：给受邀供应商
    if (!invites.length) return;
    const supplierIds = [...new Set(invites.map((i) => i.supplierId))];
    const suppliers = await this.supplierRepo.find({
      where: supplierIds.map((id) => ({ id })),
    });
    const emails = suppliers
      .map((s) => s.email)
      .filter((e): e is string => !!e);
    if (!emails.length) return;

    const deadline = inquiry.deadline
      ? new Date(inquiry.deadline).toLocaleString('zh-CN')
      : '待通知';
    await this.notification.sendEmail({
      to: emails,
      subject: `【采购询价】${inquiry.title}（${inquiry.inquiryNo}）`,
      content: [
        `您好，我司就「${inquiry.title}」发起询价。`,
        `询价单号：${inquiry.inquiryNo}`,
        `报价截止时间：${deadline}`,
        `请在截止时间前回复报价（价格与交期）。`,
        `如需澄清，请联系采购员 ${inquiry.buyerName ?? ''}。`,
      ].join('\n'),
    });
  }

  /** 截止询价：报价中 → 已截止 */
  async close(id: number, reason: string) {
    const inquiry = await this.repo.findOne({ where: { id } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (inquiry.status !== 'QUOTING') {
      throw new BusinessException('只有报价中的询价单可以截止');
    }
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmInquiry)
      .set({ status: 'CLOSED', closeReason: reason ?? null })
      .where('id = :id AND status = :status', { id, status: 'QUOTING' })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('询价单状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 流标 */
  async fail(id: number, reason: string) {
    const inquiry = await this.repo.findOne({ where: { id } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (!['DRAFT', 'QUOTING', 'CLOSED'].includes(inquiry.status)) {
      throw new BusinessException('当前状态不能流标');
    }
    if (!reason) throw new BusinessException('请填写流标原因');
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmInquiry)
      .set({ status: 'FAILED', failReason: reason })
      .where('id = :id AND status IN (:...statuses)', {
        id,
        statuses: ['DRAFT', 'QUOTING', 'CLOSED'],
      })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('询价单状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 批量发布询价 */
  async batchPublish(ids: number[], user: LoginUser) {
    return runBatch(ids, (id) => this.publish(id, user));
  }

  /** 批量截止询价 */
  async batchClose(ids: number[], reason: string) {
    return runBatch(ids, (id) => this.close(id, reason));
  }

  // ---------------- 报价 ----------------

  /**
   * 录入供应商报价（采购员代录）。
   * 只有「报价中且未截止」的询价才能录报价。
   */
  async addQuote(inquiryId: number, data: any, user: LoginUser) {
    const inquiry = await this.repo.findOne({ where: { id: inquiryId } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (inquiry.status !== 'QUOTING') {
      throw new BusinessException('只有「报价中」状态的询价单才能录入报价');
    }
    if (inquiry.deadline && new Date(inquiry.deadline).getTime() < Date.now()) {
      throw new BusinessException('该询价单已过报价截止时间，不能再录入报价');
    }

    const supplier = await this.supplierRepo.findOne({
      where: { id: data.supplierId },
    });
    if (!supplier) throw new BusinessException('供应商不存在');

    const source = data.source ?? 'PHONE';
    if (!['PHONE', 'EMAIL', 'ONSITE'].includes(source)) {
      throw new BusinessException('非法的报价来源');
    }

    const inquiryItems = await this.itemRepo.find({
      where: { inquiryId },
      order: { sort: 'ASC', id: 'ASC' },
    });
    const items = data.items ?? [];
    if (!items.length) {
      throw new BusinessException('报价明细不能为空');
    }

    return this.dataSource.transaction(async (manager) => {
      const quoteNo = await this.noGen.generate(
        NO_PREFIX.QUOTE,
        'srm_quote',
        'quote_no',
      );

      const snapshots = [];
      let total = 0;
      let maxDeliveryDays = 0;
      for (const item of items) {
        const inqItem = inquiryItems.find((i) => i.id === item.inquiryItemId);
        if (!inqItem) {
          throw new BusinessException('报价明细与询价明细不匹配');
        }
        const price = Number(item.price ?? 0);
        if (price <= 0) {
          throw new BusinessException(`物料「${inqItem.materialName}」的报价必须大于 0`);
        }
        const lineAmount = round2(inqItem.quantity * price);
        total += lineAmount;
        const deliveryDays = Number(item.deliveryDays ?? 0);
        if (deliveryDays > maxDeliveryDays) maxDeliveryDays = deliveryDays;
        snapshots.push({
          inquiryItemId: inqItem.id,
          materialId: inqItem.materialId,
          materialCode: inqItem.materialCode,
          materialName: inqItem.materialName,
          spec: inqItem.spec,
          unit: inqItem.unit,
          quantity: inqItem.quantity,
          price,
          deliveryDate: item.deliveryDate ?? null,
          deliveryDays,
          lineAmount,
        });
      }

      const quote = await manager.save(
        SrmQuote,
        manager.create(SrmQuote, {
          quoteNo,
          inquiryId,
          inquiryNo: inquiry.inquiryNo,
          supplierId: supplier.id,
          supplierName: supplier.name,
          source,
          totalAmount: round2(total),
          deliveryDays: maxDeliveryDays || null,
          remark: data.remark ?? null,
        }),
      );

      await manager.save(
        SrmQuoteItem,
        snapshots.map((s) => manager.create(SrmQuoteItem, { ...s, quoteId: quote.id })),
      );

      // 标记该供应商已响应报价
      await manager
        .createQueryBuilder()
        .update(SrmInquiryInvite)
        .set({ invited: 1, quoteId: quote.id })
        .where('inquiryId = :inquiryId AND supplierId = :supplierId', {
          inquiryId,
          supplierId: supplier.id,
        })
        .execute();

      return quote;
    });
  }

  async quoteList(inquiryId: number) {
    return this.quoteRepo.find({
      where: { inquiryId },
      order: { id: 'ASC' },
    });
  }

  async quoteDetail(id: number) {
    const quote = await this.quoteRepo.findOne({ where: { id } });
    if (!quote) throw new NotFoundException('报价单不存在');
    const items = await this.quoteItemRepo.find({
      where: { quoteId: id },
      order: { id: 'ASC' },
    });
    return { ...quote, items };
  }

  /**
   * 比价矩阵：逐物料标出最低价与最快交期，
   * 按「价格分 70% + 交期分 30%」算出综合得分与名次。
   */
  async compare(inquiryId: number) {
    const inquiry = await this.repo.findOne({ where: { id: inquiryId } });
    if (!inquiry) throw new NotFoundException('询价单不存在');

    const inquiryItems = await this.itemRepo.find({
      where: { inquiryId },
      order: { sort: 'ASC', id: 'ASC' },
    });
    const quotes = await this.quoteRepo.find({
      where: { inquiryId },
      order: { id: 'ASC' },
    });
    if (!quotes.length) {
      return { inquiry, materials: [], suppliers: [], weights: this.weights() };
    }
    const quoteIds = quotes.map((q) => q.id);
    const quoteItems = await this.quoteItemRepo.find({
      where: quoteIds.map((qid) => ({ quoteId: qid })),
    });

    const priceWeight = Number(
      this.config.get<string>('COMPARE_PRICE_WEIGHT', '0.7'),
    );
    const deliveryWeight = Number(
      this.config.get<string>('COMPARE_DELIVERY_WEIGHT', '0.3'),
    );

    // 每个物料维度上找最低价与最快交期
    const lowestPrice = new Map<number, number>();
    const fastestDays = new Map<number, number>();
    for (const item of quoteItems) {
      const key = item.inquiryItemId;
      const cur = lowestPrice.get(key);
      if (cur === undefined || Number(item.price) < cur) {
        lowestPrice.set(key, Number(item.price));
      }
      const days = Number(item.deliveryDays ?? 0);
      const curDays = fastestDays.get(key);
      if (curDays === undefined || (days > 0 && days < curDays)) {
        fastestDays.set(key, days);
      }
    }

    // 每个供应商的价格总分与交期总分
    const priceScoreMap = new Map<number, number>();
    const deliveryScoreMap = new Map<number, number>();
    for (const quote of quotes) {
      let priceSum = 0;
      let deliverySum = 0;
      let priced = 0;
      for (const item of quoteItems.filter((i) => i.quoteId === quote.id)) {
        const low = lowestPrice.get(item.inquiryItemId) ?? Number(item.price);
        // 价格得分：相对最低价的价格得分（最低价 100 分，越贵越低）
        priceSum += low > 0 ? (low / Number(item.price)) * 100 : 100;
        priced++;

        const fast = fastestDays.get(item.inquiryItemId) ?? Number(item.deliveryDays ?? 0);
        const days = Number(item.deliveryDays ?? 0);
        // 交期得分：最快交期 100 分，越慢越低
        deliverySum += fast > 0 ? (fast / days) * 100 : 100;
      }
      priceScoreMap.set(quote.id, priced ? priceSum / priced : 0);
      deliveryScoreMap.set(quote.id, quoteItems.filter((i) => i.quoteId === quote.id).length
        ? deliverySum / quoteItems.filter((i) => i.quoteId === quote.id).length
        : 0);
    }

    const suppliers = quotes.map((q) => {
      const priceScore = round2(priceScoreMap.get(q.id) ?? 0);
      const deliveryScore = round2(deliveryScoreMap.get(q.id) ?? 0);
      const totalScore = round2(
        priceScore * priceWeight + deliveryScore * deliveryWeight,
      );
      const items = quoteItems
        .filter((i) => i.quoteId === q.id)
        .map((i) => ({
          ...i,
          isLowestPrice:
            lowestPrice.get(i.inquiryItemId) !== undefined &&
            Number(i.price) === lowestPrice.get(i.inquiryItemId),
          isFastest:
            fastestDays.get(i.inquiryItemId) !== undefined &&
            Number(i.deliveryDays ?? 0) === fastestDays.get(i.inquiryItemId),
        }));
      return {
        quoteId: q.id,
        quoteNo: q.quoteNo,
        supplierId: q.supplierId,
        supplierName: q.supplierName,
        source: q.source,
        totalAmount: q.totalAmount,
        deliveryDays: q.deliveryDays,
        priceScore,
        deliveryScore,
        totalScore,
        items,
      };
    });

    // 名次：综合得分降序
    const sorted: Array<typeof suppliers[number] & { rank: number }> = [...suppliers]
      .sort((a, b) => b.totalScore - a.totalScore)
      .map((s) => ({ ...s, rank: 0 }));
    sorted.forEach((s, idx) => {
      s.rank = idx + 1;
    });

    const materials = inquiryItems.map((it) => ({
      ...it,
      lowestPrice: lowestPrice.get(it.id) ?? null,
      fastestDays: fastestDays.get(it.id) ?? null,
    }));

    return {
      inquiry,
      materials,
      suppliers: sorted,
      weights: { price: priceWeight, delivery: deliveryWeight },
    };
  }

  private weights() {
    return {
      price: Number(this.config.get<string>('COMPARE_PRICE_WEIGHT', '0.7')),
      delivery: Number(this.config.get<string>('COMPARE_DELIVERY_WEIGHT', '0.3')),
    };
  }

  /**
   * 定标：已截止 → 已定标。
   * 复核询价状态与中标供应商确实完成了全部明细报价。
   */
  async award(inquiryId: number, data: any) {
    const inquiry = await this.repo.findOne({ where: { id: inquiryId } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (inquiry.status !== 'CLOSED') {
      throw new BusinessException('只有已截止状态的询价单可以定标');
    }

    const quoteId = data.quoteId ?? null;
    let quote: SrmQuote | null = null;
    if (quoteId) {
      quote = await this.quoteRepo.findOne({ where: { id: quoteId, inquiryId } });
      if (!quote) throw new BusinessException('中标报价不存在或不属于该询价单');
    } else {
      const supplierId = data.supplierId;
      if (!supplierId) throw new BusinessException('请选择中标供应商');
      const list = await this.quoteRepo.find({
        where: { inquiryId, supplierId },
      });
      if (!list.length) throw new BusinessException('该供应商没有提交报价，无法定标');
      quote = list[0];
    }

    // 复核：中标供应商必须完成全部明细报价
    const inquiryItems = await this.itemRepo.find({ where: { inquiryId } });
    const quoteItems = await this.quoteItemRepo.find({ where: { quoteId: quote.id } });
    const quotedItemIds = new Set(quoteItems.map((i) => i.inquiryItemId));
    const missing = inquiryItems.filter((i) => !quotedItemIds.has(i.id));
    if (missing.length) {
      throw new BusinessException(
        `供应商「${quote.supplierName}」未完成全部明细报价，缺少：${missing
          .map((m) => m.materialName)
          .join('、')}`,
      );
    }

    const amount = data.amount !== undefined && data.amount !== null
      ? round2(data.amount)
      : round2(quote.totalAmount);

    const res = await this.repo
      .createQueryBuilder()
      .update(SrmInquiry)
      .set({
        status: 'AWARDED',
        awardSupplierId: quote.supplierId,
        awardSupplierName: quote.supplierName,
        awardAmount: amount,
        awardQuoteId: quote.id,
      })
      .where('id = :id AND status = :status', { id: inquiryId, status: 'CLOSED' })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('询价单状态已变更，请刷新后重试');
    }

    await this.quoteRepo.update(quote.id, { isWinner: 1 });
    await this.quoteRepo
      .createQueryBuilder()
      .update(SrmQuote)
      .set({ isWinner: 0 })
      .where('inquiryId = :inquiryId AND id != :quoteId', {
        inquiryId,
        quoteId: quote.id,
      })
      .execute();

    return {
      inquiryId,
      inquiryNo: inquiry.inquiryNo,
      supplierId: quote.supplierId,
      supplierName: quote.supplierName,
      amount,
      quoteId: quote.id,
    };
  }

  async remove(id: number) {
    const inquiry = await this.repo.findOne({ where: { id } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (!['DRAFT', 'FAILED', 'CANCELLED'].includes(inquiry.status)) {
      throw new BusinessException('当前状态的询价单不能删除');
    }
    await this.repo.softDelete(id);
  }
}

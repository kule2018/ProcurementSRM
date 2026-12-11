import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmPurchaseOrderItem } from './entities/srm-purchase-order-item.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmInquiryItem } from './entities/srm-inquiry-item.entity';
import { SrmQuoteItem } from './entities/srm-quote-item.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { SrmMaterial } from './entities/srm-material.entity';
import { SrmContract } from './entities/srm-contract.entity';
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
export class OrderService {
  constructor(
    @InjectRepository(SrmPurchaseOrder) private readonly repo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmPurchaseOrderItem)
    private readonly itemRepo: Repository<SrmPurchaseOrderItem>,
    @InjectRepository(SrmInquiry) private readonly inquiryRepo: Repository<SrmInquiry>,
    @InjectRepository(SrmInquiryItem)
    private readonly inquiryItemRepo: Repository<SrmInquiryItem>,
    @InjectRepository(SrmQuoteItem) private readonly quoteItemRepo: Repository<SrmQuoteItem>,
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
    @InjectRepository(SrmMaterial) private readonly materialRepo: Repository<SrmMaterial>,
    @InjectRepository(SrmContract) private readonly contractRepo: Repository<SrmContract>,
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
    buyerId?: number;
  }, user?: LoginUser) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.repo.createQueryBuilder('o');
    if (query.keyword) {
      qb.andWhere('(o.orderNo LIKE :kw OR o.title LIKE :kw OR o.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.supplierId) qb.andWhere('o.supplierId = :sid', { sid: query.supplierId });
    if (query.buyerId) qb.andWhere('o.buyerId = :buyerId', { buyerId: query.buyerId });
    if (user) {
      this.dataScope.apply(qb, 'o', user, ['buyer_id']);
    }
    const [list, total] = await qb
      .orderBy('o.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 导出采购订单台账 */
  async exportExcel(query: {
    keyword?: string;
    status?: string;
    supplierId?: number;
    buyerId?: number;
    ids?: number[];
  }, user?: LoginUser) {
    const qb = this.repo.createQueryBuilder('o');
    if (query.keyword) {
      qb.andWhere('(o.orderNo LIKE :kw OR o.title LIKE :kw OR o.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.supplierId) qb.andWhere('o.supplierId = :sid', { sid: query.supplierId });
    if (query.buyerId) qb.andWhere('o.buyerId = :buyerId', { buyerId: query.buyerId });
    // 按勾选的 id 批量导出
    if (query.ids?.length) {
      qb.andWhere('o.id IN (:...ids)', { ids: query.ids });
    }
    // 导出同样受数据权限约束，避免越权导出他人单据
    if (user) {
      this.dataScope.apply(qb, 'o', user, ['buyer_id']);
    }
    const list = await qb.orderBy('o.id', 'DESC').getMany();

    const statusMap: Record<string, string> = {
      DRAFT: '草稿',
      APPROVING: '待审批',
      TO_SHIP: '待发货',
      PARTIAL: '部分到货',
      COMPLETED: '已完成',
      CLOSED: '关闭',
      CANCELLED: '取消',
    };

    return buildExcel(
      '采购订单',
      [
        { header: '订单单号', key: 'orderNo', width: 18 },
        { header: '订单标题', key: 'title', width: 26 },
        { header: '供应商', key: 'supplierName', width: 26 },
        { header: '关联合同号', key: 'contractNo', width: 18 },
        { header: '订单金额', key: 'totalAmount', width: 14 },
        { header: '状态', key: 'status', width: 10, value: (r) => statusMap[r.status] ?? r.status },
        { header: '采购员', key: 'buyerName', width: 12 },
        { header: '审批时间', key: 'approveTime', width: 20 },
        { header: '创建时间', key: 'createTime', width: 20 },
      ],
      list,
      '采购订单台账',
    );
  }

  async detail(id: number, user?: LoginUser) {
    const order = await this.repo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('采购订单不存在');
    if (user && !this.dataScope.canOperate(user, [order.buyerId])) {
      throw new NotFoundException('采购订单不存在');
    }
    const items = await this.itemRepo.find({
      where: { orderId: id },
      order: { sort: 'ASC', id: 'ASC' },
    });
    return { ...order, items };
  }

  /** 由已定标询价一键转订单草稿（一张询价只能转一单） */
  async createFromInquiry(inquiryId: number, data: any, user: LoginUser) {
    const inquiry = await this.inquiryRepo.findOne({ where: { id: inquiryId } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (inquiry.status !== 'AWARDED') {
      throw new BusinessException('只有已定标的询价单才能转订单');
    }
    if (inquiry.orderId) {
      throw new BusinessException('该询价单已经转过订单，不能重复转换');
    }
    if (!inquiry.awardQuoteId) {
      throw new BusinessException('询价单缺少中标报价信息');
    }

    const quoteItems = await this.quoteItemRepo.find({
      where: { quoteId: inquiry.awardQuoteId },
      order: { id: 'ASC' },
    });
    if (!quoteItems.length) {
      throw new BusinessException('中标报价没有明细，无法生成订单');
    }
    const inquiryItems = await this.inquiryItemRepo.find({
      where: { inquiryId },
      order: { sort: 'ASC', id: 'ASC' },
    });

    // 可选关联已生效合同，供应商必须一致
    let contract: SrmContract | null = null;
    if (data?.contractId) {
      contract = await this.contractRepo.findOne({ where: { id: data.contractId } });
      if (!contract) throw new BusinessException('关联的合同不存在');
      if (contract.status !== 'EFFECTIVE') {
        throw new BusinessException('只有已生效的合同才能被采购订单关联');
      }
      if (contract.supplierId !== inquiry.awardSupplierId) {
        throw new BusinessException('合同供应商与订单供应商不一致');
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const orderNo = await this.noGen.generate(
        NO_PREFIX.ORDER,
        'srm_purchase_order',
        'order_no',
      );
      const total = quoteItems.reduce((sum, qi) => sum + Number(qi.lineAmount), 0);

      const order = await manager.save(
        SrmPurchaseOrder,
        manager.create(SrmPurchaseOrder, {
          orderNo,
          title: data?.title ?? `${inquiry.title}采购订单`,
          inquiryId,
          contractId: contract?.id ?? null,
          contractNo: contract?.contractNo ?? null,
          supplierId: inquiry.awardSupplierId!,
          supplierName: inquiry.awardSupplierName,
          buyerId: inquiry.buyerId ?? user.userId,
          buyerName: inquiry.buyerName ?? user.nickname,
          status: 'DRAFT',
          totalAmount: round2(total),
          remark: data?.remark ?? null,
        }),
      );

      const orderItems = quoteItems.map((qi, idx) => {
        const inqItem = inquiryItems.find((i) => i.id === qi.inquiryItemId);
        return {
          orderId: order.id,
          inquiryItemId: qi.inquiryItemId,
          materialId: qi.materialId,
          materialCode: qi.materialCode,
          materialName: qi.materialName,
          spec: qi.spec,
          unit: qi.unit,
          quantity: qi.quantity,
          price: qi.price,
          receivedQty: 0,
          lineAmount: qi.lineAmount,
          deliveryDate: inqItem?.requireDate ?? qi.deliveryDate ?? null,
          remark: qi.deliveryDate ? `供应商承诺交期 ${qi.deliveryDate}` : null,
          sort: idx + 1,
        };
      });
      await manager.save(
        SrmPurchaseOrderItem,
        orderItems.map((i) => manager.create(SrmPurchaseOrderItem, i)),
      );

      await manager.update(SrmInquiry, inquiryId, { orderId: order.id });
      return this.detail(order.id);
    });
  }

  /** 手工新建订单 */
  async create(data: any, user: LoginUser) {
    const items = data.items ?? [];
    if (!items.length) {
      throw new BusinessException('订单明细不能为空');
    }
    const supplier = await this.supplierRepo.findOne({
      where: { id: data.supplierId },
    });
    if (!supplier) throw new BusinessException('供应商不存在');

    let contract: SrmContract | null = null;
    if (data.contractId) {
      contract = await this.contractRepo.findOne({ where: { id: data.contractId } });
      if (!contract) throw new BusinessException('关联的合同不存在');
      if (contract.status !== 'EFFECTIVE') {
        throw new BusinessException('只有已生效的合同才能被采购订单关联');
      }
      if (contract.supplierId !== supplier.id) {
        throw new BusinessException('合同供应商与订单供应商不一致');
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const orderNo = await this.noGen.generate(
        NO_PREFIX.ORDER,
        'srm_purchase_order',
        'order_no',
      );
      const snapshots = [];
      for (const [idx, item] of items.entries()) {
        const material = await manager.findOne(SrmMaterial, {
          where: { id: item.materialId },
        });
        if (!material) throw new BusinessException(`物料不存在（id=${item.materialId}）`);
        const quantity = Number(item.quantity ?? 0);
        if (quantity <= 0) {
          throw new BusinessException(`物料「${material.name}」的数量必须大于 0`);
        }
        const price = Number(item.price ?? 0);
        snapshots.push({
          materialId: material.id,
          materialCode: material.code,
          materialName: material.name,
          spec: material.spec,
          unit: material.unit,
          quantity,
          price,
          receivedQty: 0,
          lineAmount: round2(quantity * price),
          deliveryDate: item.deliveryDate ?? null,
          remark: item.remark ?? null,
          sort: idx + 1,
        });
      }
      const total = snapshots.reduce((s, i) => s + i.lineAmount, 0);

      const order = await manager.save(
        SrmPurchaseOrder,
        manager.create(SrmPurchaseOrder, {
          orderNo,
          title: data.title,
          inquiryId: null,
          contractId: contract?.id ?? null,
          contractNo: contract?.contractNo ?? null,
          supplierId: supplier.id,
          supplierName: supplier.name,
          buyerId: data.buyerId ?? user.userId,
          buyerName: user.nickname,
          status: 'DRAFT',
          totalAmount: round2(total),
          remark: data.remark ?? null,
        }),
      );
      await manager.save(
        SrmPurchaseOrderItem,
        snapshots.map((s) => manager.create(SrmPurchaseOrderItem, { ...s, orderId: order.id })),
      );
      return this.detail(order.id);
    });
  }

  async update(id: number, data: any) {
    const order = await this.repo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('采购订单不存在');
    if (order.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的订单可以修改');
    }
    const items = data.items ?? [];
    if (!items.length) {
      throw new BusinessException('订单明细不能为空');
    }

    await this.dataSource.transaction(async (manager) => {
      const snapshots = [];
      for (const [idx, item] of items.entries()) {
        const material = await manager.findOne(SrmMaterial, {
          where: { id: item.materialId },
        });
        if (!material) throw new BusinessException(`物料不存在（id=${item.materialId}）`);
        const quantity = Number(item.quantity ?? 0);
        if (quantity <= 0) {
          throw new BusinessException(`物料「${material.name}」的数量必须大于 0`);
        }
        const price = Number(item.price ?? 0);
        snapshots.push({
          materialId: material.id,
          materialCode: material.code,
          materialName: material.name,
          spec: material.spec,
          unit: material.unit,
          quantity,
          price,
          receivedQty: 0,
          lineAmount: round2(quantity * price),
          deliveryDate: item.deliveryDate ?? null,
          remark: item.remark ?? null,
          sort: idx + 1,
        });
      }
      const total = snapshots.reduce((s, i) => s + i.lineAmount, 0);
      await manager.update(SrmPurchaseOrder, id, {
        title: data.title,
        supplierId: data.supplierId ?? order.supplierId,
        totalAmount: round2(total),
        remark: data.remark ?? null,
      });
      await manager.delete(SrmPurchaseOrderItem, { orderId: id });
      await manager.save(
        SrmPurchaseOrderItem,
        snapshots.map((s) => manager.create(SrmPurchaseOrderItem, { ...s, orderId: id })),
      );
    });
    return this.detail(id);
  }

  /**
   * 提交审批：草稿 → 待审批。
   * 提交时复核供应商是否合格、明细是否为空、是否本人负责。
   */
  async submit(id: number, user: LoginUser) {
    const order = await this.repo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('采购订单不存在');
    if (order.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的订单可以提交审批');
    }
    const itemCount = await this.itemRepo.count({ where: { orderId: id } });
    if (itemCount === 0) {
      throw new BusinessException('订单明细为空，无法提交');
    }
    const supplier = await this.supplierRepo.findOne({
      where: { id: order.supplierId },
    });
    if (!supplier) throw new BusinessException('供应商不存在');
    if (supplier.status !== 'QUALIFIED') {
      throw new BusinessException(
        `供应商「${supplier.name}」当前状态为「${supplier.status}」，不是合格供应商，不能提交订单`,
      );
    }
    if (!user.isAdmin && order.buyerId !== user.userId) {
      throw new BusinessException('只能提交本人负责的采购订单');
    }

    const res = await this.repo
      .createQueryBuilder()
      .update(SrmPurchaseOrder)
      .set({ status: 'APPROVING' })
      .where('id = :id AND status = :status', { id, status: 'DRAFT' })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('订单状态已变更，请刷新后重试');
    }
    await this.notification.notifyAdmins({
      title: `采购订单待审批：${order.orderNo}`,
      content: `${order.buyerName ?? user.nickname} 提交了「${order.title}」，供应商 ${order.supplierName}，金额 ¥${Number(order.totalAmount ?? 0).toFixed(2)}，请及时审批。`,
      type: 'APPROVE',
      bizType: 'ORDER',
      bizId: id,
      bizNo: order.orderNo,
    });
    return this.detail(id);
  }

  /** 审批通过：待审批 → 待发货 */
  async approve(id: number, remark: string, user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以审批采购订单');
    }
    const order = await this.repo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('采购订单不存在');
    if (order.status !== 'APPROVING') {
      throw new BusinessException('只有待审批状态的订单可以审批');
    }
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmPurchaseOrder)
      .set({
        status: 'TO_SHIP',
        approveUserId: user.userId,
        approveTime: new Date(),
        approveRemark: remark ?? null,
      })
      .where('id = :id AND status = :status', { id, status: 'APPROVING' })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('订单状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 驳回：待审批 → 草稿 */
  async reject(id: number, remark: string, user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以驳回采购订单');
    }
    const order = await this.repo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('采购订单不存在');
    if (order.status !== 'APPROVING') {
      throw new BusinessException('只有待审批状态的订单可以驳回');
    }
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmPurchaseOrder)
      .set({
        status: 'DRAFT',
        approveUserId: user.userId,
        approveTime: new Date(),
        approveRemark: remark ?? null,
      })
      .where('id = :id AND status = :status', { id, status: 'APPROVING' })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('订单状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 批量提交审批 */
  async batchSubmit(ids: number[], user: LoginUser) {
    return runBatch(ids, (id) => this.submit(id, user));
  }

  /** 批量审批通过（仅管理员） */
  async batchApprove(ids: number[], remark: string, user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以审批采购订单');
    }
    return runBatch(ids, (id) => this.approve(id, remark, user));
  }

  /** 批量驳回（仅管理员） */
  async batchReject(ids: number[], remark: string, user: LoginUser) {
    if (!user.isAdmin) {
      throw new BusinessException('只有超级管理员可以驳回采购订单');
    }
    return runBatch(ids, (id) => this.reject(id, remark, user));
  }

  async close(id: number, reason: string) {
    const order = await this.repo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('采购订单不存在');
    if (!['DRAFT', 'APPROVING', 'TO_SHIP'].includes(order.status)) {
      throw new BusinessException('当前状态的订单不能关闭');
    }
    if (!reason) throw new BusinessException('请填写关闭原因');
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmPurchaseOrder)
      .set({ status: 'CLOSED', closeReason: reason })
      .where('id = :id AND status IN (:...statuses)', {
        id,
        statuses: ['DRAFT', 'APPROVING', 'TO_SHIP'],
      })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('订单状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  async cancel(id: number, reason: string) {
    const order = await this.repo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('采购订单不存在');
    if (!['DRAFT', 'APPROVING'].includes(order.status)) {
      throw new BusinessException('只有草稿或待审批的订单可以取消');
    }
    if (!reason) throw new BusinessException('请填写取消原因');
    const res = await this.repo
      .createQueryBuilder()
      .update(SrmPurchaseOrder)
      .set({ status: 'CANCELLED', cancelReason: reason })
      .where('id = :id AND status IN (:...statuses)', {
        id,
        statuses: ['DRAFT', 'APPROVING'],
      })
      .execute();
    if (res.affected === 0) {
      throw new BusinessException('订单状态已变更，请刷新后重试');
    }
    return this.detail(id);
  }

  /** 可收货订单：待发货 / 部分到货 */
  async receivableList(buyerId?: number) {
    const qb = this.repo
      .createQueryBuilder('o')
      .where('o.status IN (:...statuses)', { statuses: ['TO_SHIP', 'PARTIAL'] });
    if (buyerId) qb.andWhere('o.buyerId = :buyerId', { buyerId });
    return qb.orderBy('o.id', 'DESC').getMany();
  }

  async remove(id: number) {
    const order = await this.repo.findOne({ where: { id } });
    if (!order) throw new NotFoundException('采购订单不存在');
    if (!['DRAFT', 'CANCELLED', 'CLOSED'].includes(order.status)) {
      throw new BusinessException('当前状态的订单不能删除');
    }
    await this.repo.softDelete(id);
  }
}

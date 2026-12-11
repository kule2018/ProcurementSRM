import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import type { DeepPartial } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { SrmSupplierAccount } from './entities/srm-supplier-account.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { SrmInquiry } from './entities/srm-inquiry.entity';
import { SrmInquiryItem } from './entities/srm-inquiry-item.entity';
import { SrmInquiryInvite } from './entities/srm-inquiry-invite.entity';
import { SrmQuote } from './entities/srm-quote.entity';
import { SrmQuoteItem } from './entities/srm-quote-item.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { SrmPurchaseOrderItem } from './entities/srm-purchase-order-item.entity';
import { SrmContract } from './entities/srm-contract.entity';
import { SrmReconciliation } from './entities/srm-reconciliation.entity';
import { BusinessException } from '../../common/business.exception';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';

/**
 * 供应商门户服务（B5）。
 *
 * 供应商是系统的**外部用户**，与内部员工是两套独立身份：
 * - 账号表：srm_supplier_account（不是 sys_user）
 * - 登录接口：/supplier-portal/login（不是 /auth/login）
 * - token payload 带 `type: 'supplier'` 标记，守卫据此放行
 * - 数据范围：只看得到与自己供应商相关的询价、订单、合同、对账
 *
 * 核心能力：
 * 1. 供应商自己登录门户
 * 2. 查看邀请自己的询价单与明细
 * 3. **自助报价**（替代采购员代录，这是最大的效率提升点）
 * 4. 查看与自己相关的订单与合同
 * 5. 查看对账单并确认/提出异议
 */
@Injectable()
export class SupplierPortalService {
  constructor(
    @InjectRepository(SrmSupplierAccount)
    private readonly accountRepo: Repository<SrmSupplierAccount>,
    @InjectRepository(SrmSupplier) private readonly supplierRepo: Repository<SrmSupplier>,
    @InjectRepository(SrmInquiry) private readonly inquiryRepo: Repository<SrmInquiry>,
    @InjectRepository(SrmInquiryItem)
    private readonly inquiryItemRepo: Repository<SrmInquiryItem>,
    @InjectRepository(SrmInquiryInvite)
    private readonly inviteRepo: Repository<SrmInquiryInvite>,
    @InjectRepository(SrmQuote) private readonly quoteRepo: Repository<SrmQuote>,
    @InjectRepository(SrmQuoteItem) private readonly quoteItemRepo: Repository<SrmQuoteItem>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    @InjectRepository(SrmPurchaseOrderItem)
    private readonly orderItemRepo: Repository<SrmPurchaseOrderItem>,
    @InjectRepository(SrmContract) private readonly contractRepo: Repository<SrmContract>,
    @InjectRepository(SrmReconciliation)
    private readonly reconRepo: Repository<SrmReconciliation>,
    private readonly jwt: JwtService,
    private readonly noGen: NoGeneratorService,
  ) {}

  // ---------------------------------------------------------------
  // 一、登录与账号
  // ---------------------------------------------------------------

  /** 供应商登录 */
  async login(username: string, password: string) {
    const account = await this.accountRepo.findOne({ where: { username } });
    if (!account) {
      throw new UnauthorizedException('账号或密码错误');
    }
    if (account.status !== 1) {
      throw new ForbiddenException('账号已停用，请联系采购方');
    }
    const matched = await bcrypt.compare(password, account.password);
    if (!matched) {
      throw new UnauthorizedException('账号或密码错误');
    }

    const supplier = await this.supplierRepo.findOne({
      where: { id: account.supplierId },
    });
    if (!supplier) {
      throw new ForbiddenException('供应商档案不存在，请联系采购方');
    }
    if (supplier.status !== 'QUALIFIED') {
      throw new ForbiddenException(
        `供应商当前状态为「${supplier.status}」，暂不能参与报价`,
      );
    }

    await this.accountRepo.update(account.id, { lastLoginAt: new Date() });

    const token = await this.jwt.signAsync({
      sub: account.id,
      username: account.username,
      nickname: account.contactName ?? supplier.name,
      supplierId: supplier.id,
      supplierName: supplier.name,
      type: 'supplier',
    });

    return {
      token,
      supplier: {
        id: supplier.id,
        name: supplier.name,
        code: supplier.code,
        level: supplier.level,
        contactName: account.contactName,
        email: account.email,
        phone: account.phone,
      },
    };
  }

  /** 供应商自己的账号信息 */
  async profile(accountId: number) {
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account) throw new NotFoundException('账号不存在');
    const supplier = await this.supplierRepo.findOne({
      where: { id: account.supplierId },
    });
    return { ...account, password: undefined, supplier };
  }

  /** 修改自己的联系信息（不改密码） */
  async updateProfile(accountId: number, data: any) {
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account) throw new NotFoundException('账号不存在');
    await this.accountRepo.update(accountId, {
      contactName: data.contactName ?? account.contactName,
      phone: data.phone ?? account.phone,
      email: data.email ?? account.email,
    });
    return this.profile(accountId);
  }

  /** 供应商自助改密 */
  async changePassword(accountId: number, oldPassword: string, newPassword: string) {
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account) throw new NotFoundException('账号不存在');
    const matched = await bcrypt.compare(oldPassword, account.password);
    if (!matched) throw new ForbiddenException('原密码不正确');
    if (!newPassword || newPassword.length < 6) {
      throw new ForbiddenException('密码长度不能少于 6 位');
    }
    await this.accountRepo.update(accountId, {
      password: await bcrypt.hash(newPassword, 10),
    });
  }

  // ---------------------------------------------------------------
  // 二、我的询价
  // ---------------------------------------------------------------

  /** 邀请我参与的询价单 */
  async myInquiries(supplierId: number, query: { page?: number; pageSize?: number; status?: string }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);

    const qb = this.inviteRepo
      .createQueryBuilder('inv')
      .innerJoin(SrmInquiry, 'i', 'i.id = inv.inquiryId')
      .where('inv.supplierId = :supplierId', { supplierId })
      .andWhere('inv.deleted IS NULL')
      .andWhere('i.deleted IS NULL');
    if (query.status) qb.andWhere('i.status = :status', { status: query.status });

    const total = await qb.getCount();
    const invites = await qb
      .select('inv.inquiryId', 'inquiryId')
      .addSelect('inv.invited', 'invited')
      .addSelect('inv.quoteId', 'quoteId')
      .orderBy('inv.inquiryId', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getMany();

    const ids = invites.map((i) => i.inquiryId);
    const inquiries = ids.length
      ? await this.inquiryRepo.find({ where: { id: ids as any } })
      : [];
    const inquiryMap = new Map(inquiries.map((i) => [i.id, i]));

    // 附上「我是否已报价」
    const quoteIds = invites.map((i) => i.quoteId).filter(Boolean);
    const myQuotes = quoteIds.length
      ? await this.quoteRepo.find({ where: { id: quoteIds as any } })
      : [];

    const list = invites
      .map((inv) => {
        const inquiry = inquiryMap.get(inv.inquiryId);
        if (!inquiry) return null;
        const quote = myQuotes.find((q) => q.id === inv.quoteId);
        return {
          id: inquiry.id,
          inquiryNo: inquiry.inquiryNo,
          title: inquiry.title,
          status: inquiry.status,
          deadline: inquiry.deadline,
          createTime: inquiry.createTime,
          invited: inv.invited,
          quoted: Boolean(quote),
          quoteId: quote?.id ?? null,
          quoteAmount: quote ? Number(quote.totalAmount ?? 0) : null,
        };
      })
      .filter(Boolean);

    return { list, total, page, pageSize };
  }

  /** 询价单明细（供应商视角）+ 我已报的报价 */
  async inquiryDetail(inquiryId: number, supplierId: number) {
    const invite = await this.inviteRepo.findOne({
      where: { inquiryId, supplierId },
    });
    if (!invite) {
      throw new NotFoundException('你没有参与该询价单');
    }
    const inquiry = await this.inquiryRepo.findOne({ where: { id: inquiryId } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    const items = await this.inquiryItemRepo.find({
      where: { inquiryId },
      order: { sort: 'ASC', id: 'ASC' },
    });

    let myQuote = null;
    if (invite.quoteId) {
      myQuote = await this.quoteRepo.findOne({ where: { id: invite.quoteId } });
      if (myQuote) {
        const quoteItems = await this.quoteItemRepo.find({
          where: { quoteId: myQuote.id },
          order: { id: 'ASC' },
        });
        myQuote = { ...myQuote, items: quoteItems };
      }
    }

    return {
      inquiry: {
        id: inquiry.id,
        inquiryNo: inquiry.inquiryNo,
        title: inquiry.title,
        status: inquiry.status,
        deadline: inquiry.deadline,
        remark: inquiry.remark,
      },
      items,
      myQuote,
    };
  }

  // ---------------------------------------------------------------
  // 三、自助报价
  // ---------------------------------------------------------------

  /**
   * 供应商自助报价。
   *
   * 规则：
   * - 只能对「报价中且未截止」的询价报价；
   * - 必须是被邀请的供应商；
   * - 明细的物料快照与行金额全部由后端重算，供应商不能自己填金额口径；
   * - 同一询价同一供应商只保留一条报价，重复提交是覆盖更新。
   */
  async submitQuote(inquiryId: number, supplierId: number, data: any, accountId: number) {
    const invite = await this.inviteRepo.findOne({
      where: { inquiryId, supplierId },
    });
    if (!invite) {
      throw new ForbiddenException('您未被邀请参与该询价单');
    }

    const inquiry = await this.inquiryRepo.findOne({ where: { id: inquiryId } });
    if (!inquiry) throw new NotFoundException('询价单不存在');
    if (inquiry.status !== 'QUOTING') {
      throw new BusinessException('该询价单当前不在报价状态');
    }
    if (inquiry.deadline && new Date(inquiry.deadline).getTime() < Date.now()) {
      throw new BusinessException('报价已截止，无法继续报价');
    }

    const inquiryItems = await this.inquiryItemRepo.find({
      where: { inquiryId },
      order: { sort: 'ASC', id: 'ASC' },
    });
    const inputItems = Array.isArray(data.items) ? data.items : [];
    if (!inputItems.length) {
      throw new BusinessException('报价明细不能为空');
    }

    // 重算明细
    const snapshots: any[] = [];
    let total = 0;
    for (const input of inputItems) {
      const inquiryItem = inquiryItems.find((i) => i.id === input.inquiryItemId);
      if (!inquiryItem) {
        throw new BusinessException(`询价明细不存在（id=${input.inquiryItemId}）`);
      }
      const price = Number(input.price ?? 0);
      if (price <= 0) {
        throw new BusinessException(`物料「${inquiryItem.materialName}」的报价必须大于 0`);
      }
      const quantity = Number(inquiryItem.quantity ?? 0);
      const lineAmount = Math.round(quantity * price * 100) / 100;
      total += lineAmount;

      snapshots.push({
        inquiryItemId: inquiryItem.id,
        materialId: inquiryItem.materialId,
        materialCode: inquiryItem.materialCode,
        materialName: inquiryItem.materialName,
        spec: inquiryItem.spec,
        unit: inquiryItem.unit,
        quantity,
        price,
        lineAmount,
        deliveryDate: input.deliveryDate ?? inquiryItem.requireDate ?? null,
        remark: input.remark ?? null,
      });
    }

    const totalAmount = Math.round(total * 100) / 100;
    const supplier = await this.supplierRepo.findOne({ where: { id: supplierId } });

    // 覆盖式保存
    let quote = invite.quoteId
      ? await this.quoteRepo.findOne({ where: { id: invite.quoteId } })
      : null;

    if (!quote) {
      quote = await this.quoteRepo.save(
        this.quoteRepo.create({
          quoteNo: await this.noGen.generate(
            NO_PREFIX.QUOTE,
            'srm_quote',
            'quote_no',
          ),
          inquiryId,
          inquiryNo: inquiry?.inquiryNo ?? null,
          supplierId,
          supplierName: supplier?.name,
          source: data.source ?? data.quoteSource ?? 'ONSITE',
          totalAmount,
          remark: data.remark ?? null,
        }),
      );
      await this.inviteRepo.update(invite.id, { quoteId: quote.id, invited: 1 });
    } else {
      await this.quoteRepo.update(quote.id, {
        totalAmount,
        source: data.source ?? data.quoteSource ?? quote.source,
        remark: data.remark ?? quote.remark,
      });
    }

    // 覆盖明细
    await this.quoteItemRepo.delete({ quoteId: quote.id });
    const itemEntities = snapshots.map((s) =>
      this.quoteItemRepo.create({
        ...s,
        quoteId: quote.id,
      } as DeepPartial<SrmQuoteItem>),
    );
    await this.quoteItemRepo.save(itemEntities);

    await this.accountRepo.update(accountId, { lastQuoteAt: new Date() });

    return {
      quoteId: quote.id,
      inquiryId,
      totalAmount,
      items: snapshots,
    };
  }

  /** 撤回自己的报价 */
  async withdrawQuote(inquiryId: number, supplierId: number) {
    const invite = await this.inviteRepo.findOne({
      where: { inquiryId, supplierId },
    });
    if (!invite) throw new NotFoundException('您未被邀请参与该询价单');
    if (!invite.quoteId) {
      throw new BusinessException('您还没有提交过报价');
    }
    const inquiry = await this.inquiryRepo.findOne({ where: { id: inquiryId } });
    if (inquiry?.status !== 'QUOTING') {
      throw new BusinessException('询价单已截止，不能撤回报价');
    }
    await this.quoteItemRepo.delete({ quoteId: invite.quoteId });
    await this.quoteRepo.delete({ id: invite.quoteId });
    await this.inviteRepo.update(invite.id, { quoteId: null, invited: 0 });
    return { withdrawn: true };
  }

  // ---------------------------------------------------------------
  // 四、我的订单与合同
  // ---------------------------------------------------------------

  /** 我供应商名下的订单 */
  async myOrders(supplierId: number, query: { page?: number; pageSize?: number; status?: string }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.orderRepo
      .createQueryBuilder('o')
      .where('o.supplierId = :supplierId', { supplierId })
      .andWhere('o.status NOT IN (:...hidden)', { hidden: ['DRAFT'] });
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });

    const [list, total] = await qb
      .orderBy('o.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 订单详情（含明细，供供应商查看到货情况） */
  async orderDetail(orderId: number, supplierId: number) {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('订单不存在');
    if (order.supplierId !== supplierId) {
      throw new NotFoundException('订单不存在');
    }
    const items = await this.orderItemRepo.find({
      where: { orderId },
      order: { sort: 'ASC' },
    });
    return { ...order, items };
  }

  /** 我供应商名下的合同 */
  async myContracts(supplierId: number, query: { page?: number; pageSize?: number; status?: string }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.contractRepo
      .createQueryBuilder('c')
      .where('c.supplierId = :supplierId', { supplierId })
      .andWhere("c.status != 'DRAFT'");
    if (query.status) qb.andWhere('c.status = :status', { status: query.status });

    const [list, total] = await qb
      .orderBy('c.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  // ---------------------------------------------------------------
  // 五、对账
  // ---------------------------------------------------------------

  /** 我的对账单 */
  async myReconciliations(supplierId: number, query: { page?: number; pageSize?: number; status?: string }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.reconRepo
      .createQueryBuilder('r')
      .where('r.supplierId = :supplierId', { supplierId })
      .andWhere("r.status != 'DRAFT'");
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });

    const [list, total] = await qb
      .orderBy('r.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 供应商确认对账单 / 提出异议 */
  async confirmReconciliation(reconId: number, supplierId: number, agreed: boolean, reply?: string) {
    const recon = await this.reconRepo.findOne({ where: { id: reconId } });
    if (!recon) throw new NotFoundException('对账单不存在');
    if (recon.supplierId !== supplierId) {
      throw new NotFoundException('对账单不存在');
    }
    if (recon.status !== 'SENT') {
      throw new BusinessException('该对账单当前不可确认');
    }
    await this.reconRepo.update(
      { id: reconId, status: 'SENT' },
      {
        status: agreed ? 'CONFIRMED' : 'DISPUTED',
        supplierReply: reply ?? null,
        confirmTime: new Date(),
      },
    );
    return this.reconRepo.findOne({ where: { id: reconId } });
  }
}

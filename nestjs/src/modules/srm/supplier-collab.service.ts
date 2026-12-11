import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { SrmSupplierMessage } from './entities/srm-supplier-message.entity';
import { SrmSupplierDispute } from './entities/srm-supplier-dispute.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';

/** 允许的争议业务类型 */
const BIZ_TYPES = ['ORDER', 'RECEIPT', 'INVOICE'];

/**
 * 供应商协同：定向消息、公告群发、消息已读/回复，以及业务争议的受理闭环。
 */
@Injectable()
export class SupplierCollabService {
  constructor(
    @InjectRepository(SrmSupplierMessage)
    private readonly messageRepo: Repository<SrmSupplierMessage>,
    @InjectRepository(SrmSupplierDispute)
    private readonly disputeRepo: Repository<SrmSupplierDispute>,
    @InjectRepository(SrmSupplier)
    private readonly supplierRepo: Repository<SrmSupplier>,
  ) {}

  // ---------------------------------------------------------------
  // 消息 / 公告
  // ---------------------------------------------------------------

  /**
   * 发送消息。messageType=ANNOUNCEMENT 且未指定 supplierId 时向全部供应商群发。
   */
  async sendMessage(data: any, user: LoginUser) {
    const title = String(data?.title ?? '').trim();
    const content = String(data?.content ?? '').trim();
    const messageType = String(data?.messageType ?? 'MESSAGE').toUpperCase();
    if (!title) throw new BusinessException('请填写消息标题');
    if (!content) throw new BusinessException('请填写消息内容');
    if (!['MESSAGE', 'ANNOUNCEMENT'].includes(messageType)) {
      throw new BusinessException('消息类型只能为 MESSAGE 或 ANNOUNCEMENT');
    }

    let targets: Array<{ id: number; name: string }> = [];
    if (messageType === 'ANNOUNCEMENT' && !data?.supplierId) {
      const suppliers = await this.supplierRepo.find({ select: ['id', 'name'] });
      targets = suppliers.map((s) => ({ id: s.id, name: s.name }));
      if (!targets.length) throw new BusinessException('暂无可接收公告的供应商');
    } else {
      const supplierId = Number(data?.supplierId ?? user?.supplierId ?? 0);
      const supplier = supplierId
        ? await this.supplierRepo.findOne({ where: { id: supplierId } })
        : null;
      if (!supplier) throw new BusinessException('接收供应商不存在');
      targets = [{ id: supplier.id, name: supplier.name }];
    }

    const tenantId = user?.tenantId ?? 0;
    const saved = await this.messageRepo.save(
      targets.map((target) =>
        this.messageRepo.create({
          supplierId: target.id,
          supplierName: target.name,
          fromUserId: user?.userId ?? null,
          title,
          content,
          messageType,
          readStatus: 'UNREAD',
          replyContent: null,
          replyTime: null,
          tenantId,
        }),
      ),
    );
    return { total: saved.length, list: saved };
  }

  async messagePage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    messageType?: string;
    readStatus?: string;
    supplierId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.messageRepo.createQueryBuilder('m');
    if (query.keyword) {
      qb.andWhere('(m.title LIKE :kw OR m.content LIKE :kw OR m.supplierName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.messageType) {
      qb.andWhere('m.messageType = :messageType', { messageType: query.messageType });
    }
    if (query.readStatus) {
      qb.andWhere('m.readStatus = :readStatus', { readStatus: query.readStatus });
    }
    if (query.supplierId) {
      qb.andWhere('m.supplierId = :supplierId', { supplierId: query.supplierId });
    }
    const [list, total] = await qb
      .orderBy('m.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async messageDetail(id: number) {
    const message = await this.messageRepo.findOne({ where: { id } });
    if (!message) throw new BusinessException('消息不存在');
    return message;
  }

  async updateMessage(id: number, body: { title?: string; content?: string }) {
    const message = await this.messageDetail(id);
    if (body?.title !== undefined && !String(body.title).trim()) {
      throw new BusinessException('消息标题不能为空');
    }
    if (body?.content !== undefined && !String(body.content).trim()) {
      throw new BusinessException('消息内容不能为空');
    }
    await this.messageRepo.update(
      { id },
      {
        ...(body?.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body?.content !== undefined ? { content: String(body.content).trim() } : {}),
      },
    );
    return this.messageDetail(message.id);
  }

  async removeMessage(id: number) {
    await this.messageDetail(id);
    await this.messageRepo.softDelete({ id });
    return { id };
  }

  async markMessageRead(id: number, user: LoginUser) {
    const message = await this.messageRepo.findOne({ where: { id } });
    if (!message) throw new BusinessException('消息不存在');
    await this.messageRepo.update(
      { id },
      { readStatus: 'READ' },
    );
    return this.messageRepo.findOne({ where: { id } });
  }

  async replyMessage(
    id: number,
    user: LoginUser,
    body: { replyContent?: string },
  ) {
    const replyContent = String(body?.replyContent ?? '').trim();
    if (!replyContent) throw new BusinessException('请填写回复内容');
    const message = await this.messageRepo.findOne({ where: { id } });
    if (!message) throw new BusinessException('消息不存在');
    await this.messageRepo.update(
      { id },
      { replyContent, replyTime: new Date(), readStatus: 'READ' },
    );
    return this.messageRepo.findOne({ where: { id } });
  }

  // ---------------------------------------------------------------
  // 业务争议
  // ---------------------------------------------------------------

  async createDispute(data: any, user: LoginUser) {
    const bizType = String(data?.bizType ?? '').toUpperCase();
    if (!BIZ_TYPES.includes(bizType)) {
      throw new BusinessException('争议业务类型必须为 ORDER、RECEIPT 或 INVOICE');
    }
    const supplierId = Number(data?.supplierId ?? user?.supplierId ?? 0);
    if (!supplierId) throw new BusinessException('请指定争议供应商');
    const supplier = await this.supplierRepo.findOne({ where: { id: supplierId } });
    if (!supplier) throw new BusinessException('供应商不存在');

    const content = String(data?.content ?? '').trim();
    if (!content) throw new BusinessException('请填写争议内容');
    if (!data?.bizId && !data?.bizNo) throw new BusinessException('请填写关联业务单据');

    const dispute = await this.disputeRepo.save(
      this.disputeRepo.create({
        disputeNo: await this.generateDisputeNo(),
        bizType,
        bizId: data.bizId ?? null,
        bizNo: data.bizNo ?? null,
        supplierId: supplier.id,
        supplierName: supplier.name,
        raisedBy: user?.userId ?? null,
        content,
        status: 'OPEN',
        tenantId: user?.tenantId ?? 0,
      }),
    );
    return this.disputeDetail(dispute.id);
  }

  async disputePage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    bizType?: string;
    supplierId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.disputeRepo.createQueryBuilder('d');
    if (query.keyword) {
      qb.andWhere('(d.disputeNo LIKE :kw OR d.bizNo LIKE :kw OR d.content LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('d.status = :status', { status: query.status });
    if (query.bizType) qb.andWhere('d.bizType = :bizType', { bizType: query.bizType });
    if (query.supplierId) {
      qb.andWhere('d.supplierId = :supplierId', { supplierId: query.supplierId });
    }
    const [list, total] = await qb
      .orderBy('d.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async disputeDetail(id: number) {
    const dispute = await this.disputeRepo.findOne({ where: { id } });
    if (!dispute) throw new BusinessException('争议记录不存在');
    return dispute;
  }

  /** 通用编辑：仅待受理/处理中的争议可修改内容 */
  async updateDispute(id: number, body: any) {
    const dispute = await this.disputeDetail(id);
    if (!['OPEN', 'PROCESSING'].includes(dispute.status)) {
      throw new BusinessException('已解决或已关闭的争议不能修改');
    }
    const payload: Partial<SrmSupplierDispute> = {};
    for (const key of ['content', 'bizId', 'bizNo', 'solution', 'remark'] as const) {
      if (body?.[key] !== undefined) (payload as any)[key] = body[key];
    }
    if (body?.bizType !== undefined) {
      const bizType = String(body.bizType).toUpperCase();
      if (!BIZ_TYPES.includes(bizType)) throw new BusinessException('争议业务类型不合法');
      payload.bizType = bizType;
    }
    await this.disputeRepo.update({ id }, payload);
    return this.disputeDetail(id);
  }

  async handleDispute(
    id: number,
    user: LoginUser,
    body: { remark?: string },
  ) {
    const dispute = await this.disputeDetail(id);
    if (dispute.status !== 'OPEN') throw new BusinessException('只有待受理的争议可以受理');
    await this.disputeRepo.update(
      { id },
      {
        status: 'PROCESSING',
        handlerId: user?.userId ?? null,
        ...(body?.remark ? { remark: body.remark } : {}),
      },
    );
    return this.disputeDetail(id);
  }

  async resolveDispute(
    id: number,
    user: LoginUser,
    body: { solution?: string; remark?: string },
  ) {
    const solution = String(body?.solution ?? '').trim();
    if (!solution) throw new BusinessException('请填写解决方案');
    const dispute = await this.disputeDetail(id);
    if (!['OPEN', 'PROCESSING'].includes(dispute.status)) {
      throw new BusinessException('该争议已解决或已关闭');
    }
    await this.disputeRepo.update(
      { id },
      {
        status: 'RESOLVED',
        solution,
        handlerId: user?.userId ?? dispute.handlerId ?? null,
        ...(body?.remark ? { remark: body.remark } : {}),
      },
    );
    return this.disputeDetail(id);
  }

  async closeDispute(id: number, user: LoginUser, body: { remark?: string }) {
    const dispute = await this.disputeDetail(id);
    if (dispute.status !== 'RESOLVED') throw new BusinessException('只有已解决的争议可以关闭');
    await this.disputeRepo.update(
      { id },
      {
        status: 'CLOSED',
        handlerId: user?.userId ?? dispute.handlerId ?? null,
        ...(body?.remark ? { remark: body.remark } : {}),
      },
    );
    return this.disputeDetail(id);
  }

  async removeDispute(id: number) {
    await this.disputeDetail(id);
    await this.disputeRepo.softDelete({ id });
    return { id };
  }

  private async generateDisputeNo(): Promise<string> {
    const now = new Date();
    const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    let disputeNo = `DS${date}${randomBytes(3).toString('hex').slice(0, 6).toUpperCase()}`;
    while (await this.disputeRepo.findOne({ where: { disputeNo } })) {
      disputeNo = `DS${date}${randomBytes(3).toString('hex').slice(0, 6).toUpperCase()}`;
    }
    return disputeNo;
  }
}

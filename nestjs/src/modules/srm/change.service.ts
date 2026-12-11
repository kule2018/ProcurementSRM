import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmContractChange } from './entities/srm-contract-change.entity';
import { SrmOrderChange } from './entities/srm-order-change.entity';
import { SrmContract } from './entities/srm-contract.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';
import { NotificationService } from '../system/notification.service';

/**
 * 单据变更单服务（B8）。
 *
 * 背景：已生效的合同 / 已下单的订单不能直接改金额与数量，
 * 必须走「变更单 → 审批 → 生效」的正规路径，留痕可查。
 *
 * 合同变更生效后：更新合同金额与有效期。
 * 订单变更生效后：更新订单金额（数量变更需同步明细）。
 */
@Injectable()
export class ChangeService {
  constructor(
    @InjectRepository(SrmContractChange)
    private readonly contractChangeRepo: Repository<SrmContractChange>,
    @InjectRepository(SrmOrderChange)
    private readonly orderChangeRepo: Repository<SrmOrderChange>,
    @InjectRepository(SrmContract) private readonly contractRepo: Repository<SrmContract>,
    @InjectRepository(SrmPurchaseOrder) private readonly orderRepo: Repository<SrmPurchaseOrder>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
    private readonly notification: NotificationService,
  ) {}

  // ---------------------------------------------------------------
  // 一、合同变更
  // ---------------------------------------------------------------

  async contractChangePage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    contractId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.contractChangeRepo.createQueryBuilder('c');
    if (query.keyword) {
      qb.andWhere('(c.changeNo LIKE :kw OR c.contractNo LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('c.status = :status', { status: query.status });
    if (query.contractId) {
      qb.andWhere('c.contractId = :contractId', { contractId: query.contractId });
    }
    const [list, total] = await qb
      .orderBy('c.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async contractChangeDetail(id: number) {
    const change = await this.contractChangeRepo.findOne({ where: { id } });
    if (!change) throw new NotFoundException('合同变更单不存在');
    return change;
  }

  /** 发起合同变更 */
  async createContractChange(data: any, user: LoginUser) {
    const contract = await this.contractRepo.findOne({ where: { id: data.contractId } });
    if (!contract) throw new NotFoundException('合同不存在');
    if (!['SIGNING', 'EFFECTIVE'].includes(contract.status)) {
      throw new BusinessException('只有待签署或已生效的合同可以发起变更');
    }
    if (!data.reason) throw new BusinessException('请填写变更原因');

    const changeNo = await this.noGen.generate(
      NO_PREFIX.CONTRACT_CHANGE,
      'srm_contract_change',
      'change_no',
    );
    return this.contractChangeRepo.save(
      this.contractChangeRepo.create({
        changeNo,
        contractId: contract.id,
        contractNo: contract.contractNo,
        changeType: data.changeType ?? 'OTHER',
        beforeContent: data.beforeContent ?? null,
        afterContent: data.afterContent ?? null,
        amountBefore: Number(data.amountBefore ?? contract.amount ?? 0),
        amountAfter:
          data.amountAfter !== undefined && data.amountAfter !== null
            ? Number(data.amountAfter)
            : null,
        reason: data.reason,
        status: 'DRAFT',
        applyUserId: user.userId,
        applyUserName: user.nickname,
      }),
    );
  }

  /** 提交合同变更审批 */
  async submitContractChange(id: number, user: LoginUser) {
    const change = await this.contractChangeRepo.findOne({ where: { id } });
    if (!change) throw new NotFoundException('合同变更单不存在');
    if (change.status !== 'DRAFT' && change.status !== 'REJECTED') {
      throw new BusinessException('只有草稿或已驳回的变更单可以提交');
    }
    await this.contractChangeRepo.update(
      { id, status: change.status },
      { status: 'APPROVING' },
    );
    await this.notification.notifyAdmins({
      title: `合同变更待审批：${change.changeNo}`,
      content: `${user.nickname} 发起合同「${change.contractNo}」变更，金额 ${Number(change.amountBefore ?? 0).toFixed(2)} → ${Number(change.amountAfter ?? 0).toFixed(2)}，请审批。`,
      type: 'APPROVE',
      bizType: 'CONTRACT_CHANGE',
      bizId: id,
      bizNo: change.changeNo,
    });
    return this.contractChangeDetail(id);
  }

  /** 审批合同变更：通过则立即生效 */
  async approveContractChange(
    id: number,
    user: LoginUser,
    approved: boolean,
    remark?: string,
  ) {
    const change = await this.contractChangeRepo.findOne({ where: { id } });
    if (!change) throw new NotFoundException('合同变更单不存在');
    if (change.status !== 'APPROVING') {
      throw new BusinessException('只有审批中的变更单可以审批');
    }

    if (!approved) {
      await this.contractChangeRepo.update(
        { id, status: 'APPROVING' },
        {
          status: 'REJECTED',
          approveUserId: user.userId,
          approveTime: new Date(),
          approveRemark: remark ?? null,
        },
      );
      return this.contractChangeDetail(id);
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.update(SrmContractChange, id, {
        status: 'APPROVED',
        approveUserId: user.userId,
        approveTime: new Date(),
        approveRemark: remark ?? null,
      });
      // 生效：回写合同
      const payload: any = {};
      if (change.amountAfter !== null && change.amountAfter !== undefined) {
        payload.amount = change.amountAfter;
      }
      if (change.afterContent) {
        payload.remark = `变更单 ${change.changeNo}：${change.afterContent}`;
      }
      if (Object.keys(payload).length) {
        await manager.update(SrmContract, change.contractId, payload);
      }
    });
    return this.contractChangeDetail(id);
  }

  // ---------------------------------------------------------------
  // 二、订单变更
  // ---------------------------------------------------------------

  async orderChangePage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    orderId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.orderChangeRepo.createQueryBuilder('c');
    if (query.keyword) {
      qb.andWhere('(c.changeNo LIKE :kw OR c.orderNo LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('c.status = :status', { status: query.status });
    if (query.orderId) {
      qb.andWhere('c.orderId = :orderId', { orderId: query.orderId });
    }
    const [list, total] = await qb
      .orderBy('c.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async orderChangeDetail(id: number) {
    const change = await this.orderChangeRepo.findOne({ where: { id } });
    if (!change) throw new NotFoundException('订单变更单不存在');
    return change;
  }

  /** 发起订单变更 */
  async createOrderChange(data: any, user: LoginUser) {
    const order = await this.orderRepo.findOne({ where: { id: data.orderId } });
    if (!order) throw new NotFoundException('订单不存在');
    if (!['DRAFT', 'APPROVING', 'TO_SHIP', 'PARTIAL'].includes(order.status)) {
      throw new BusinessException('当前状态的订单不能发起变更');
    }
    if (!data.reason) throw new BusinessException('请填写变更原因');

    const changeNo = await this.noGen.generate(
      NO_PREFIX.ORDER_CHANGE,
      'srm_order_change',
      'change_no',
    );
    return this.orderChangeRepo.save(
      this.orderChangeRepo.create({
        changeNo,
        orderId: order.id,
        orderNo: order.orderNo,
        changeType: data.changeType ?? 'OTHER',
        beforeContent: data.beforeContent ?? null,
        afterContent: data.afterContent ?? null,
        amountBefore: Number(data.amountBefore ?? order.totalAmount ?? 0),
        amountAfter:
          data.amountAfter !== undefined && data.amountAfter !== null
            ? Number(data.amountAfter)
            : null,
        reason: data.reason,
        status: 'DRAFT',
        applyUserId: user.userId,
        applyUserName: user.nickname,
      }),
    );
  }

  async submitOrderChange(id: number, user: LoginUser) {
    const change = await this.orderChangeRepo.findOne({ where: { id } });
    if (!change) throw new NotFoundException('订单变更单不存在');
    if (change.status !== 'DRAFT' && change.status !== 'REJECTED') {
      throw new BusinessException('只有草稿或已驳回的变更单可以提交');
    }
    await this.orderChangeRepo.update(
      { id, status: change.status },
      { status: 'APPROVING' },
    );
    await this.notification.notifyAdmins({
      title: `订单变更待审批：${change.changeNo}`,
      content: `${user.nickname} 发起订单「${change.orderNo}」变更，金额 ${Number(change.amountBefore ?? 0).toFixed(2)} → ${Number(change.amountAfter ?? 0).toFixed(2)}，请审批。`,
      type: 'APPROVE',
      bizType: 'ORDER_CHANGE',
      bizId: id,
      bizNo: change.changeNo,
    });
    return this.orderChangeDetail(id);
  }

  async approveOrderChange(
    id: number,
    user: LoginUser,
    approved: boolean,
    remark?: string,
  ) {
    const change = await this.orderChangeRepo.findOne({ where: { id } });
    if (!change) throw new NotFoundException('订单变更单不存在');
    if (change.status !== 'APPROVING') {
      throw new BusinessException('只有审批中的变更单可以审批');
    }

    if (!approved) {
      await this.orderChangeRepo.update(
        { id, status: 'APPROVING' },
        {
          status: 'REJECTED',
          approveUserId: user.userId,
          approveTime: new Date(),
          approveRemark: remark ?? null,
        },
      );
      return this.orderChangeDetail(id);
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.update(SrmOrderChange, id, {
        status: 'APPROVED',
        approveUserId: user.userId,
        approveTime: new Date(),
        approveRemark: remark ?? null,
      });
      const payload: any = {};
      if (change.amountAfter !== null && change.amountAfter !== undefined) {
        payload.totalAmount = change.amountAfter;
      }
      if (change.afterContent) {
        payload.remark = `变更单 ${change.changeNo}：${change.afterContent}`;
      }
      if (Object.keys(payload).length) {
        await manager.update(SrmPurchaseOrder, change.orderId, payload);
      }
    });
    return this.orderChangeDetail(id);
  }
}

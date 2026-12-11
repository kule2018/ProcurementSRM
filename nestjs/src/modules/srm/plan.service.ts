import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmPurchasePlan } from './entities/srm-purchase-plan.entity';
import { SrmBudget } from './entities/srm-budget.entity';
import { SrmPurchaseRequest } from './entities/srm-purchase-request.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';
import { NoGeneratorService } from '../../common/no-generator.service';
import { NO_PREFIX } from '../../common/constants';
import { NotificationService } from '../system/notification.service';

/**
 * 采购计划与预算服务（B4）。
 *
 * 规则：
 * - 采购申请可挂在计划下，计划已使用金额随申请审批通过而增加；
 * - 预算有「已占用」概念：申请提交时占用，驳回/取消时释放；
 * - 超预算在提交时拦截（除非预算关闭强校验）。
 */
@Injectable()
export class PlanService {
  constructor(
    @InjectRepository(SrmPurchasePlan)
    private readonly planRepo: Repository<SrmPurchasePlan>,
    @InjectRepository(SrmBudget) private readonly budgetRepo: Repository<SrmBudget>,
    @InjectRepository(SrmPurchaseRequest)
    private readonly requestRepo: Repository<SrmPurchaseRequest>,
    private readonly noGen: NoGeneratorService,
    private readonly dataSource: DataSource,
    private readonly notification: NotificationService,
  ) {}

  // ---------------------------------------------------------------
  // 一、采购计划
  // ---------------------------------------------------------------

  async planPage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    deptId?: number;
    planType?: string;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.planRepo.createQueryBuilder('p');
    if (query.keyword) {
      qb.andWhere('(p.planNo LIKE :kw OR p.planName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('p.status = :status', { status: query.status });
    if (query.deptId) qb.andWhere('p.deptId = :deptId', { deptId: query.deptId });
    if (query.planType) qb.andWhere('p.planType = :planType', { planType: query.planType });
    const [list, total] = await qb
      .orderBy('p.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async planDetail(id: number) {
    const plan = await this.planRepo.findOne({ where: { id } });
    if (!plan) throw new NotFoundException('采购计划不存在');
    // 计划下已通过的申请
    const requests = await this.requestRepo.find({
      where: { planId: id },
      order: { id: 'DESC' },
    });
    return { ...plan, requests };
  }

  async createPlan(data: any, user: LoginUser) {
    const planNo = await this.noGen.generate(
      NO_PREFIX.PLAN,
      'srm_purchase_plan',
      'plan_no',
    );
    const plan = await this.planRepo.save(
      this.planRepo.create({
        planNo,
        planName: data.planName,
        planType: data.planType ?? 'ANNUAL',
        periodStart: data.periodStart,
        periodEnd: data.periodEnd,
        deptId: data.deptId ?? null,
        deptName: data.deptName ?? null,
        categoryId: data.categoryId ?? null,
        categoryName: data.categoryName ?? null,
        totalAmount: Number(data.totalAmount ?? 0),
        status: 'DRAFT',
        ownerId: data.ownerId ?? user.userId,
        ownerName: data.ownerName ?? user.nickname,
        remark: data.remark ?? null,
      }),
    );
    return this.planDetail(plan.id);
  }

  async updatePlan(id: number, data: any) {
    const plan = await this.planRepo.findOne({ where: { id } });
    if (!plan) throw new NotFoundException('采购计划不存在');
    if (plan.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的计划可以修改');
    }
    await this.planRepo.save({ ...plan, ...data });
    return this.planDetail(id);
  }

  async submitPlan(id: number, user: LoginUser) {
    const plan = await this.planRepo.findOne({ where: { id } });
    if (!plan) throw new NotFoundException('采购计划不存在');
    if (plan.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的计划可以提交审批');
    }
    await this.planRepo.update({ id, status: 'DRAFT' }, { status: 'APPROVING' });
    await this.notification.notifyAdmins({
      title: `采购计划待审批：${plan.planNo}`,
      content: `${user.nickname} 提交了采购计划「${plan.planName}」，金额 ¥${Number(plan.totalAmount).toFixed(2)}，请审批。`,
      type: 'APPROVE',
      bizType: 'PLAN',
      bizId: id,
      bizNo: plan.planNo,
    });
    return this.planDetail(id);
  }

  async approvePlan(id: number, user: LoginUser, approved: boolean, remark?: string) {
    const plan = await this.planRepo.findOne({ where: { id } });
    if (!plan) throw new NotFoundException('采购计划不存在');
    if (plan.status !== 'APPROVING') {
      throw new BusinessException('只有审批中的计划可以审批');
    }
    await this.planRepo.update(
      { id, status: 'APPROVING' },
      {
        status: approved ? 'APPROVED' : 'REJECTED',
        approveUserId: user.userId,
        approveTime: new Date(),
        approveRemark: remark ?? null,
      },
    );
    return this.planDetail(id);
  }

  async removePlan(id: number) {
    const plan = await this.planRepo.findOne({ where: { id } });
    if (!plan) throw new NotFoundException('采购计划不存在');
    if (plan.status !== 'DRAFT' && plan.status !== 'REJECTED') {
      throw new BusinessException('只有草稿或已驳回的计划可以删除');
    }
    await this.planRepo.softDelete(id);
  }

  // ---------------------------------------------------------------
  // 二、预算
  // ---------------------------------------------------------------

  async budgetPage(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    fiscalYear?: number;
    deptId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.budgetRepo.createQueryBuilder('b');
    if (query.keyword) {
      qb.andWhere('(b.budgetNo LIKE :kw OR b.deptName LIKE :kw OR b.categoryName LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.status) qb.andWhere('b.status = :status', { status: query.status });
    if (query.fiscalYear) {
      qb.andWhere('b.fiscalYear = :fiscalYear', { fiscalYear: query.fiscalYear });
    }
    if (query.deptId) qb.andWhere('b.deptId = :deptId', { deptId: query.deptId });
    const [list, total] = await qb
      .orderBy('b.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async budgetDetail(id: number) {
    const budget = await this.budgetRepo.findOne({ where: { id } });
    if (!budget) throw new NotFoundException('预算不存在');
    return budget;
  }

  async createBudget(data: any) {
    const budgetNo = await this.noGen.generate(
      NO_PREFIX.BUDGET,
      'srm_budget',
      'budget_no',
    );
    const amount = Number(data.amount ?? 0);
    return this.budgetRepo.save(
      this.budgetRepo.create({
        budgetNo,
        planId: data.planId ?? null,
        fiscalYear: Number(data.fiscalYear ?? new Date().getFullYear()),
        fiscalQuarter: data.fiscalQuarter ?? null,
        deptId: data.deptId ?? null,
        deptName: data.deptName ?? null,
        categoryId: data.categoryId ?? null,
        categoryName: data.categoryName ?? null,
        budgetType: data.budgetType ?? 'EXPENSE',
        amount,
        usedAmount: 0,
        frozenAmount: 0,
        availableAmount: amount,
        status: 'DRAFT',
        remark: data.remark ?? null,
      }),
    );
  }

  async approveBudget(id: number, user: LoginUser, approved: boolean) {
    const budget = await this.budgetRepo.findOne({ where: { id } });
    if (!budget) throw new NotFoundException('预算不存在');
    if (budget.status !== 'DRAFT') {
      throw new BusinessException('只有草稿状态的预算可以审批');
    }
    await this.budgetRepo.update(
      { id, status: 'DRAFT' },
      {
        status: approved ? 'APPROVED' : 'REJECTED',
        approveUserId: user.userId,
        approveTime: new Date(),
      },
    );
    return this.budgetDetail(id);
  }

  /**
   * 找到匹配某个申请的预算（按 年度 + 部门 + 品类 逐级放宽）。
   */
  async findBudget(params: {
    amount: number;
    deptId?: number;
    categoryId?: number;
    fiscalYear?: number;
  }) {
    const year = params.fiscalYear ?? new Date().getFullYear();
    const qb = this.budgetRepo
      .createQueryBuilder('b')
      .where('b.status = :status', { status: 'APPROVED' })
      .andWhere('b.fiscalYear = :year', { year });

    if (params.deptId) {
      qb.andWhere('(b.deptId = :deptId OR b.deptId IS NULL)', {
        deptId: params.deptId,
      });
    }
    if (params.categoryId) {
      qb.andWhere('(b.categoryId = :cid OR b.categoryId IS NULL)', {
        cid: params.categoryId,
      });
    }
    // 精确匹配优先：品类与部门都指定的排前面
    const budgets = await qb
      .orderBy(
        `(CASE WHEN b.deptId IS NOT NULL AND b.categoryId IS NOT NULL THEN 3
                WHEN b.deptId IS NOT NULL OR b.categoryId IS NOT NULL THEN 2
                ELSE 1 END)`,
        'DESC',
      )
      .getMany();

    for (const b of budgets) {
      if (Number(b.availableAmount ?? 0) >= params.amount) {
        return b;
      }
    }
    return null;
  }

  /**
   * 占用预算（申请提交时）。
   */
  async occupy(budgetId: number, amount: number) {
    return this.dataSource.transaction(async (manager) => {
      // 行锁，避免并发超占
      const rows = await manager.query(
        'SELECT id, amount, used_amount, frozen_amount FROM srm_budget WHERE id = ? FOR UPDATE',
        [budgetId],
      );
      if (!rows.length) throw new BusinessException('预算不存在');
      const row = rows[0];
      const total = Number(row.amount ?? 0);
      const used = Number(row.used_amount ?? 0);
      const frozen = Number(row.frozen_amount ?? 0);
      const available = total - used - frozen;
      if (amount > available) {
        throw new BusinessException(
          `预算不足：可用 ¥${available.toFixed(2)}，本次需要 ¥${amount.toFixed(2)}`,
        );
      }
      await manager.update(SrmBudget, budgetId, {
        usedAmount: used + amount,
        availableAmount: available - amount,
      });
      return { budgetId, occupied: amount, available: available - amount };
    });
  }

  /**
   * 释放预算（申请驳回/取消时）。
   */
  async release(budgetId: number, amount: number) {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(
        'SELECT id, amount, used_amount, frozen_amount FROM srm_budget WHERE id = ? FOR UPDATE',
        [budgetId],
      );
      if (!rows.length) return null;
      const row = rows[0];
      const total = Number(row.amount ?? 0);
      const used = Math.max(0, Number(row.used_amount ?? 0) - amount);
      const frozen = Number(row.frozen_amount ?? 0);
      await manager.update(SrmBudget, budgetId, {
        usedAmount: used,
        availableAmount: total - used - frozen,
      });
      return { budgetId, released: amount };
    });
  }

  /**
   * 计划已使用金额重算（申请状态变化时调用）。
   */
  async refreshPlanUsage(planId?: number) {
    if (!planId) return;
    const rows: any = await this.requestRepo.manager.query(
      `SELECT COALESCE(SUM(estimated_total), 0) AS used
         FROM srm_purchase_request
        WHERE plan_id = ? AND status IN ('APPROVED','CONVERTED') AND deleted IS NULL`,
      [planId],
    );
    const used = Math.round(Number(rows?.[0]?.used ?? 0) * 100) / 100;
    await this.planRepo.update(planId, { usedAmount: used });
  }

  /**
   * 预算执行概览。
   */
  async budgetOverview(query: { fiscalYear?: number }) {
    const year = query.fiscalYear ?? new Date().getFullYear();
    const rows = await this.budgetRepo
      .createQueryBuilder('b')
      .where('b.fiscalYear = :year', { year })
      .select('COUNT(*) AS cnt')
      .addSelect('COALESCE(SUM(b.amount), 0) AS totalAmount')
      .addSelect('COALESCE(SUM(b.used_amount), 0) AS usedAmount')
      .addSelect('COALESCE(SUM(b.available_amount), 0) AS availableAmount')
      .getRawOne();

    const totalAmount = Number(rows?.totalAmount ?? 0);
    const usedAmount = Number(rows?.usedAmount ?? 0);
    return {
      fiscalYear: year,
      budgetCount: Number(rows?.cnt ?? 0),
      totalAmount,
      usedAmount,
      availableAmount: Number(rows?.availableAmount ?? 0),
      usageRate:
        totalAmount > 0 ? Math.round((usedAmount / totalAmount) * 10000) / 100 : 0,
    };
  }
}

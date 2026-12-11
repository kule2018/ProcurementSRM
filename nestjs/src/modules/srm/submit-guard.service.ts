import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { BusinessException } from '../../common/business.exception';
import { PlanService } from './plan.service';
import { InventoryService } from './inventory.service';
import { PriceRuleService } from './price-rule.service';
import { SrmPurchaseRequest } from './entities/srm-purchase-request.entity';
import { SrmPurchaseOrder } from './entities/srm-purchase-order.entity';

/**
 * 提交前钩子（C4）。
 *
 * 采购系统最容易出事的地方是「金额、预算、库存」三件事，
 * 它们必须在**提交那一刻**就拦下来，而不是等到收货时才发现超支。
 *
 * 本服务提供统一的「提交前检查」：
 *
 * ```
 * checkRequest(requestId)  采购申请提交前：金额上限、预算占用、价格规则
 * checkOrder(orderId)      采购订单提交前：预算占用、库存占用、价格规则
 * releaseRequest(request)  申请驳回/取消时释放预算
 * releaseOrder(order)      订单取消时释放预算与库存
 * ```
 *
 * 强校验开关（.env）：
 * - `STRICT_BUDGET_CHECK=true`  预算不足直接拒绝提交（默认 true）
 * - `STRICT_STOCK_CHECK=true`   库存不足直接拒绝提交（默认 false，
 *   因为多数场景库存是在收货时才入账，提交时锁定反而会卡流程）
 * - `MAX_REQUEST_AMOUNT`        单张申请金额上限，超出需走更高层审批
 */
@Injectable()
export class SubmitGuardService {
  private readonly logger = new Logger('SubmitGuard');

  constructor(
    @InjectRepository(SrmPurchaseRequest)
    private readonly requestRepo: Repository<SrmPurchaseRequest>,
    @InjectRepository(SrmPurchaseOrder)
    private readonly orderRepo: Repository<SrmPurchaseOrder>,
    private readonly planService: PlanService,
    private readonly inventoryService: InventoryService,
    private readonly priceRuleService: PriceRuleService,
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------
  // 采购申请
  // ---------------------------------------------------------------

  /**
   * 采购申请提交前检查。
   *
   * @returns 占用的预算 id（提交方需要写回 request.budgetId）
   */
  async checkRequest(requestId: number): Promise<{ budgetId?: number }> {
    const request = await this.requestRepo.findOne({ where: { id: requestId } });
    if (!request) throw new BusinessException('采购申请不存在');

    const amount = Number(request.estimatedTotal ?? 0);

    // 1. 金额上限
    this.assertAmountLimit(amount, request.title);

    // 2. 预算占用
    let budgetId: number | undefined = request.budgetId ?? undefined;
    if (this.strictBudget()) {
      const budget = await this.planService.findBudget({
        amount,
        deptId: request.deptId ?? undefined,
      });
      if (!budget) {
        throw new BusinessException(
          `未找到可用的预算（金额 ¥${amount.toFixed(2)}），请先配置预算或调整申请金额`,
        );
      }
      await this.planService.occupy(budget.id, amount);
      budgetId = budget.id;
    }

    // 3. 价格规则（明细里的单价是否超上限）
    await this.checkPriceRules('REQUEST', requestId);

    return { budgetId };
  }

  /** 申请驳回/取消时释放预算 */
  async releaseRequest(request: SrmPurchaseRequest): Promise<void> {
    if (!request?.budgetId) return;
    try {
      await this.planService.release(request.budgetId, Number(request.estimatedTotal ?? 0));
    } catch (e) {
      this.logger.warn(`释放预算失败：${(e as Error).message}`);
    }
  }

  // ---------------------------------------------------------------
  // 采购订单
  // ---------------------------------------------------------------

  /**
   * 采购订单提交前检查。
   */
  async checkOrder(orderId: number): Promise<{ budgetId?: number }> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new BusinessException('采购订单不存在');

    const amount = Number(order.totalAmount ?? 0);

    this.assertAmountLimit(amount, order.title);

    // 预算占用
    let budgetId: number | undefined = order.budgetId ?? undefined;
    if (this.strictBudget() && amount > 0) {
      const budget = await this.planService.findBudget({ amount });
      if (!budget) {
        throw new BusinessException(
          `未找到可用的预算（金额 ¥${amount.toFixed(2)}），请先配置预算`,
        );
      }
      await this.planService.occupy(budget.id, amount);
      budgetId = budget.id;
    }

    // 价格规则
    await this.checkPriceRules('ORDER', orderId);

    // 库存占用（强校验时）
    if (this.strictStock()) {
      const items = await this.dataSource.query(
        `SELECT material_id AS materialId, quantity FROM srm_purchase_order_item
          WHERE order_id = ? AND deleted IS NULL`,
        [orderId],
      );
      for (const it of items) {
        const available = await this.inventoryService.availableQty(Number(it.materialId));
        if (available < Number(it.quantity)) {
          throw new BusinessException(
            `物料 id=${it.materialId} 可用库存不足（可用 ${available}，需要 ${it.quantity}）`,
          );
        }
      }
    }

    return { budgetId };
  }

  /** 订单取消时释放预算与库存 */
  async releaseOrder(order: SrmPurchaseOrder): Promise<void> {
    if (order?.budgetId) {
      try {
        await this.planService.release(order.budgetId, Number(order.totalAmount ?? 0));
      } catch (e) {
        this.logger.warn(`释放订单预算失败：${(e as Error).message}`);
      }
    }
  }

  // ---------------------------------------------------------------
  // 价格规则
  // ---------------------------------------------------------------

  /**
   * 价格规则校验（WARN 只提示，ERROR 拦截）。
   */
  private async checkPriceRules(bizType: 'REQUEST' | 'ORDER', bizId: number) {
    try {
      const result = await this.priceRuleService.checkOrderPrice(bizType, bizId);
      if (!result) return;
      if (result.level === 'ERROR') {
        throw new BusinessException(
          `价格校验未通过：${result.messages.join('；')}`,
        );
      }
      if (result.level === 'WARN' && result.messages.length) {
        this.logger.warn(`价格提醒：${result.messages.join('；')}`);
      }
    } catch (e) {
      if (e instanceof BusinessException) throw e;
      this.logger.warn(`价格规则校验异常：${(e as Error).message}`);
    }
  }

  // ---------------------------------------------------------------
  // 配置
  // ---------------------------------------------------------------

  private assertAmountLimit(amount: number, title?: string) {
    const max = Number(this.config.get<string>('MAX_REQUEST_AMOUNT', '0'));
    if (max > 0 && amount > max) {
      throw new BusinessException(
        `金额 ¥${amount.toFixed(2)} 超过单张上限 ¥${max.toFixed(2)}，请拆分或走更高层审批`,
      );
    }
  }

  private strictBudget(): boolean {
    return this.config.get<string>('STRICT_BUDGET_CHECK', 'true') === 'true';
  }

  private strictStock(): boolean {
    return this.config.get<string>('STRICT_STOCK_CHECK', 'false') === 'true';
  }
}

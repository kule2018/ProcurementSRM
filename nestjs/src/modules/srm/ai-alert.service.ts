import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { DataSource, Repository } from 'typeorm';
import { SrmAiAlert } from './entities/srm-ai-alert.entity';
import { NotificationService } from '../system/notification.service';

/**
 * AI 主动预警（E2）。
 *
 * 与「被动查询」不同，主动预警是系统定时扫描业务数据，
 * 发现异常/风险时**主动推给责任人**，而不是等用户来问。
 *
 * 当前实现的规则型预警（不依赖 LLM，零成本、稳定可预期）：
 *
 * | 编码 | 名称 | 级别 | 触发条件 |
 * |------|------|------|----------|
 * | SUPPLIER_EXPIRED | 供应商资质即将到期 | WARN | 30 天内到期 |
 * | SUPPLIER_INACTIVE | 供应商长期无订单 | INFO | 90 天无订单 |
 * | CONTRACT_EXPIRED | 合同即将到期 | WARN | 30 天内到期且未续签 |
 * | ORDER_OVERDUE | 订单超期未收 | WARN | 待发货超 30 天 |
 * | INVOICE_UNMATCHED | 发票长期未匹配 | WARN | 发票超 15 天未匹配三单 |
 * | PRICE_ABNORMAL | 采购价格异常上涨 | CRITICAL | 同物料本期均价 vs 上期涨幅 > 20% |
 * | BUDGET_OVER | 预算超支 | CRITICAL | 预算使用率 > 100% |
 * | QUALITY_RECURRING | 同一供应商反复出现质量问题 | WARN | 半年内 >= 3 次质量异常 |
 * | DEADLOCK_TASK | 审批长期未处理 | INFO | 审批任务超 72 小时 |
 *
 * 预警落库（srm_ai_alert），前端「预警中心」查看与处理。
 */
@Injectable()
export class AiAlertService {
  private readonly logger = new Logger('AiAlert');

  constructor(
    @InjectRepository(SrmAiAlert)
    private readonly alertRepo: Repository<SrmAiAlert>,
    private readonly dataSource: DataSource,
    private readonly notification: NotificationService,
  ) {}

  /**
   * 扫描全部规则并生成预警。
   * 定时任务每 6 小时跑一次。
   */
  @Cron('0 0 */6 * * *', { name: 'ai-alert-scan' })
  async scanAll(): Promise<{ created: number }> {
    const rules: Array<() => Promise<number>> = [
      () => this.scanSupplierExpiry(),
      () => this.scanSupplierInactive(),
      () => this.scanContractExpiry(),
      () => this.scanOrderOverdue(),
      () => this.scanInvoiceUnmatched(),
      () => this.scanPriceAbnormal(),
      () => this.scanBudgetOver(),
      () => this.scanQualityRecurring(),
      () => this.scanDeadlockTask(),
    ];

    let created = 0;
    for (const rule of rules) {
      try {
        created += await rule();
      } catch (e) {
        this.logger.warn(`预警规则执行失败：${(e as Error).message}`);
      }
    }
    this.logger.log(`预警扫描完成，新增 ${created} 条`);
    return { created };
  }

  // ---------------------------------------------------------------
  // 规则实现
  // ---------------------------------------------------------------

  /** 供应商资质即将到期 */
  private async scanSupplierExpiry(): Promise<number> {
    const rows: any[] = await this.query(
      `SELECT q.id AS id, q.supplier_id AS supplierId, q.expire_date AS expireDate,
              s.name AS supplierName, s.buyer_id AS ownerId, q.qualification_type AS qualType
         FROM srm_supplier_qualification q
         JOIN srm_supplier s ON s.id = q.supplier_id AND s.deleted IS NULL
        WHERE q.deleted IS NULL AND q.expire_date IS NOT NULL
          AND q.expire_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 30 DAY)
          AND s.status = 'QUALIFIED'`,
    );
    let n = 0;
    for (const r of rows) {
      n += await this.raise({
        alertCode: 'SUPPLIER_EXPIRED',
        alertName: '供应商资质即将到期',
        level: 'WARN',
        bizType: 'SUPPLIER',
        bizId: Number(r.supplierId),
        ownerId: r.ownerId ? Number(r.ownerId) : null,
        title: `供应商「${r.supplierName}」资质即将到期`,
        content: `资质类型 ${r.qualType ?? '资质'}，到期日 ${r.expireDate}。到期后该供应商将无法参与投标与下单。`,
        suggestion: '请采购员联系供应商提交续期材料，并在系统中更新到期日。',
        dedupKey: `SUPPLIER_EXPIRED:${r.id}:${r.expireDate}`,
      });
    }
    return n;
  }

  /** 供应商长期无订单 */
  private async scanSupplierInactive(): Promise<number> {
    const rows: any[] = await this.query(
      `SELECT s.id AS id, s.name AS supplierName, s.buyer_id AS ownerId,
              MAX(o.create_time) AS lastOrderTime
         FROM srm_supplier s
         LEFT JOIN srm_purchase_order o ON o.supplier_id = s.id AND o.deleted IS NULL
        WHERE s.deleted IS NULL AND s.status = 'QUALIFIED'
        GROUP BY s.id, s.name, s.buyer_id
       HAVING lastOrderTime IS NULL
           OR lastOrderTime < DATE_SUB(CURDATE(), INTERVAL 90 DAY)
        LIMIT 50`,
    );
    let n = 0;
    for (const r of rows) {
      n += await this.raise({
        alertCode: 'SUPPLIER_INACTIVE',
        alertName: '供应商长期无订单',
        level: 'INFO',
        bizType: 'SUPPLIER',
        bizId: Number(r.id),
        ownerId: r.ownerId ? Number(r.ownerId) : null,
        title: `供应商「${r.supplierName}」已 ${r.lastOrderTime ? '超过 90 天' : '从未'}产生订单`,
        content: `最后下单时间：${r.lastOrderTime ?? '无'}。长期不活跃的供应商可能已流失或存在备选风险。`,
        suggestion: '确认是否需要重新引入竞争，或补充备选供应商。',
        dedupKey: `SUPPLIER_INACTIVE:${r.id}:${String(r.lastOrderTime ?? 'none').slice(0, 10)}`,
      });
    }
    return n;
  }

  /** 合同即将到期 */
  private async scanContractExpiry(): Promise<number> {
    const rows: any[] = await this.query(
      `SELECT id, contract_no AS contractNo, name, end_date AS endDate, owner_id AS ownerId,
              total_amount AS amount
         FROM srm_contract
        WHERE deleted IS NULL AND status = 'EFFECTIVE'
          AND end_date IS NOT NULL
          AND end_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 30 DAY)`,
    );
    let n = 0;
    for (const r of rows) {
      n += await this.raise({
        alertCode: 'CONTRACT_EXPIRED',
        alertName: '合同即将到期',
        level: 'WARN',
        bizType: 'CONTRACT',
        bizId: Number(r.id),
        ownerId: r.ownerId ? Number(r.ownerId) : null,
        title: `合同「${r.name}」将于 ${r.endDate} 到期`,
        content: `合同号 ${r.contractNo}，金额 ${r.amount ?? 0}，距到期不足 30 天。`,
        suggestion: '确认是否续签或提前启动新合同，避免采购中断。',
        dedupKey: `CONTRACT_EXPIRED:${r.id}:${r.endDate}`,
      });
    }
    return n;
  }

  /** 订单超期未收 */
  private async scanOrderOverdue(): Promise<number> {
    const rows: any[] = await this.query(
      `SELECT id, order_no AS orderNo, title, supplier_name AS supplierName,
              buyer_id AS ownerId, create_time AS createTime
         FROM srm_purchase_order
        WHERE deleted IS NULL AND status IN ('TO_SHIP','PARTIAL')
          AND create_time < DATE_SUB(CURDATE(), INTERVAL 30 DAY)
        LIMIT 100`,
    );
    let n = 0;
    for (const r of rows) {
      const days = Math.floor(
        (Date.now() - new Date(r.createTime).getTime()) / (24 * 3600 * 1000),
      );
      n += await this.raise({
        alertCode: 'ORDER_OVERDUE',
        alertName: '订单超期未收货',
        level: 'WARN',
        bizType: 'ORDER',
        bizId: Number(r.id),
        ownerId: r.ownerId ? Number(r.ownerId) : null,
        title: `订单「${r.title}」已 ${days} 天未完成`,
        content: `订单号 ${r.orderNo}，供应商 ${r.supplierName}，当前状态仍未完成收货。`,
        suggestion: '联系供应商确认交付计划，必要时发起变更或退货流程。',
        dedupKey: `ORDER_OVERDUE:${r.id}`,
      });
    }
    return n;
  }

  /** 发票长期未匹配 */
  private async scanInvoiceUnmatched(): Promise<number> {
    const rows: any[] = await this.query(
      `SELECT id, invoice_no AS invoiceNo, invoice_number AS invoiceNumber,
              supplier_name AS supplierName, amount, create_time AS createTime
         FROM srm_invoice
        WHERE deleted IS NULL AND status IN ('SUBMITTED','VERIFIED')
          AND create_time < DATE_SUB(CURDATE(), INTERVAL 15 DAY)
        LIMIT 100`,
    );
    let n = 0;
    for (const r of rows) {
      n += await this.raise({
        alertCode: 'INVOICE_UNMATCHED',
        alertName: '发票长期未完成三单匹配',
        level: 'WARN',
        bizType: 'INVOICE',
        bizId: Number(r.id),
        ownerId: null,
        title: `发票 ${r.invoiceNumber} 已超过 15 天未完成匹配`,
        content: `金额 ${r.amount ?? 0}，供应商 ${r.supplierName}。`,
        suggestion: '核对订单、收货单与发票三单信息，必要时联系供应商补单。',
        dedupKey: `INVOICE_UNMATCHED:${r.id}`,
      });
    }
    return n;
  }

  /** 采购价格异常上涨 */
  private async scanPriceAbnormal(): Promise<number> {
    const rows: any[] = await this.query(
      `SELECT i.material_id AS materialId, i.material_code AS materialCode,
              i.material_name AS materialName,
              AVG(CASE WHEN o.create_time >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
                       THEN oi.price END) AS currentAvg,
              AVG(CASE WHEN o.create_time < DATE_SUB(CURDATE(), INTERVAL 30 DAY)
                        AND o.create_time >= DATE_SUB(CURDATE(), INTERVAL 90 DAY)
                       THEN oi.price END) AS previousAvg
         FROM srm_purchase_order_item oi
         JOIN srm_purchase_order o ON o.id = oi.order_id AND o.deleted IS NULL
         JOIN srm_inquiry_item i ON i.id = oi.inquiry_item_id AND i.deleted IS NULL
        WHERE oi.deleted IS NULL
          AND o.status NOT IN ('DRAFT','CANCELLED','CLOSED')
        GROUP BY i.material_id, i.material_code, i.material_name
       HAVING currentAvg IS NOT NULL AND previousAvg IS NOT NULL
          AND previousAvg > 0
          AND (currentAvg - previousAvg) / previousAvg > 0.2
        LIMIT 50`,
    );
    let n = 0;
    for (const r of rows) {
      const rise = ((r.currentAvg - r.previousAvg) / r.previousAvg) * 100;
      n += await this.raise({
        alertCode: 'PRICE_ABNORMAL',
        alertName: '采购价格异常上涨',
        level: 'CRITICAL',
        bizType: 'MATERIAL',
        bizId: Number(r.materialId),
        ownerId: null,
        title: `物料「${r.materialName}」近 30 天均价上涨 ${rise.toFixed(1)}%`,
        content: `本期均价 ${Number(r.currentAvg).toFixed(4)}，上期均价 ${Number(r.previousAvg).toFixed(4)}，涨幅超过 20%。`,
        suggestion: '核实是否存在原材料涨价、汇率变动或供应商更换，必要时重新询价。',
        dedupKey: `PRICE_ABNORMAL:${r.materialId}:${new Date().toISOString().slice(0, 10)}`,
      });
    }
    return n;
  }

  /** 预算超支 */
  private async scanBudgetOver(): Promise<number> {
    const rows: any[] = await this.query(
      `SELECT id, budget_no AS budgetNo, dept_name AS deptName,
              budget_amount AS budgetAmount, used_amount AS usedAmount
         FROM srm_budget
        WHERE deleted IS NULL AND status = 1 AND budget_amount > 0
          AND used_amount > budget_amount`,
    );
    let n = 0;
    for (const r of rows) {
      const rate = (r.usedAmount / r.budgetAmount) * 100;
      n += await this.raise({
        alertCode: 'BUDGET_OVER',
        alertName: '预算已超支',
        level: 'CRITICAL',
        bizType: 'BUDGET',
        bizId: Number(r.id),
        ownerId: null,
        title: `预算「${r.budgetNo}」已超支 ${rate.toFixed(1)}%`,
        content: `预算金额 ${r.budgetAmount}，已使用 ${r.usedAmount}，部门 ${r.deptName ?? '-'}。`,
        suggestion: '暂停该预算下的新增申请，或提交预算追加审批。',
        dedupKey: `BUDGET_OVER:${r.id}`,
      });
    }
    return n;
  }

  /** 同一供应商反复出现质量问题 */
  private async scanQualityRecurring(): Promise<number> {
    const rows: any[] = await this.query(
      `SELECT supplier_id AS supplierId, supplier_name AS supplierName,
              COUNT(*) AS issueCount, MAX(create_time) AS lastTime
         FROM srm_quality_issue
        WHERE deleted IS NULL
          AND create_time >= DATE_SUB(CURDATE(), INTERVAL 180 DAY)
        GROUP BY supplier_id, supplier_name
       HAVING issueCount >= 3
        LIMIT 50`,
    );
    let n = 0;
    for (const r of rows) {
      n += await this.raise({
        alertCode: 'QUALITY_RECURRING',
        alertName: '供应商反复出现质量问题',
        level: 'WARN',
        bizType: 'SUPPLIER',
        bizId: Number(r.supplierId),
        ownerId: null,
        title: `供应商「${r.supplierName}」半年内出现 ${r.issueCount} 次质量异常`,
        content: `最近一次：${r.lastTime}。`,
        suggestion: '考虑启动供应商约谈、扣款或暂停供货流程。',
        dedupKey: `QUALITY_RECURRING:${r.supplierId}:${new Date().toISOString().slice(0, 10)}`,
      });
    }
    return n;
  }

  /** 审批长期未处理 */
  private async scanDeadlockTask(): Promise<number> {
    const rows: any[] = await this.query(
      `SELECT t.id, t.node_name AS nodeName, t.approver_id AS ownerId,
              i.biz_no AS bizNo, i.biz_type AS bizType, i.biz_id AS bizId,
              t.create_time AS createTime
         FROM srm_flow_task t
         JOIN srm_flow_instance i ON i.id = t.instance_id AND i.deleted IS NULL
        WHERE t.deleted IS NULL AND t.status = 'PENDING'
          AND t.create_time < DATE_SUB(CURDATE(), INTERVAL 3 DAY)
        LIMIT 100`,
    );
    let n = 0;
    for (const r of rows) {
      const days = Math.floor(
        (Date.now() - new Date(r.createTime).getTime()) / (24 * 3600 * 1000),
      );
      n += await this.raise({
        alertCode: 'DEADLOCK_TASK',
        alertName: '审批长期未处理',
        level: 'INFO',
        bizType: r.bizType,
        bizId: Number(r.bizId),
        ownerId: r.ownerId ? Number(r.ownerId) : null,
        title: `审批「${r.bizNo}」在「${r.nodeName}」环节已停留 ${days} 天`,
        content: `该审批任务长时间无人处理，可能存在流程卡点。`,
        suggestion: '确认审批人是否离职/休假，必要时转办或调整流程配置。',
        dedupKey: `DEADLOCK_TASK:${r.id}`,
      });
    }
    return n;
  }

  // ---------------------------------------------------------------
  // 通用
  // ---------------------------------------------------------------

  /**
   * 生成一条预警（带去重）。
   *
   * 去重键存在时，24 小时内不重复生成同一条预警。
   */
  private async raise(params: {
    alertCode: string;
    alertName: string;
    level: string;
    bizType?: string;
    bizId?: number;
    ownerId?: number | null;
    title: string;
    content: string;
    suggestion: string;
    dedupKey: string;
  }): Promise<number> {
    try {
      // 去重：24 小时内同 dedupKey 不再生成
      const recent = await this.alertRepo
        .createQueryBuilder('a')
        .where('a.alertCode = :code', { code: params.alertCode })
        .andWhere('a.content LIKE :key', { key: `%${params.dedupKey}%` })
        .andWhere('a.create_time > :since', {
          since: new Date(Date.now() - 24 * 3600 * 1000),
        })
        .getCount();
      if (recent > 0) return 0;

      const row = await this.alertRepo.save(
        this.alertRepo.create({
          alertCode: params.alertCode,
          alertName: params.alertName,
          level: params.level,
          bizType: params.bizType ?? null,
          bizId: params.bizId ?? null,
          ownerId: params.ownerId ?? null,
          title: params.title,
          content: `${params.content}\n[dedup:${params.dedupKey}]`,
          suggestion: params.suggestion,
          status: 'OPEN',
        }),
      );

      // 通知责任人
      if (params.ownerId) {
        await this.notification.send({
          userId: params.ownerId,
          title: `采购预警：${params.title}`,
          content: `${params.content}\n建议：${params.suggestion}`,
          type: 'ALERT',
          bizType: params.bizType ?? null,
          bizId: params.bizId ?? null,
        });
      }
      return 1;
    } catch (e) {
      this.logger.warn(`生成预警失败：${(e as Error).message}`);
      return 0;
    }
  }

  /** 预警分页列表 */
  async page(query: {
    page?: number;
    pageSize?: number;
    status?: string;
    level?: string;
    alertCode?: string;
    ownerId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.alertRepo.createQueryBuilder('a');
    if (query.status) qb.andWhere('a.status = :status', { status: query.status });
    if (query.level) qb.andWhere('a.level = :level', { level: query.level });
    if (query.alertCode) {
      qb.andWhere('a.alertCode = :code', { code: query.alertCode });
    }
    if (query.ownerId) {
      qb.andWhere('a.ownerId = :ownerId', { ownerId: query.ownerId });
    }
    const [list, total] = await qb
      .orderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 我的预警 */
  async myAlerts(userId: number, limit = 20) {
    return this.alertRepo.find({
      where: { ownerId: userId, status: 'OPEN' },
      order: { id: 'DESC' },
      take: limit,
    });
  }

  /** 处理预警 */
  async handle(id: number, userId: number, remark?: string, ignore = false) {
    const row = await this.alertRepo.findOne({ where: { id } });
    if (!row) throw new Error('预警不存在');
    await this.alertRepo.update(id, {
      status: ignore ? 'IGNORED' : 'HANDLED',
      handleUserId: userId,
      handleTime: new Date(),
      handleRemark: remark ?? null,
    });
    return this.alertRepo.findOne({ where: { id } });
  }

  /** 预警统计 */
  async stats() {
    const rows: any[] = await this.query(
      `SELECT level, status, COUNT(*) AS cnt
         FROM srm_ai_alert
        WHERE deleted IS NULL
        GROUP BY level, status`,
    );
    return rows;
  }

  private async query(sql: string): Promise<any[]> {
    try {
      const rows = await this.dataSource.query(sql);
      return Array.isArray(rows) ? rows : [];
    } catch (e) {
      this.logger.warn(`预警查询失败：${(e as Error).message}`);
      return [];
    }
  }
}

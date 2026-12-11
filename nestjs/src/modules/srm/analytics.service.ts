import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * 高级分析：支出、品类、供应商记分卡、预算执行。
 *
 * 全部用 SQL 聚合（MySQL 8 的 CTE / 窗口函数），所有表都带 deleted IS NULL，
 * 不在内存里对截断的分页数据做统计。
 */
@Injectable()
export class AnalyticsService {
  constructor(private readonly dataSource: DataSource) {}

  /** 近 N 个月的订单金额 / 实收金额趋势（补零月份）。 */
  async spendByMonth(months = 12) {
    const n = Math.min(Math.max(Number(months) || 12, 1), 36);
    const startDate = this.monthStart(n);
    const rows: any[] = await this.dataSource.query(
      `WITH RECURSIVE month_seq AS (
         SELECT SUBSTRING(:startDate, 1, 7) AS month
         UNION ALL
         SELECT DATE_FORMAT(
                  DATE_ADD(STR_TO_DATE(CONCAT(month, '-01'), '%Y-%m-%d'), INTERVAL 1 MONTH),
                  '%Y-%m'
                )
           FROM month_seq
          WHERE month < DATE_FORMAT(CURDATE(), '%Y-%m')
       )
       SELECT m.month AS month,
              IFNULL(o.orderAmount, 0) AS orderAmount,
              IFNULL(o.orderCount, 0) AS orderCount,
              IFNULL(r.receiptAmount, 0) AS receiptAmount
         FROM month_seq m
         LEFT JOIN (
           SELECT DATE_FORMAT(create_time, '%Y-%m') AS month,
                  IFNULL(SUM(total_amount), 0) AS orderAmount,
                  COUNT(*) AS orderCount
             FROM srm_purchase_order
            WHERE deleted IS NULL AND status NOT IN ('DRAFT', 'CANCELLED')
            GROUP BY month
         ) o ON o.month = m.month
         LEFT JOIN (
           SELECT DATE_FORMAT(create_time, '%Y-%m') AS month,
                  IFNULL(SUM(total_amount), 0) AS receiptAmount
             FROM srm_receipt
            WHERE deleted IS NULL
            GROUP BY month
         ) r ON r.month = m.month
        ORDER BY m.month`,
      { startDate } as any,
    );

    return (rows || []).map((row) => ({
      month: row.month,
      orderAmount: Number(row.orderAmount || 0),
      receiptAmount: Number(row.receiptAmount || 0),
      orderCount: Number(row.orderCount || 0),
    }));
  }

  /** 按物料品类统计实际收货支出。 */
  async spendByCategory(months = 12, limit = 10) {
    const n = Math.min(Math.max(Number(months) || 12, 1), 36);
    const startDate = this.monthStart(n);
    const rows: any[] = await this.dataSource.query(
      `WITH spend AS (
         SELECT IFNULL(c.name, '未分类') AS categoryName,
                IFNULL(ri.line_amount, 0) AS amount,
                ri.id AS itemId
           FROM srm_receipt_item ri
           JOIN srm_receipt r ON r.id = ri.receipt_id AND r.deleted IS NULL
           LEFT JOIN srm_material m ON m.id = ri.material_id AND m.deleted IS NULL
           LEFT JOIN srm_material_category c
             ON c.id = m.category_id AND c.deleted IS NULL
          WHERE ri.deleted IS NULL AND r.create_time >= :startDate
       )
       SELECT categoryName AS categoryName,
              IFNULL(SUM(amount), 0) AS amount,
              COUNT(*) AS itemCount
         FROM spend
        GROUP BY categoryName
        ORDER BY amount DESC
        LIMIT :limit`,
      { startDate, limit: Math.min(Math.max(Number(limit) || 10, 1), 50) } as any,
    );

    return (rows || []).map((row) => ({
      categoryName: row.categoryName,
      amount: Number(row.amount || 0),
      itemCount: Number(row.itemCount || 0),
    }));
  }

  /** 供应商记分卡：支出规模 + 绩效得分 + 质量风险，MySQL 8 窗口函数排名。 */
  async supplierScorecard(limit = 10) {
    const rows: any[] = await this.dataSource.query(
      `WITH base AS (
         SELECT s.id AS supplierId, s.code AS supplierCode, s.name AS supplierName,
                s.level, s.status,
                IFNULL(o.orderAmount, 0) AS orderAmount,
                IFNULL(o.orderCount, 0) AS orderCount,
                IFNULL(r.receiptAmount, 0) AS receiptAmount,
                IFNULL(e.avgScore, 0) AS avgScore,
                e.grade,
                IFNULL(q.issueCount, 0) AS issueCount
           FROM srm_supplier s
           LEFT JOIN (
             SELECT supplier_id, IFNULL(SUM(total_amount), 0) AS orderAmount, COUNT(*) AS orderCount
               FROM srm_purchase_order
              WHERE deleted IS NULL AND status NOT IN ('DRAFT', 'CANCELLED')
              GROUP BY supplier_id
           ) o ON o.supplier_id = s.id
           LEFT JOIN (
             SELECT supplier_id, IFNULL(SUM(total_amount), 0) AS receiptAmount
               FROM srm_receipt WHERE deleted IS NULL GROUP BY supplier_id
           ) r ON r.supplier_id = s.id
           LEFT JOIN (
             SELECT supplier_id, AVG(total_score) AS avgScore, MAX(grade) AS grade
               FROM srm_supplier_evaluation WHERE deleted IS NULL GROUP BY supplier_id
           ) e ON e.supplier_id = s.id
           LEFT JOIN (
             SELECT supplier_id, COUNT(*) AS issueCount
               FROM srm_quality_issue
              WHERE deleted IS NULL AND status NOT IN ('CLOSED')
              GROUP BY supplier_id
           ) q ON q.supplier_id = s.id
          WHERE s.deleted IS NULL
       ), scored AS (
         SELECT b.*,
                ROUND(
                  LEAST(100,
                    b.avgScore * 0.5
                    + CASE b.level
                        WHEN 'STRATEGIC' THEN 15 WHEN 'CORE' THEN 12
                        WHEN 'GENERAL' THEN 8 ELSE 5 END
                    + CASE b.status WHEN 'QUALIFIED' THEN 10 ELSE 0 END
                    - LEAST(20, b.issueCount * 2)
                  ), 2
                ) AS score
           FROM base b
       )
       SELECT supplierId, supplierCode, supplierName, level, status,
              orderAmount, orderCount, receiptAmount, avgScore, grade, issueCount, score,
              RANK() OVER (ORDER BY score DESC) AS ranking
         FROM scored
        ORDER BY score DESC, supplierId ASC
        LIMIT :limit`,
      { limit: Math.min(Math.max(Number(limit) || 10, 1), 50) } as any,
    );

    return (rows || []).map((row) => ({
      supplierId: Number(row.supplierId),
      supplierCode: row.supplierCode,
      supplierName: row.supplierName,
      level: row.level,
      status: row.status,
      orderAmount: Number(row.orderAmount || 0),
      orderCount: Number(row.orderCount || 0),
      receiptAmount: Number(row.receiptAmount || 0),
      avgScore: Number(row.avgScore || 0),
      grade: row.grade || '-',
      issueCount: Number(row.issueCount || 0),
      score: Number(row.score || 0),
      ranking: Number(row.ranking || 0),
    }));
  }

  /** 预算执行：已用 / 冻结 / 待占用 / 执行率。 */
  async budgetExecution(year?: number) {
    const fiscalYear = Number(year) || new Date().getFullYear();
    const rows: any[] = await this.dataSource.query(
      `WITH budget AS (
         SELECT b.id AS budgetId, b.budget_no AS budgetNo, b.dept_name AS deptName,
                b.category_name AS categoryName, b.budget_type AS budgetType,
                b.amount, b.used_amount AS usedAmount, b.frozen_amount AS frozenAmount,
                b.available_amount AS availableAmount,
                IFNULL(p.pendingAmount, 0) AS pendingAmount
           FROM srm_budget b
           LEFT JOIN (
             SELECT budget_id, IFNULL(SUM(estimated_total), 0) AS pendingAmount
               FROM srm_purchase_request
              WHERE deleted IS NULL AND budget_id IS NOT NULL
                AND status IN ('APPROVING', 'APPROVED')
              GROUP BY budget_id
           ) p ON p.budget_id = b.id
          WHERE b.deleted IS NULL AND b.status <> 'DRAFT' AND b.fiscal_year = :fiscalYear
       )
       SELECT budgetId, budgetNo, deptName, categoryName, budgetType,
              amount, usedAmount, frozenAmount, availableAmount, pendingAmount,
              CASE WHEN amount > 0
                   THEN ROUND(100 * (usedAmount + frozenAmount + pendingAmount) / amount, 2)
                   ELSE 0 END AS executionRate
         FROM budget
        ORDER BY executionRate DESC, budgetId ASC`,
      { fiscalYear } as any,
    );

    const list = (rows || []).map((row) => ({
      budgetId: Number(row.budgetId),
      budgetNo: row.budgetNo,
      deptName: row.deptName || '-',
      categoryName: row.categoryName || '-',
      budgetType: row.budgetType,
      amount: Number(row.amount || 0),
      usedAmount: Number(row.usedAmount || 0),
      frozenAmount: Number(row.frozenAmount || 0),
      availableAmount: Number(row.availableAmount || 0),
      pendingAmount: Number(row.pendingAmount || 0),
      executionRate: Number(row.executionRate || 0),
    }));
    const sum = (key: keyof (typeof list)[number]) =>
      list.reduce((acc, row) => acc + Number(row[key] || 0), 0);

    return {
      year: fiscalYear,
      list,
      totals: {
        budgetCount: list.length,
        amount: sum('amount'),
        usedAmount: sum('usedAmount'),
        frozenAmount: sum('frozenAmount'),
        pendingAmount: sum('pendingAmount'),
        availableAmount: sum('availableAmount'),
        executionRate: sum('amount')
          ? Number(((sum('usedAmount') + sum('frozenAmount') + sum('pendingAmount')) / sum('amount') * 100).toFixed(2))
          : 0,
        overBudgetCount: list.filter((row) => row.executionRate > 100).length,
      },
    };
  }

  /** 起始月份，格式 YYYY-MM-01。 */
  private monthStart(months: number) {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-01`;
  }
}

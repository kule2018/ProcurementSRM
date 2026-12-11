import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmDashboardPreference } from './entities/srm-dashboard-preference.entity';

/**
 * 个性化看板服务（D8）。
 *
 * 看板组件的**布局与筛选条件**按用户保存：
 * - 组件可以拖拽排序、隐藏、调整宽度；
 * - 时间范围、品类、供应商等筛选条件跟着用户走；
 * - 默认给一份系统布局，用户第一次打开时自动落库，之后就是自己的。
 */
@Injectable()
export class DashboardPreferenceService {
  /** 默认看板布局 */
  private readonly defaultLayout = [
    { key: 'summary', title: '核心指标', width: 12, visible: true, order: 1 },
    { key: 'statusDistribution', title: '单据状态分布', width: 6, visible: true, order: 2 },
    { key: 'supplierRanking', title: '供应商中标排名', width: 6, visible: true, order: 3 },
    { key: 'orderTrend', title: '订单金额趋势', width: 8, visible: true, order: 4 },
    { key: 'topMaterials', title: '物料采购 Top', width: 4, visible: true, order: 5 },
    { key: 'saving', title: '成本节约', width: 12, visible: true, order: 6 },
  ];

  constructor(
    @InjectRepository(SrmDashboardPreference)
    private readonly repo: Repository<SrmDashboardPreference>,
  ) {}

  /** 取我的看板配置（没有则初始化默认） */
  async get(userId: number, dashboardCode = 'DEFAULT') {
    let row = await this.repo.findOne({ where: { userId, dashboardCode } });
    if (!row) {
      row = await this.repo.save(
        this.repo.create({
          userId,
          dashboardCode,
          layout: JSON.stringify(this.defaultLayout),
          filters: JSON.stringify({}),
        }),
      );
    }
    return {
      dashboardCode,
      layout: this.safeParse(row.layout) ?? this.defaultLayout,
      filters: this.safeParse(row.filters) ?? {},
      updateTime: row.updateTime,
    };
  }

  /** 保存我的看板配置 */
  async save(userId: number, data: { dashboardCode?: string; layout?: any[]; filters?: any }) {
    const dashboardCode = data.dashboardCode ?? 'DEFAULT';
    const existing = await this.repo.findOne({ where: { userId, dashboardCode } });

    const payload = {
      layout: data.layout ? JSON.stringify(data.layout) : existing?.layout ?? null,
      filters: data.filters ? JSON.stringify(data.filters) : existing?.filters ?? null,
    };

    if (existing) {
      await this.repo.update(existing.id, payload);
    } else {
      await this.repo.save(
        this.repo.create({
          userId,
          dashboardCode,
          layout: payload.layout,
          filters: payload.filters,
        }),
      );
    }
    return this.get(userId, dashboardCode);
  }

  /** 恢复默认布局 */
  async reset(userId: number, dashboardCode = 'DEFAULT') {
    await this.repo.update({ userId, dashboardCode }, {
      layout: JSON.stringify(this.defaultLayout),
      filters: JSON.stringify({}),
    });
    return this.get(userId, dashboardCode);
  }

  /** 可选看板模板列表 */
  async dashboards() {
    return [
      {
        code: 'DEFAULT',
        name: '默认采购看板',
        description: '核心指标 + 状态分布 + 排名 + 趋势',
        layout: this.defaultLayout,
      },
      {
        code: 'EXEC',
        name: '管理层看板',
        description: '金额趋势 + 节约 + 供应商集中度',
        layout: [
          { key: 'summary', title: '核心指标', width: 12, visible: true, order: 1 },
          { key: 'saving', title: '成本节约', width: 6, visible: true, order: 2 },
          { key: 'orderTrend', title: '订单金额趋势', width: 6, visible: true, order: 3 },
          { key: 'supplierRanking', title: '供应商集中度', width: 6, visible: true, order: 4 },
          { key: 'topMaterials', title: '物料采购 Top', width: 6, visible: true, order: 5 },
        ],
      },
      {
        code: 'SQM',
        name: '供应商质量看板',
        description: '质量异常 + 交付准时率 + 评分趋势',
        layout: [
          { key: 'summary', title: '核心指标', width: 12, visible: true, order: 1 },
          { key: 'quality', title: '质量异常统计', width: 6, visible: true, order: 2 },
          { key: 'supplierRanking', title: '供应商绩效排名', width: 6, visible: true, order: 3 },
        ],
      },
    ];
  }

  private safeParse(text?: string | null): any {
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
}

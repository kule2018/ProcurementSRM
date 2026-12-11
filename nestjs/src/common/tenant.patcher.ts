import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource, QueryBuilder } from 'typeorm';
import { traceContext } from './trace-context';
import { CROSS_TENANT, DEFAULT_TENANT_ID } from './tenant.service';

/** 注入时使用的参数名，用于识别「是否已注入过」 */
const TENANT_PARAM = '__tenantId';

/** 需要注入租户条件的查询类型（insert 由订阅器填值，不在此列） */
const FILTERED_QUERY_TYPES = new Set([
  'select',
  'update',
  'delete',
  'soft-delete',
  'restore',
]);

/**
 * 多租户隔离的**全局注入器**（F1）。
 *
 * ## 为什么在 QueryBuilder 基类上打补丁
 *
 * TypeORM 0.3.x 的所有查询最终都从
 * `QueryBuilder.prototype.getQueryAndParameters()` 出去生成 SQL：
 * - `Repository.find/findOne/findBy/count` → SelectQueryBuilder
 * - `Repository.update/delete/softDelete/restore` → Update/Delete/SoftDeleteQueryBuilder
 * - `Repository.save/remove` → 内部同样是上述 QB
 *
 * 这些子类**都没有覆盖** `getQueryAndParameters`，所以在基类打一个补丁，
 * 就能一次覆盖读、写、软删、恢复全部路径。
 *
 * ## 为什么用「追加 AND 条件」而不是「替换 where 条件」
 *
 * 早期版本在 `EntityManager.update/delete` 层替换 criteria，结果：
 * `repo.update(12, {...})` 的标量 id 被丢掉，只剩 `{ tenantId }`，
 * 条件退化成全表更新 —— 这是会丢数据的严重缺陷。
 *
 * 现在改为在**生成 SQL 那一刻追加** `AND tenant_id = ?`：
 * - 业务原有的 where 条件（id、状态、时间……）全部保留；
 * - 租户条件作为额外的 AND 追加，不改变语义；
 * - count 查询内部 `clone()` 会带上已注入的参数，天然幂等。
 *
 * ## 注意事项
 *
 * - **原生 SQL（`dataSource.query`）不会自动过滤**，
 *   手写 SQL 的地方需要显式带 `tenant_id = ?`；
 * - 跨租户只读模式（tenantId = -1）下不注入过滤条件。
 */
@Injectable()
export class TenantPatcher implements OnModuleInit {
  private readonly logger = new Logger('TenantPatcher');
  private patched = false;

  constructor(private readonly dataSource: DataSource) {}

  onModuleInit(): void {
    if (this.patched) return;
    this.patched = true;
    this.patchQueryBuilder();
    this.logger.log('多租户隔离已启用');
  }

  /** 当前租户 id */
  private currentTenant(): number {
    const ctx = traceContext.get();
    if (!ctx) return DEFAULT_TENANT_ID;
    if (ctx.tenantId === CROSS_TENANT) return CROSS_TENANT;
    return ctx.tenantId ?? DEFAULT_TENANT_ID;
  }

  // ---------------------------------------------------------------
  // 查询注入
  // ---------------------------------------------------------------

  private patchQueryBuilder(): void {
    const self = this;
    const proto: any = QueryBuilder.prototype;
    if (proto.__tenantPatched) return;
    proto.__tenantPatched = true;

    const original = proto.getQueryAndParameters;
    proto.getQueryAndParameters = function patched(this: any) {
      self.injectTenantWhere(this);
      return original.call(this);
    };
  }

  /**
   * 给查询构造器注入租户条件（幂等）。
   *
   * 幂等标记用**命名参数** `__tenantId`：
   * TypeORM 在 `clone()` 时会复制 `expressionMap.parameters`，
   * 因此 count 查询等内部克隆出来的 QB 能识别出「已注入过」，
   * 不会重复追加条件或重复绑定参数。
   */
  private injectTenantWhere(qb: any): void {
    if (!qb?.expressionMap) return;
    const map = qb.expressionMap;

    // 只处理查询与写操作；插入由 TenantSubscriber 填 tenant_id
    if (!FILTERED_QUERY_TYPES.has(map.queryType)) return;

    // 已注入过（count 查询内部 clone 会带过来）——直接跳过
    if (
      map.parameters &&
      Object.prototype.hasOwnProperty.call(map.parameters, TENANT_PARAM)
    ) {
      return;
    }

    // 主表实体必须带 tenant_id 列
    const metadata = map.mainAlias?.metadata;
    if (!metadata) return;
    if (!metadata.columns.some((c: any) => c.databaseName === 'tenant_id')) {
      return;
    }

    const tenantId = this.currentTenant();
    if (tenantId === CROSS_TENANT) return;

    // update/delete/soft-delete/restore 的 SQL 里没有表别名
    const prefixed = map.aliasNamePrefixingEnabled !== false;
    const column = prefixed
      ? `${map.mainAlias.name}.tenant_id`
      : 'tenant_id';

    // 用公开 API 追加 AND 条件，保证与业务条件是「与」的关系，
    // 且不会覆盖业务自己写的 where 条件。
    if (typeof qb.andWhere !== 'function') return;
    qb.andWhere(`${column} = :${TENANT_PARAM}`, { [TENANT_PARAM]: tenantId });
  }

  /**
   * 该实体是否带 tenant_id 列（供外部按实体判断是否需要手工处理原生 SQL）。
   */
  hasTenantColumn(target: any): boolean {
    try {
      const metadata = this.dataSource.getMetadata(target);
      return metadata.columns.some((c) => c.databaseName === 'tenant_id');
    } catch {
      return false;
    }
  }
}

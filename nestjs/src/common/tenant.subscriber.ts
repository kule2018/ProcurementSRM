import { Injectable } from '@nestjs/common';
import {
  EntitySubscriberInterface,
  InsertEvent,
  UpdateEvent,
} from 'typeorm';
import { traceContext } from './trace-context';
import { CROSS_TENANT, DEFAULT_TENANT_ID } from './tenant.service';

/**
 * 多租户写入订阅器（F1）。
 *
 * ## 职责
 *
 * 写入时自动填充 `tenant_id`，让新建的记录落到当前租户下。
 *
 * ## 为什么用 metadata.tableName 判断
 *
 * 实体类名（如 `SrmSupplier`）与表名（如 `srm_supplier`）不一致，
 * 早期版本用类名去匹配表名清单，导致**永远匹配不上**，
 * `tenant_id` 一直是默认值 0。
 * 现在直接读 TypeORM 的 `metadata.tableName`，
 * 只要实体声明了 `tenant_id` 列就自动处理，不需要维护表名清单。
 *
 * ## 与 TenantPatcher 的分工
 *
 * - `TenantSubscriber`：写入时**填值**（tenant_id = 当前租户）
 * - `TenantPatcher`：查询与更新/删除时**加条件**（AND tenant_id = ?）
 *
 * 跨租户只读模式（tenantId = -1）下不填值，
 * 避免管理员的跨租户查询把数据写进错误租户。
 */
@Injectable()
export class TenantSubscriber implements EntitySubscriberInterface {
  /** 当前租户 id */
  private currentTenant(): number {
    const ctx = traceContext.get();
    if (!ctx) return DEFAULT_TENANT_ID;
    if (ctx.tenantId === CROSS_TENANT) return CROSS_TENANT;
    return ctx.tenantId ?? DEFAULT_TENANT_ID;
  }

  /** 该实体是否带 tenant_id 列 */
  private hasTenantColumn(metadata: any): boolean {
    if (!metadata?.columns) return false;
    return metadata.columns.some((c: any) => c.databaseName === 'tenant_id');
  }

  beforeInsert(event: InsertEvent<any>): void {
    if (!this.hasTenantColumn(event.metadata)) return;
    const tenantId = this.currentTenant();
    if (tenantId === CROSS_TENANT) return;

    const entity = event.entity;
    if (!entity || typeof entity !== 'object') return;
    // 已显式指定租户时不覆盖（例如系统内部跨租户任务）
    if (
      entity.tenantId !== undefined &&
      entity.tenantId !== null
    ) {
      return;
    }
    entity.tenantId = tenantId;
  }

  beforeUpdate(event: UpdateEvent<any>): void {
    if (!this.hasTenantColumn(event.metadata)) return;
    const tenantId = this.currentTenant();
    if (tenantId === CROSS_TENANT) return;

    const entity = event.entity;
    if (!entity || typeof entity !== 'object') return;
    // update 时 entity 是「待更新的字段集合」，
    // 这里不写 tenant_id —— 更新范围的隔离由 TenantPatcher 的
    // `AND tenant_id = ?` 条件保证，写入值不该被改。
  }
}

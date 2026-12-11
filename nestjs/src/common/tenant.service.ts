import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SrmTenant } from '../modules/srm/entities/srm-tenant.entity';
import { traceContext } from './trace-context';

/**
 * 多租户上下文（F1）。
 *
 * 设计要点：
 * 1. **默认租户**：未指定租户时使用 `DEFAULT_TENANT_ID`（默认 0），
 *    保证单租户部署（绝大多数场景）零改动可用；
 * 2. **租户来源**：优先请求头 `x-tenant-code`，其次 token 里的 tenantId；
 * 3. **隔离方式**：TypeORM 订阅器在查询时自动追加 `tenant_id = ?` 条件，
 *    业务代码无需改动任何查询逻辑；
 * 4. **跨租户**：系统管理员可显式传 `x-tenant-all=1` 查询全部租户，
 *    但**只读**，写操作永远落到当前租户。
 */
export const DEFAULT_TENANT_ID = 0;

/** 跨租户标记值：写在 AsyncLocalStorage 里的 tenantId 为 -1 时表示不加租户过滤 */
export const CROSS_TENANT = -1;

@Injectable()
export class TenantService {
  private readonly logger = new Logger('Tenant');

  constructor(
    @InjectRepository(SrmTenant)
    private readonly tenantRepo: Repository<SrmTenant>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 解析当前请求的租户 id。
   *
   * @param headerTenant 请求头 x-tenant-code（租户编码）
   * @param userTenantId token 中的 tenantId
   */
  async resolveTenantId(headerTenant?: string, userTenantId?: number): Promise<number> {
    if (!headerTenant) {
      return userTenantId ?? DEFAULT_TENANT_ID;
    }
    const code = String(headerTenant).trim();
    if (!code) return userTenantId ?? DEFAULT_TENANT_ID;

    // 纯数字按 id 处理
    if (/^\d+$/.test(code)) {
      return Number(code);
    }

    const tenant = await this.tenantRepo.findOne({ where: { tenantCode: code } });
    if (!tenant || tenant.status !== 1) {
      this.logger.warn(`未找到可用租户「${code}」，回退到默认租户`);
      return DEFAULT_TENANT_ID;
    }
    return Number(tenant.id);
  }

  /** 当前上下文里的租户 id */
  currentTenantId(): number {
    return traceContext.getTenantId() ?? DEFAULT_TENANT_ID;
  }

  /** 当前是否处于跨租户只读模式 */
  isCrossTenant(): boolean {
    return traceContext.getTenantId() === CROSS_TENANT;
  }

  /** 租户列表（管理端用） */
  async listTenants() {
    return this.tenantRepo.find({ order: { id: 'ASC' } });
  }
}

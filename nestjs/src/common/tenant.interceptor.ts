import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { TenantService, CROSS_TENANT } from './tenant.service';
import { traceContext } from './trace-context';

/**
 * 多租户解析拦截器（F1）。
 *
 * 为什么用拦截器而不是中间件？
 * 中间件在**守卫之前**执行，那时 `req.user` 还没解析出来，
 * 无法判断调用者是不是管理员（跨租户只读必须校验管理员身份）。
 * 拦截器在守卫之后执行，`req.user` 已就绪。
 *
 * 职责：
 * 1. 解析请求头 `x-tenant-code`，写入链路上下文；
 * 2. 管理员带 `x-tenant-all: 1` 时进入**跨租户只读**模式；
 * 3. 租户不存在或已停用时回退到默认租户（不报错，保证单租户部署零影响）。
 */
@Injectable()
export class TenantInterceptor implements NestInterceptor {
  constructor(private readonly tenantService: TenantService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const headers = req.headers ?? {};

    const user: any = req.user;
    const code = headers['x-tenant-code'] as string | undefined;
    const wantAll =
      headers['x-tenant-all'] === '1' || headers['x-tenant-all'] === 'true';

    let tenantId: number;
    if (wantAll && user?.isAdmin) {
      tenantId = CROSS_TENANT;
    } else {
      tenantId = await this.tenantService.resolveTenantId(code, user?.tenantId);
    }

    traceContext.patch({ tenantId, userId: user?.userId });
    res?.setHeader?.('x-tenant-id', String(tenantId));

    return next.handle();
  }
}

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, from, lastValueFrom } from 'rxjs';
import { IdempotencyService } from './idempotency.service';

/** 幂等键请求头 */
export const IDEMPOTENCY_HEADER = 'idempotency-key';

/** 需要幂等保护的 HTTP 方法 */
const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

/**
 * 幂等拦截器（C6）。
 *
 * 客户端在写请求里带 `Idempotency-Key` 头时，
 * 同一个 key 只会真正执行一次业务：
 * - 首次执行：跑业务并记录响应；
 * - 重复请求：直接回放首次的响应，不再执行。
 *
 * 没带 key 的请求不受影响（保持向后兼容）。
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Idempotency');

  constructor(private readonly idempotency: IdempotencyService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const method = (req.method ?? 'GET').toUpperCase();
    if (!WRITE_METHODS.includes(method)) {
      return next.handle();
    }

    const key = req.headers?.[IDEMPOTENCY_HEADER];
    if (!key) {
      return next.handle();
    }

    const idemKey = Array.isArray(key) ? key[0] : String(key);
    if (!idemKey || idemKey.length > 100) {
      return next.handle();
    }

    const bizType = `${req.method} ${req.route?.path ?? req.url ?? ''}`.slice(0, 30);
    const userId = req.user?.userId;

    // 把整个请求包进幂等执行；命中缓存时直接返回记录的响应
    return from(
      this.idempotency.execute(idemKey, bizType, userId, async () => {
        // 控制器返回值即响应体（Nest 统一序列化），无需包裹 res.json
        return lastValueFrom(next.handle());
      }),
    );
  }
}

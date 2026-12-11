import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { traceContext } from './trace-context';

/**
 * 链路追踪中间件（F4）。
 *
 * 职责：
 * 1. 生成/透传 traceId：优先取请求头 `x-trace-id`（网关或前端传入），
 *    没有则生成一个新的；
 * 2. 把 traceId 放进 AsyncLocalStorage，供业务代码写日志时取用；
 * 3. 响应头回写 `x-trace-id`，前端报障时用户直接截图即可定位日志；
 * 4. 记录耗时，慢请求打 warn。
 */
@Injectable()
export class TraceMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const incoming = (
      req.headers['x-trace-id'] ||
      req.headers['x-request-id'] ||
      ''
    ).toString();

    // 只接受长度合理的外部 id，避免被注入超长字符串
    const traceId =
      incoming && incoming.length <= 64 && /^[\w-]+$/.test(incoming)
        ? incoming
        : randomUUID();

    const spanId = randomUUID().replace(/-/g, '').slice(0, 16);
    const startAt = Date.now();

    res.setHeader('x-trace-id', traceId);
    req.headers['x-trace-id'] = traceId;

    traceContext.run(
      {
        traceId,
        spanId,
        parentSpanId: (req.headers['x-span-id'] as string) || undefined,
        startAt,
      },
      () => {
        res.on('finish', () => {
          const cost = Date.now() - startAt;
          if (cost > 3000) {
            // eslint-disable-next-line no-console
            console.warn(
              `[trace:${traceId}] 慢请求 ${req.method} ${req.originalUrl} ${res.statusCode} ${cost}ms`,
            );
          }
        });
        next();
      },
    );
  }
}

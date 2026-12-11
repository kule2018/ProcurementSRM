import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { traceContext } from './trace-context';
import { SKIP_RATE_LIMIT, SkipRateLimit } from './rate-limit.decorator';

/**
 * 接口限流 + 防重放（F2）。
 *
 * 限流采用**滑动窗口计数**（内存实现），按「用户 + 路由」维度：
 * - 未登录按 IP 计数；
 * - 已登录按 userId 计数，避免同一 NAT 出口下的同事互相影响。
 *
 * 防重放：
 * - 写请求必须在 `x-request-timestamp` 头里带毫秒时间戳，
 *   与服务器时间偏差超过 `REPLAY_WINDOW_MS` 直接拒绝；
 * - 同一时间戳 + 同一用户 + 同一路由在窗口内只允许一次（靠 timestamp 唯一键）。
 *
 * 说明：这是**单进程**内存实现。多实例部署时应把计数与时间戳落到 Redis，
 * 这里保留接口（RateLimitStore）以便替换实现。
 */

/** 限流存储接口：便于将来替换成 Redis */
export interface RateLimitStore {
  /** 记一次命中，返回当前窗口内的命中次数 */
  hit(key: string, windowMs: number): Promise<number>;
  /** 是否命中过该 key（防重放） */
  seen(key: string, ttlMs: number): Promise<boolean>;
  /** 标记 key 已使用 */
  mark(key: string, ttlMs: number): Promise<void>;
}

/** 内存实现：定时清理过期条目，避免内存无限增长 */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly counters = new Map<string, number[]>();
  private readonly marks = new Map<string, number>();

  constructor() {
    // 每分钟清理一次过期数据
    const timer = setInterval(() => this.cleanup(), 60_000);
    // 不阻止进程退出
    if (typeof timer.unref === 'function') timer.unref();
  }

  async hit(key: string, windowMs: number): Promise<number> {
    const now = Date.now();
    const times = (this.counters.get(key) ?? []).filter((t) => now - t < windowMs);
    times.push(now);
    this.counters.set(key, times);
    return times.length;
  }

  async seen(key: string, ttlMs: number): Promise<boolean> {
    const expireAt = this.marks.get(key);
    if (!expireAt) return false;
    if (Date.now() > expireAt) {
      this.marks.delete(key);
      return false;
    }
    return true;
  }

  async mark(key: string, ttlMs: number): Promise<void> {
    this.marks.set(key, Date.now() + ttlMs);
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, times] of this.counters) {
      const alive = times.filter((t) => now - t < 60_000);
      if (alive.length) this.counters.set(key, alive);
      else this.counters.delete(key);
    }
    for (const [key, expireAt] of this.marks) {
      if (now > expireAt) this.marks.delete(key);
    }
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger('RateLimit');
  private readonly store: RateLimitStore = new MemoryRateLimitStore();

  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<any>();

    const user: any = (req as any).user;
    const identity = user?.userId ? `u:${user.userId}` : `ip:${req.ip ?? 'unknown'}`;
    const route = `${req.method} ${req.route?.path ?? req.path ?? ''}`;

    // —— 1. 防重放：写请求带 x-request-timestamp 时校验 ——
    // 说明：服务端内部调用（FastAPI → NestJS）也走这套校验，
    // 但为了兼容未升级的调用方，缺少时间戳时默认放行，
    // 只有显式开启 REPLAY_ENFORCE=true 才强制要求。
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const ts = (req.headers['x-request-timestamp'] as string) || '';
      const windowMs = this.replayWindowMs();
      const enforce = this.replayEnforce();

      if (ts) {
        const tsNum = Number(ts);
        if (!Number.isFinite(tsNum)) {
          throw new HttpException(
            {
              code: 400,
              message: 'x-request-timestamp 请求头格式非法',
              data: null,
            },
            HttpStatus.BAD_REQUEST,
          );
        }
        if (Math.abs(Date.now() - tsNum) > windowMs) {
          throw new HttpException(
            {
              code: 400,
              message: '请求时间戳超出允许范围（可能是重放或客户端时钟不准）',
              data: null,
            },
            HttpStatus.BAD_REQUEST,
          );
        }
        const replayKey = `replay:${identity}:${route}:${tsNum}`;
        if (await this.store.seen(replayKey, windowMs)) {
          throw new HttpException(
            {
              code: 409,
              message: '检测到重复请求，已被拒绝',
              data: null,
            },
            HttpStatus.CONFLICT,
          );
        }
        await this.store.mark(replayKey, windowMs);
      } else if (enforce) {
        throw new HttpException(
          {
            code: 400,
            message: '缺少 x-request-timestamp 请求头，无法校验请求有效性',
            data: null,
          },
          HttpStatus.BAD_REQUEST,
        );
      }
    }

    // —— 2. 限流 ——
    const windowMs = this.windowMs();
    const max = this.maxRequests();
    const count = await this.store.hit(`rl:${identity}:${route}`, windowMs);

    const remaining = Math.max(0, max - count);
    res?.setHeader?.('x-ratelimit-limit', String(max));
    res?.setHeader?.('x-ratelimit-remaining', String(remaining));

    if (count > max) {
      this.logger.warn(
        `触发限流：${identity} ${route} 次数=${count}/${max} trace=${traceContext.getTraceId() ?? '-'}`,
      );
      throw new HttpException(
        {
          code: 429,
          message: `请求过于频繁，请稍后再试（上限 ${max} 次 / ${windowMs / 1000} 秒）`,
          data: null,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private windowMs(): number {
    return Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000);
  }

  private maxRequests(): number {
    return Number(process.env.RATE_LIMIT_MAX ?? 120);
  }

  private replayWindowMs(): number {
    return Number(process.env.REPLAY_WINDOW_MS ?? 120_000);
  }

  /** 是否强制要求写请求携带时间戳 */
  private replayEnforce(): boolean {
    return (process.env.REPLAY_ENFORCE ?? 'false') === 'true';
  }
}

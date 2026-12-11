import { AsyncLocalStorage } from 'async_hooks';

/**
 * 链路追踪上下文（F4）。
 *
 * 用 AsyncLocalStorage 承载一次请求的全链路信息，
 * 任何被调用的服务都能通过 `traceContext.get()` 拿到 traceId，
 * 不需要在每个方法签名里层层传参。
 */
export interface TraceContext {
  /** 全链路 id：一次请求内所有日志共用 */
  traceId: string;
  /** 本次调用的 id：一个请求内的多个服务调用各自不同 */
  spanId: string;
  /** 上游 traceId（网关或前端传入） */
  parentSpanId?: string;
  /** 当前用户 id */
  userId?: number;
  /** 当前租户 id（F1） */
  tenantId?: number;
  /** 请求开始时间戳 */
  startAt: number;
}

const storage = new AsyncLocalStorage<TraceContext>();

export const traceContext = {
  /** 在给定上下文中执行回调，回调内所有 get() 都能拿到上下文 */
  run<T>(ctx: TraceContext, fn: () => T): T {
    return storage.run(ctx, fn);
  },

  /** 获取当前上下文，不存在返回 undefined */
  get(): TraceContext | undefined {
    return storage.getStore();
  },

  /** 获取 traceId，不存在返回 undefined */
  getTraceId(): string | undefined {
    return storage.getStore()?.traceId;
  },

  /** 获取当前租户 id */
  getTenantId(): number | undefined {
    return storage.getStore()?.tenantId;
  },

  /** 在当前上下文中修改字段（不新建作用域） */
  patch(patch: Partial<TraceContext>): void {
    const ctx = storage.getStore();
    if (ctx) Object.assign(ctx, patch);
  },
};

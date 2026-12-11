import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Response } from 'express';
import { Observable, tap } from 'rxjs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OPER_LOG_KEY, OperLogMeta } from './oper-log.decorator';
import { SysOperLog } from '../modules/system/entities/sys-oper-log.entity';

/** 需要脱敏的字段名（大小写不敏感） */
const SENSITIVE_KEYS = ['password', 'oldpassword', 'newpassword', 'token', 'authorization'];

/**
 * 操作审计日志拦截器。
 *
 * 只有标了 @OperLog 的写操作才会落库，读操作不记，避免日志表膨胀。
 * 记录失败不影响主流程（catch 住只打日志）。
 */
@Injectable()
export class OperLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger('OperLog');

  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(SysOperLog)
    private readonly logRepo: Repository<SysOperLog>,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const meta = this.reflector.getAllAndOverride<OperLogMeta>(OPER_LOG_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!meta) {
      return next.handle();
    }

    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse<Response>();
    const start = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          void this.write(req, res, meta, start, 'SUCCESS', null);
        },
        error: (err) => {
          void this.write(req, res, meta, start, 'FAIL', err?.message ?? String(err));
        },
      }),
    );
  }

  private async write(
    req: any,
    res: any,
    meta: OperLogMeta,
    start: number,
    result: 'SUCCESS' | 'FAIL',
    errorMsg: string | null,
  ) {
    try {
      const user = req.user;
      await this.logRepo.save({
        userId: user?.userId ?? null,
        username: user?.username ?? null,
        nickname: user?.nickname ?? null,
        module: meta.module,
        action: meta.action,
        method: req.method,
        url: (req.originalUrl || req.url || '').slice(0, 255),
        ip: (req.ip || '').slice(0, 50),
        params: this.serializeParams(req),
        result,
        errorMsg: errorMsg ? errorMsg.slice(0, 1000) : null,
        costMs: Date.now() - start,
      });
    } catch (e) {
      // 审计写入失败不能影响主业务
      this.logger.warn(`写操作日志失败：${(e as Error).message}`);
    }
  }

  /** 把请求参数序列化成 JSON，敏感字段脱敏 */
  private serializeParams(req: any): string {
    try {
      const raw = {
        query: req.query ?? {},
        body: req.body ?? {},
        params: req.params ?? {},
      };
      return JSON.stringify(this.mask(raw));
    } catch {
      return null;
    }
  }

  private mask(value: any, depth = 0): any {
    if (depth > 4) return '…';
    if (Array.isArray(value)) {
      return value.slice(0, 50).map((v) => this.mask(v, depth + 1));
    }
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(value)) {
        if (SENSITIVE_KEYS.includes(k.toLowerCase())) {
          out[k] = '***';
        } else {
          out[k] = this.mask(v, depth + 1);
        }
      }
      return out;
    }
    return value;
  }
}

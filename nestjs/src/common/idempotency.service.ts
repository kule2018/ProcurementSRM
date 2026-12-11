import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmIdempotency } from '../modules/srm/entities/srm-idempotency.entity';

/**
 * 接口幂等（C6）。
 *
 * 客户端带 Idempotency-Key 头重试时：
 * - 首次执行：占位并执行业务
 * - 重复请求：直接返回首次的响应体，不再执行业务
 *
 * 幂等键在唯一索引上，靠数据库保证并发下只有一个能插入成功；
 * 插入冲突的一方直接读取已存在记录并返回其响应。
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger('Idempotency');

  constructor(
    @InjectRepository(SrmIdempotency)
    private readonly repo: Repository<SrmIdempotency>,
  ) {}

  /**
   * 以幂等方式执行一段业务。
   *
   * @param key 幂等键（为空则直接执行，不做保护）
   * @param bizType 业务类型，用于排查
   * @param handler 真正的业务逻辑
   */
  async execute<T>(
    key: string | undefined | null,
    bizType: string,
    userId: number | undefined,
    handler: () => Promise<T>,
  ): Promise<T> {
    if (!key) {
      return handler();
    }

    const existing = await this.repo.findOne({ where: { idempotencyKey: key } });
    if (existing) {
      // 已完成：直接回放首次响应
      if (existing.bizId) {
        this.logger.log(`幂等命中，回放响应：${key}`);
        return this.replay<T>(existing);
      }
      // 首次仍在执行中：直接拒绝，避免并发重复执行
      throw new Error('请求正在处理中，请勿重复提交');
    }

    // 抢占幂等键
    const placeholder = this.repo.create({
      idempotencyKey: key,
      userId: userId ?? null,
      bizType,
      expireTime: new Date(Date.now() + 24 * 3600 * 1000),
    });
    try {
      await this.repo.insert(placeholder);
    } catch {
      // 并发下另一个请求已插入：回放它的结果
      const again = await this.repo.findOne({ where: { idempotencyKey: key } });
      if (again?.bizId) return this.replay<T>(again);
      throw new Error('请求正在处理中，请勿重复提交');
    }

    try {
      const result = await handler();
      const bizId = (result as any)?.id;
      await this.repo.update(
        { idempotencyKey: key },
        {
          bizId: typeof bizId === 'number' ? bizId : null,
          responseBody: JSON.stringify(result ?? null),
        },
      );
      return result;
    } catch (err) {
      // 业务失败：删除占位，允许客户端用同一个 key 重试
      await this.repo.delete({ idempotencyKey: key });
      throw err;
    }
  }

  /** 回放首次执行的响应体 */
  private async replay<T>(record: SrmIdempotency): Promise<T> {
    if (!record.responseBody) {
      throw new Error('请求正在处理中，请勿重复提交');
    }
    try {
      return JSON.parse(record.responseBody) as T;
    } catch {
      throw new Error('请求正在处理中，请勿重复提交');
    }
  }
}

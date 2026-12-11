import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { SrmQueueMessage } from '../modules/srm/entities/srm-queue-message.entity';
import { SrmNotification } from '../modules/system/entities/srm-notification.entity';

/**
 * 轻量消息队列（F8）。
 *
 * 为什么不用 BullMQ/Redis？
 * - 现有部署没有 Redis，硬引入会让运维复杂度上升；
 * - 采购系统的异步任务量级不大（通知、报表、预警），MySQL 队列足够。
 *
 * 但接口刻意做成**队列无关**的：将来换 Redis/BullMQ 只需替换实现，
 * 业务侧调用 `enqueue()` 不动。
 *
 * 关键特性：
 * 1. **幂等**：message_id 唯一索引，重复入队直接忽略；
 * 2. **重试**：失败按指数退避重试，超过 max_retry 进入 DEAD（死信）；
 * 3. **抢占锁**：用 `SELECT ... FOR UPDATE SKIP LOCKED` 保证多实例不重复消费；
 * 4. **优先级**：priority 越大越先出队。
 */
export type QueueHandler = (payload: any, message: SrmQueueMessage) => Promise<void>;

@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Queue');
  private readonly handlers = new Map<string, QueueHandler>();
  private readonly consumerId = randomUUID().slice(0, 8);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @InjectRepository(SrmQueueMessage)
    private readonly repo: Repository<SrmQueueMessage>,
    @InjectRepository(SrmNotification)
    private readonly notificationRepo: Repository<SrmNotification>,
    private readonly dataSource: DataSource,
  ) {}

  /** 注册内置处理器并启动消费轮询。 */
  onModuleInit(): void {
    // 站内通知队列：异步落库，失败按指数退避重试，超限进死信
    this.register('notification', async (payload: any) => {
      if (!payload || !payload.userId) {
        throw new Error('notification 消息缺少 userId');
      }
      await this.notificationRepo.insert({
        userId: Number(payload.userId),
        title: String(payload.title ?? '系统通知').slice(0, 150),
        content: payload.content ? String(payload.content).slice(0, 1000) : '',
        type: String(payload.type ?? 'SYSTEM').slice(0, 30),
        bizType: payload.bizType ?? null,
        bizId: payload.bizId ?? null,
        bizNo: payload.bizNo ?? null,
        readStatus: 0,
      } as SrmNotification);
    });
    this.start();
  }

  /**
   * 异步发一条站内通知（投递到 notification 队列）。
   * 与 NotificationService.send 的区别：这里不要求调用方等待落库。
   */
  async enqueueNotification(payload: {
    userId: number;
    title: string;
    content?: string;
    type?: string;
    bizType?: string;
    bizId?: number;
    bizNo?: string;
    messageId?: string;
    delaySeconds?: number;
  }): Promise<string> {
    const { messageId, delaySeconds, ...body } = payload;
    return this.enqueue('notification', body, {
      messageId: messageId ?? `notification:${payload.bizType ?? 'SYSTEM'}:${payload.bizId ?? ''}:${payload.userId}:${payload.title}`,
      delaySeconds,
    });
  }

  onModuleDestroy(): void {
    this.stop();
  }

  // ---------------------------------------------------------------
  // 生产者
  // ---------------------------------------------------------------

  /**
   * 入队一条消息。
   *
   * @param queueName 队列名
   * @param payload   消息体（会被 JSON 序列化）
   * @param options   messageId（幂等键）/ 延迟秒数 / 优先级 / 最大重试
   */
  async enqueue(
    queueName: string,
    payload: any,
    options: {
      messageId?: string;
      delaySeconds?: number;
      priority?: number;
      maxRetry?: number;
    } = {},
  ): Promise<string> {
    const messageId =
      options.messageId ?? `${queueName}:${randomUUID()}`;
    const delay = Math.max(0, Number(options.delaySeconds ?? 0));

    try {
      await this.repo.insert({
        queueName,
        messageId,
        payload: JSON.stringify(payload ?? null),
        status: 'PENDING',
        retryCount: 0,
        maxRetry: options.maxRetry ?? 3,
        priority: options.priority ?? 0,
        availableAt: new Date(Date.now() + delay * 1000),
      });
    } catch (e) {
      // 唯一索引冲突 = 重复消息，忽略即可（幂等）
      const msg = (e as Error).message ?? '';
      if (!msg.includes('Duplicate') && !msg.includes('duplicate')) {
        this.logger.warn(`入队失败：${msg}`);
        throw e;
      }
    }
    return messageId;
  }

  // ---------------------------------------------------------------
  // 消费者
  // ---------------------------------------------------------------

  /** 注册处理器 */
  register(queueName: string, handler: QueueHandler): void {
    this.handlers.set(queueName, handler);
    this.logger.log(`已注册队列处理器：${queueName}`);
  }

  /** 启动轮询消费 */
  start(intervalMs = 5000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch((e) =>
        this.logger.error(`队列消费异常：${(e as Error).message}`),
      );
    }, intervalMs);
    if (typeof this.timer.unref === 'function') this.timer.unref();
    this.logger.log(`消息队列已启动，轮询间隔 ${intervalMs}ms`);
  }

  /** 停止轮询 */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** 执行一轮消费 */
  async tick(batchSize = 10): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let handled = 0;
    try {
      const names = Array.from(this.handlers.keys());
      for (const queueName of names) {
        const messages = await this.claim(queueName, batchSize);
        for (const message of messages) {
          await this.consume(queueName, message);
          handled += 1;
        }
      }
    } finally {
      this.running = false;
    }
    return handled;
  }

  /**
   * 抢占待处理消息。
   * 用 FOR UPDATE SKIP LOCKED，多实例并发时不会抢到同一条。
   */
  private async claim(queueName: string, limit: number): Promise<SrmQueueMessage[]> {
    const rows: any[] = await this.dataSource.query(
      `SELECT id FROM srm_queue_message
        WHERE queue_name = ?
          AND status IN ('PENDING','FAILED')
          AND available_at <= ?
          AND retry_count < max_retry
        ORDER BY priority DESC, id ASC
        LIMIT ?
        FOR UPDATE SKIP LOCKED`,
      [queueName, new Date(), limit],
    );
    if (!rows.length) return [];

    const ids = rows.map((r) => Number(r.id));
    await this.repo
      .createQueryBuilder()
      .update(SrmQueueMessage)
      .set({
        status: 'PROCESSING',
        lockedBy: this.consumerId,
        lockedAt: new Date(),
      })
      .whereInIds(ids)
      .execute();

    return this.repo.find({ where: { id: ids as any } });
  }

  /** 处理单条消息 */
  private async consume(queueName: string, message: SrmQueueMessage): Promise<void> {
    const handler = this.handlers.get(queueName);
    if (!handler) return;

    let payload: any = null;
    try {
      payload = message.payload ? JSON.parse(message.payload) : null;
    } catch {
      payload = message.payload;
    }

    try {
      await handler(payload, message);
      await this.repo.update(message.id, {
        status: 'SUCCESS',
        errorMsg: null,
        lockedBy: null,
      });
    } catch (e) {
      const retryCount = (message.retryCount ?? 0) + 1;
      const dead = retryCount >= (message.maxRetry ?? 3);
      // 指数退避：10s / 20s / 40s ...
      const backoffSeconds = Math.min(600, 10 * Math.pow(2, retryCount - 1));
      await this.repo.update(message.id, {
        status: dead ? 'DEAD' : 'FAILED',
        retryCount,
        errorMsg: String((e as Error).message ?? e).slice(0, 1000),
        lockedBy: null,
        availableAt: new Date(Date.now() + backoffSeconds * 1000),
      });
      this.logger.warn(
        `消息处理失败（${dead ? '进入死信' : `第 ${retryCount} 次重试`}）：${(e as Error).message}`,
      );
    }
  }

  // ---------------------------------------------------------------
  // 运维
  // ---------------------------------------------------------------

  /** 队列概况（管理端展示） */
  async stats() {
    const rows: any[] = await this.dataSource.query(
      `SELECT queue_name AS queueName, status, COUNT(*) AS cnt
         FROM srm_queue_message
        GROUP BY queue_name, status`,
    );
    return rows;
  }

  /** 死信列表 */
  async deadLetters(limit = 50) {
    return this.repo.find({
      where: { status: 'DEAD' },
      order: { id: 'DESC' },
      take: limit,
    });
  }

  /** 手动重试一条死信 */
  async retryDeadLetter(id: number) {
    await this.repo.update(id, {
      status: 'PENDING',
      retryCount: 0,
      availableAt: new Date(),
      errorMsg: null,
    });
    return this.repo.findOne({ where: { id } });
  }
}

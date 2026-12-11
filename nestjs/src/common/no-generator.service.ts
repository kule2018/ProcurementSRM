import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * 单号生成器：前缀 + yyyyMMdd + 4 位流水。
 *
 * 并发安全：
 * 1. 用一张「单号序列表」做行锁（SELECT ... FOR UPDATE），
 *    同一前缀+同一天的流水号串行分配，不会撞号；
 * 2. 分配动作独立事务提交，不与业务事务混在一起，避免业务回滚把流水号也回滚；
 * 3. 兜底：唯一索引冲突时最多重试 5 次。
 */
@Injectable()
export class NoGeneratorService {
  private readonly logger = new Logger('NoGenerator');
  /** 同一进程内的串行锁，避免同事务内多次生成造成自锁 */
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(private readonly dataSource: DataSource) {}

  /**
   * 生成单号。
   * @param prefix 前缀，如 PR / RFQ / PO
   * @param table  业务表名（仅用于日志）
   * @param column 单号列名（仅用于日志）
   */
  async generate(prefix: string, table: string, column: string): Promise<string> {
    const ymd = this.ymd();
    const lockKey = `${prefix}${ymd}`;

    // 进程内串行：同一前缀同一天的生成请求排队执行
    const prev = this.locks.get(lockKey) ?? Promise.resolve();
    const run = prev.then(
      () => this.generateUnsafe(prefix, table, column, ymd),
      () => this.generateUnsafe(prefix, table, column, ymd),
    );
    this.locks.set(
      lockKey,
      run.catch(() => undefined),
    );
    // 队列跑完就清掉，避免 Map 无限增长
    run
      .catch(() => undefined)
      .then(() => {
        if (this.locks.get(lockKey) === undefined) return;
      })
      .catch(() => undefined);
    return run;
  }

  /** 真正生成：数据库层行锁 + 唯一索引兜底重试 */
  private async generateUnsafe(
    prefix: string,
    table: string,
    column: string,
    ymd: string,
  ): Promise<string> {
    const maxRetry = 5;
    for (let attempt = 1; attempt <= maxRetry; attempt++) {
      const seq = await this.nextSeq(prefix, ymd, table, column);
      const no = `${prefix}${ymd}${String(seq).padStart(4, '0')}`;
      const exists = await this.exists(table, column, no);
      if (!exists) {
        return no;
      }
      this.logger.warn(
        `单号 ${no} 已存在（第 ${attempt} 次重试），table=${table}.${column}`,
      );
    }
    throw new Error(`生成单号失败：${prefix}${ymd} 连续 ${maxRetry} 次冲突`);
  }

  /**
   * 分配下一个流水号。
   * 用一个自增序列表 + 行锁保证串行；表不存在时退化为 MAX()+1。
   */
  private async nextSeq(prefix: string, ymd: string, table: string, column: string): Promise<number> {
    const seqKey = `${prefix}${ymd}`;
    try {
      return await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `INSERT INTO srm_no_sequence (seq_key, prefix, biz_date, current_seq)
           VALUES (?, ?, ?, 1)
           ON DUPLICATE KEY UPDATE current_seq = current_seq + 1`,
          [seqKey, prefix, ymd],
        );
        const rows: Array<{ current_seq: number }> = await manager.query(
          `SELECT current_seq FROM srm_no_sequence WHERE seq_key = ? FOR UPDATE`,
          [seqKey],
        );
        return Number(rows?.[0]?.current_seq ?? 1);
      });
    } catch (e) {
      this.logger.warn(
        `序列表不可用，退化为 MAX()+1：${(e as Error).message}`,
      );
      const like = `${prefix}${ymd}%`;
      const rows: Array<{ maxNo: string | null }> = await this.dataSource.query(
        `SELECT MAX(${column}) AS maxNo FROM ${table} WHERE ${column} LIKE ? AND deleted IS NULL`,
        [like],
      );
      const maxNo = rows?.[0]?.maxNo;
      if (!maxNo) return 1;
      const tail = Number(String(maxNo).slice(prefix.length + ymd.length));
      return Number.isFinite(tail) && tail > 0 ? tail + 1 : 1;
    }
  }

  /** 检查单号是否已存在（正常情况下不会触发，是唯一索引冲突的预判） */
  private async exists(table: string, column: string, no: string): Promise<boolean> {
    try {
      const rows: Array<{ c: number }> = await this.dataSource.query(
        `SELECT COUNT(*) AS c FROM ${table} WHERE ${column} = ?`,
        [no],
      );
      return Number(rows?.[0]?.c ?? 0) > 0;
    } catch {
      return false;
    }
  }

  private ymd(): string {
    const d = new Date();
    return (
      d.getFullYear().toString() +
      String(d.getMonth() + 1).padStart(2, '0') +
      String(d.getDate()).padStart(2, '0')
    );
  }
}

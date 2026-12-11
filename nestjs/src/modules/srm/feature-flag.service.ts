import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHash } from 'crypto';
import { SrmFeatureFlag } from './entities/srm-feature-flag.entity';
import { SrmReleaseVersion } from './entities/srm-release-version.entity';

/**
 * 灰度与回滚（F5）。
 *
 * 两层能力：
 * 1. **功能开关（Feature Flag）**：新功能上线时按比例放量，
 *    出问题把 ratio 调到 0 即可一键关闭，不需要重新发版；
 * 2. **版本管理**：记录每次发布，支持一键回滚到上一个稳定版本。
 *
 * 分流算法：用 `sha1(flagKey + userId)` 的前 8 位转整数取模 100，
 * 与 `rolloutRatio` 比较。同一个用户对同一个开关的结果永远稳定。
 */
@Injectable()
export class FeatureFlagService {
  private readonly logger = new Logger('FeatureFlag');
  /** 本地缓存：避免每请求都查库 */
  private readonly cache = new Map<string, { flag: SrmFeatureFlag; at: number }>();
  private readonly cacheTtlMs = 10_000;

  constructor(
    @InjectRepository(SrmFeatureFlag)
    private readonly flagRepo: Repository<SrmFeatureFlag>,
    @InjectRepository(SrmReleaseVersion)
    private readonly versionRepo: Repository<SrmReleaseVersion>,
  ) {}

  // ---------------------------------------------------------------
  // 功能开关
  // ---------------------------------------------------------------

  /** 判断某用户是否命中开关 */
  async isEnabled(flagKey: string, userId?: number): Promise<boolean> {
    const flag = await this.getFlag(flagKey);
    if (!flag) return false;
    if (flag.enabled !== 1) return false;

    const allow = this.parseIds(flag.allowUserIds);
    if (allow.length && userId != null && allow.includes(userId)) return true;

    const deny = this.parseIds(flag.denyUserIds);
    if (deny.length && userId != null && deny.includes(userId)) return false;

    if (userId == null) {
      // 无用户上下文（如定时任务）：只按总开关
      return flag.rolloutRatio >= 100;
    }

    const ratio = Math.max(0, Math.min(100, Number(flag.rolloutRatio ?? 0)));
    if (ratio >= 100) return true;
    if (ratio <= 0) return false;

    return this.bucket(flagKey, userId) < ratio;
  }

  /** 开关的取值（JSON 字符串自动解析） */
  async getValue<T = any>(flagKey: string, userId?: number): Promise<T | null> {
    if (!(await this.isEnabled(flagKey, userId))) return null;
    const flag = await this.getFlag(flagKey);
    if (!flag?.value) return null;
    try {
      return JSON.parse(flag.value) as T;
    } catch {
      return flag.value as unknown as T;
    }
  }

  /** 开关列表 */
  async list() {
    return this.flagRepo.find({ order: { id: 'ASC' } });
  }

  /** 新增/更新开关 */
  async save(data: any) {
    if (data.id) {
      const flag = await this.flagRepo.findOne({ where: { id: data.id } });
      if (!flag) throw new NotFoundException('开关不存在');
      await this.flagRepo.save({ ...flag, ...data });
    } else {
      await this.flagRepo.save(this.flagRepo.create(data));
    }
    this.cache.clear();
    return this.list();
  }

  /** 删除开关 */
  async remove(id: number) {
    await this.flagRepo.softDelete(id);
    this.cache.clear();
  }

  /** 快速改比例（灰度调度的常用操作） */
  async setRatio(id: number, ratio: number) {
    const flag = await this.flagRepo.findOne({ where: { id } });
    if (!flag) throw new NotFoundException('开关不存在');
    await this.flagRepo.update(id, {
      rolloutRatio: Math.max(0, Math.min(100, Number(ratio))),
    });
    this.cache.clear();
    return this.flagRepo.findOne({ where: { id } });
  }

  // ---------------------------------------------------------------
  // 版本与回滚
  // ---------------------------------------------------------------

  async listVersions() {
    return this.versionRepo.find({ order: { publishTime: 'DESC' } });
  }

  /** 发布一个版本 */
  async publish(data: any) {
    const row = await this.versionRepo.save(
      this.versionRepo.create({
        version: data.version,
        channel: data.channel ?? 'STABLE',
        status: 'PUBLISHED',
        ratio: data.ratio ?? 100,
        artifactUrl: data.artifactUrl ?? null,
        description: data.description ?? null,
        publishTime: new Date(),
      }),
    );
    return row;
  }

  /**
   * 回滚到上一个稳定版本。
   *
   * 做法：把当前 PUBLISHED 版本标记为 ROLLBACK，
   * 找到上一个 PUBLISHED 且 channel=STABLE 的版本，重新置为 PUBLISHED。
   */
  async rollback(versionId: number, remark?: string) {
    const target = await this.versionRepo.findOne({ where: { id: versionId } });
    if (!target) throw new NotFoundException('版本不存在');

    const all = await this.versionRepo.find({
      where: { status: 'PUBLISHED' },
      order: { publishTime: 'DESC' },
    });
    const previous = all.find(
      (v) => v.id !== target.id && v.channel === 'STABLE',
    );

    await this.versionRepo.update(
      { id: target.id, status: 'PUBLISHED' },
      { status: 'ROLLBACK', rollbackTime: new Date() },
    );
    if (previous) {
      await this.versionRepo.update(previous.id, {
        status: 'PUBLISHED',
        publishTime: new Date(),
      });
    }
    this.logger.warn(
      `版本回滚：${target.version} → ${previous?.version ?? '（无可用稳定版）'} ${remark ?? ''}`,
    );
    return { from: target.version, to: previous?.version ?? null };
  }

  /** 当前生效版本 */
  async currentVersion() {
    const row = await this.versionRepo.findOne({
      where: { status: 'PUBLISHED' },
      order: { publishTime: 'DESC' },
    });
    return row;
  }

  // ---------------------------------------------------------------
  // 内部
  // ---------------------------------------------------------------

  private async getFlag(flagKey: string): Promise<SrmFeatureFlag | null> {
    const cached = this.cache.get(flagKey);
    if (cached && Date.now() - cached.at < this.cacheTtlMs) {
      return cached.flag;
    }
    const flag = await this.flagRepo.findOne({ where: { flagKey } });
    this.cache.set(flagKey, { flag, at: Date.now() });
    return flag;
  }

  private parseIds(text?: string | null): number[] {
    if (!text) return [];
    return text
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
  }

  /** 稳定的哈希分桶：0-99 */
  private bucket(flagKey: string, userId: number): number {
    const hash = createHash('sha1').update(`${flagKey}:${userId}`).digest('hex');
    return parseInt(hash.slice(0, 8), 16) % 100;
  }
}

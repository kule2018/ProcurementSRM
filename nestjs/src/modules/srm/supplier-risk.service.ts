import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, In, Repository } from 'typeorm';
import { SrmSupplierRisk } from './entities/srm-supplier-risk.entity';
import { SrmBlacklistAppeal } from './entities/srm-blacklist-appeal.entity';
import { SrmSupplierQualification } from './entities/srm-supplier-qualification.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';

/** 资质到期预警的风险来源标识 */
const SOURCE_QUALIFICATION_EXPIRING = 'QUALIFICATION_EXPIRING';
/** 扫描窗口：30 天 */
const SCAN_DAYS = 30;
/** 一天毫秒数 */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 供应商风险合规服务。
 *
 * 1. 扫描 30 天内到期的供应商资质，按紧迫程度打分生成/更新风险记录；
 * 2. 风险复审支持忽略、复核通过、拉黑，拉黑时同步供应商档案状态为 BLACKLIST；
 * 3. 被拉黑的供应商可提交申辩，申辩通过则豁免风险并恢复供应商资格。
 */
@Injectable()
export class SupplierRiskService {
  constructor(
    @InjectRepository(SrmSupplierRisk)
    private readonly riskRepo: Repository<SrmSupplierRisk>,
    @InjectRepository(SrmBlacklistAppeal)
    private readonly appealRepo: Repository<SrmBlacklistAppeal>,
    @InjectRepository(SrmSupplierQualification)
    private readonly qualificationRepo: Repository<SrmSupplierQualification>,
    @InjectRepository(SrmSupplier)
    private readonly supplierRepo: Repository<SrmSupplier>,
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------
  // 风险扫描
  // ---------------------------------------------------------------

  /** 扫描 30 天内到期的资质，生成或刷新风险记录 */
  async scanQualificationExpiring(user?: LoginUser) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(today.getTime() + SCAN_DAYS * DAY_MS);

    const qualifications = await this.qualificationRepo.find({
      where: { validDate: Between(today, end) },
      order: { validDate: 'ASC' },
    });
    if (!qualifications.length) {
      return { total: 0, created: 0, updated: 0, skipped: 0, list: [] };
    }

    const supplierIds = Array.from(
      new Set(qualifications.map((q) => q.supplierId).filter(Boolean)),
    );
    const suppliers = supplierIds.length
      ? await this.supplierRepo.find({ where: { id: In(supplierIds) } })
      : [];
    const supplierMap = new Map<number, SrmSupplier>(suppliers.map((s) => [s.id, s]));

    const grouped = new Map<number, any[]>();
    for (const q of qualifications) {
      const validDate = q.validDate ? new Date(q.validDate) : null;
      const daysLeft = validDate
        ? Math.max(0, Math.ceil((validDate.getTime() - today.getTime()) / DAY_MS))
        : SCAN_DAYS;
      const weight = daysLeft <= 7 ? 40 : daysLeft <= 15 ? 25 : 15;
      const factor = {
        type: SOURCE_QUALIFICATION_EXPIRING,
        qualificationId: q.id,
        name: q.name,
        fileName: q.fileName ?? null,
        validDate: validDate ? this.formatDate(validDate) : null,
        daysLeft,
        weight,
      };
      if (!grouped.has(q.supplierId)) grouped.set(q.supplierId, []);
      grouped.get(q.supplierId).push(factor);
    }

    const tenantId = user?.tenantId ?? 0;
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const saved: SrmSupplierRisk[] = [];

    for (const [supplierId, factors] of grouped.entries()) {
      const existing = await this.riskRepo.findOne({
        where: { supplierId, source: SOURCE_QUALIFICATION_EXPIRING },
        order: { id: 'DESC' },
      });
      if (existing?.status === 'BLACKLISTED') {
        skipped += 1;
        continue;
      }

      const score = this.calcScore(factors);
      const supplier = supplierMap.get(supplierId);
      const payload: Partial<SrmSupplierRisk> = {
        supplierId,
        supplierName: supplier?.name ?? existing?.supplierName ?? null,
        riskLevel: this.levelOf(score),
        score,
        factors,
        source: SOURCE_QUALIFICATION_EXPIRING,
        status: 'OPEN',
        reviewUserId: null,
        reviewTime: null,
        remark: `${factors.length} 项资质将在 ${SCAN_DAYS} 天内到期`,
      };

      const record = await this.riskRepo.save(
        this.riskRepo.create({
          ...(existing ?? {}),
          ...payload,
          tenantId: existing?.tenantId ?? tenantId,
        }),
      );
      saved.push(record);
      if (existing) updated += 1;
      else created += 1;
    }

    return {
      total: qualifications.length,
      supplierCount: grouped.size,
      created,
      updated,
      skipped,
      list: saved,
    };
  }

  // ---------------------------------------------------------------
  // 风险查询与复审
  // ---------------------------------------------------------------

  async page(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    riskLevel?: string;
    status?: string;
    source?: string;
    supplierId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.riskRepo.createQueryBuilder('r');
    if (query.keyword) {
      qb.andWhere('(r.supplierName LIKE :kw OR r.remark LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    if (query.riskLevel) qb.andWhere('r.riskLevel = :riskLevel', { riskLevel: query.riskLevel });
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    if (query.source) qb.andWhere('r.source = :source', { source: query.source });
    if (query.supplierId) qb.andWhere('r.supplierId = :supplierId', { supplierId: query.supplierId });
    const [list, total] = await qb
      .orderBy('r.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  async detail(id: number) {
    const risk = await this.riskRepo.findOne({ where: { id } });
    if (!risk) throw new BusinessException('风险记录不存在');
    const appeals = await this.appealRepo.find({
      where: { riskId: id },
      order: { id: 'DESC' },
    });
    return { ...risk, appeals };
  }

  /**
   * 风险复审。status 为 BLACKLISTED 时同步把供应商档案状态改为 BLACKLIST。
   */
  async review(
    id: number,
    user: LoginUser,
    body: { status?: string; remark?: string },
  ) {
    const status = String(body?.status ?? '').toUpperCase();
    if (!['REVIEWED', 'WAIVED', 'BLACKLISTED'].includes(status)) {
      throw new BusinessException('复审结果必须为 REVIEWED、WAIVED 或 BLACKLISTED');
    }
    const risk = await this.riskRepo.findOne({ where: { id } });
    if (!risk) throw new BusinessException('风险记录不存在');

    const now = new Date();
    await this.dataSource.transaction(async (manager) => {
      const riskManager = manager.getRepository(SrmSupplierRisk);
      await riskManager.update(
        { id },
        {
          status,
          reviewUserId: user?.userId ?? null,
          reviewTime: now,
          remark: body?.remark ?? risk.remark ?? null,
        },
      );

      if (status === 'BLACKLISTED') {
        const supplierManager = manager.getRepository(SrmSupplier);
        const supplier = await supplierManager.findOne({ where: { id: risk.supplierId } });
        if (!supplier) throw new BusinessException('供应商档案不存在，无法拉黑');
        await supplierManager.update({ id: supplier.id }, { status: 'BLACKLIST' });
      } else {
        // 豁免/复核通过时，如该供应商无其他黑名单风险则恢复合格状态
        const otherBlacklist = await riskManager.findOne({
          where: { supplierId: risk.supplierId, status: 'BLACKLISTED' },
        });
        if (!otherBlacklist) {
          const supplierManager = manager.getRepository(SrmSupplier);
          const supplier = await supplierManager.findOne({ where: { id: risk.supplierId } });
          if (supplier?.status === 'BLACKLIST') {
            await supplierManager.update({ id: supplier.id }, { status: 'QUALIFIED' });
          }
        }
      }
    });
    return this.detail(id);
  }

  // ---------------------------------------------------------------
  // 拉黑申辩
  // ---------------------------------------------------------------

  /** 被拉黑供应商提交申辩 */
  async appeal(
    riskId: number,
    user: LoginUser,
    body: { reason?: string },
  ) {
    const reason = String(body?.reason ?? '').trim();
    if (!reason) throw new BusinessException('请填写申辩理由');
    const risk = await this.riskRepo.findOne({ where: { id: riskId } });
    if (!risk) throw new BusinessException('风险记录不存在');
    if (risk.status !== 'BLACKLISTED') {
      throw new BusinessException('只有已拉黑的风险记录可以提交申辩');
    }
    const pending = await this.appealRepo.findOne({
      where: { riskId, status: 'PENDING' },
    });
    if (pending) throw new BusinessException('已有待处理的申辩，请勿重复提交');

    return this.appealRepo.save(
      this.appealRepo.create({
        riskId,
        supplierId: risk.supplierId,
        reason,
        status: 'PENDING',
        tenantId: user?.tenantId ?? risk.tenantId ?? 0,
      }),
    );
  }

  /** 申辩复核：通过则豁免风险并恢复供应商资格，驳回则维持拉黑 */
  async reviewAppeal(
    id: number,
    user: LoginUser,
    body: { approved?: boolean; status?: string; remark?: string },
  ) {
    const appeal = await this.appealRepo.findOne({ where: { id } });
    if (!appeal) throw new BusinessException('申辩记录不存在');
    if (appeal.status !== 'PENDING') throw new BusinessException('该申辩已处理');

    let approved: boolean;
    if (body?.status) approved = String(body.status).toUpperCase() === 'APPROVED';
    else if (typeof body?.approved === 'boolean') approved = body.approved;
    else throw new BusinessException('请选择申辩处理结果');

    const now = new Date();
    await this.dataSource.transaction(async (manager) => {
      const appealManager = manager.getRepository(SrmBlacklistAppeal);
      const riskManager = manager.getRepository(SrmSupplierRisk);
      await appealManager.update(
        { id },
        {
          status: approved ? 'APPROVED' : 'REJECTED',
          reviewUserId: user?.userId ?? null,
          reviewTime: now,
        },
      );

      await riskManager.update(
        { id: appeal.riskId },
        {
          status: approved ? 'WAIVED' : 'BLACKLISTED',
          reviewUserId: user?.userId ?? null,
          reviewTime: now,
          ...(body?.remark ? { remark: body.remark } : {}),
        },
      );

      const supplierManager = manager.getRepository(SrmSupplier);
      if (approved) {
        const otherBlacklist = await riskManager.findOne({
          where: { supplierId: appeal.supplierId, status: 'BLACKLISTED' },
        });
        if (!otherBlacklist) {
          await supplierManager.update(
            { id: appeal.supplierId },
            { status: 'QUALIFIED' },
          );
        }
      } else {
        await supplierManager.update(
          { id: appeal.supplierId },
          { status: 'BLACKLIST' },
        );
      }
    });
    return {
      appeal: await this.appealRepo.findOne({ where: { id } }),
      risk: await this.detail(appeal.riskId),
    };
  }

  async appealPage(query: {
    page?: number;
    pageSize?: number;
    status?: string;
    supplierId?: number;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.appealRepo.createQueryBuilder('a');
    if (query.status) qb.andWhere('a.status = :status', { status: query.status });
    if (query.supplierId) {
      qb.andWhere('a.supplierId = :supplierId', { supplierId: query.supplierId });
    }
    const [list, total] = await qb
      .orderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  // ---------------------------------------------------------------
  // 内部工具
  // ---------------------------------------------------------------

  private calcScore(factors: any[]): number {
    const raw = factors.reduce((sum, f) => sum + Number(f?.weight ?? 0), 0);
    return Math.min(100, Math.round(raw * 100) / 100);
  }

  private levelOf(score: number): string {
    if (score >= 80) return 'CRITICAL';
    if (score >= 60) return 'HIGH';
    if (score >= 30) return 'MEDIUM';
    return 'LOW';
  }

  private formatDate(value: Date): string {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SrmSupplierEvaluation } from '../system/entities/srm-supplier-evaluation.entity';
import { SrmSupplier } from './entities/srm-supplier.entity';
import { BusinessException } from '../../common/business.exception';
import { LoginUser } from '../../common/current-user.decorator';

/**
 * 供应商绩效考核。
 *
 * 综合得分 = 质量 40% + 交付 30% + 价格 20% + 服务 10%
 * 等级：A ≥ 90，B ≥ 80，C ≥ 70，D < 70
 *
 * 合格评定到期提醒：供应商 expire_date 临近时返回提醒列表，
 * 由定时任务落成站内通知。
 */
@Injectable()
export class EvaluationService {
  constructor(
    @InjectRepository(SrmSupplierEvaluation)
    private readonly evalRepo: Repository<SrmSupplierEvaluation>,
    @InjectRepository(SrmSupplier)
    private readonly supplierRepo: Repository<SrmSupplier>,
  ) {}

  /** 权重（可通过 .env 覆盖） */
  private weights() {
    return {
      quality: 0.4,
      delivery: 0.3,
      price: 0.2,
      service: 0.1,
    };
  }

  /** 绩效记录分页 */
  async page(query: {
    page?: number;
    pageSize?: number;
    supplierId?: number;
    evaluationPeriod?: string;
  }) {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 10);
    const qb = this.evalRepo.createQueryBuilder('e');
    if (query.supplierId) {
      qb.andWhere('e.supplierId = :sid', { sid: query.supplierId });
    }
    if (query.evaluationPeriod) {
      qb.andWhere('e.evaluationPeriod = :p', { p: query.evaluationPeriod });
    }
    const [list, total] = await qb
      .orderBy('e.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, page, pageSize };
  }

  /** 新增绩效评估 */
  async create(data: any, user: LoginUser) {
    const supplierId = Number(data.supplierId);
    if (!supplierId) throw new BusinessException('请选择供应商');
    const supplier = await this.supplierRepo.findOne({ where: { id: supplierId } });
    if (!supplier) throw new NotFoundException('供应商不存在');

    const w = this.weights();
    const quality = Number(data.qualityScore ?? 0);
    const delivery = Number(data.deliveryScore ?? 0);
    const price = Number(data.priceScore ?? 0);
    const service = Number(data.serviceScore ?? 0);
    for (const [label, v] of Object.entries({ 质量: quality, 交付: delivery, 价格: price, 服务: service })) {
      if (v < 0 || v > 100) {
        throw new BusinessException(`${label}得分必须在 0 ~ 100 之间`);
      }
    }
    const total = round2(
      quality * w.quality + delivery * w.delivery + price * w.price + service * w.service,
    );
    const period = data.evaluationPeriod || currentPeriod();

    const exists = await this.evalRepo.findOne({
      where: { supplierId, evaluationPeriod: period },
    });
    if (exists) {
      throw new BusinessException(
        `供应商「${supplier.name}」在 ${period} 已有绩效记录，请勿重复录入`,
      );
    }

    const saved = await this.evalRepo.save(
      this.evalRepo.create({
        supplierId,
        evaluationPeriod: period,
        qualityScore: quality,
        deliveryScore: delivery,
        priceScore: price,
        serviceScore: service,
        totalScore: total,
        grade: gradeOf(total),
        evaluatorId: user.userId,
        evaluatorName: user.nickname,
        remark: data.remark ?? null,
      }),
    );
    return saved;
  }

  async remove(id: number) {
    const item = await this.evalRepo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('绩效记录不存在');
    await this.evalRepo.softDelete(id);
  }

  /** 供应商绩效总览：每个供应商的最新得分与等级 */
  async overview(user: LoginUser) {
    const conn = this.evalRepo.manager.connection as any;
    const rows = await conn.query(
      `SELECT s.id AS supplierId, s.code AS supplierCode, s.name AS supplierName,
              s.level AS level, s.status AS status, s.expire_date AS expireDate,
              e.evaluation_period AS evaluationPeriod, e.total_score AS totalScore,
              e.grade AS grade, e.quality_score AS qualityScore,
              e.delivery_score AS deliveryScore, e.price_score AS priceScore,
              e.service_score AS serviceScore, e.create_time AS evaluateTime
       FROM srm_supplier s
       LEFT JOIN srm_supplier_evaluation e
         ON e.id = (SELECT id FROM srm_supplier_evaluation x
                    WHERE x.supplier_id = s.id AND x.deleted IS NULL
                    ORDER BY x.id DESC LIMIT 1)
       WHERE s.deleted IS NULL
       ORDER BY (e.total_score IS NULL), e.total_score DESC, s.id ASC`,
    );
    return rows || [];
  }

  /** 合格评定到期提醒：N 天内到期或已过期的供应商 */
  async expiring(days = 30, user?: LoginUser) {
    const conn = this.evalRepo.manager.connection as any;
    const rows = await conn.query(
      `SELECT id, code, name, level, status, qualify_date AS qualifyDate,
              expire_date AS expireDate,
              DATEDIFF(expire_date, CURDATE()) AS daysLeft
       FROM srm_supplier
       WHERE deleted IS NULL AND expire_date IS NOT NULL
         AND DATEDIFF(expire_date, CURDATE()) <= ?
       ORDER BY daysLeft ASC`,
      [days],
    );
    return rows || [];
  }

  /** 绩效等级分布 */
  async gradeDistribution() {
    const conn = this.evalRepo.manager.connection as any;
    const rows = await conn.query(
      `SELECT grade AS name, COUNT(*) AS cnt, IFNULL(AVG(total_score),0) AS avgScore
       FROM srm_supplier_evaluation
       WHERE deleted IS NULL
       GROUP BY grade`,
    );
    return rows || [];
  }
}

/** 综合得分 → 等级 */
function gradeOf(score: number): string {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  return 'D';
}

/** 当前评估周期：2026Q4 */
function currentPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}Q${Math.floor(d.getMonth() / 3) + 1}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

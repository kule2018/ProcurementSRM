import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 供应商绩效评估 */
@Entity('srm_supplier_evaluation')
export class SrmSupplierEvaluation {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 20, comment: '评估周期，如 2026Q1' })
  evaluationPeriod: string;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 0, comment: '质量得分' })
  qualityScore: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 0, comment: '交付得分' })
  deliveryScore: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 0, comment: '价格得分' })
  priceScore: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 0, comment: '服务得分' })
  serviceScore: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 0, comment: '综合得分' })
  totalScore: number;

  @Column({ length: 20, nullable: true, comment: 'A/B/C/D' })
  grade: string;

  @Column({ type: 'bigint', nullable: true })
  evaluatorId: number;

  @Column({ length: 50, nullable: true })
  evaluatorName: string;

  @Column({ length: 500, nullable: true })
  remark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

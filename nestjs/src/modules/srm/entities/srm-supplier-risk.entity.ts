import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 供应商合规风险记录。
 *
 * 风险由定时任务/人工扫描生成，factors 保存触发风险的具体因子明细，
 * 例如：{ type: 'QUALIFICATION_EXPIRING', name: '营业执照', validDate: '2026-12-20', daysLeft: 10 }。
 */
@Entity('srm_supplier_risk')
export class SrmSupplierRisk {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'supplier_id', type: 'bigint' })
  supplierId: number;

  @Column({ name: 'supplier_name', length: 150, nullable: true })
  supplierName: string;

  @Index()
  @Column({
    name: 'risk_level',
    length: 10,
    default: 'MEDIUM',
    comment: 'LOW/MEDIUM/HIGH/CRITICAL',
  })
  riskLevel: string;

  @Column({ name: 'score', type: 'decimal', precision: 5, scale: 2, default: 0 })
  score: number;

  @Column({ name: 'factors', type: 'json', nullable: true, comment: '风险因子明细(JSON数组)' })
  factors: any[];

  @Column({ name: 'source', length: 50, nullable: true, comment: '风险来源，如 QUALIFICATION_EXPIRING' })
  source: string;

  @Index()
  @Column({
    name: 'status',
    length: 20,
    default: 'OPEN',
    comment: 'OPEN/REVIEWED/WAIVED/BLACKLISTED',
  })
  status: string;

  @Column({ name: 'review_user_id', type: 'bigint', nullable: true })
  reviewUserId: number;

  @Column({ name: 'review_time', type: 'datetime', nullable: true })
  reviewTime: Date;

  @Column({ name: 'remark', length: 500, nullable: true })
  remark: string;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

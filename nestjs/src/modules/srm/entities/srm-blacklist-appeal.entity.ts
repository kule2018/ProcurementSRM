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
 * 供应商拉黑申辩记录。一条风险记录允许多次申辩，但同一时刻仅允许一条待处理申辩。
 */
@Entity('srm_blacklist_appeal')
export class SrmBlacklistAppeal {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'risk_id', type: 'bigint' })
  riskId: number;

  @Index()
  @Column({ name: 'supplier_id', type: 'bigint' })
  supplierId: number;

  @Column({ name: 'reason', length: 1000, nullable: true, comment: '申辩理由' })
  reason: string;

  @Index()
  @Column({
    name: 'status',
    length: 20,
    default: 'PENDING',
    comment: 'PENDING/APPROVED/REJECTED',
  })
  status: string;

  @Column({ name: 'review_user_id', type: 'bigint', nullable: true })
  reviewUserId: number;

  @Column({ name: 'review_time', type: 'datetime', nullable: true })
  reviewTime: Date;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

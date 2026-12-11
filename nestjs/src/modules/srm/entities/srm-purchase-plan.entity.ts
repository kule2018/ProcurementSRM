import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_purchase_plan')
export class SrmPurchasePlan {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  planNo: string;

  @Column({ name: 'plan_name', length: 200 })
  planName: string;

  @Column({
    length: 20,
    default: 'ANNUAL',
    comment: 'ANNUAL/QUARTERLY/MONTHLY/SPECIAL',
  })
  planType: string;

  @Column({ name: 'period_start', type: 'date' })
  periodStart: Date;

  @Column({ name: 'period_end', type: 'date' })
  periodEnd: Date;

  @Column({ name: 'dept_id', type: 'bigint', nullable: true })
  deptId: number;

  @Column({ name: 'dept_name', length: 50, nullable: true })
  deptName: string;

  @Column({ name: 'category_id', type: 'bigint', nullable: true })
  categoryId: number;

  @Column({ name: 'category_name', length: 50, nullable: true })
  categoryName: string;

  @Column({ name: 'total_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  totalAmount: number;

  @Column({ name: 'used_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  usedAmount: number;

  @Index()
  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/APPROVING/APPROVED/EXECUTING/CLOSED',
  })
  status: string;

  @Column({ name: 'owner_id', type: 'bigint', nullable: true })
  ownerId: number;

  @Column({ name: 'owner_name', length: 50, nullable: true })
  ownerName: string;

  @Column({ name: 'approve_user_id', type: 'bigint', nullable: true })
  approveUserId: number;

  @Column({ name: 'approve_time', type: 'datetime', nullable: true })
  approveTime: Date;

  @Column({ name: 'approve_remark', length: 500, nullable: true })
  approveRemark: string;

  @Column({ length: 500, nullable: true })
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

import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_budget')
export class SrmBudget {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  budgetNo: string;

  @Column({ name: 'plan_id', type: 'bigint', nullable: true })
  planId: number;

  @Column({ name: 'fiscal_year', type: 'int' })
  fiscalYear: number;

  @Column({ name: 'fiscal_quarter', type: 'tinyint', nullable: true })
  fiscalQuarter: number;

  @Column({ name: 'dept_id', type: 'bigint', nullable: true })
  deptId: number;

  @Column({ name: 'dept_name', length: 50, nullable: true })
  deptName: string;

  @Column({ name: 'category_id', type: 'bigint', nullable: true })
  categoryId: number;

  @Column({ name: 'category_name', length: 50, nullable: true })
  categoryName: string;

  @Column({
    length: 20,
    default: 'EXPENSE',
    comment: 'EXPENSE费用预算/CAPEX资本预算',
  })
  budgetType: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  amount: number;

  @Column({ name: 'used_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  usedAmount: number;

  @Column({ name: 'frozen_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  frozenAmount: number;

  @Column({
    name: 'available_amount',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
  })
  availableAmount: number;

  @Index()
  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/APPROVING/APPROVED/CLOSED',
  })
  status: string;

  @Column({ name: 'approve_user_id', type: 'bigint', nullable: true })
  approveUserId: number;

  @Column({ name: 'approve_time', type: 'datetime', nullable: true })
  approveTime: Date;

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

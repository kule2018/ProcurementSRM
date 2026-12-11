import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_purchase_request')
export class SrmPurchaseRequest {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  requestNo: string;

  @Column({ length: 150 })
  title: string;

  @Column({ length: 50, nullable: true })
  deptName: string;

  @Column({ type: 'bigint', nullable: true })
  deptId: number;

  @Column({ type: 'bigint', nullable: true, comment: '关联采购计划id' })
  planId: number;

  @Column({ type: 'bigint', nullable: true, comment: '占用预算id' })
  budgetId: number;

  @Column({ type: 'bigint' })
  applicantId: number;

  @Column({ length: 50, nullable: true })
  applicantName: string;

  @Column({ type: 'bigint', nullable: true, comment: '负责采购员id' })
  buyerId: number;

  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/APPROVING/APPROVED/CONVERTED/REJECTED',
  })
  status: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  estimatedTotal: number;

  @Column({ length: 500, nullable: true })
  remark: string;

  @Column({ type: 'bigint', nullable: true })
  approveUserId: number;

  @Column({ type: 'datetime', nullable: true })
  approveTime: Date;

  @Column({ length: 255, nullable: true })
  approveRemark: string;

  @Column({ type: 'bigint', nullable: true })
  inquiryId: number;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

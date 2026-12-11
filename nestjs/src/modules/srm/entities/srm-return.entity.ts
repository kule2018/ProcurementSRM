import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_return')
export class SrmReturn {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  returnNo: string;

  @Column({ type: 'bigint', nullable: true })
  orderId: number;

  @Column({ length: 32, nullable: true })
  orderNo: string;

  @Column({ type: 'bigint', nullable: true })
  receiptId: number;

  @Column({ length: 32, nullable: true })
  receiptNo: string;

  @Index()
  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 150, nullable: true })
  supplierName: string;

  @Column({
    length: 30,
    comment: 'QUALITY质量/WRONG_ITEM错货/SHORT_QTY短少/DAMAGE破损/OTHER其他',
  })
  reasonType: string;

  @Column({ length: 500, nullable: true })
  reason: string;

  @Column({ name: 'total_qty', type: 'decimal', precision: 18, scale: 3, default: 0 })
  totalQty: number;

  @Column({ name: 'total_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  totalAmount: number;

  @Index()
  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/APPROVING/APPROVED/COMPLETED/REJECTED/CANCELLED',
  })
  status: string;

  @Column({ name: 'claim_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  claimAmount: number;

  @Column({ name: 'apply_user_id', type: 'bigint', nullable: true })
  applyUserId: number;

  @Column({ name: 'apply_user_name', length: 50, nullable: true })
  applyUserName: string;

  @Column({ name: 'approve_user_id', type: 'bigint', nullable: true })
  approveUserId: number;

  @Column({ name: 'approve_time', type: 'datetime', nullable: true })
  approveTime: Date;

  @Column({ name: 'approve_remark', length: 500, nullable: true })
  approveRemark: string;

  @Column({ name: 'finish_time', type: 'datetime', nullable: true })
  finishTime: Date;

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

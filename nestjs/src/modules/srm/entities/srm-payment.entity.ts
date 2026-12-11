import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_payment')
export class SrmPayment {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  paymentNo: string;

  @Index()
  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 150, nullable: true })
  supplierName: string;

  @Column({ type: 'bigint', nullable: true })
  invoiceId: number;

  @Column({ length: 32, nullable: true })
  invoiceNo: string;

  @Column({ type: 'bigint', nullable: true })
  orderId: number;

  @Column({ length: 32, nullable: true })
  orderNo: string;

  @Column({ type: 'bigint', nullable: true })
  contractId: number;

  @Column({ length: 32, nullable: true })
  contractNo: string;

  @Column({
    length: 30,
    default: 'FINAL',
    comment: 'PREPAY预付/FINAL尾款/DEPOSIT定金/QUALITY质保金/OTHER其他',
  })
  paymentType: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  amount: number;

  @Column({ length: 10, default: 'CNY' })
  currency: string;

  @Column({ name: 'pay_date', type: 'date', nullable: true })
  payDate: Date;

  @Index()
  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/APPROVING/APPROVED/PAID/CANCELLED',
  })
  status: string;

  @Column({ name: 'pay_method', length: 30, nullable: true })
  payMethod: string;

  @Column({ name: 'voucher_no', length: 50, nullable: true })
  voucherNo: string;

  @Column({ name: 'payee_account', length: 100, nullable: true })
  payeeAccount: string;

  @Column({ name: 'payee_bank', length: 100, nullable: true })
  payeeBank: string;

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

  @Column({ name: 'pay_time', type: 'datetime', nullable: true })
  payTime: Date;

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

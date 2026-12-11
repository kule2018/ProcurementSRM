import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_reconciliation')
export class SrmReconciliation {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  reconNo: string;

  @Index()
  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 150, nullable: true })
  supplierName: string;

  @Column({ name: 'period_start', type: 'date' })
  periodStart: Date;

  @Column({ name: 'period_end', type: 'date' })
  periodEnd: Date;

  @Column({ name: 'order_count', type: 'int', default: 0 })
  orderCount: number;

  @Column({ name: 'receipt_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  receiptAmount: number;

  @Column({ name: 'invoice_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  invoiceAmount: number;

  @Column({ name: 'payment_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  paymentAmount: number;

  @Column({
    name: 'difference_amount',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
  })
  differenceAmount: number;

  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/SENT/CONFIRMED/DISPUTED/SETTLED',
  })
  status: string;

  @Column({ name: 'confirm_time', type: 'datetime', nullable: true })
  confirmTime: Date;

  @Column({ name: 'supplier_reply', length: 1000, nullable: true })
  supplierReply: string;

  @Column({ name: 'create_user_id', type: 'bigint', nullable: true })
  createUserId: number;

  @Column({ name: 'create_user_name', length: 50, nullable: true })
  createUserName: string;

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

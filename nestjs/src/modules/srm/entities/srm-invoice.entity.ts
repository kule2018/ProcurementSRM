import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_invoice')
export class SrmInvoice {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  invoiceNo: string;

  @Column({ name: 'invoice_code', length: 50, nullable: true })
  invoiceCode: string;

  @Column({ name: 'invoice_number', length: 50 })
  invoiceNumber: string;

  @Column({
    length: 30,
    default: 'VAT_SPECIAL',
    comment: 'VAT_SPECIAL/VAT_NORMAL/ELECTRONIC',
  })
  invoiceType: string;

  @Index()
  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 150, nullable: true })
  supplierName: string;

  @Column({ type: 'bigint', nullable: true })
  orderId: number;

  @Column({ length: 32, nullable: true })
  orderNo: string;

  @Column({ type: 'bigint', nullable: true })
  receiptId: number;

  @Column({ length: 32, nullable: true })
  receiptNo: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  amount: number;

  @Column({ name: 'tax_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  taxAmount: number;

  @Column({ name: 'tax_rate', type: 'decimal', precision: 6, scale: 3, nullable: true })
  taxRate: number;

  @Column({ name: 'invoice_date', type: 'date', nullable: true })
  invoiceDate: Date;

  @Index()
  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/SUBMITTED/VERIFIED/MATCHED/REJECTED',
  })
  status: string;

  @Column({ name: 'verify_result', length: 30, nullable: true })
  verifyResult: string;

  @Column({ name: 'attachment_id', type: 'bigint', nullable: true })
  attachmentId: number;

  @Column({ name: 'upload_user_id', type: 'bigint', nullable: true })
  uploadUserId: number;

  @Column({ name: 'upload_user_name', length: 50, nullable: true })
  uploadUserName: string;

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

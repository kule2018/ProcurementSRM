import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('srm_three_match')
export class SrmThreeMatch {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  orderId: number;

  @Column({ length: 32, nullable: true })
  orderNo: string;

  @Column({ type: 'bigint', nullable: true })
  receiptId: number;

  @Column({ length: 32, nullable: true })
  receiptNo: string;

  @Column({ type: 'bigint', nullable: true })
  invoiceId: number;

  @Column({ length: 50, nullable: true })
  invoiceNo: string;

  @Column({ type: 'bigint', nullable: true })
  paymentId: number;

  @Column({ length: 32, nullable: true })
  paymentNo: string;

  @Column({ name: 'order_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  orderAmount: number;

  @Column({ name: 'receipt_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  receiptAmount: number;

  @Column({ name: 'invoice_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  invoiceAmount: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  tolerance: number;

  @Column({ name: 'amount_match', type: 'tinyint', default: 0 })
  amountMatch: number;

  @Column({ name: 'qty_match', type: 'tinyint', default: 0 })
  qtyMatch: number;

  @Column({ name: 'supplier_match', type: 'tinyint', default: 0 })
  supplierMatch: number;

  @Column({
    length: 20,
    default: 'UNMATCHED',
    comment: 'MATCH/PARTIAL/UNMATCHED',
  })
  result: string;

  @Column({ name: 'mismatch_detail', length: 1000, nullable: true })
  mismatchDetail: string;

  @Column({ name: 'check_time', type: 'datetime' })
  checkTime: Date;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

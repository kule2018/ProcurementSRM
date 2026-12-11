import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('srm_reconciliation_item')
export class SrmReconciliationItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  reconId: number;

  @Column({ type: 'bigint', nullable: true })
  orderId: number;

  @Column({ length: 32, nullable: true })
  orderNo: string;

  @Column({ length: 32, nullable: true })
  receiptNo: string;

  @Column({ length: 50, nullable: true })
  invoiceNo: string;

  @Column({ name: 'order_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  orderAmount: number;

  @Column({ name: 'receipt_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  receiptAmount: number;

  @Column({ name: 'invoice_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  invoiceAmount: number;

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
    default: 'UNMATCHED',
    comment: 'MATCH/PARTIAL/UNMATCHED',
  })
  matchResult: string;

  @Column({ length: 500, nullable: true })
  remark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_quality_issue')
export class SrmQualityIssue {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  issueNo: string;

  @Column({ type: 'bigint', nullable: true })
  receiptId: number;

  @Column({ length: 32, nullable: true })
  receiptNo: string;

  @Column({ type: 'bigint', nullable: true })
  orderId: number;

  @Column({ type: 'bigint' })
  materialId: number;

  @Column({ length: 50, nullable: true })
  materialCode: string;

  @Column({ length: 100, nullable: true })
  materialName: string;

  @Index()
  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 150, nullable: true })
  supplierName: string;

  @Column({
    length: 30,
    comment: 'QUALITY/DAMAGE/SHORT_QTY/WRONG_ITEM/DOCUMENT',
  })
  issueType: string;

  @Column({ length: 10, default: 'MEDIUM', comment: 'HIGH/MEDIUM/LOW' })
  severity: string;

  @Column({ length: 1000, nullable: true })
  description: string;

  @Column({ type: 'decimal', precision: 18, scale: 3, nullable: true })
  quantity: number;

  @Index()
  @Column({
    length: 20,
    default: 'OPEN',
    comment: 'OPEN/INVESTIGATING/CONFIRMED/CLOSED',
  })
  status: string;

  @Column({ length: 30, nullable: true })
  responsibility: string;

  @Column({ name: 'claim_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  claimAmount: number;

  @Column({ length: 500, nullable: true })
  solution: string;

  @Column({ name: 'report_user_id', type: 'bigint', nullable: true })
  reportUserId: number;

  @Column({ name: 'report_user_name', length: 50, nullable: true })
  reportUserName: string;

  @Column({ name: 'close_time', type: 'datetime', nullable: true })
  closeTime: Date;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

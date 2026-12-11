import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_inquiry')
export class SrmInquiry {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  inquiryNo: string;

  @Column({ length: 150 })
  title: string;

  @Column({ length: 20, default: 'REQUEST', comment: 'REQUEST/COMPARE' })
  sourceType: string;

  @Column({ type: 'bigint', nullable: true })
  requestId: number;

  @Column({ type: 'bigint', nullable: true })
  buyerId: number;

  @Column({ length: 50, nullable: true })
  buyerName: string;

  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/QUOTING/CLOSED/AWARDED/FAILED/CANCELLED',
  })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  deadline: Date;

  @Column({ type: 'int', default: 1, comment: '当前报价轮次' })
  currentRound: number;

  @Column({ type: 'bigint', nullable: true, comment: '关联竞价活动 id' })
  auctionId: number;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    nullable: true,
    comment: '成本节约额',
  })
  savingAmount: number;

  @Column({ length: 500, nullable: true })
  inviteReason: string;

  @Column({ type: 'bigint', nullable: true })
  awardSupplierId: number;

  @Column({ length: 150, nullable: true })
  awardSupplierName: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  awardAmount: number;

  @Column({ type: 'bigint', nullable: true })
  awardQuoteId: number;

  @Column({ length: 500, nullable: true })
  failReason: string;

  @Column({ length: 500, nullable: true })
  closeReason: string;

  @Column({ type: 'bigint', nullable: true })
  contractId: number;

  @Column({ type: 'bigint', nullable: true })
  orderId: number;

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

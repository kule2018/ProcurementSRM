import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_auction')
export class SrmAuction {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  auctionNo: string;

  @Index()
  @Column({ type: 'bigint' })
  inquiryId: number;

  @Column({ length: 32, nullable: true })
  inquiryNo: string;

  @Column({ name: 'round_id', type: 'bigint', nullable: true })
  roundId: number;

  @Column({
    length: 20,
    default: 'SEALED',
    comment: 'SEALED暗标/ENGLISH英式升价/DUTCH荷兰式降价',
  })
  auctionType: string;

  @Column({ name: 'start_price', type: 'decimal', precision: 18, scale: 4, nullable: true })
  startPrice: number;

  @Column({ name: 'reserve_price', type: 'decimal', precision: 18, scale: 4, nullable: true })
  reservePrice: number;

  @Column({ name: 'min_increment', type: 'decimal', precision: 18, scale: 4, default: 0 })
  minIncrement: number;

  @Column({ length: 10, default: 'CNY' })
  currency: string;

  @Column({ name: 'start_time', type: 'datetime', nullable: true })
  startTime: Date;

  @Column({ name: 'end_time', type: 'datetime', nullable: true })
  endTime: Date;

  @Index()
  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/RUNNING/FINISHED/CANCELLED',
  })
  status: string;

  @Column({ name: 'current_price', type: 'decimal', precision: 18, scale: 4, nullable: true })
  currentPrice: number;

  @Column({ name: 'winner_quote_id', type: 'bigint', nullable: true })
  winnerQuoteId: number;

  @Column({ name: 'winner_supplier_id', type: 'bigint', nullable: true })
  winnerSupplierId: number;

  @Column({ name: 'winner_supplier_name', length: 100, nullable: true })
  winnerSupplierName: string;

  @Column({ name: 'winner_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  winnerAmount: number;

  @Column({ name: 'bid_count', type: 'int', default: 0 })
  bidCount: number;

  @Column({ name: 'extend_times', type: 'int', default: 0 })
  extendTimes: number;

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

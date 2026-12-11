import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('srm_auction_bid')
export class SrmAuctionBid {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  auctionId: number;

  @Column({ type: 'bigint', nullable: true })
  quoteId: number;

  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 100, nullable: true })
  supplierName: string;

  @Column({ type: 'decimal', precision: 18, scale: 4 })
  price: number;

  @Column({ type: 'decimal', precision: 18, scale: 3, nullable: true })
  quantity: number;

  @Column({ name: 'bid_user_id', type: 'bigint', nullable: true })
  bidUserId: number;

  @Column({ name: 'bid_user_name', length: 50, nullable: true })
  bidUserName: string;

  @Column({ name: 'bid_time', type: 'datetime' })
  bidTime: Date;

  @Column({ name: 'is_winning', type: 'tinyint', default: 0 })
  isWinning: number;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

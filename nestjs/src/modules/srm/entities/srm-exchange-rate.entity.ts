import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 汇率（D9） */
@Entity('srm_exchange_rate')
export class SrmExchangeRate {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'from_currency', length: 10 })
  fromCurrency: string;

  @Index({ unique: true })
  @Column({ name: 'to_currency', length: 10 })
  toCurrency: string;

  @Index()
  @Column({ name: 'rate_date', type: 'date' })
  rateDate: Date;

  @Column({ type: 'decimal', precision: 18, scale: 6 })
  rate: number;

  @Column({ length: 50, nullable: true })
  source: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;
}

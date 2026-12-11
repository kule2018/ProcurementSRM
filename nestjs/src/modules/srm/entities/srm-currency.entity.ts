import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 币种（D9） */
@Entity('srm_currency')
export class SrmCurrency {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 10 })
  code: string;

  @Column({ length: 50 })
  name: string;

  @Column({ length: 10, nullable: true })
  symbol: string;

  @Column({ type: 'int', default: 2 })
  decimals: number;

  @Column({ type: 'tinyint', default: 0, comment: '1本位币' })
  isBase: number;

  @Column({ type: 'tinyint', default: 1 })
  status: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

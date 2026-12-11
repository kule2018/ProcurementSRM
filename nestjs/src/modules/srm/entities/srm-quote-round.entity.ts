import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_quote_round')
export class SrmQuoteRound {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  inquiryId: number;

  @Column({ length: 32 })
  inquiryNo: string;

  @Column({ name: 'round_no', type: 'int' })
  roundNo: number;

  @Column({ name: 'round_name', length: 50, nullable: true })
  roundName: string;

  @Column({ name: 'min_quotes', type: 'int', default: 2 })
  minQuotes: number;

  @Column({ type: 'datetime', nullable: true })
  deadline: Date;

  @Index()
  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/QUOTING/CLOSED/AWARDED/CANCELLED',
  })
  status: string;

  @Column({ name: 'start_time', type: 'datetime', nullable: true })
  startTime: Date;

  @Column({ name: 'close_time', type: 'datetime', nullable: true })
  closeTime: Date;

  @Column({ name: 'award_quote_id', type: 'bigint', nullable: true })
  awardQuoteId: number;

  @Column({ length: 500, nullable: true })
  remark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

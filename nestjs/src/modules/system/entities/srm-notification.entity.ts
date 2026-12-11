import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 站内通知 */
@Entity('srm_notification')
export class SrmNotification {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  userId: number;

  @Column({ length: 150 })
  title: string;

  @Column({ length: 1000, nullable: true })
  content: string;

  @Column({
    length: 30,
    default: 'SYSTEM',
    comment: 'APPROVE审批提醒/QUOTE_DEADLINE报价截止预警/TODO待办/SYSTEM系统通知/RECEIPT到货通知',
  })
  type: string;

  @Column({ length: 30, nullable: true, comment: 'REQUEST/INQUIRY/ORDER/CONTRACT/RECEIPT' })
  bizType: string;

  @Column({ type: 'bigint', nullable: true })
  bizId: number;

  @Column({ length: 32, nullable: true })
  bizNo: string;

  @Index()
  @Column({ type: 'tinyint', default: 0, comment: '0未读 1已读' })
  readStatus: number;

  @Column({ type: 'datetime', nullable: true })
  readTime: Date;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

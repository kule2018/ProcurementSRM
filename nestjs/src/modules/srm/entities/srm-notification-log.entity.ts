import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 消息发送日志（D5） */
@Entity('srm_notification_log')
export class SrmNotificationLog {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'channel_code', length: 50 })
  channelCode: string;

  @Index()
  @Column({ name: 'user_id', type: 'bigint', nullable: true })
  userId: number;

  @Column({ length: 255, nullable: true })
  target: string;

  @Column({ length: 255 })
  title: string;

  @Column({ type: 'text', nullable: true })
  content: string;

  @Column({ name: 'biz_type', length: 30, nullable: true })
  bizType: string;

  @Column({ name: 'biz_id', type: 'bigint', nullable: true })
  bizId: number;

  @Column({ name: 'biz_no', length: 32, nullable: true })
  bizNo: string;

  @Column({ type: 'tinyint', default: 0, comment: '0待发 1成功 2失败' })
  sendStatus: number;

  @Column({ name: 'retry_count', type: 'int', default: 0 })
  retryCount: number;

  @Column({ name: 'error_msg', length: 500, nullable: true })
  errorMsg: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;
}

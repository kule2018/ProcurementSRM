import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 消息通知渠道配置（D5） */
@Entity('srm_notification_channel')
export class SrmNotificationChannel {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'channel_code', length: 50 })
  channelCode: string;

  @Column({ name: 'channel_name', length: 50 })
  channelName: string;

  @Column({
    name: 'biz_types',
    length: 255,
    nullable: true,
    comment: '适用业务类型，空表示全部',
  })
  bizTypes: string;

  @Column({ type: 'text', nullable: true, comment: '渠道配置 JSON' })
  config: string;

  @Column({ type: 'tinyint', default: 1, comment: '1启用 0停用' })
  status: number;

  @Column({ type: 'int', default: 0, comment: '优先级，越大越先执行' })
  priority: number;

  @Column({ length: 255, nullable: true })
  remark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

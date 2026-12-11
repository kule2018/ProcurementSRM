import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 轻量消息队列表（F8） */
@Entity('srm_queue_message')
export class SrmQueueMessage {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'queue_name', length: 50 })
  queueName: string;

  @Index({ unique: true })
  @Column({ name: 'message_id', length: 64 })
  messageId: string;

  @Column({ type: 'text', nullable: true })
  payload: string;

  @Column({
    length: 20,
    default: 'PENDING',
    comment: 'PENDING/PROCESSING/SUCCESS/FAILED/DEAD',
  })
  status: string;

  @Column({ name: 'retry_count', type: 'int', default: 0 })
  retryCount: number;

  @Column({ name: 'max_retry', type: 'int', default: 3 })
  maxRetry: number;

  @Column({ type: 'int', default: 0, comment: '优先级，越大越先出队' })
  priority: number;

  @Column({ name: 'available_at', type: 'datetime' })
  availableAt: Date;

  @Column({ length: 64, nullable: true })
  lockedBy: string;

  @Column({ name: 'locked_at', type: 'datetime', nullable: true })
  lockedAt: Date;

  @Column({ name: 'error_msg', length: 1000, nullable: true })
  errorMsg: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;
}

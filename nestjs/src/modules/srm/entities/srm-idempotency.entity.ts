import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 接口幂等键（C6）。
 *
 * 客户端重试时携带同一个 Idempotency-Key，服务端只执行一次业务。
 */
@Entity('srm_idempotency')
export class SrmIdempotency {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'idempotency_key', length: 100 })
  idempotencyKey: string;

  @Column({ name: 'user_id', type: 'bigint', nullable: true })
  userId: number;

  @Column({ name: 'biz_type', length: 30, nullable: true })
  bizType: string;

  @Column({ name: 'biz_id', type: 'bigint', nullable: true })
  bizId: number;

  @Column({ name: 'response_body', type: 'text', nullable: true })
  responseBody: string;

  @Column({ name: 'expire_time', type: 'datetime', nullable: true })
  expireTime: Date;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;
}

import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 密码重置令牌（A6） */
@Entity('srm_password_reset_token')
export class SrmPasswordResetToken {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'user_id', type: 'bigint' })
  userId: number;

  @Column({ length: 100 })
  email: string;

  @Index({ unique: true })
  @Column({ length: 64 })
  token: string;

  @Index()
  @Column({ name: 'expire_time', type: 'datetime' })
  expireTime: Date;

  @Column({ type: 'tinyint', default: 0, comment: '1已使用' })
  used: number;

  @Column({ length: 50, nullable: true })
  ip: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;
}

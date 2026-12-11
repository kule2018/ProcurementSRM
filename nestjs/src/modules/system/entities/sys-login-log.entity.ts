import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** 登录日志：记录每次登录尝试（成功与失败都记），用于失败锁定与安全审计。 */
@Entity('sys_login_log')
export class SysLoginLog {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint', nullable: true })
  userId: number;

  @Index()
  @Column({ length: 50, nullable: true })
  username: string;

  @Column({ length: 50, nullable: true })
  ip: string;

  @Column({ length: 500, nullable: true })
  userAgent: string;

  @Column({ type: 'tinyint', default: 1, comment: '1成功 0失败' })
  status: number;

  @Column({ length: 255, nullable: true })
  message: string;

  @CreateDateColumn({ name: 'login_time' })
  loginTime: Date;
}

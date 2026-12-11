import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 操作审计日志：线上产品必须能追溯「谁在什么时候改了什么」。
 * 由 NestJS 拦截器自动写入，业务代码零侵入。
 */
@Entity('sys_oper_log')
export class SysOperLog {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint', nullable: true })
  userId: number;

  @Column({ length: 50, nullable: true })
  username: string;

  @Column({ length: 50, nullable: true })
  nickname: string;

  @Column({ length: 50, nullable: true, comment: '业务模块' })
  module: string;

  @Column({ length: 100, nullable: true, comment: '动作描述' })
  action: string;

  @Column({ length: 10, nullable: true, comment: 'HTTP 方法' })
  method: string;

  @Column({ length: 255, nullable: true })
  url: string;

  @Column({ length: 50, nullable: true })
  ip: string;

  @Column({ type: 'text', nullable: true, comment: '请求参数（已脱敏）' })
  params: string;

  @Column({ length: 20, default: 'SUCCESS', comment: 'SUCCESS / FAIL' })
  result: string;

  @Column({ length: 1000, nullable: true })
  errorMsg: string;

  @Column({ type: 'int', default: 0, comment: '耗时毫秒' })
  costMs: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;
}

import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('sys_user')
export class SysUser {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 50, comment: '登录账号' })
  username: string;

  @Column({ length: 100, comment: 'BCrypt 密码散列' })
  password: string;

  @Column({ length: 50, comment: '姓名' })
  nickname: string;

  @Column({ length: 20, nullable: true })
  phone: string;

  @Column({ length: 100, nullable: true })
  email: string;

  @Column({ length: 255, nullable: true })
  avatar: string;

  @Column({ name: 'dept_id', type: 'bigint', nullable: true })
  deptId: number;

  @Column({ type: 'tinyint', default: 1, comment: '1启用 0停用' })
  status: number;

  @Column({ name: 'is_admin', type: 'tinyint', default: 0, comment: '1超级管理员' })
  isAdmin: number;

  @Column({ length: 255, nullable: true })
  remark: string;

  @Column({ name: 'last_login_at', type: 'datetime', nullable: true })
  lastLoginAt: Date;

  @Column({ name: 'password_update_time', type: 'datetime', nullable: true, comment: '密码最后修改时间' })
  passwordUpdateTime: Date;

  @Column({ name: 'need_change_password', type: 'tinyint', default: 0, comment: '1下次登录强制改密' })
  needChangePassword: number;

  @Column({ name: 'pwd_expire_days', type: 'int', nullable: true, comment: '密码有效期（天），空表示不过期' })
  pwdExpireDays: number;

  @Column({ name: 'fail_count', type: 'int', default: 0, comment: '连续登录失败次数' })
  failCount: number;

  @Column({ name: 'lock_until', type: 'datetime', nullable: true, comment: '锁定截止时间' })
  lockUntil: Date;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

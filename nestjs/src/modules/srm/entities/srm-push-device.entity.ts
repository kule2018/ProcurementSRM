import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 移动端推送设备（D10）。
 *
 * 前端（移动端 H5 / 小程序 / App）注册推送 token，
 * 后端在关键节点通过推送服务下发。
 */
@Entity('srm_push_device')
export class SrmPushDevice {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'user_id', type: 'bigint' })
  userId: number;

  @Column({
    name: 'device_type',
    length: 20,
    default: 'H5',
    comment: 'H5/IOS/ANDROID/WECHAT',
  })
  deviceType: string;

  @Index()
  @Column({ name: 'device_token', length: 255 })
  deviceToken: string;

  @Column({ length: 30, nullable: true })
  platform: string;

  @Column({ name: 'app_version', length: 30, nullable: true })
  appVersion: string;

  @Column({ type: 'tinyint', default: 1, comment: '1启用 0停用' })
  status: number;

  @Column({ name: 'last_push_at', type: 'datetime', nullable: true })
  lastPushAt: Date;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;
}

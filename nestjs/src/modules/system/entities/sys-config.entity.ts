import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** 系统参数：登录安全、比价权重、通知阈值等可在后台调整的配置项 */
@Entity('sys_config')
export class SysConfig {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ length: 100 })
  configKey: string;

  @Column({ length: 500, nullable: true })
  configValue: string;

  @Column({ length: 100, nullable: true })
  configName: string;

  @Column({ length: 50, nullable: true })
  configGroup: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @Column({
    name: 'update_time',
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updateTime: Date;
}

import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 灰度功能开关（F5） */
@Entity('srm_feature_flag')
export class SrmFeatureFlag {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'flag_key', length: 100 })
  flagKey: string;

  @Column({ name: 'flag_name', length: 100 })
  flagName: string;

  @Column({ type: 'tinyint', default: 0, comment: '总开关 1开 0关' })
  enabled: number;

  @Column({
    name: 'rollout_ratio',
    type: 'int',
    default: 100,
    comment: '灰度比例 0-100，按用户 id 哈希分流',
  })
  rolloutRatio: number;

  @Column({ name: 'allow_user_ids', length: 500, nullable: true })
  allowUserIds: string;

  @Column({ name: 'deny_user_ids', length: 500, nullable: true })
  denyUserIds: string;

  @Column({ length: 500, nullable: true })
  value: string;

  @Column({ length: 255, nullable: true })
  remark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

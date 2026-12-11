import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 个性化看板配置（D8） */
@Entity('srm_dashboard_preference')
export class SrmDashboardPreference {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'user_id', type: 'bigint' })
  userId: number;

  @Index({ unique: true })
  @Column({ name: 'dashboard_code', length: 50, default: 'DEFAULT' })
  dashboardCode: string;

  @Column({ type: 'text', nullable: true, comment: '组件布局 JSON' })
  layout: string;

  @Column({ type: 'text', nullable: true, comment: '筛选条件 JSON' })
  filters: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

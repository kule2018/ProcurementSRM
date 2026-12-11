import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** AI 主动预警（E2） */
@Entity('srm_ai_alert')
export class SrmAiAlert {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'alert_code', length: 50 })
  alertCode: string;

  @Column({ name: 'alert_name', length: 100 })
  alertName: string;

  @Column({
    length: 10,
    default: 'INFO',
    comment: 'INFO提示/WARN警告/CRITICAL严重',
  })
  level: string;

  @Column({ name: 'biz_type', length: 30, nullable: true })
  bizType: string;

  @Column({ name: 'biz_id', type: 'bigint', nullable: true })
  bizId: number;

  @Column({ name: 'biz_no', length: 32, nullable: true })
  bizNo: string;

  @Index()
  @Column({ name: 'owner_id', type: 'bigint', nullable: true })
  ownerId: number;

  @Column({ length: 255 })
  title: string;

  @Column({ type: 'text', nullable: true })
  content: string;

  @Column({ type: 'text', nullable: true })
  suggestion: string;

  @Column({ length: 20, default: 'OPEN', comment: 'OPEN/HANDLED/IGNORED' })
  status: string;

  @Column({ name: 'handle_user_id', type: 'bigint', nullable: true })
  handleUserId: number;

  @Column({ name: 'handle_time', type: 'datetime', nullable: true })
  handleTime: Date;

  @Column({ name: 'handle_remark', length: 500, nullable: true })
  handleRemark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

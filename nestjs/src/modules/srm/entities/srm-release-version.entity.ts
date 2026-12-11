import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 发布版本与灰度（F5） */
@Entity('srm_release_version')
export class SrmReleaseVersion {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 50 })
  version: string;

  @Column({
    length: 20,
    default: 'STABLE',
    comment: 'STABLE稳定版/GRAY灰度版/CANARY金丝雀',
  })
  channel: string;

  @Column({
    length: 20,
    default: 'PUBLISHED',
    comment: 'DRAFT/PUBLISHED/ROLLBACK/DEPRECATED',
  })
  status: string;

  @Column({ type: 'int', default: 100, comment: '灰度比例' })
  ratio: number;

  @Column({ name: 'artifact_url', length: 500, nullable: true })
  artifactUrl: string;

  @Column({ length: 500, nullable: true })
  description: string;

  @Column({ name: 'publish_time', type: 'datetime' })
  publishTime: Date;

  @Column({ name: 'rollback_time', type: 'datetime', nullable: true })
  rollbackTime: Date;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('srm_attachment')
export class SrmAttachment {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ length: 30 })
  bizType: string;

  @Column({ type: 'bigint' })
  bizId: number;

  @Column({ name: 'file_name', length: 255 })
  fileName: string;

  @Column({ name: 'file_path', length: 500 })
  filePath: string;

  @Column({ name: 'file_size', type: 'bigint', nullable: true })
  fileSize: number;

  @Column({ name: 'file_ext', length: 20, nullable: true })
  fileExt: string;

  @Column({ name: 'content_type', length: 100, nullable: true })
  contentType: string;

  @Column({ name: 'file_hash', length: 64, nullable: true })
  fileHash: string;

  @Column({ name: 'upload_user_id', type: 'bigint', nullable: true })
  uploadUserId: number;

  @Column({ name: 'upload_user_name', length: 50, nullable: true })
  uploadUserName: string;

  @Column({ length: 500, nullable: true })
  remark: string;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 导入模板（D7） */
@Entity('srm_import_template')
export class SrmImportTemplate {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'biz_type', length: 30 })
  bizType: string;

  @Index({ unique: true })
  @Column({ name: 'template_name', length: 100 })
  templateName: string;

  @Column({ name: 'file_path', length: 500, nullable: true })
  filePath: string;

  @Column({ type: 'text', nullable: true, comment: '字段映射 JSON' })
  fieldMapping: string;

  @Column({ name: 'required_fields', length: 500, nullable: true })
  requiredFields: string;

  @Column({ length: 255, nullable: true })
  remark: string;

  @Column({ type: 'tinyint', default: 1 })
  status: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

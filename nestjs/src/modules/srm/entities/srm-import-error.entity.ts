import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 导入错误行（D7） */
@Entity('srm_import_error')
export class SrmImportError {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'batch_no', length: 32 })
  batchNo: string;

  @Index()
  @Column({ name: 'biz_type', length: 30 })
  bizType: string;

  @Column({ name: 'row_no', type: 'int' })
  rowNo: number;

  @Column({ name: 'field_name', length: 50, nullable: true })
  fieldName: string;

  @Column({ name: 'error_msg', length: 500 })
  errorMsg: string;

  @Column({ type: 'text', nullable: true })
  rawData: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;
}

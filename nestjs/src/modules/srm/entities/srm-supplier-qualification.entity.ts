import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('srm_supplier_qualification')
export class SrmSupplierQualification {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 100 })
  name: string;

  @Column({ length: 255, nullable: true })
  fileName: string;

  @Column({ length: 500 })
  filePath: string;

  @Column({ type: 'bigint', nullable: true })
  fileSize: number;

  @Column({ length: 50, nullable: true })
  fileType: string;

  @Column({ type: 'date', nullable: true })
  validDate: Date;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

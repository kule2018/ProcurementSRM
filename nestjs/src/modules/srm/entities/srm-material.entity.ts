import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_material')
export class SrmMaterial {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 50, comment: '物料编码' })
  code: string;

  @Column({ length: 150 })
  name: string;

  @Column({ type: 'bigint', nullable: true })
  categoryId: number;

  @Column({ length: 150, nullable: true })
  spec: string;

  @Column({ length: 20, default: '个' })
  unit: string;

  @Column({ length: 20, default: 'RAW', comment: 'RAW/FINISHED/PACKAGING/CONSUMABLE' })
  materialType: string;

  @Column({ type: 'tinyint', default: 0, comment: '关键件' })
  isKey: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 13.0 })
  taxRate: number;

  @Column({ type: 'tinyint', default: 0, comment: '需检验' })
  inspectRequired: number;

  @Column({ type: 'decimal', precision: 18, scale: 4, default: 0 })
  safetyStock: number;

  @Column({ length: 500, nullable: true })
  remark: string;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_supplier')
export class SrmSupplier {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 50, comment: '供应商编码' })
  code: string;

  @Column({ length: 150 })
  name: string;

  @Column({ length: 50, nullable: true })
  shortName: string;

  @Column({ length: 20, default: 'GENERAL', comment: 'STRATEGIC/CORE/GENERAL/ALTERNATE' })
  level: string;

  @Column({ length: 20, default: 'QUALIFIED', comment: 'QUALIFIED/SUSPENDED/ELIMINATED/BLACKLIST' })
  status: string;

  @Column({ length: 50, nullable: true })
  contact: string;

  @Column({ length: 20, nullable: true })
  phone: string;

  @Column({ length: 100, nullable: true })
  email: string;

  @Column({ length: 255, nullable: true })
  address: string;

  @Column({ length: 50, nullable: true })
  taxNo: string;

  @Column({ length: 150, nullable: true })
  bankName: string;

  @Column({ length: 100, nullable: true })
  bankAccount: string;

  @Column({ length: 255, nullable: true, comment: '标签逗号分隔' })
  tags: string;

  @Column({ type: 'bigint', nullable: true, comment: '负责采购员id' })
  buyerId: number;

  @Column({ type: 'date', nullable: true })
  qualifyDate: Date;

  @Column({ type: 'date', nullable: true })
  expireDate: Date;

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

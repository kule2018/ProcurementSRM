import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 租户（F1）。所有业务表通过 tenant_id 与之关联。 */
@Entity('srm_tenant')
export class SrmTenant {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'tenant_code', length: 50 })
  tenantCode: string;

  @Column({ name: 'tenant_name', length: 100 })
  tenantName: string;

  @Column({ name: 'contact_name', length: 50, nullable: true })
  contactName: string;

  @Column({ length: 20, nullable: true })
  phone: string;

  @Column({ length: 100, nullable: true })
  email: string;

  @Column({
    name: 'plan_type',
    length: 20,
    default: 'STANDARD',
    comment: 'STANDARD标准版/ENTERPRISE企业版',
  })
  planType: string;

  @Column({ name: 'max_users', type: 'int', nullable: true })
  maxUsers: number;

  @Column({ name: 'expire_date', type: 'date', nullable: true })
  expireDate: Date;

  @Column({ type: 'tinyint', default: 1, comment: '1启用 0停用' })
  status: number;

  @Column({ length: 255, nullable: true })
  remark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

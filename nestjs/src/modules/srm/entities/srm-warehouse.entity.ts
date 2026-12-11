import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 仓库主数据 */
@Entity('srm_warehouse')
export class SrmWarehouse {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'code', length: 50, comment: '仓库编码' })
  code: string;

  @Column({ name: 'name', length: 100, comment: '仓库名称' })
  name: string;

  @Column({ name: 'address', length: 255, nullable: true, comment: '仓库地址' })
  address: string;

  @Column({ name: 'manager', length: 50, nullable: true, comment: '仓库负责人' })
  manager: string;

  @Column({
    name: 'status',
    length: 20,
    default: 'ENABLED',
    comment: 'ENABLED启用/DISABLED停用',
  })
  status: string;

  @Column({ name: 'remark', length: 500, nullable: true, comment: '备注' })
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

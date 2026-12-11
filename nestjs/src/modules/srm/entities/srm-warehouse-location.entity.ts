import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 库位主数据：同一仓库下编码唯一 */
@Index('uk_srm_warehouse_location_code', ['warehouseId', 'code'], { unique: true })
@Entity('srm_warehouse_location')
export class SrmWarehouseLocation {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'warehouse_id', type: 'bigint', comment: '仓库id' })
  warehouseId: number;

  @Column({ name: 'code', length: 50, comment: '库位编码' })
  code: string;

  @Column({ name: 'name', length: 100, nullable: true, comment: '库位名称' })
  name: string;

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

import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_inventory')
export class SrmInventory {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  materialId: number;

  @Column({ length: 50 })
  materialCode: string;

  @Column({ length: 100 })
  materialName: string;

  @Column({ length: 50, default: '默认仓库' })
  warehouse: string;

  @Column({ length: 100, nullable: true })
  location: string;

  @Column({ type: 'decimal', precision: 18, scale: 3, default: 0 })
  quantity: number;

  @Column({ name: 'locked_qty', type: 'decimal', precision: 18, scale: 3, default: 0 })
  lockedQty: number;

  @Column({ name: 'available_qty', type: 'decimal', precision: 18, scale: 3, default: 0 })
  availableQty: number;

  @Column({ length: 20, nullable: true })
  unit: string;

  @Column({ name: 'safety_stock', type: 'decimal', precision: 18, scale: 3, default: 0 })
  safetyStock: number;

  @Column({ name: 'last_in_time', type: 'datetime', nullable: true })
  lastInTime: Date;

  @Column({ name: 'last_out_time', type: 'datetime', nullable: true })
  lastOutTime: Date;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

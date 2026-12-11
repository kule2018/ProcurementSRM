import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('srm_return_item')
export class SrmReturnItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  returnId: number;

  @Column({ name: 'order_item_id', type: 'bigint', nullable: true })
  orderItemId: number;

  @Column({ type: 'bigint' })
  materialId: number;

  @Column({ length: 50 })
  materialCode: string;

  @Column({ length: 100 })
  materialName: string;

  @Column({ length: 100, nullable: true })
  spec: string;

  @Column({ length: 20, nullable: true })
  unit: string;

  @Column({ name: 'return_qty', type: 'decimal', precision: 18, scale: 3, default: 0 })
  returnQty: number;

  @Column({ type: 'decimal', precision: 18, scale: 4, nullable: true })
  price: number;

  @Column({ name: 'line_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  lineAmount: number;

  @Column({ length: 500, nullable: true })
  reason: string;

  @Column({ type: 'int', default: 0 })
  sort: number;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

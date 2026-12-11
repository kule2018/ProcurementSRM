import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('srm_purchase_order_item')
export class SrmPurchaseOrderItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  orderId: number;

  @Column({ type: 'bigint', nullable: true })
  inquiryItemId: number;

  @Column({ type: 'bigint' })
  materialId: number;

  @Column({ length: 50, nullable: true })
  materialCode: string;

  @Column({ length: 150, nullable: true })
  materialName: string;

  @Column({ length: 150, nullable: true })
  spec: string;

  @Column({ length: 20, nullable: true })
  unit: string;

  @Column({ type: 'decimal', precision: 18, scale: 4, default: 0 })
  quantity: number;

  @Column({ type: 'decimal', precision: 18, scale: 4, default: 0 })
  price: number;

  @Column({ type: 'decimal', precision: 18, scale: 4, default: 0 })
  receivedQty: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  lineAmount: number;

  @Column({ type: 'date', nullable: true })
  deliveryDate: Date;

  @Column({ length: 255, nullable: true })
  remark: string;

  @Column({ type: 'int', default: 0 })
  sort: number;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

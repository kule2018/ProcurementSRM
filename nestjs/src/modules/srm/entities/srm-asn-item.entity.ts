import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 发货通知单明细：发货数量 / 已发数量 / 已收数量 */
@Entity('srm_asn_item')
export class SrmAsnItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'asn_id', type: 'bigint', comment: '发货通知单id' })
  asnId: number;

  @Column({ name: 'order_item_id', type: 'bigint', comment: '采购订单明细id' })
  orderItemId: number;

  @Column({ name: 'material_code', length: 50, nullable: true, comment: '物料编码' })
  materialCode: string;

  @Column({ name: 'material_name', length: 150, nullable: true, comment: '物料名称' })
  materialName: string;

  @Column({
    name: 'quantity',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '通知发货数量',
  })
  quantity: number;

  @Column({
    name: 'shipped_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '实际发货数量',
  })
  shippedQty: number;

  @Column({
    name: 'received_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '到货确认数量',
  })
  receivedQty: number;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

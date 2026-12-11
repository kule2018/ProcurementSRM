import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 发货通知单（ASN，Advance Shipping Notice）。
 * 状态：PENDING 待发货 / SHIPPED 已发货 / ARRIVED 已到货 / CANCELLED 已取消
 */
@Entity('srm_asn')
export class SrmAsn {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'asn_no', length: 32, comment: '发货通知单号 ASN+日期+4位流水' })
  asnNo: string;

  @Index()
  @Column({ name: 'order_id', type: 'bigint', comment: '采购订单id' })
  orderId: number;

  @Column({ name: 'order_no', length: 32, nullable: true, comment: '采购订单号快照' })
  orderNo: string;

  @Column({ name: 'supplier_id', type: 'bigint', comment: '供应商id' })
  supplierId: number;

  @Column({ name: 'supplier_name', length: 150, nullable: true, comment: '供应商名称快照' })
  supplierName: string;

  @Column({
    name: 'status',
    length: 20,
    default: 'PENDING',
    comment: 'PENDING待发货/SHIPPED已发货/ARRIVED已到货/CANCELLED已取消',
  })
  status: string;

  @Column({ name: 'carrier', length: 100, nullable: true, comment: '承运商' })
  carrier: string;

  @Column({ name: 'tracking_no', length: 100, nullable: true, comment: '物流运单号' })
  trackingNo: string;

  @Column({ name: 'shipped_at', type: 'datetime', nullable: true, comment: '发货时间' })
  shippedAt: Date;

  @Column({ name: 'expected_arrival', type: 'datetime', nullable: true, comment: '预计到货时间' })
  expectedArrival: Date;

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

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
 * 框架协议呼叫单（订单呼叫）。
 * 状态：DRAFT 草稿 / CONFIRMED 已确认 / CANCELLED 已取消。
 */
@Entity('srm_call_off_order')
export class SrmCallOffOrder {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'call_no', length: 32, comment: '呼叫单号' })
  callNo: string;

  @Index()
  @Column({ name: 'agreement_id', type: 'bigint', comment: '框架协议id' })
  agreementId: number;

  @Column({ name: 'agreement_no', length: 32, nullable: true, comment: '协议编号快照' })
  agreementNo: string;

  @Column({ name: 'order_id', type: 'bigint', nullable: true, comment: '关联采购订单id' })
  orderId: number;

  @Column({ name: 'material_id', type: 'bigint', comment: '物料id' })
  materialId: number;

  @Column({
    name: 'quantity',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '呼叫数量',
  })
  quantity: number;

  @Column({
    name: 'unit_price',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '呼叫单价',
  })
  unitPrice: number;

  @Column({
    name: 'amount',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '呼叫金额',
  })
  amount: number;

  @Column({
    name: 'status',
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/CONFIRMED/CANCELLED',
  })
  status: string;

  @Column({ name: 'call_date', type: 'date', nullable: true, comment: '呼叫日期' })
  callDate: Date;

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

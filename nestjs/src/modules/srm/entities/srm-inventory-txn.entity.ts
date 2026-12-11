import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('srm_inventory_txn')
export class SrmInventoryTxn {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  txnNo: string;

  @Index()
  @Column({ type: 'bigint' })
  materialId: number;

  @Column({ length: 50 })
  materialCode: string;

  @Column({ length: 100 })
  materialName: string;

  @Column({ length: 50, default: '默认仓库' })
  warehouse: string;

  @Column({
    length: 30,
    comment: 'RECEIPT入库/RETURN退料/ORDER_LOCK占用/ORDER_UNLOCK释放/ADJUST盘点调整/MANUAL手工调整',
  })
  bizType: string;

  @Column({ type: 'bigint', nullable: true })
  bizId: number;

  @Column({ length: 32, nullable: true })
  bizNo: string;

  @Column({ length: 10, comment: 'IN入库 OUT出库 LOCK占用 UNLOCK释放' })
  direction: string;

  @Column({ type: 'decimal', precision: 18, scale: 3, default: 0 })
  quantity: number;

  @Column({ name: 'before_qty', type: 'decimal', precision: 18, scale: 3, default: 0 })
  beforeQty: number;

  @Column({ name: 'after_qty', type: 'decimal', precision: 18, scale: 3, default: 0 })
  afterQty: number;

  @Column({ name: 'unit_price', type: 'decimal', precision: 18, scale: 4, nullable: true })
  unitPrice: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  amount: number;

  @Column({ name: 'operator_id', type: 'bigint', nullable: true })
  operatorId: number;

  @Column({ name: 'operator_name', length: 50, nullable: true })
  operatorName: string;

  @Column({ length: 500, nullable: true })
  remark: string;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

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
 * 供应商业务争议：针对订单/收货/发票等单据发起，经过受理、解决后关闭。
 */
@Entity('srm_supplier_dispute')
export class SrmSupplierDispute {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'dispute_no', length: 32, comment: '争议单号' })
  disputeNo: string;

  @Index()
  @Column({
    name: 'biz_type',
    length: 20,
    comment: 'ORDER/RECEIPT/INVOICE',
  })
  bizType: string;

  @Column({ name: 'biz_id', type: 'bigint', nullable: true })
  bizId: number;

  @Column({ name: 'biz_no', length: 32, nullable: true })
  bizNo: string;

  @Index()
  @Column({ name: 'supplier_id', type: 'bigint' })
  supplierId: number;

  @Column({ name: 'supplier_name', length: 150, nullable: true })
  supplierName: string;

  @Column({ name: 'raised_by', type: 'bigint', nullable: true, comment: '发起人id' })
  raisedBy: number;

  @Column({ name: 'content', length: 1000, nullable: true, comment: '争议内容' })
  content: string;

  @Index()
  @Column({
    name: 'status',
    length: 20,
    default: 'OPEN',
    comment: 'OPEN/PROCESSING/RESOLVED/CLOSED',
  })
  status: string;

  @Column({ name: 'solution', length: 1000, nullable: true, comment: '解决方案' })
  solution: string;

  @Column({ name: 'handler_id', type: 'bigint', nullable: true, comment: '处理人id' })
  handlerId: number;

  @Column({ name: 'remark', length: 500, nullable: true })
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

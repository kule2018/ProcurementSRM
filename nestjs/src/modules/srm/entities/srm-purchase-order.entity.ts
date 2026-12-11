import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_purchase_order')
export class SrmPurchaseOrder {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  orderNo: string;

  @Column({ length: 150 })
  title: string;

  @Column({ type: 'bigint', nullable: true })
  inquiryId: number;

  @Column({ type: 'bigint', nullable: true })
  contractId: number;

  @Column({ length: 32, nullable: true })
  contractNo: string;

  @Column({ type: 'bigint', nullable: true, comment: '占用预算id' })
  budgetId: number;

  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 150, nullable: true })
  supplierName: string;

  @Column({ type: 'bigint', nullable: true })
  buyerId: number;

  @Column({ length: 50, nullable: true })
  buyerName: string;

  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/APPROVING/TO_SHIP/PARTIAL/COMPLETED/CLOSED/CANCELLED',
  })
  status: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  totalAmount: number;

  @Column({ type: 'bigint', nullable: true })
  approveUserId: number;

  @Column({ type: 'datetime', nullable: true })
  approveTime: Date;

  @Column({ length: 255, nullable: true })
  approveRemark: string;

  @Column({ length: 255, nullable: true })
  closeReason: string;

  @Column({ length: 255, nullable: true })
  cancelReason: string;

  @Column({ length: 500, nullable: true })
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

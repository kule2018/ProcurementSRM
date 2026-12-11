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
 * 框架协议主表。
 * 状态：DRAFT 草稿 / EFFECTIVE 生效 / EXPIRED 到期 / TERMINATED 终止。
 */
@Entity('srm_framework_agreement')
export class SrmFrameworkAgreement {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'agreement_no', length: 32, comment: '协议编号' })
  agreementNo: string;

  @Column({ name: 'title', length: 150, comment: '协议标题' })
  title: string;

  @Index()
  @Column({ name: 'supplier_id', type: 'bigint', comment: '供应商id' })
  supplierId: number;

  @Column({ name: 'supplier_name', length: 150, nullable: true, comment: '供应商名称' })
  supplierName: string;

  @Column({ name: 'start_date', type: 'date', nullable: true, comment: '生效日期' })
  startDate: Date;

  @Column({ name: 'end_date', type: 'date', nullable: true, comment: '失效日期' })
  endDate: Date;

  @Column({
    name: 'total_amount',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '协议总额',
  })
  totalAmount: number;

  @Column({
    name: 'status',
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/EFFECTIVE/EXPIRED/TERMINATED',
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

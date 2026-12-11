import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_contract')
export class SrmContract {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  contractNo: string;

  @Column({ length: 150 })
  name: string;

  @Column({ type: 'bigint', nullable: true })
  inquiryId: number;

  @Column({ type: 'bigint' })
  supplierId: number;

  @Column({ length: 150, nullable: true })
  supplierName: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  amount: number;

  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/APPROVING/SIGNING/EFFECTIVE/TERMINATED/VOIDED',
  })
  status: string;

  @Column({ type: 'date', nullable: true })
  signDate: Date;

  @Column({ type: 'date', nullable: true })
  startDate: Date;

  @Column({ type: 'date', nullable: true })
  endDate: Date;

  @Column({ type: 'bigint', nullable: true })
  ownerId: number;

  @Column({ length: 50, nullable: true })
  ownerName: string;

  @Column({ type: 'bigint', nullable: true })
  approveUserId: number;

  @Column({ type: 'datetime', nullable: true })
  approveTime: Date;

  @Column({ length: 255, nullable: true })
  terminateReason: string;

  @Column({ length: 255, nullable: true })
  voidReason: string;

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

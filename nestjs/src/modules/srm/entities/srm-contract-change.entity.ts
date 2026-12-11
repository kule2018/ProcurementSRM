import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_contract_change')
export class SrmContractChange {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  changeNo: string;

  @Index()
  @Column({ type: 'bigint' })
  contractId: number;

  @Column({ length: 32 })
  contractNo: string;

  @Column({
    length: 30,
    comment: 'AMOUNT金额/QUANTITY数量/DELIVERY交期/SCOPE范围/TERMINATE提前终止/OTHER其他',
  })
  changeType: string;

  @Column({ name: 'before_content', length: 1000, nullable: true })
  beforeContent: string;

  @Column({ name: 'after_content', length: 1000, nullable: true })
  afterContent: string;

  @Column({ name: 'amount_before', type: 'decimal', precision: 18, scale: 2, nullable: true })
  amountBefore: number;

  @Column({ name: 'amount_after', type: 'decimal', precision: 18, scale: 2, nullable: true })
  amountAfter: number;

  @Column({ length: 500, nullable: true })
  reason: string;

  @Index()
  @Column({
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/APPROVING/APPROVED/REJECTED/CANCELLED',
  })
  status: string;

  @Column({ name: 'apply_user_id', type: 'bigint', nullable: true })
  applyUserId: number;

  @Column({ name: 'apply_user_name', length: 50, nullable: true })
  applyUserName: string;

  @Column({ name: 'approve_user_id', type: 'bigint', nullable: true })
  approveUserId: number;

  @Column({ name: 'approve_time', type: 'datetime', nullable: true })
  approveTime: Date;

  @Column({ name: 'approve_remark', length: 500, nullable: true })
  approveRemark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

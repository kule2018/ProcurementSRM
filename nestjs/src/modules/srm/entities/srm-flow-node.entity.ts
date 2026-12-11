import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_flow_node')
export class SrmFlowNode {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ type: 'bigint' })
  flowId: number;

  @Column({ length: 50 })
  nodeCode: string;

  @Column({ length: 100 })
  nodeName: string;

  @Column({
    length: 20,
    default: 'APPROVAL',
    comment: 'APPROVAL审批/CC抄送/NOTIFY通知',
  })
  nodeType: string;

  @Column({ name: 'order_no', type: 'int', default: 1 })
  orderNo: number;

  @Column({
    length: 20,
    default: 'ROLE',
    comment: 'USER指定用户/ROLE指定角色/DEPT部门主管/SUPPLIER_LEVEL按供应商等级/AMOUNT按金额',
  })
  approverType: string;

  @Column({ name: 'approver_ids', length: 500, nullable: true })
  approverIds: string;

  @Column({ name: 'approver_role_codes', length: 500, nullable: true })
  approverRoleCodes: string;

  @Column({ name: 'supplier_levels', length: 100, nullable: true })
  supplierLevels: string;

  @Column({ name: 'min_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  minAmount: number;

  @Column({ name: 'max_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  maxAmount: number;

  @Column({ name: 'allow_delegate', type: 'tinyint', default: 1 })
  allowDelegate: number;

  @Column({ name: 'allow_add_sign', type: 'tinyint', default: 1 })
  allowAddSign: number;

  @Column({ name: 'timeout_hours', type: 'int', nullable: true })
  timeoutHours: number;

  @Column({
    length: 20,
    nullable: true,
    comment: 'REMIND提醒/AUTO_APPROVE自动通过/AUTO_REJECT自动驳回',
  })
  timeoutAction: string;

  @Column({ length: 500, nullable: true })
  remark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

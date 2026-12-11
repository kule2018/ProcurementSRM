import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_flow_task')
export class SrmFlowTask {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'instance_id', type: 'bigint' })
  instanceId: number;

  @Column({ name: 'node_id', type: 'bigint' })
  nodeId: number;

  @Column({ name: 'node_code', length: 50, nullable: true })
  nodeCode: string;

  @Column({ name: 'node_name', length: 100, nullable: true })
  nodeName: string;

  @Column({ name: 'order_no', type: 'int', default: 1 })
  orderNo: number;

  @Column({ name: 'approver_id', type: 'bigint', nullable: true })
  approverId: number;

  @Column({ name: 'approver_name', length: 50, nullable: true })
  approverName: string;

  @Index()
  @Column({
    length: 20,
    default: 'PENDING',
    comment:
      'PENDING/APPROVED/REJECTED/RETURNED/TRANSFERRED/ADD_SIGN/SKIPPED/CANCELLED',
  })
  status: string;

  @Column({ length: 500, nullable: true })
  opinion: string;

  @Column({ name: 'action_time', type: 'datetime', nullable: true })
  actionTime: Date;

  @Column({ name: 'delegate_from_id', type: 'bigint', nullable: true })
  delegateFromId: number;

  @Column({ name: 'delegate_to_id', type: 'bigint', nullable: true })
  delegateToId: number;

  @Column({
    name: 'add_sign_type',
    length: 20,
    nullable: true,
    comment: 'BEFORE前加签/AFTER后加签',
  })
  addSignType: string;

  @Column({ name: 'timeout_at', type: 'datetime', nullable: true })
  timeoutAt: Date;

  @Column({ name: 'remind_count', type: 'int', default: 0 })
  remindCount: number;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

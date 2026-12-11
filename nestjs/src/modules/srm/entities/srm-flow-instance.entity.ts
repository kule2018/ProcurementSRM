import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_flow_instance')
export class SrmFlowInstance {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  instanceNo: string;

  @Column({ type: 'bigint' })
  flowId: number;

  @Index()
  @Column({ length: 30 })
  bizType: string;

  @Index()
  @Column({ type: 'bigint' })
  bizId: number;

  @Column({ length: 32 })
  bizNo: string;

  @Column({ name: 'biz_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  bizAmount: number;

  @Column({ name: 'current_node_id', type: 'bigint', nullable: true })
  currentNodeId: number;

  @Column({ name: 'current_node_code', length: 50, nullable: true })
  currentNodeCode: string;

  @Column({ name: 'current_node_name', length: 100, nullable: true })
  currentNodeName: string;

  @Index()
  @Column({
    length: 20,
    default: 'RUNNING',
    comment: 'RUNNING/APPROVED/REJECTED/CANCELLED',
  })
  status: string;

  @Column({ name: 'submit_user_id', type: 'bigint', nullable: true })
  submitUserId: number;

  @Column({ name: 'submit_user_name', length: 50, nullable: true })
  submitUserName: string;

  @Column({ name: 'submit_time', type: 'datetime', nullable: true })
  submitTime: Date;

  @Column({ name: 'finish_time', type: 'datetime', nullable: true })
  finishTime: Date;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

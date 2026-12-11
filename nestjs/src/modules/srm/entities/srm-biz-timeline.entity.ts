import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 单据全流程时间线（D3） */
@Entity('srm_biz_timeline')
export class SrmBizTimeline {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'biz_type', length: 30 })
  bizType: string;

  @Index()
  @Column({ name: 'biz_id', type: 'bigint' })
  bizId: number;

  @Column({ name: 'biz_no', length: 32, nullable: true })
  bizNo: string;

  @Column({ name: 'node_code', length: 50, nullable: true })
  nodeCode: string;

  @Column({ name: 'node_name', length: 100, nullable: true })
  nodeName: string;

  @Column({
    length: 30,
    comment: 'SUBMIT/APPROVE/REJECT/RETURN/TRANSFER/CREATE/UPDATE/DELETE/RECEIVE/PAY/AWARD',
  })
  action: string;

  @Column({ name: 'action_name', length: 50, nullable: true })
  actionName: string;

  @Column({ name: 'from_status', length: 20, nullable: true })
  fromStatus: string;

  @Column({ name: 'to_status', length: 20, nullable: true })
  toStatus: string;

  @Index()
  @Column({ name: 'operator_id', type: 'bigint', nullable: true })
  operatorId: number;

  @Column({ name: 'operator_name', length: 50, nullable: true })
  operatorName: string;

  @Column({ length: 1000, nullable: true })
  opinion: string;

  @Column({ name: 'attach_user_ids', length: 255, nullable: true })
  attachUserIds: string;

  @Column({ type: 'text', nullable: true })
  extra: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;
}

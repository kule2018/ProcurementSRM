import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_flow_definition')
export class SrmFlowDefinition {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 50 })
  flowCode: string;

  @Column({ length: 100 })
  flowName: string;

  @Index()
  @Column({
    length: 30,
    comment:
      'REQUEST/CONTRACT/ORDER/PAYMENT/INVOICE/PLAN/BUDGET/RETURN/CHANGE',
  })
  bizType: string;

  @Column({ length: 500, nullable: true })
  matchRule: string;

  @Column({ type: 'int', default: 0 })
  priority: number;

  @Column({ type: 'int', default: 1 })
  version: number;

  @Column({ name: 'is_default', type: 'tinyint', default: 0 })
  isDefault: number;

  @Column({ type: 'tinyint', default: 1 })
  status: number;

  @Column({ length: 500, nullable: true })
  remark: string;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

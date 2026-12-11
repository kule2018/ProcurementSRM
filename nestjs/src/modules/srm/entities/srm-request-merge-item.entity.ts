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
 * 需求汇总明细：合并时从采购申请明细复制的不可变快照。
 */
@Entity('srm_request_merge_item')
export class SrmRequestMergeItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'merge_id', type: 'bigint', comment: '汇总单id' })
  mergeId: number;

  @Column({ name: 'request_id', type: 'bigint', comment: '来源采购申请id' })
  requestId: number;

  @Column({ name: 'request_no', length: 32, nullable: true, comment: '来源申请单号快照' })
  requestNo: string;

  @Column({ name: 'material_id', type: 'bigint', comment: '物料id' })
  materialId: number;

  @Column({ name: 'material_code', length: 50, nullable: true, comment: '物料编码' })
  materialCode: string;

  @Column({ name: 'material_name', length: 150, nullable: true, comment: '物料名称' })
  materialName: string;

  @Column({
    name: 'quantity',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '需求数量',
  })
  quantity: number;

  @Column({ name: 'unit', length: 20, nullable: true, comment: '单位' })
  unit: string;

  @Column({ name: 'need_date', type: 'date', nullable: true, comment: '需求日期' })
  needDate: Date;

  @Column({
    name: 'estimated_price',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '预估单价',
  })
  estimatedPrice: number;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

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
 * 来料检验项目明细（外观、尺寸、数量等）。
 */
@Entity('srm_inspection_item')
export class SrmInspectionItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'inspection_id', type: 'bigint', comment: '检验单id' })
  inspectionId: number;

  @Column({ name: 'item_name', length: 100, comment: '检验项目' })
  itemName: string;

  @Column({ name: 'standard', length: 200, nullable: true, comment: '检验标准' })
  standard: string;

  @Column({
    name: 'sample_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    nullable: true,
    comment: '抽检数量',
  })
  sampleQty: number;

  @Column({ name: 'actual_value', length: 100, nullable: true, comment: '实测值/检验描述' })
  actualValue: string;

  @Column({
    name: 'result',
    length: 10,
    nullable: true,
    comment: 'OK合格 NG不合格',
  })
  result: string;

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

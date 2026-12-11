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
 * 盘点单。
 * 状态：DRAFT 草稿 / COUNTING 盘点中 / DONE 已完成
 */
@Entity('srm_stock_count')
export class SrmStockCount {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'count_no', length: 32, comment: '盘点单号 SC+日期+4位流水' })
  countNo: string;

  @Column({ name: 'warehouse', length: 50, comment: '仓库编码（对应 srm_inventory.warehouse）' })
  warehouse: string;

  @Column({
    name: 'status',
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT草稿/COUNTING盘点中/DONE已完成',
  })
  status: string;

  @Column({ name: 'operator_id', type: 'bigint', nullable: true, comment: '盘点人id' })
  operatorId: number;

  @Column({ name: 'count_time', type: 'datetime', nullable: true, comment: '盘点完成时间' })
  countTime: Date;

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

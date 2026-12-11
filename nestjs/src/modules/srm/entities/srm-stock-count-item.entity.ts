import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 盘点明细：difference = actualQty - bookQty */
@Entity('srm_stock_count_item')
export class SrmStockCountItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'count_id', type: 'bigint', comment: '盘点单id' })
  countId: number;

  @Column({ name: 'material_id', type: 'bigint', nullable: true, comment: '物料id' })
  materialId: number;

  @Column({ name: 'material_code', length: 50, nullable: true, comment: '物料编码' })
  materialCode: string;

  @Column({ name: 'material_name', length: 150, nullable: true, comment: '物料名称' })
  materialName: string;

  @Column({ name: 'location', length: 100, nullable: true, comment: '库位' })
  location: string;

  @Column({
    name: 'book_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '账面数量',
  })
  bookQty: number;

  @Column({
    name: 'actual_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '实盘数量',
  })
  actualQty: number;

  @Column({
    name: 'difference',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '差异数量（实盘-账面）',
  })
  difference: number;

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

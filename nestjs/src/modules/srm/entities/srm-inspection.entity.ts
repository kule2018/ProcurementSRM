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
 * 来料检验单（IQC）。
 *
 * 由收货单明细生成，一张检验单对应一条收货明细；
 * 提交结果为 REJECT / CONCEDED 且存在 NG 项目时自动登记质量异常。
 */
@Entity('srm_inspection')
export class SrmInspection {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'inspect_no', length: 32, comment: '检验单号' })
  inspectNo: string;

  @Index()
  @Column({ name: 'receipt_id', type: 'bigint', comment: '收货单id' })
  receiptId: number;

  @Column({ name: 'receipt_no', length: 32, nullable: true, comment: '收货单号' })
  receiptNo: string;

  @Index()
  @Column({ name: 'supplier_id', type: 'bigint', comment: '供应商id' })
  supplierId: number;

  @Column({ name: 'supplier_name', length: 150, nullable: true, comment: '供应商名称' })
  supplierName: string;

  @Column({ name: 'material_id', type: 'bigint', comment: '物料id' })
  materialId: number;

  @Column({ name: 'material_code', length: 50, nullable: true, comment: '物料编码' })
  materialCode: string;

  @Column({ name: 'material_name', length: 150, nullable: true, comment: '物料名称' })
  materialName: string;

  @Column({
    name: 'inspect_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '送检数量',
  })
  inspectQty: number;

  @Column({
    name: 'sample_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '抽检数量',
  })
  sampleQty: number;

  @Index()
  @Column({
    name: 'result',
    length: 20,
    default: 'PENDING',
    comment: 'PENDING待检 PASS合格 CONCEDED让步接收 REJECT退货',
  })
  result: string;

  @Column({ name: 'inspector_id', type: 'bigint', nullable: true, comment: '检验人id' })
  inspectorId: number;

  @Column({ name: 'inspect_time', type: 'datetime', nullable: true, comment: '检验时间' })
  inspectTime: Date;

  @Column({ name: 'remark', length: 500, nullable: true, comment: '检验备注' })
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

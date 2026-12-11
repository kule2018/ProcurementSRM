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
 * 框架协议明细。remaining_qty 为当前可呼叫余量，呼叫/取消时做条件更新。
 */
@Entity('srm_agreement_item')
export class SrmAgreementItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'agreement_id', type: 'bigint', comment: '协议id' })
  agreementId: number;

  @Column({ name: 'material_id', type: 'bigint', comment: '物料id' })
  materialId: number;

  @Column({ name: 'material_code', length: 50, nullable: true, comment: '物料编码' })
  materialCode: string;

  @Column({ name: 'material_name', length: 150, nullable: true, comment: '物料名称' })
  materialName: string;

  @Column({
    name: 'unit_price',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '协议单价',
  })
  unitPrice: number;

  @Column({ name: 'currency', length: 10, default: 'CNY', comment: '币种' })
  currency: string;

  @Column({
    name: 'min_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    nullable: true,
    comment: '单次最小呼叫量',
  })
  minQty: number;

  @Column({
    name: 'max_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    nullable: true,
    comment: '单次最大呼叫量',
  })
  maxQty: number;

  @Column({
    name: 'remaining_qty',
    type: 'decimal',
    precision: 18,
    scale: 4,
    default: 0,
    comment: '剩余可呼叫数量',
  })
  remainingQty: number;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

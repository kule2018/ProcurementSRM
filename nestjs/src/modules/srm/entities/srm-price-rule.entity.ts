import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('srm_price_rule')
export class SrmPriceRule {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ length: 50 })
  ruleCode: string;

  @Column({ length: 100 })
  ruleName: string;

  @Column({
    length: 30,
    comment:
      'ABOVE_PRICE_BOOK高于价目表/BELOW_HISTORY低于历史价/DEVIATION_AVG偏离均价/ABSOLUTE_LIMIT绝对上限',
  })
  ruleType: string;

  @Column({
    length: 20,
    default: 'ALL',
    comment: 'ALL全部/MATERIAL物料/CATEGORY物料分类/SUPPLIER供应商',
  })
  scopeType: string;

  @Column({ type: 'bigint', nullable: true })
  scopeId: number;

  @Column({ length: 100, nullable: true })
  scopeName: string;

  @Column({ name: 'threshold_rate', type: 'decimal', precision: 10, scale: 4, nullable: true })
  thresholdRate: number;

  @Column({ name: 'threshold_amount', type: 'decimal', precision: 18, scale: 2, nullable: true })
  thresholdAmount: number;

  @Column({ length: 10, default: 'WARN', comment: 'WARN警告不阻断/ERROR阻断' })
  severity: string;

  @Column({ type: 'tinyint', default: 1 })
  status: number;

  @Column({ length: 500, nullable: true })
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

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
 * 需求汇总请购合并单。
 * 状态：DRAFT 草稿 / MERGED 已合并转询价 / CANCELLED 已取消。
 */
@Entity('srm_request_merge')
export class SrmRequestMerge {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'merge_no', length: 32, comment: '汇总单号' })
  mergeNo: string;

  @Column({ name: 'title', length: 150, comment: '汇总标题' })
  title: string;

  @Column({
    name: 'status',
    length: 20,
    default: 'DRAFT',
    comment: 'DRAFT/MERGED/CANCELLED',
  })
  status: string;

  @Column({ name: 'creator_id', type: 'bigint', nullable: true, comment: '创建人id' })
  creatorId: number;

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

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
 * 合同签章与归档记录。
 * signMethod：UPLOAD 上传件 / EXTERNAL 外部电子签。
 * status：PENDING 待签署 / SIGNED 已签署 / VOID 已作废。
 */
@Entity('srm_contract_signature')
export class SrmContractSignature {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'contract_id', type: 'bigint', comment: '合同id' })
  contractId: number;

  @Column({ name: 'contract_no', length: 32, nullable: true, comment: '合同编号快照' })
  contractNo: string;

  @Column({ name: 'signer_name', length: 50, nullable: true, comment: '签署人姓名' })
  signerName: string;

  @Column({ name: 'signer_user_id', type: 'bigint', nullable: true, comment: '签署人用户id' })
  signerUserId: number;

  @Column({
    name: 'sign_method',
    length: 20,
    default: 'UPLOAD',
    comment: 'UPLOAD/EXTERNAL',
  })
  signMethod: string;

  @Column({ name: 'sign_file_url', length: 500, nullable: true, comment: '签章文件地址' })
  signFileUrl: string;

  @Column({ name: 'signed_at', type: 'datetime', nullable: true, comment: '签署时间' })
  signedAt: Date;

  @Column({
    name: 'status',
    length: 20,
    default: 'PENDING',
    comment: 'PENDING/SIGNED/VOID',
  })
  status: string;

  @Column({ name: 'archive_no', length: 32, nullable: true, comment: '归档编号' })
  archiveNo: string;

  @Column({ name: 'archive_url', length: 500, nullable: true, comment: '归档文件地址' })
  archiveUrl: string;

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

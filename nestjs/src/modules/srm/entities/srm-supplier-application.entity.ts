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
 * 供应商自助注册 / 准入申请。
 *
 * 申请通过后由 SupplierOnboardingService 自动创建供应商档案与门户账号。
 */
@Entity('srm_supplier_application')
export class SrmSupplierApplication {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index({ unique: true })
  @Column({ name: 'application_no', length: 32, comment: '申请单号' })
  applicationNo: string;

  @Column({ name: 'company_name', length: 150, comment: '企业名称' })
  companyName: string;

  @Index()
  @Column({ name: 'credit_code', length: 50, comment: '统一社会信用代码' })
  creditCode: string;

  @Column({ name: 'address', length: 255, nullable: true, comment: '企业地址' })
  address: string;

  @Column({ name: 'contact_name', length: 50, comment: '联系人' })
  contactName: string;

  @Column({ name: 'contact_phone', length: 20, comment: '联系电话' })
  contactPhone: string;

  @Column({ name: 'email', length: 100, nullable: true, comment: '联系邮箱' })
  email: string;

  @Column({ name: 'business_scope', length: 500, nullable: true, comment: '经营范围' })
  businessScope: string;

  @Column({
    name: 'qualification_files',
    length: 1000,
    nullable: true,
    comment: '资质文件，JSON 数组字符串',
  })
  qualificationFiles: string;

  @Index()
  @Column({
    name: 'status',
    length: 20,
    default: 'PENDING',
    comment: 'PENDING待审核 APPROVED已通过 REJECTED已驳回',
  })
  status: string;

  @Column({ name: 'remark', length: 500, nullable: true, comment: '备注/审核意见' })
  remark: string;

  @Column({ name: 'review_user_id', type: 'bigint', nullable: true, comment: '审核人id' })
  reviewUserId: number;

  @Column({ name: 'review_time', type: 'datetime', nullable: true, comment: '审核时间' })
  reviewTime: Date;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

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
 * 供应商协同消息：内部人员发给指定供应商的MESSAGE，或面向全部供应商的ANNOUNCEMENT。
 */
@Entity('srm_supplier_message')
export class SrmSupplierMessage {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'supplier_id', type: 'bigint', nullable: true, comment: '接收供应商id，公告为null' })
  supplierId: number;

  @Column({ name: 'supplier_name', length: 150, nullable: true })
  supplierName: string;

  @Column({ name: 'from_user_id', type: 'bigint', nullable: true, comment: '发送人id，系统公告为null' })
  fromUserId: number;

  @Column({ name: 'title', length: 200 })
  title: string;

  @Column({ name: 'content', type: 'text', nullable: true })
  content: string;

  @Index()
  @Column({
    name: 'message_type',
    length: 20,
    default: 'MESSAGE',
    comment: 'MESSAGE/ANNOUNCEMENT',
  })
  messageType: string;

  @Index()
  @Column({
    name: 'read_status',
    length: 10,
    default: 'UNREAD',
    comment: 'UNREAD/READ',
  })
  readStatus: string;

  @Column({ name: 'reply_content', length: 1000, nullable: true })
  replyContent: string;

  @Column({ name: 'reply_time', type: 'datetime', nullable: true })
  replyTime: Date;

  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;

  @DeleteDateColumn({ name: 'deleted', type: 'datetime', nullable: true })
  deleted: Date;
}

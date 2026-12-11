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
 * 发票 OCR 识别记录。
 *
 * rawText 保存 OCR 原始文本；matchDetail 保存自动三单匹配产生的差异明细，
 * 例如 { orderNo: 'PO...', receiptAmount: 100, diffs: ['订单金额与发票金额不一致'] }。
 */
@Entity('srm_invoice_ocr')
export class SrmInvoiceOcr {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ name: 'invoice_id', type: 'bigint', nullable: true, comment: '关联 srm_invoice.id' })
  invoiceId: number;

  @Column({ name: 'file_name', length: 255, nullable: true, comment: '识别源文件名' })
  fileName: string;

  @Column({ name: 'raw_text', type: 'text', nullable: true, comment: 'OCR 原始文本' })
  rawText: string;

  @Column({ name: 'supplier_name', length: 150, nullable: true })
  supplierName: string;

  @Index()
  @Column({ name: 'invoice_no', length: 64, nullable: true, comment: '识别出的发票号码' })
  invoiceNo: string;

  @Column({ name: 'invoice_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  invoiceAmount: number;

  @Column({ name: 'tax_amount', type: 'decimal', precision: 18, scale: 2, default: 0 })
  taxAmount: number;

  @Column({ name: 'invoice_date', type: 'date', nullable: true })
  invoiceDate: Date;

  @Index()
  @Column({
    name: 'status',
    length: 20,
    default: 'PENDING',
    comment: 'PENDING/MATCHED/DIFF/RESOLVED',
  })
  status: string;

  @Column({ name: 'matched_order_id', type: 'bigint', nullable: true, comment: '匹配到的采购订单id' })
  matchedOrderId: number;

  @Column({ name: 'match_detail', type: 'text', nullable: true, comment: '自动匹配差异明细(JSON字符串)' })
  matchDetail: string;

  @Column({ name: 'remark', length: 500, nullable: true })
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

/**
 * 一次性脚本：给参与多租户隔离的实体补上 tenantId 字段。
 * 用法：node tools/add-tenant-column.js
 * 幂等：已存在 tenantId 的文件会跳过。
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'src', 'modules', 'srm', 'entities');

/** 需要补 tenantId 的实体文件 */
const TARGETS = [
  'srm-supplier.entity.ts',
  'srm-supplier-qualification.entity.ts',
  'srm-material.entity.ts',
  'srm-material-category.entity.ts',
  'srm-price-book.entity.ts',
  'srm-purchase-request.entity.ts',
  'srm-purchase-request-item.entity.ts',
  'srm-inquiry.entity.ts',
  'srm-inquiry-item.entity.ts',
  'srm-inquiry-invite.entity.ts',
  'srm-quote.entity.ts',
  'srm-quote-item.entity.ts',
  'srm-contract.entity.ts',
  'srm-contract-file.entity.ts',
  'srm-purchase-order.entity.ts',
  'srm-purchase-order-item.entity.ts',
  'srm-receipt.entity.ts',
  'srm-receipt-item.entity.ts',
  'srm-inventory.entity.ts',
  'srm-inventory-txn.entity.ts',
  'srm-return.entity.ts',
  'srm-return-item.entity.ts',
  'srm-invoice.entity.ts',
  'srm-payment.entity.ts',
  'srm-reconciliation.entity.ts',
  'srm-purchase-plan.entity.ts',
  'srm-budget.entity.ts',
  'srm-flow-instance.entity.ts',
  'srm-flow-task.entity.ts',
  'srm-attachment.entity.ts',
  'srm-price-rule.entity.ts',
  'srm-auction.entity.ts',
  'srm-auction-bid.entity.ts',
];

const SNIPPET = `  @Column({ name: 'tenant_id', type: 'bigint', default: 0, comment: '租户id' })
  tenantId: number;

`;

let changed = 0;
let skipped = 0;
const missing = [];

for (const file of TARGETS) {
  const full = path.join(DIR, file);
  if (!fs.existsSync(full)) {
    missing.push(file);
    continue;
  }
  let src = fs.readFileSync(full, 'utf8');
  if (src.includes('tenantId')) {
    skipped += 1;
    continue;
  }
  // 插到 CreateDateColumn 之前
  const idx = src.indexOf('  @CreateDateColumn');
  if (idx === -1) {
    missing.push(file + ' (没有 CreateDateColumn)');
    continue;
  }
  src = src.slice(0, idx) + SNIPPET + src.slice(idx);
  fs.writeFileSync(full, src, 'utf8');
  changed += 1;
}

console.log(`完成：新增 ${changed} 个，跳过 ${skipped} 个`);
if (missing.length) {
  console.log('需要人工处理：');
  missing.forEach((m) => console.log('  - ' + m));
}

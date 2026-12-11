/**
 * 给业务列表页加「导出 Excel」按钮。
 * 只改结构不改行为，导出走后端 blob 接口。
 */
const fs = require('fs');
const path = require('path');
const VUE = path.resolve(__dirname, '..', '..', 'vue', 'src', 'views');

const targets = [
  { file: 'receipt/List.vue', url: '/fulfillment/receipt/export', name: '收货台账' },
  { file: 'order/List.vue', url: '/fulfillment/order/export', name: '采购订单' },
  { file: 'contract/List.vue', url: '/fulfillment/contract/export', name: '合同台账' },
  { file: 'sourcing/Inquiry.vue', url: '/sourcing/inquiry/export', name: '询价单' },
  { file: 'material/List.vue', url: '/srm/material/export', name: '物料档案' },
  { file: 'supplier/List.vue', url: '/srm/supplier/export', name: '供应商档案' },
];

for (const t of targets) {
  const p = path.join(VUE, t.file);
  let c = fs.readFileSync(p, 'utf8');

  // 1) 模板：在「查询」按钮前插入导出按钮
  const btnAnchor = '<button class="btn btn-primary" @click="load">🔍 查询</button>';
  if (!c.includes(btnAnchor)) {
    console.error('  !! 未找到查询按钮:', t.file);
    process.exitCode = 1;
    continue;
  }
  if (c.includes('@click="doExport"')) {
    console.log('  skip (已有导出):', t.file);
    continue;
  }
  c = c.replace(
    btnAnchor,
    `<button class="btn btn-primary" @click="load">🔍 查询</button>\n          <button class="btn" @click="doExport">📥 导出</button>`,
  );

  // 2) 脚本：引入导出工具并加方法
  const importAnchor = "import request from '@/utils/request'";
  if (!c.includes(importAnchor)) {
    console.error('  !! 未找到 request 导入:', t.file);
    process.exitCode = 1;
    continue;
  }
  c = c.replace(
    importAnchor,
    `${importAnchor}\nimport { exportExcel } from '@/utils/export'`,
  );

  // 在最后一个 </script> 前插入 doExport 方法
  const method = `
/** 导出当前查询条件下的台账 */
async function doExport() {
  const { page, pageSize, ...rest } = query.value
  await exportExcel('${t.url}', rest, '${t.name}')
}
`;
  const idx = c.lastIndexOf('</script>');
  c = c.slice(0, idx) + method + '\n' + c.slice(idx);

  fs.writeFileSync(p, c, 'utf8');
  console.log('  patched:', t.file);
}
console.log('done');

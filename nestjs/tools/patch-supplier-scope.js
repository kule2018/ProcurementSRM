const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', 'src', 'modules', 'srm');

const f = 'supplier.service.ts';
let c = fs.readFileSync(path.join(ROOT, f), 'utf8');

c = c.replace(
  '    buyerId?: number;\n  }) {',
  '    buyerId?: number;\n  }, user?: LoginUser) {',
);

c = c.replace(
  "    if (query.buyerId) qb.andWhere('s.buyerId = :buyerId', { buyerId: query.buyerId });\n\n    const [list, total] = await qb",
  "    if (query.buyerId) qb.andWhere('s.buyerId = :buyerId', { buyerId: query.buyerId });\n    if (user) {\n      this.dataScope.apply(qb, 's', user, ['buyer_id']);\n    }\n\n    const [list, total] = await qb",
);

c = c.replace(
  "  async detail(id: number) {\n    const supplier = await this.repo.findOne({ where: { id } });\n    if (!supplier) throw new NotFoundException('供应商不存在');",
  "  async detail(id: number, user?: LoginUser) {\n    const supplier = await this.repo.findOne({ where: { id } });\n    if (!supplier) throw new NotFoundException('供应商不存在');\n    if (user && !this.dataScope.canOperate(user, [supplier.buyerId])) {\n      throw new NotFoundException('供应商不存在');\n    }",
);

fs.writeFileSync(path.join(ROOT, f), c, 'utf8');

const hits = c.split('\n').filter((l) => /dataScope|user\?: LoginUser/.test(l));
console.log('supplier.service.ts 命中行:\n' + hits.map((h) => '  ' + h.trim()).join('\n'));

/**
 * 一次性代码改造脚本：为各业务 Service 落地数据权限。
 * 用完即弃，不参与运行时。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', 'src', 'modules', 'srm');

function read(f) {
  return fs.readFileSync(path.join(ROOT, f), 'utf8');
}
function write(f, c) {
  fs.writeFileSync(path.join(ROOT, f), c, 'utf8');
  console.log('  patched:', f);
}
function must(cond, msg) {
  if (!cond) {
    console.error('  !! 未命中：', msg);
    process.exitCode = 1;
  }
}

// ---------------------------------------------------------------- 采购申请
{
  const f = 'purchase-request.service.ts';
  let c = read(f);

  // 注入 DataScopeService
  must(c.includes("import { NO_PREFIX } from '../../common/constants';"), 'request import constants');
  c = c.replace(
    "import { NO_PREFIX } from '../../common/constants';",
    "import { NO_PREFIX } from '../../common/constants';\nimport { DataScopeService } from '../../common/data-scope';",
  );
  must(c.includes('private readonly dataScope: DataScopeService,'), 'request ctor inject');
  c = c.replace(
    '    private readonly dataSource: DataSource,\n  ) {}',
    '    private readonly dataSource: DataSource,\n    private readonly dataScope: DataScopeService,\n  ) {}',
  );

  // page：加 user 参数与过滤
  must(c.includes('applicantId?: number;\n  }) {'), 'request page sig');
  c = c.replace(
    'applicantId?: number;\n  }) {',
    'applicantId?: number;\n  }, user?: LoginUser) {',
  );
  must(c.includes("qb.andWhere('r.applicantId = :aid', { aid: query.applicantId });\n    }"), 'request page where');
  c = c.replace(
    "qb.andWhere('r.applicantId = :aid', { aid: query.applicantId });\n    }",
    "qb.andWhere('r.applicantId = :aid', { aid: query.applicantId });\n    }\n    if (user) {\n      this.dataScope.apply(qb, 'r', user, ['buyer_id'], ['applicant_id']);\n    }",
  );

  // detail：越权抛 404
  must(c.includes("async detail(id: number) {\n    const request = await this.repo.findOne({ where: { id } });\n    if (!request) throw new NotFoundException('采购申请不存在');"), 'request detail');
  c = c.replace(
    "async detail(id: number) {\n    const request = await this.repo.findOne({ where: { id } });\n    if (!request) throw new NotFoundException('采购申请不存在');",
    "async detail(id: number, user?: LoginUser) {\n    const request = await this.repo.findOne({ where: { id } });\n    if (!request) throw new NotFoundException('采购申请不存在');\n    if (user && !this.dataScope.canOperate(user, [request.buyerId, request.applicantId])) {\n      throw new NotFoundException('采购申请不存在');\n    }",
  );

  write(f, c);
}

// ---------------------------------------------------------------- 询价
{
  const f = 'inquiry.service.ts';
  let c = read(f);

  must(c.includes("import { round2 } from './purchase-request.service';"), 'inquiry import round2');
  c = c.replace(
    "import { round2 } from './purchase-request.service';",
    "import { round2 } from './purchase-request.service';\nimport { DataScopeService } from '../../common/data-scope';",
  );
  must(c.includes('    private readonly config: ConfigService,\n  ) {}'), 'inquiry ctor');
  c = c.replace(
    '    private readonly config: ConfigService,\n  ) {}',
    '    private readonly config: ConfigService,\n    private readonly dataScope: DataScopeService,\n  ) {}',
  );

  // page
  must(c.includes('buyerId?: number;\n  }) {\n    const page = Number(query.page ?? 1);'), 'inquiry page sig');
  c = c.replace(
    'buyerId?: number;\n  }) {\n    const page = Number(query.page ?? 1);',
    'buyerId?: number;\n  }, user?: LoginUser) {\n    const page = Number(query.page ?? 1);',
  );
  must(c.includes("if (query.buyerId) qb.andWhere('i.buyerId = :buyerId', { buyerId: query.buyerId });\n    const [list, total] = await qb"), 'inquiry page where');
  c = c.replace(
    "if (query.buyerId) qb.andWhere('i.buyerId = :buyerId', { buyerId: query.buyerId });\n    const [list, total] = await qb",
    "if (query.buyerId) qb.andWhere('i.buyerId = :buyerId', { buyerId: query.buyerId });\n    if (user) {\n      this.dataScope.apply(qb, 'i', user, ['buyer_id']);\n    }\n    const [list, total] = await qb",
  );

  // detail
  must(c.includes("async detail(id: number) {\n    const inquiry = await this.repo.findOne({ where: { id } });\n    if (!inquiry) throw new NotFoundException('询价单不存在');"), 'inquiry detail');
  c = c.replace(
    "async detail(id: number) {\n    const inquiry = await this.repo.findOne({ where: { id } });\n    if (!inquiry) throw new NotFoundException('询价单不存在');",
    "async detail(id: number, user?: LoginUser) {\n    const inquiry = await this.repo.findOne({ where: { id } });\n    if (!inquiry) throw new NotFoundException('询价单不存在');\n    if (user && !this.dataScope.canOperate(user, [inquiry.buyerId])) {\n      throw new NotFoundException('询价单不存在');\n    }",
  );

  write(f, c);
}

// ---------------------------------------------------------------- 合同
{
  const f = 'contract.service.ts';
  let c = read(f);

  must(c.includes("import { round2 } from './purchase-request.service';"), 'contract import round2');
  c = c.replace(
    "import { round2 } from './purchase-request.service';",
    "import { round2 } from './purchase-request.service';\nimport { DataScopeService } from '../../common/data-scope';",
  );

  write(f, c);
  console.log('  (contract) 需手工确认构造器与 page/detail 位置');
}

// ---------------------------------------------------------------- 订单
{
  const f = 'order.service.ts';
  let c = read(f);

  must(c.includes("import { round2 } from './purchase-request.service';"), 'order import round2');
  c = c.replace(
    "import { round2 } from './purchase-request.service';",
    "import { round2 } from './purchase-request.service';\nimport { DataScopeService } from '../../common/data-scope';",
  );
  must(c.includes('    private readonly dataSource: DataSource,\n  ) {}'), 'order ctor');
  c = c.replace(
    '    private readonly dataSource: DataSource,\n  ) {}',
    '    private readonly dataSource: DataSource,\n    private readonly dataScope: DataScopeService,\n  ) {}',
  );

  must(c.includes('buyerId?: number;\n  }) {\n    const page = Number(query.page ?? 1);'), 'order page sig');
  c = c.replace(
    'buyerId?: number;\n  }) {\n    const page = Number(query.page ?? 1);',
    'buyerId?: number;\n  }, user?: LoginUser) {\n    const page = Number(query.page ?? 1);',
  );
  must(c.includes("if (query.buyerId) qb.andWhere('o.buyerId = :buyerId', { buyerId: query.buyerId });\n    const [list, total] = await qb"), 'order page where');
  c = c.replace(
    "if (query.buyerId) qb.andWhere('o.buyerId = :buyerId', { buyerId: query.buyerId });\n    const [list, total] = await qb",
    "if (query.buyerId) qb.andWhere('o.buyerId = :buyerId', { buyerId: query.buyerId });\n    if (user) {\n      this.dataScope.apply(qb, 'o', user, ['buyer_id']);\n    }\n    const [list, total] = await qb",
  );

  must(c.includes("async detail(id: number) {\n    const order = await this.repo.findOne({ where: { id } });\n    if (!order) throw new NotFoundException('采购订单不存在');"), 'order detail');
  c = c.replace(
    "async detail(id: number) {\n    const order = await this.repo.findOne({ where: { id } });\n    if (!order) throw new NotFoundException('采购订单不存在');",
    "async detail(id: number, user?: LoginUser) {\n    const order = await this.repo.findOne({ where: { id } });\n    if (!order) throw new NotFoundException('采购订单不存在');\n    if (user && !this.dataScope.canOperate(user, [order.buyerId])) {\n      throw new NotFoundException('采购订单不存在');\n    }",
  );

  write(f, c);
}

// ---------------------------------------------------------------- 收货
{
  const f = 'receipt.service.ts';
  let c = read(f);

  must(c.includes("import { round2 } from './purchase-request.service';"), 'receipt import round2');
  c = c.replace(
    "import { round2 } from './purchase-request.service';",
    "import { round2 } from './purchase-request.service';\nimport { DataScopeService } from '../../common/data-scope';",
  );

  write(f, c);
  console.log('  (receipt) 需手工确认构造器与 page/detail 位置');
}

console.log('done');

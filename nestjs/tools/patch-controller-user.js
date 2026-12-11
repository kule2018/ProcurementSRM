/**
 * 把当前登录用户传入各 Service 的列表/详情方法，实现数据权限过滤。
 * 同时给价目表（material.service.ts）补数据权限。
 */
const fs = require('fs');
const path = require('path');
const SRM = path.resolve(__dirname, '..', 'src', 'modules', 'srm');

function read(f) {
  return fs.readFileSync(path.join(SRM, f), 'utf8');
}
function write(f, c) {
  fs.writeFileSync(path.join(SRM, f), c, 'utf8');
  console.log('  patched:', f);
}
function rep(c, from, to, label) {
  if (!c.includes(from)) {
    console.error('  !! 未命中:', label);
    process.exitCode = 1;
    return c;
  }
  return c.replace(from, to);
}

// -------------------------------------------------- 主数据 Controller
{
  const f = 'srm.controller.ts';
  let c = read(f);

  c = rep(
    c,
    "  async supplierPage(@Query() query: any) {\n    return ApiResult.ok(await this.supplierService.page(query));\n  }",
    "  async supplierPage(@Query() query: any, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.supplierService.page(query, user));\n  }",
    'supplierPage',
  );
  c = rep(
    c,
    "  async supplierDetail(@Param('id', ParseIntPipe) id: number) {\n    return ApiResult.ok(await this.supplierService.detail(id));\n  }",
    "  async supplierDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.supplierService.detail(id, user));\n  }",
    'supplierDetail',
  );
  c = rep(
    c,
    "import { OperLog } from '../../common/oper-log.decorator';",
    "import { OperLog } from '../../common/oper-log.decorator';\nimport { CurrentUser, LoginUser } from '../auth/current-user.decorator';",
    'current user import',
  );

  write(f, c);
}

// -------------------------------------------------- 寻源 Controller
{
  const f = 'sourcing.controller.ts';
  let c = read(f);

  c = rep(
    c,
    "  async requestPage(@Query() query: any) {\n    return ApiResult.ok(await this.requestService.page(query));\n  }",
    "  async requestPage(@Query() query: any, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.requestService.page(query, user));\n  }",
    'requestPage',
  );
  c = rep(
    c,
    "  async requestDetail(@Param('id', ParseIntPipe) id: number) {\n    return ApiResult.ok(await this.requestService.detail(id));\n  }",
    "  async requestDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.requestService.detail(id, user));\n  }",
    'requestDetail',
  );
  c = rep(
    c,
    "  async inquiryPage(@Query() query: any) {\n    return ApiResult.ok(await this.inquiryService.page(query));\n  }",
    "  async inquiryPage(@Query() query: any, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.inquiryService.page(query, user));\n  }",
    'inquiryPage',
  );
  c = rep(
    c,
    "  async inquiryDetail(@Param('id', ParseIntPipe) id: number) {\n    return ApiResult.ok(await this.inquiryService.detail(id));\n  }",
    "  async inquiryDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.inquiryService.detail(id, user));\n  }",
    'inquiryDetail',
  );

  write(f, c);
}

// -------------------------------------------------- 履约 Controller
{
  const f = 'fulfillment.controller.ts';
  let c = read(f);

  c = rep(
    c,
    "  async contractPage(@Query() query: any) {\n    return ApiResult.ok(await this.contractService.page(query));\n  }",
    "  async contractPage(@Query() query: any, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.contractService.page(query, user));\n  }",
    'contractPage',
  );
  c = rep(
    c,
    "  async contractDetail(@Param('id', ParseIntPipe) id: number) {\n    return ApiResult.ok(await this.contractService.detail(id));\n  }",
    "  async contractDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.contractService.detail(id, user));\n  }",
    'contractDetail',
  );
  c = rep(
    c,
    "  async orderPage(@Query() query: any) {\n    return ApiResult.ok(await this.orderService.page(query));\n  }",
    "  async orderPage(@Query() query: any, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.orderService.page(query, user));\n  }",
    'orderPage',
  );
  c = rep(
    c,
    "  async orderDetail(@Param('id', ParseIntPipe) id: number) {\n    return ApiResult.ok(await this.orderService.detail(id));\n  }",
    "  async orderDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.orderService.detail(id, user));\n  }",
    'orderDetail',
  );
  c = rep(
    c,
    "  async receiptPage(@Query() query: any) {\n    return ApiResult.ok(await this.receiptService.page(query));\n  }",
    "  async receiptPage(@Query() query: any, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.receiptService.page(query, user));\n  }",
    'receiptPage',
  );
  c = rep(
    c,
    "  async receiptDetail(@Param('id', ParseIntPipe) id: number) {\n    return ApiResult.ok(await this.receiptService.detail(id));\n  }",
    "  async receiptDetail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: LoginUser) {\n    return ApiResult.ok(await this.receiptService.detail(id, user));\n  }",
    'receiptDetail',
  );

  write(f, c);
}

// -------------------------------------------------- 价目表数据权限
{
  const f = 'material.service.ts';
  let c = read(f);

  c = rep(
    c,
    "import { LoginUser } from '../../common/current-user.decorator';",
    "import { LoginUser } from '../../common/current-user.decorator';\nimport { DataScopeService } from '../../common/data-scope';",
    'material import',
  );

  write(f, c);
  console.log('  (material) 需手工确认 pricePage 与构造器');
}

console.log('done');

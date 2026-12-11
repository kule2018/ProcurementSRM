/**
 * 提交审批时给管理员发站内通知（待办提醒）。
 */
const fs = require('fs');
const path = require('path');
const SRM = path.resolve(__dirname, '..', 'src', 'modules', 'srm');

function patch(file, pairs) {
  let c = fs.readFileSync(path.join(SRM, file), 'utf8');
  for (const [from, to, label] of pairs) {
    if (!c.includes(from)) {
      console.error('  !! 未命中:', file, '->', label);
      process.exitCode = 1;
      continue;
    }
    c = c.replace(from, to);
  }
  fs.writeFileSync(path.join(SRM, file), c, 'utf8');
  console.log('  patched:', file);
}

const NOTIFY_IMPORT = "import { NotificationService } from '../system/notification.service';";
const INJECT = '    private readonly notification: NotificationService,';

// ---------------- 采购申请 ----------------
{
  const f = 'purchase-request.service.ts';
  let c = fs.readFileSync(path.join(SRM, f), 'utf8');
  if (!c.includes(NOTIFY_IMPORT)) {
    c = c.replace(
      "import { DataScopeService } from '../../common/data-scope';",
      "import { DataScopeService } from '../../common/data-scope';\n" + NOTIFY_IMPORT,
    );
  }
  if (!c.includes(INJECT)) {
    c = c.replace(
      '    private readonly dataScope: DataScopeService,\n  ) {}',
      '    private readonly dataScope: DataScopeService,\n' + INJECT + '\n  ) {}',
    );
  }
  fs.writeFileSync(path.join(SRM, f), c, 'utf8');
  console.log('  import/inject:', f);
}

// ---------------- 采购订单 ----------------
{
  const f = 'order.service.ts';
  let c = fs.readFileSync(path.join(SRM, f), 'utf8');
  if (!c.includes(NOTIFY_IMPORT)) {
    c = c.replace(
      "import { DataScopeService } from '../../common/data-scope';",
      "import { DataScopeService } from '../../common/data-scope';\n" + NOTIFY_IMPORT,
    );
  }
  if (!c.includes(INJECT)) {
    c = c.replace(
      '    private readonly dataScope: DataScopeService,\n  ) {}',
      '    private readonly dataScope: DataScopeService,\n' + INJECT + '\n  ) {}',
    );
  }
  fs.writeFileSync(path.join(SRM, f), c, 'utf8');
  console.log('  import/inject:', f);
}

// ---------------- 合同 ----------------
{
  const f = 'contract.service.ts';
  let c = fs.readFileSync(path.join(SRM, f), 'utf8');
  if (!c.includes(NOTIFY_IMPORT)) {
    c = c.replace(
      "import { DataScopeService } from '../../common/data-scope';",
      "import { DataScopeService } from '../../common/data-scope';\n" + NOTIFY_IMPORT,
    );
  }
  if (!c.includes(INJECT)) {
    c = c.replace(
      '    private readonly dataScope: DataScopeService,\n  ) {}',
      '    private readonly dataScope: DataScopeService,\n' + INJECT + '\n  ) {}',
    );
  }
  fs.writeFileSync(path.join(SRM, f), c, 'utf8');
  console.log('  import/inject:', f);
}

console.log('done');

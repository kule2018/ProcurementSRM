/**
 * 审批动作的管理员双重校验。
 * 文档承诺「审批动作只开放给超级管理员」，权限装饰器只是第一道门，
 * Service 层必须再校验一次，避免越权直接调接口。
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

// 采购申请：审批 / 驳回
patch('purchase-request.service.ts', [
  [
    "  async approve(id: number, remark: string, user: LoginUser) {\n    const request = await this.repo.findOne({ where: { id } });\n    if (!request) throw new NotFoundException('采购申请不存在');",
    "  async approve(id: number, remark: string, user: LoginUser) {\n    if (!user.isAdmin) {\n      throw new BusinessException('只有超级管理员可以审批采购申请');\n    }\n    const request = await this.repo.findOne({ where: { id } });\n    if (!request) throw new NotFoundException('采购申请不存在');",
    'request approve',
  ],
  [
    "  async reject(id: number, remark: string, user: LoginUser) {\n    const request = await this.repo.findOne({ where: { id } });\n    if (!request) throw new NotFoundException('采购申请不存在');",
    "  async reject(id: number, remark: string, user: LoginUser) {\n    if (!user.isAdmin) {\n      throw new BusinessException('只有超级管理员可以驳回采购申请');\n    }\n    const request = await this.repo.findOne({ where: { id } });\n    if (!request) throw new NotFoundException('采购申请不存在');",
    'request reject',
  ],
]);

// 采购订单：审批 / 驳回
patch('order.service.ts', [
  [
    "  async approve(id: number, remark: string, user: LoginUser) {\n    const order = await this.repo.findOne({ where: { id } });\n    if (!order) throw new NotFoundException('采购订单不存在');",
    "  async approve(id: number, remark: string, user: LoginUser) {\n    if (!user.isAdmin) {\n      throw new BusinessException('只有超级管理员可以审批采购订单');\n    }\n    const order = await this.repo.findOne({ where: { id } });\n    if (!order) throw new NotFoundException('采购订单不存在');",
    'order approve',
  ],
  [
    "  async reject(id: number, remark: string, user: LoginUser) {\n    const order = await this.repo.findOne({ where: { id } });\n    if (!order) throw new NotFoundException('采购订单不存在');",
    "  async reject(id: number, remark: string, user: LoginUser) {\n    if (!user.isAdmin) {\n      throw new BusinessException('只有超级管理员可以驳回采购订单');\n    }\n    const order = await this.repo.findOne({ where: { id } });\n    if (!order) throw new NotFoundException('采购订单不存在');",
    'order reject',
  ],
]);

// 合同：审批
patch('contract.service.ts', [
  [
    "  async approve(id: number, user: LoginUser) {\n    const contract = await this.repo.findOne({ where: { id } });\n    if (!contract) throw new NotFoundException('合同不存在');",
    "  async approve(id: number, user: LoginUser) {\n    if (!user.isAdmin) {\n      throw new BusinessException('只有超级管理员可以审批合同');\n    }\n    const contract = await this.repo.findOne({ where: { id } });\n    if (!contract) throw new NotFoundException('合同不存在');",
    'contract approve',
  ],
]);

console.log('done');

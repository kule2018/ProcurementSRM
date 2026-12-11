/**
 * 种子脚本：幂等初始化演示数据与演示账号密码。
 *
 * 为什么需要：srm.sql 里硬编码的 bcrypt 散列容易写错，
 * 导致所有人都登录不进来。这个脚本用实时 hash 兜底。
 *
 * 用法：
 *   node tools/seed.js            # 补齐演示数据 + 重置演示账号密码为 123456
 *   node tools/seed.js --password=你的新密码
 *
 * 幂等：可重复执行，不会产生重复数据。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

const cfg = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '123456',
  database: process.env.DB_DATABASE || 'srm',
  charset: 'utf8mb4',
};

const argPw = (process.argv.find((a) => a.startsWith('--password=')) || '').split('=')[1];
const PASSWORD = argPw || '123456';

const DEMO_USERS = [
  { username: 'admin', nickname: '系统管理员', isAdmin: 1 },
  { username: 'buyer01', nickname: '张采购', isAdmin: 0 },
  { username: 'buyer02', nickname: '李采购', isAdmin: 0 },
  { username: 'user01', nickname: '王生产', isAdmin: 0 },
];

async function main() {
  const conn = await mysql.createConnection(cfg);
  const hash = await bcrypt.hash(PASSWORD, 10);

  console.log(`[seed] 数据库: ${cfg.user}@${cfg.host}:${cfg.port}/${cfg.database}`);
  console.log(`[seed] 演示账号密码将重置为: ${PASSWORD}`);
  console.log(`[seed] bcrypt hash: ${hash}`);

  for (const u of DEMO_USERS) {
    const [rows] = await conn.execute(
      'SELECT id FROM sys_user WHERE username = ? AND deleted IS NULL LIMIT 1',
      [u.username],
    );
    if (rows.length) {
      await conn.execute('UPDATE sys_user SET password = ? WHERE id = ?', [hash, rows[0].id]);
      console.log(`[seed] 已重置密码: ${u.username}`);
    } else {
      await conn.execute(
        'INSERT INTO sys_user (username, password, nickname, status, is_admin, create_time, update_time)' +
          ' VALUES (?, ?, ?, 1, ?, NOW(), NOW())',
        [u.username, hash, u.nickname, u.isAdmin],
      );
      console.log(`[seed] 已创建账号: ${u.username}`);
    }
  }

  // 补齐配置项（幂等 upsert）
  const configs = [
    ['srm.name', 'SRM 采购协同', '系统名称', 'basic'],
    ['srm.company.name', '示例制造有限公司', '企业名称', 'basic'],
    ['srm.login.maxFailCount', '5', '登录失败最大次数', 'security'],
    ['srm.login.lockMinutes', '15', '账号锁定分钟数', 'security'],
    ['srm.password.minLength', '6', '密码最小长度', 'security'],
    ['srm.session.timeoutMinutes', '120', '会话超时分钟数', 'security'],
    ['srm.approval.defaultDays', '3', '默认审批时限(天)', 'workflow'],
    ['srm.notify.quoteDeadlineHours', '24', '报价截止预警提前小时数', 'notify'],
  ];
  for (const [k, v, name, group] of configs) {
    await conn.execute(
      'INSERT INTO sys_config (config_key, config_value, config_name, config_group, create_time, update_time)' +
        ' VALUES (?, ?, ?, ?, NOW(), NOW())' +
        ' ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), config_name = VALUES(config_name),' +
        ' config_group = VALUES(config_group), update_time = NOW()',
      [k, v, name, group],
    );
  }
  console.log(`[seed] 已同步 ${configs.length} 项系统参数`);

  await conn.end();
  console.log('[seed] 完成');
}

main().catch((e) => {
  console.error('[seed] 失败:', e.message);
  process.exit(1);
});

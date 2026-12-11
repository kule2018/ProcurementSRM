/**
 * 生成 bcrypt 密码散列（用于 srm.sql 演示数据）。
 * 用法：node tools/gen-hash.js 123456
 */
const bcrypt = require('bcryptjs');

const plain = process.argv[2] || '123456';
const hash = bcrypt.hashSync(plain, 10);

console.log('plain :', plain);
console.log('hash  :', hash);
console.log('verify:', bcrypt.compareSync(plain, hash));
console.log('wrong :', bcrypt.compareSync('wrongpass', hash));

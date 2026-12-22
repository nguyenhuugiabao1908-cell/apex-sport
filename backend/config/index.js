const { createPool } = require('../database/db');
const { createApp } = require('../app');

function readConfig(env = process.env) {
  for (const key of ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'RESET_SECRET']) {
    if (!env[key]) throw new Error('Thiếu biến môi trường ' + key + '.');
  }
  if (env.RESET_SECRET.length < 32) throw new Error('RESET_SECRET cần ít nhất 32 ký tự.');
  if (!['127.0.0.1','localhost','::1'].includes(env.DB_HOST)) throw new Error('Đồ án dùng MySQL trên máy; DB_HOST cần là 127.0.0.1 hoặc localhost.');
  const port = Number(env.DB_PORT || 3306);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error('DB_PORT không hợp lệ.');
  return { resetSecret: env.RESET_SECRET, demoResetCodes: env.DEMO_RESET_CODES === 'true',
    database: { host: env.DB_HOST, port, user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME,
      connectionLimit: 8 } };
}
function createRuntime(env = process.env) {
  const config = readConfig(env), pool = createPool(config.database);
  const app = createApp({ pool, resetSecret: config.resetSecret, demoResetCodes: config.demoResetCodes });
  return { app, pool, config };
}
module.exports = { readConfig, createRuntime };

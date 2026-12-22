const mysql = require('mysql2/promise');

function createPool(config) {
  const pool = mysql.createPool({ host: config.host, port: Number(config.port || 3306), user: config.user,
    password: config.password, database: config.database, ssl: config.ssl, connectionLimit: config.connectionLimit || 8, queueLimit: 100,
    maxIdle: 1, idleTimeout: 5000, enableKeepAlive: true, connectTimeout: 10000,
    waitForConnections: true, decimalNumbers: true, charset: 'utf8mb4', timezone: 'Z' });
  pool.on('connection', connection => connection.query("SET time_zone = '+00:00'"));
  return pool;
}
async function transaction(pool, action) {
  const db = await pool.getConnection();
  try { await db.beginTransaction(); const result = await action(db); await db.commit(); return result; }
  catch (error) { await db.rollback(); throw error; }
  finally { db.release(); }
}
module.exports = { createPool, transaction };

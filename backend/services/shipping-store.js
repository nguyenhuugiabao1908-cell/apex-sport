'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

const DEMO_SHIPPER_HASH = '$scrypt$N=16384,r=8,p=1$0ef05ca4cc9a696f2d54ad6d2f907374$64b2e064231b43268d07ef6bb19882ac7f6abab816546d92158c3ae4227608040194d2d877d363fd43c36703368618f8d41c1343375fa982c62b034e96e7bc60';

function createShippingStore(pool, { runtimeDir } = {}) {
  const storePath = path.join(runtimeDir || path.join(__dirname, '../runtime'), 'order-shipping.json');
  let nativeCols = null;
  let roleSeeded = false;

  async function isNative(db = pool) {
    if (nativeCols !== null) return nativeCols;
    const [cols] = await db.query("SHOW COLUMNS FROM orders LIKE 'delivery_proof_image'");
    nativeCols = cols.length > 0;
    return nativeCols;
  }

  async function ensureShipperRole(db = pool) {
    if (roleSeeded) return;
    await db.execute("INSERT IGNORE INTO roles (code, name) VALUES ('shipper', 'Nhân viên giao hàng')");
    await db.execute("INSERT IGNORE INTO permissions (code, name) VALUES ('shipping.manage', 'Nhận đơn vận chuyển, cập nhật giao hàng và tải ảnh xác nhận')");
    await db.execute("INSERT IGNORE INTO role_permissions (role_code, permission_code) VALUES ('shipper', 'dashboard.access'), ('shipper', 'shipping.manage'), ('shipper', 'profile.edit')");
    await db.execute(
      `INSERT INTO users (public_code, role_code, full_name, email, username, phone, password_hash)
       SELECT 'u_shipper_demo', 'shipper', 'Trần Quốc Bảo (Shipper SPX)', 'shipper@apexsport.vn', 'shipper', '0900000004', ?
       FROM DUAL WHERE NOT EXISTS (
         SELECT 1 FROM users WHERE public_code='u_shipper_demo' OR username='shipper' OR email='shipper@apexsport.vn'
       )`,
      [DEMO_SHIPPER_HASH]
    );
    roleSeeded = true;
  }

  async function readAll() {
    try {
      const raw = await fs.readFile(storePath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  async function writeAll(data) {
    await fs.mkdir(path.dirname(storePath), { recursive: true });
    const tmp = storePath + '.tmp-' + process.pid + '-' + Date.now();
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, storePath);
  }

  async function getMeta(orderId) {
    const all = await readAll();
    return all[String(orderId)] || null;
  }

  async function patchMeta(orderId, updater) {
    const all = await readAll();
    const key = String(orderId);
    const cur = all[key] || { extraHistory: [] };
    const next = typeof updater === 'function' ? updater(cur) : { ...cur, ...updater };
    all[key] = next;
    await writeAll(all);
    return next;
  }

  async function removeMeta(orderId) {
    const all = await readAll();
    const key = String(orderId);
    if (key in all) {
      delete all[key];
      await writeAll(all);
    }
  }

  function effectiveStatusCode(dbStatus, meta, paymentStatus = null, sqlPaymentExpiresAt = null) {
    if (dbStatus === 'cancelled' || dbStatus === 'completed') return dbStatus;
    const payExp = sqlPaymentExpiresAt || meta?.paymentExpiresAt || null;
    if (dbStatus === 'pending' && paymentStatus !== 'paid' && payExp) return 'awaiting_payment';
    if (dbStatus === 'pending') return 'pending';
    if (dbStatus === 'preparing' || dbStatus === 'handed_over') return dbStatus;
    if (meta && ['preparing', 'handed_over', 'shipping'].includes(meta.stage)) return meta.stage;
    return dbStatus;
  }

  return { isNative, ensureShipperRole, readAll, getMeta, patchMeta, removeMeta, effectiveStatusCode };
}

module.exports = { createShippingStore };

// Chuyển dữ liệu đang lưu tạm trong backend/runtime/*.json vào MySQL, sau khi đã chạy các bản 06-09.
// Chạy trong một transaction; file đã chuyển được cất vào thư mục lưu để không nhập lại lần sau.
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
const { createPool, transaction } = require('../database/db');

const runtimeDir = process.argv[2] || path.resolve(__dirname, '../runtime');
const archiveDir = process.argv[3] || path.resolve(__dirname, '../../_backup/runtime-da-chuyen');
const FILES = ['user-addresses.json', 'order-shipping.json', 'voucher-meta.json'];
const STATUSES = ['pending', 'preparing', 'handed_over', 'shipping', 'completed', 'cancelled'];

const read = name => {
  const file = path.join(runtimeDir, name);
  if (!fs.existsSync(file)) return {};
  const raw = fs.readFileSync(file, 'utf8').trim();
  return raw ? JSON.parse(raw) : {};
};
const time = value => value ? new Date(value) : null;

async function importAddresses(db) {
  let count = 0;
  for (const [userCode, list] of Object.entries(read('user-addresses.json'))) {
    const [users] = await db.execute('SELECT id FROM users WHERE public_code=?', [userCode]);
    if (!users[0] || !Array.isArray(list)) continue;
    const [existing] = await db.execute('SELECT id FROM user_addresses WHERE user_id=? LIMIT 1', [users[0].id]);
    if (existing.length) continue;
    for (const a of list) {
      await db.execute(`INSERT INTO user_addresses(public_code,user_id,recipient_name,recipient_phone,province_code,province_name,ward_code,ward_name,street_address,full_address,address_type,is_default)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        [a.id, users[0].id, a.name, a.phone, a.provinceCode || '', a.provinceName || '', a.wardCode || '', a.wardName || '',
          String(a.street || a.fullAddress).slice(0, 300), String(a.fullAddress).slice(0, 500), a.type === 'office' ? 'office' : 'home', Boolean(a.isDefault)]);
      count++;
    }
  }
  return count;
}

async function importShipping(db) {
  let count = 0;
  for (const [orderId, m] of Object.entries(read('order-shipping.json'))) {
    const [orders] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [orderId]);
    const order = orders[0];
    if (!order || !m) continue;
    const closed = order.status === 'completed' || order.status === 'cancelled';
    const status = !closed && ['preparing', 'handed_over', 'shipping'].includes(m.stage) ? m.stage : order.status;
    let shipperId = null;
    if (m.shipperCode) {
      const [sh] = await db.execute('SELECT id FROM users WHERE public_code=?', [m.shipperCode]);
      shipperId = sh[0]?.id || null;
    }
    await db.execute(`UPDATE orders SET status=?, tracking_code=?, shipper_id=?, confirmed_at=?, handed_over_at=?, shipping_started_at=?,
        shipper_delivered_at=?, auto_complete_at=?, payment_expires_at=?, delivery_proof_image=?, delivery_note=?, updated_at=updated_at WHERE id=?`,
      [status, m.trackingCode || null, shipperId, time(m.confirmedAt), time(m.handedOverAt), time(m.shippingStartedAt),
        time(m.shipperDeliveredAt), closed ? null : time(m.autoCompleteAt), closed ? null : time(m.paymentExpiresAt),
        m.deliveryProofImage || null, String(m.deliveryNote || '').slice(0, 500), order.id]);
    // Chế độ tạm ghi bước "xác nhận đơn" thành pending -> shipping; trả lại đúng là pending -> preparing.
    if (m.confirmedAt) await db.execute("UPDATE order_status_history SET to_status='preparing' WHERE order_id=? AND from_status='pending' AND to_status='shipping'", [order.id]);
    for (const e of m.extraHistory || []) {
      if (!STATUSES.includes(e.fromStatus) || !STATUSES.includes(e.toStatus)) continue;
      const [actors] = await db.execute('SELECT id FROM users WHERE full_name=?', [e.actorName || '']);
      await db.execute('INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note,proof_image_url,created_at) VALUES(?,?,?,?,?,?,?)',
        [order.id, actors.length === 1 ? actors[0].id : null, e.fromStatus, e.toStatus, e.note || '', e.proofImage || null, time(e.createdAt) || new Date()]);
    }
    count++;
  }
  return count;
}

async function importVouchers(db) {
  let count = 0;
  for (const [id, m] of Object.entries(read('voucher-meta.json'))) {
    const [result] = await db.execute('UPDATE coupons SET is_public=?, usage_limit=? WHERE id=?',
      [m.isPublic !== false, m.usageLimit || null, id]);
    count += result.affectedRows;
  }
  return count;
}

async function main() {
  const pool = createPool({ host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME });
  try {
    const done = await transaction(pool, async db => ({
      addresses: await importAddresses(db), orders: await importShipping(db), vouchers: await importVouchers(db)
    }));
    fs.mkdirSync(archiveDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
    for (const name of FILES) {
      const file = path.join(runtimeDir, name);
      if (!fs.existsSync(file)) continue;
      fs.copyFileSync(file, path.join(archiveDir, stamp + '-' + name));
      fs.unlinkSync(file);
    }
    console.log(`Da chuyen vao MySQL: ${done.addresses} dia chi, ${done.orders} don giao hang, ${done.vouchers} voucher.`);
  } finally { await pool.end(); }
}
main().catch(error => { console.error('Khong chuyen duoc du lieu:', error.code || '', error.message); process.exitCode = 1; });

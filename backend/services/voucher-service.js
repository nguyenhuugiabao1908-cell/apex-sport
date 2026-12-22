'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { transaction } = require('../database/db');
const { fail, authorize, text } = require('../security/index');
const audit = require('./audit-service');

function defaultVoucherLabel(type, value, minOrder) {
  const minTxt = minOrder > 0 ? ` cho đơn từ ${Number(minOrder).toLocaleString('vi-VN')}₫` : '';
  if (type === 'ship') return 'Miễn phí vận chuyển' + (minOrder > 0 ? minTxt : ' toàn quốc');
  if (type === 'percent') return `Giảm ${value}% tổng tiền hàng` + minTxt;
  return `Giảm ${Number(value).toLocaleString('vi-VN')}₫` + minTxt;
}

function voucherService(pool, { runtimeDir } = {}) {
  const metaPath = path.join(runtimeDir || path.join(__dirname, '../runtime'), 'voucher-meta.json');
  let nativeCols = null;

  async function isNative(db = pool) {
    if (nativeCols !== null) return nativeCols;
    const [cols] = await db.query("SHOW COLUMNS FROM coupons LIKE 'is_public'");
    nativeCols = cols.length > 0;
    return nativeCols;
  }

  async function readMetaAll() {
    try {
      const raw = await fs.readFile(metaPath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  async function writeMetaAll(data) {
    await fs.mkdir(path.dirname(metaPath), { recursive: true });
    const tmp = metaPath + '.tmp-' + process.pid + '-' + Date.now();
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, metaPath);
  }

  function enrichRow(row, metaMap) {
    if ('is_public' in row) {
      return {
        ...row,
        isPublic: Boolean(row.is_public),
        usageLimit: row.usage_limit === null || row.usage_limit === undefined ? null : Number(row.usage_limit)
      };
    }
    const m = metaMap[String(row.id)] || {};
    return {
      ...row,
      isPublic: m.isPublic !== undefined ? Boolean(m.isPublic) : true,
      usageLimit: m.usageLimit !== undefined && m.usageLimit !== null ? Number(m.usageLimit) : null
    };
  }

  async function getUsageStats(db) {
    const [rows] = await db.query(
      `SELECT UPPER(coupon_code) AS code, COUNT(*) AS used_count
       FROM orders
       WHERE coupon_code IS NOT NULL AND coupon_code <> '' AND status <> 'cancelled'
       GROUP BY UPPER(coupon_code)`
    );
    const map = new Map();
    for (const r of rows) map.set(r.code, Number(r.used_count) || 0);
    return map;
  }

  async function getUsedCodesByUser(db, userId) {
    if (!userId) return new Set();
    const [rows] = await db.execute(
      `SELECT DISTINCT UPPER(c_code) AS code FROM (
         SELECT coupon_code AS c_code FROM orders WHERE user_id=? AND status<>'cancelled' AND coupon_code IS NOT NULL AND coupon_code<>''
         UNION
         SELECT c.code AS c_code FROM orders o JOIN coupons c ON c.id=o.coupon_id WHERE o.user_id=? AND o.status<>'cancelled'
       ) used_u`,
      [userId, userId]
    );
    return new Set(rows.map(r => r.code).filter(Boolean));
  }

  async function hasUserUsedCoupon(db, userId, coupon) {
    if (!userId || !coupon) return false;
    const [rows] = await db.execute(
      "SELECT 1 FROM orders WHERE user_id=? AND status<>'cancelled' AND (coupon_id=? OR UPPER(coupon_code)=?) LIMIT 1",
      [userId, coupon.id, String(coupon.code).toUpperCase()]
    );
    return rows.length > 0;
  }

  async function countTotalRedemptions(db, coupon) {
    const [rows] = await db.execute(
      "SELECT COUNT(*) AS n FROM orders WHERE status<>'cancelled' AND (coupon_id=? OR UPPER(coupon_code)=?)",
      [coupon.id, String(coupon.code).toUpperCase()]
    );
    return Number(rows[0]?.n) || 0;
  }

  async function checkCouponUsable(db, couponRow, userId, subtotal = null) {
    if (!couponRow) return { ok: false, reason: 'Mã giảm giá không hợp lệ hoặc đã hết hạn.' };
    const native = await isNative(db);
    const metaMap = native ? {} : await readMetaAll();
    const c = enrichRow(couponRow, metaMap);
    const now = new Date();
    if (!c.is_active) return { ok: false, reason: 'Mã giảm giá này hiện đang tạm ngưng.' };
    if (c.starts_at && new Date(c.starts_at) > now) return { ok: false, reason: 'Mã giảm giá chưa đến thời gian áp dụng.' };
    if (c.expires_at && new Date(c.expires_at) <= now) return { ok: false, reason: 'Mã giảm giá đã hết hạn.' };
    if (userId && await hasUserUsedCoupon(db, userId, c)) {
      return { ok: false, reason: 'Tài khoản của bạn đã sử dụng mã ưu đãi này rồi (mỗi tài khoản chỉ dùng 1 lần).', status: 409 };
    }
    if (c.usageLimit !== null) {
      const used = await countTotalRedemptions(db, c);
      if (used >= c.usageLimit) return { ok: false, reason: 'Mã ưu đãi này đã hết lượt sử dụng.', status: 409 };
    }
    if (subtotal !== null && subtotal < c.min_order_amount) {
      return { ok: false, reason: `Mã chỉ áp dụng cho đơn từ ${Number(c.min_order_amount).toLocaleString('vi-VN')}đ.` };
    }
    return { ok: true, coupon: c };
  }

  async function validateByCode(db, userId, rawCode, subtotal = null, lock = false) {
    const code = text(String(rawCode || ''), 40).toUpperCase();
    fail(code, 'Vui lòng nhập mã giảm giá.');
    const [rows] = await db.execute('SELECT * FROM coupons WHERE code=?' + (lock ? ' FOR UPDATE' : ''), [code]);
    const check = await checkCouponUsable(db, rows[0], userId, subtotal);
    fail(check.ok, check.reason, undefined, check.status || 400);
    return check.coupon;
  }

  async function validateEndpoint(req, body) {
    const rawCode = text(String(body?.code || ''), 40).toUpperCase();
    fail(rawCode, 'Vui lòng nhập mã giảm giá.');
    const sub = body?.subtotal !== undefined && body?.subtotal !== null ? Number(body.subtotal) : null;
    if (sub !== null) fail(Number.isSafeInteger(sub) && sub >= 0, 'Tạm tính không hợp lệ.');
    const c = await validateByCode(pool, req.user?.id || null, rawCode, sub, false);
    return {
      ok: true,
      coupon: {
        code: c.code,
        type: c.discount_type,
        value: Number(c.value),
        label: c.label,
        min: Number(c.min_order_amount),
        isPublic: c.isPublic
      }
    };
  }

  async function publicCouponsMap(db, user) {
    const native = await isNative(db);
    const metaMap = native ? {} : await readMetaAll();
    const [rows] = await db.query(
      'SELECT * FROM coupons WHERE is_active=TRUE AND (starts_at IS NULL OR starts_at<=UTC_TIMESTAMP(3)) AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP(3)) ORDER BY id DESC'
    );
    const usedSet = user?.id ? await getUsedCodesByUser(db, user.id) : new Set();
    const usageStats = await getUsageStats(db);
    const out = {};
    for (const r of rows) {
      const c = enrichRow(r, metaMap);
      if (!c.isPublic) continue;
      const upper = String(c.code).toUpperCase();
      if (usedSet.has(upper)) continue;
      const usedCount = usageStats.get(upper) || 0;
      if (c.usageLimit !== null && usedCount >= c.usageLimit) continue;
      out[upper] = {
        type: c.discount_type,
        value: Number(c.value),
        label: c.label,
        min: Number(c.min_order_amount),
        expiresAt: c.expires_at || null
      };
    }
    return out;
  }

  async function adminList(db) {
    const native = await isNative(db);
    const metaMap = native ? {} : await readMetaAll();
    const [rows] = await db.query('SELECT * FROM coupons ORDER BY id DESC');
    const usageStats = await getUsageStats(db);
    return rows.map(r => {
      const c = enrichRow(r, metaMap);
      const upper = String(c.code).toUpperCase();
      const usedCount = usageStats.get(upper) || 0;
      return {
        id: String(c.id),
        code: upper,
        label: c.label,
        type: c.discount_type,
        value: Number(c.value),
        min: Number(c.min_order_amount),
        isPublic: c.isPublic,
        usageLimit: c.usageLimit,
        usedCount,
        startsAt: c.starts_at || null,
        expiresAt: c.expires_at || null,
        isActive: Boolean(c.is_active)
      };
    });
  }

  function voucherAuditSnap(row, isPublic, usageLimit) {
    if (!row) return null;
    return {
      code: String(row.code).toUpperCase(),
      label: row.label,
      discount_type: row.discount_type,
      value: Number(row.value),
      min_order_amount: Number(row.min_order_amount),
      is_public: Boolean(isPublic),
      usage_limit: usageLimit === null || usageLimit === undefined ? null : Number(usageLimit),
      expires_at: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      is_active: Boolean(row.is_active)
    };
  }

  function parseVoucherBody(body) {
    const code = text(String(body?.code || ''), 32).toUpperCase().replace(/\s+/g, '');
    fail(/^[A-Z0-9_-]{3,32}$/.test(code), 'Mã voucher cần từ 3–32 ký tự chữ không dấu, số, gạch ngang hoặc gạch dưới.', 'code');
    const type = body?.type;
    fail(['percent', 'fixed', 'ship'].includes(type), 'Loại ưu đãi không hợp lệ.', 'type');
    let value = type === 'ship' ? 0 : Number(body?.value);
    if (type === 'percent') {
      fail(Number.isSafeInteger(value) && value >= 1 && value <= 100, 'Phần trăm giảm giá phải từ 1% đến 100%.', 'value');
    } else if (type === 'fixed') {
      fail(Number.isSafeInteger(value) && value >= 1000 && value <= 1000000000, 'Số tiền giảm phải từ 1.000₫ trở lên.', 'value');
    }
    const min = body?.min === '' || body?.min === undefined || body?.min === null ? 0 : Number(body.min);
    fail(Number.isSafeInteger(min) && min >= 0 && min <= 1000000000000, 'Đơn tối thiểu phải là số nguyên từ 0₫ trở lên.', 'min');

    const rawLabel = text(String(body?.label || ''), 255);
    const label = rawLabel || defaultVoucherLabel(type, value, min);

    const isPublic = body?.isPublic !== false && body?.visibility !== 'secret';
    let usageLimit = null;
    if (body?.usageLimit !== '' && body?.usageLimit !== null && body?.usageLimit !== undefined) {
      usageLimit = Number(body.usageLimit);
      fail(Number.isSafeInteger(usageLimit) && usageLimit >= 1 && usageLimit <= 1000000, 'Giới hạn tổng lượt dùng phải là số nguyên dương (hoặc để trống nếu không giới hạn).', 'usageLimit');
    }

    let expiresAt = null;
    if (body?.expiresAt) {
      const d = new Date(body.expiresAt);
      fail(!Number.isNaN(d.getTime()), 'Ngày hết hạn không hợp lệ.', 'expiresAt');
      expiresAt = d;
    }
    const isActive = body?.isActive !== false;
    return { code, label, type, value, min, isPublic, usageLimit, expiresAt, isActive };
  }

  async function save(req, idParam, body) {
    const data = parseVoucherBody(body);
    const native = await isNative(pool);
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'product.manage', true);
      const [dup] = await db.execute(
        idParam ? 'SELECT id FROM coupons WHERE code=? AND id<>? FOR UPDATE' : 'SELECT id FROM coupons WHERE code=? FOR UPDATE',
        idParam ? [data.code, Number(idParam)] : [data.code]
      );
      fail(!dup.length, 'Mã voucher này đã tồn tại trong kho.', 'code', 409);

      if (!idParam) {
        let insertId;
        if (native) {
          const [res] = await db.execute(
            `INSERT INTO coupons(code,label,discount_type,value,min_order_amount,is_public,usage_limit,expires_at,is_active)
             VALUES(?,?,?,?,?,?,?,?,?)`,
            [data.code, data.label, data.type, data.value, data.min, data.isPublic, data.usageLimit, data.expiresAt, data.isActive]
          );
          insertId = res.insertId;
        } else {
          const [res] = await db.execute(
            `INSERT INTO coupons(code,label,discount_type,value,min_order_amount,expires_at,is_active)
             VALUES(?,?,?,?,?,?,?)`,
            [data.code, data.label, data.type, data.value, data.min, data.expiresAt, data.isActive]
          );
          insertId = res.insertId;
          const all = await readMetaAll();
          all[String(insertId)] = { isPublic: data.isPublic, usageLimit: data.usageLimit };
          await writeMetaAll(all);
        }
        const [[created]] = await db.execute('SELECT * FROM coupons WHERE id=?', [insertId]);
        await audit.record(db, actor, 'create', 'vouchers', created.code, created.code + ' — ' + created.label, null, voucherAuditSnap(created, data.isPublic, data.usageLimit));
        return { ok: true };
      }

      const id = Number(idParam);
      fail(Number.isSafeInteger(id) && id > 0, 'ID voucher không hợp lệ.');
      const [existingRows] = await db.execute('SELECT * FROM coupons WHERE id=? FOR UPDATE', [id]);
      const oldRow = existingRows[0];
      fail(oldRow, 'Voucher không tồn tại.', undefined, 404);
      const oldMetaMap = native ? {} : await readMetaAll();
      const oldEnriched = enrichRow(oldRow, oldMetaMap);
      const beforeSnap = voucherAuditSnap(oldRow, oldEnriched.isPublic, oldEnriched.usageLimit);

      if (native) {
        await db.execute(
          `UPDATE coupons SET code=?,label=?,discount_type=?,value=?,min_order_amount=?,is_public=?,usage_limit=?,expires_at=?,is_active=? WHERE id=?`,
          [data.code, data.label, data.type, data.value, data.min, data.isPublic, data.usageLimit, data.expiresAt, data.isActive, id]
        );
      } else {
        await db.execute(
          `UPDATE coupons SET code=?,label=?,discount_type=?,value=?,min_order_amount=?,expires_at=?,is_active=? WHERE id=?`,
          [data.code, data.label, data.type, data.value, data.min, data.expiresAt, data.isActive, id]
        );
        oldMetaMap[String(id)] = { isPublic: data.isPublic, usageLimit: data.usageLimit };
        await writeMetaAll(oldMetaMap);
      }
      const [[afterRow]] = await db.execute('SELECT * FROM coupons WHERE id=?', [id]);
      await audit.record(db, actor, 'update', 'vouchers', afterRow.code, afterRow.code + ' — ' + afterRow.label, beforeSnap, voucherAuditSnap(afterRow, data.isPublic, data.usageLimit));
      return { ok: true };
    });
  }

  async function remove(req, idParam) {
    const id = Number(idParam);
    fail(Number.isSafeInteger(id) && id > 0, 'ID voucher không hợp lệ.');
    const native = await isNative(pool);
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'product.manage', true);
      const [rows] = await db.execute('SELECT * FROM coupons WHERE id=? FOR UPDATE', [id]);
      const oldRow = rows[0];
      fail(oldRow, 'Voucher không tồn tại.', undefined, 404);
      const metaMap = native ? {} : await readMetaAll();
      const oldEnriched = enrichRow(oldRow, metaMap);
      const beforeSnap = voucherAuditSnap(oldRow, oldEnriched.isPublic, oldEnriched.usageLimit);

      await db.execute('DELETE FROM coupons WHERE id=?', [id]);
      if (!native && metaMap[String(id)]) {
        delete metaMap[String(id)];
        await writeMetaAll(metaMap);
      }
      await audit.record(db, actor, 'delete', 'vouchers', oldRow.code, oldRow.code + ' — ' + oldRow.label, beforeSnap, null);
      return { ok: true };
    });
  }

  return {
    isNative,
    checkCouponUsable,
    validateByCode,
    validateEndpoint,
    publicCouponsMap,
    adminList,
    save,
    remove
  };
}

module.exports = { voucherService };

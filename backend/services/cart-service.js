const { transaction } = require('../database/db');
const { fail, authorize, quantity, text } = require('../security/index');
const audit = require('./audit-service');
const { userTier } = require('./tier-service');

function cartService(pool, vouchers = null) {
  async function parent(db, req, lock = false) {
    if (req.user) {
      fail(req.user.role_code === 'user', 'Giỏ hàng chỉ dành cho khách hàng.', undefined, 403);
      await db.execute('INSERT INTO carts(user_id) VALUES(?) ON DUPLICATE KEY UPDATE user_id=VALUES(user_id)', [req.user.id]);
      const [rows] = await db.execute('SELECT * FROM carts WHERE user_id=?' + (lock ? ' FOR UPDATE' : ''), [req.user.id]);
      return rows[0];
    }
    if (!req.guestHash) req.newGuest();
    const [existing] = await db.execute('SELECT * FROM carts WHERE guest_token_hash=?', [req.guestHash]);
    if (existing[0] && existing[0].expires_at <= new Date()) {
      await db.execute('DELETE FROM carts WHERE id=?', [existing[0].id]); req.newGuest();
    }
    await db.execute('INSERT INTO carts(guest_token_hash,expires_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 30 DAY)) ON DUPLICATE KEY UPDATE guest_token_hash=VALUES(guest_token_hash)', [req.guestHash]);
    const [rows] = await db.execute('SELECT * FROM carts WHERE guest_token_hash=?' + (lock ? ' FOR UPDATE' : ''), [req.guestHash]);
    return rows[0];
  }
  async function lines(db, cartId, lock = false) {
    const [rows] = await db.execute(`SELECT ci.*,v.sku,v.stock,v.is_active,p.id AS product_id,p.public_code,p.name,p.price,
      p.status AS product_status,p.main_image_url,o.value AS option_value,c.name AS color_name,c.image_url
      FROM cart_items ci JOIN product_variants v ON v.id=ci.variant_id JOIN products p ON p.id=v.product_id
      JOIN product_options o ON o.id=v.option_id JOIN product_colors c ON c.id=v.color_id
      WHERE ci.cart_id=? ORDER BY ci.id${lock ? ' FOR UPDATE' : ''}`, [cartId]);
    return rows;
  }
  async function totals(db, cart, rows, userId = cart?.user_id || null) {
    const subtotal = rows.reduce((sum, row) => sum + row.price * row.quantity, 0);
    fail(Number.isSafeInteger(subtotal) && subtotal <= 99999999999999, 'Giá trị giỏ hàng vượt giới hạn xử lý. Vui lòng giảm số lượng.');
    let coupon = null, discount = 0, note = '';
    if (cart.coupon_id) {
      const [coupons] = await db.execute('SELECT * FROM coupons WHERE id=?', [cart.coupon_id]);
      if (vouchers) {
        const check = await vouchers.checkCouponUsable(db, coupons[0], userId, subtotal);
        if (check.ok) coupon = check.coupon;
        else note = check.reason || 'Mã giảm giá không còn đủ điều kiện áp dụng.';
      } else {
        coupon = coupons[0] && coupons[0].is_active && subtotal >= coupons[0].min_order_amount ? coupons[0] : null;
        if (!coupon) note = 'Mã giảm giá không còn đủ điều kiện áp dụng.';
      }
    }
    if (coupon?.discount_type === 'percent') discount = Math.round(subtotal * coupon.value / 100);
    if (coupon?.discount_type === 'fixed') discount = Math.min(subtotal, coupon.value);
    // Ưu đãi hạng cộng thêm vào mã giảm giá; tổng giảm không vượt tiền hàng.
    const tier = userId ? await userTier(db, userId) : null;
    const tierDiscount = tier ? Math.min(subtotal - discount, Math.round(subtotal * tier.percent / 100)) : 0;
    discount += tierDiscount;
    const shipping = subtotal === 0 || subtotal >= 500000 || coupon?.discount_type === 'ship' ? 0 : 30000;
    return { subtotal, discount, shipping, total: subtotal - discount + shipping, coupon, note, tier, tierDiscount };
  }
  async function read(db, req) {
    const cart = await parent(db, req), rows = await lines(db, cart.id);
    let couponCode = null, appliedCoupon = null;
    if (cart.coupon_id) {
      const [coupons] = await db.execute('SELECT * FROM coupons WHERE id=?', [cart.coupon_id]);
      if (coupons[0]) {
        if (vouchers) {
          const check = await vouchers.checkCouponUsable(db, coupons[0], req.user?.id || null, null);
          if (check.ok) {
            couponCode = String(check.coupon.code).toUpperCase();
            appliedCoupon = { code: couponCode, type: check.coupon.discount_type, value: Number(check.coupon.value), label: check.coupon.label, min: Number(check.coupon.min_order_amount) };
          } else if (req.user?.id) {
            await db.execute('UPDATE carts SET coupon_id=NULL WHERE id=?', [cart.id]);
          }
        } else {
          couponCode = coupons[0].code;
        }
      }
    }
    return { lines: rows.filter(l => l.is_active && l.product_status === 'active').map(l => ({ key: String(l.variant_id), variantId: l.variant_id,
      pid: l.public_code, option: l.option_value, color: l.color_name, qty: l.quantity })), coupon: couponCode, appliedCoupon };
  }
  async function mutate(req, action, event='update') {
    return transaction(pool, async db => {
      if (req.user) await authorize(db, req, 'cart.use', true);
      const cart = await parent(db, req, true);
      const before=await audit.cartSnapshot(db,cart.id);
      const result=await action(db, cart);
      await audit.record(db,req.user,event,'carts',cart.id,'Giỏ hàng #'+cart.id,before,await audit.cartSnapshot(db,cart.id));
      return result;
    });
  }
  async function add(req, body) {
    const qty = quantity(body.qty ?? 1), pid = text(body.pid, 40), option = text(body.option || '', 80), color = text(body.color || '', 80);
    return mutate(req, async (db, cart) => {
      const [variants] = await db.execute(`SELECT v.* FROM product_variants v JOIN products p ON p.id=v.product_id
        JOIN product_options o ON o.id=v.option_id JOIN product_colors c ON c.id=v.color_id
        WHERE p.public_code=? AND p.status='active' AND v.is_active=TRUE AND o.value=? AND c.name=? FOR UPDATE`, [pid, option, color]);
      const v = variants[0]; fail(v, 'Lựa chọn sản phẩm không còn tồn tại.');
      const [old] = await db.execute('SELECT quantity FROM cart_items WHERE cart_id=? AND variant_id=?', [cart.id, v.id]);
      const total = (old[0]?.quantity || 0) + qty;
      fail(total <= v.stock, `Lựa chọn này chỉ còn ${v.stock} sản phẩm trong kho.`, undefined, 409);
      await db.execute('INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES(?,?,?) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)', [cart.id, v.id, total]);
    },'add_item');
  }
  async function update(req, body) {
    const qty = quantity(body.qty), variant = Number(body.key);
    fail(Number.isSafeInteger(variant) && variant > 0, 'Dòng giỏ hàng không hợp lệ.');
    return mutate(req, async (db, cart) => {
      const [rows] = await db.execute(`SELECT ci.id,v.stock,v.is_active,p.status FROM cart_items ci
        JOIN product_variants v ON v.id=ci.variant_id JOIN products p ON p.id=v.product_id
        WHERE ci.cart_id=? AND ci.variant_id=? FOR UPDATE`, [cart.id, variant]);
      fail(rows[0], 'Dòng giỏ hàng không còn tồn tại.', undefined, 404);
      fail(rows[0].is_active && rows[0].status === 'active' && qty <= rows[0].stock, 'Số lượng vượt tồn kho hoặc sản phẩm ngừng bán.', undefined, 409);
      await db.execute('UPDATE cart_items SET quantity=? WHERE id=?', [qty, rows[0].id]);
    });
  }
  async function remove(req, body) {
    const variant = Number(body.key); fail(Number.isSafeInteger(variant) && variant > 0, 'Dòng giỏ hàng không hợp lệ.');
    return mutate(req, (db, cart) => db.execute('DELETE FROM cart_items WHERE cart_id=? AND variant_id=?', [cart.id, variant]),'remove_item');
  }
  async function clear(req) {
    return mutate(req, async (db, cart) => { await db.execute('DELETE FROM cart_items WHERE cart_id=?', [cart.id]); await db.execute('UPDATE carts SET coupon_id=NULL WHERE id=?', [cart.id]); },'clear');
  }
  async function coupon(req, body) {
    return mutate(req, async (db, cart) => {
      if (body.code === null) { await db.execute('UPDATE carts SET coupon_id=NULL WHERE id=?', [cart.id]); return; }
      const code = text(body.code || '', 40).toUpperCase(); fail(code, 'Vui lòng nhập mã giảm giá.');
      const subtotal = (await lines(db, cart.id)).reduce((s, l) => s + l.quantity * l.price, 0);
      let c;
      if (vouchers) {
        c = await vouchers.validateByCode(db, req.user?.id || null, code, subtotal, false);
      } else {
        const [coupons] = await db.execute('SELECT * FROM coupons WHERE code=? AND is_active=TRUE AND (starts_at IS NULL OR starts_at<=UTC_TIMESTAMP(3)) AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP(3))', [code]);
        c = coupons[0]; fail(c, 'Mã giảm giá không hợp lệ hoặc đã hết hạn.');
        fail(subtotal >= c.min_order_amount, `Mã chỉ áp dụng cho đơn từ ${c.min_order_amount.toLocaleString('vi-VN')}đ.`);
      }
      await db.execute('UPDATE carts SET coupon_id=? WHERE id=?', [c.id, cart.id]);
    },'coupon');
  }
  async function merge(db, req, user) {
    if (user.role_code !== 'user') return;
    const previousUser = req.user; req.user = user;
    try {
      const account = await parent(db, req, true);
      if (!req.guestHash) return;
      const [guests] = await db.execute('SELECT * FROM carts WHERE guest_token_hash=? AND expires_at>UTC_TIMESTAMP(3) FOR UPDATE', [req.guestHash]);
      if (!guests[0]) return;
      const guest = guests[0], guestLines = await lines(db, guest.id);
      const before=await audit.cartSnapshot(db,account.id);
      for (const l of guestLines) {
        if (!l.is_active || l.product_status !== 'active' || !l.stock) continue;
        const [old] = await db.execute('SELECT quantity FROM cart_items WHERE cart_id=? AND variant_id=?', [account.id, l.variant_id]);
        const qty = Math.min(l.stock, l.quantity + (old[0]?.quantity || 0));
        await db.execute('INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES(?,?,?) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)', [account.id, l.variant_id, qty]);
      }
      if (!account.coupon_id && guest.coupon_id) {
        let canCopyCoupon = true;
        if (vouchers) {
          const [cRows] = await db.execute('SELECT * FROM coupons WHERE id=?', [guest.coupon_id]);
          const check = await vouchers.checkCouponUsable(db, cRows[0], user.id, null);
          canCopyCoupon = check.ok;
        }
        if (canCopyCoupon) await db.execute('UPDATE carts SET coupon_id=? WHERE id=?', [guest.coupon_id, account.id]);
      }
      await db.execute('DELETE FROM carts WHERE id=?', [guest.id]);
      await audit.record(db,user,'merge','carts',account.id,'Giỏ hàng #'+account.id,before,await audit.cartSnapshot(db,account.id));
    } finally { req.user = previousUser; }
  }
  return { parent, lines, totals, read, add, update, remove, clear, coupon, merge };
}
module.exports = { cartService };

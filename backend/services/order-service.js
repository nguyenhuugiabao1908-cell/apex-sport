const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { transaction } = require('../database/db');
const { fail, authorize, allowed, person, email, text, quantity, statusNames } = require('../security/index');
const repo = require('../repositories/repository');
const audit = require('./audit-service');
const { validateStructuredInput } = require('./address-service');

function makeTrackingCode() {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: '2-digit', month: '2-digit', day: '2-digit' }).format(new Date()).replaceAll('-', '');
  return `SPXVN${day}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function orderService(pool, carts, addresses = null, options = {}) {
  const uploadDir = options.uploadDir || path.join(__dirname, '../uploads');
  const demoResetCodes = Boolean(options.demoResetCodes);
  const shipStore = options.shipStore;
  const vouchers = options.vouchers || null;
  const payments = options.payments || null;
  let payExpColCached = null;

  async function hasPayExpCol(db = pool) {
    if (payExpColCached !== null) return payExpColCached;
    const [cols] = await db.query("SHOW COLUMNS FROM orders LIKE 'payment_expires_at'");
    payExpColCached = cols.length > 0;
    return payExpColCached;
  }

  async function markOrderQrPaid(orderId, txRef, actorUser = null) {
    const hasPayCol = await hasPayExpCol(pool);
    const native = await shipStore.isNative(pool);
    return transaction(pool, async db => {
      const [rows] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [orderId]);
      const order = rows[0];
      if (!order || order.status === 'cancelled') return false;
      const [payRows] = await db.execute('SELECT * FROM payments WHERE order_id=? FOR UPDATE', [orderId]);
      const pay = payRows[0];
      if (!pay || pay.status === 'paid') return true;
      const safeRef = String(txRef || ('QR-' + order.order_code)).slice(0, 120);
      await db.execute(
        "UPDATE payments SET status='paid', paid_at=UTC_TIMESTAMP(3), transaction_reference=? WHERE order_id=?",
        [safeRef, orderId]
      );
      if (hasPayCol) {
        await db.execute('UPDATE orders SET payment_expires_at=NULL WHERE id=?', [orderId]);
      }
      if (!native) {
        await shipStore.patchMeta(orderId, cur => ({
          ...cur,
          stage: cur.stage === 'awaiting_payment' ? 'pending' : cur.stage,
          paymentExpiresAt: null,
          extraHistory: [...(cur.extraHistory || []), {
            fromStatus: 'awaiting_payment',
            toStatus: 'pending',
            createdAt: new Date().toISOString(),
            note: `Đã nhận chuyển khoản VietQR (${safeRef}). Đơn hàng chuyển sang Chờ xác nhận.`,
            actorName: actorUser ? actorUser.full_name : 'Hệ thống VietQR tự động'
          }]
        }));
      }
      await audit.record(
        db,
        actorUser || { id: null, full_name: 'Hệ thống VietQR tự động' },
        'qr_paid',
        'orders',
        orderId,
        order.order_code,
        { status: 'awaiting_payment', payment_status: 'unpaid' },
        { status: 'pending', payment_status: 'paid', transaction_reference: safeRef }
      );
      return true;
    });
  }

  async function deleteExpiredUnpaidOrder(db, orderId) {
    const [rows] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [orderId]);
    const order = rows[0];
    if (!order || order.status !== 'pending') return false;
    const [payRows] = await db.execute('SELECT * FROM payments WHERE order_id=? FOR UPDATE', [orderId]);
    if (payRows[0]?.status === 'paid') return false;

    const [items] = await db.execute(
      'SELECT i.*, v.product_id FROM order_items i JOIN product_variants v ON v.id=i.variant_id WHERE i.order_id=?',
      [orderId]
    );
    await lockStock(db, items.map(i => i.product_id), items.map(i => i.variant_id));
    for (const it of items) {
      await db.execute('UPDATE product_variants SET stock=stock+? WHERE id=?', [it.quantity, it.variant_id]);
      await db.execute('UPDATE products SET sold_count=GREATEST(0,CAST(sold_count AS SIGNED)-?) WHERE id=?', [it.quantity, it.product_id]);
    }

    await audit.record(
      db,
      { id: null, full_name: 'Hệ thống tự động (Quá hạn 10p)' },
      'expire_unpaid',
      'orders',
      orderId,
      order.order_code,
      { order_code: order.order_code, status: 'awaiting_payment', payment_status: 'unpaid', total_amount: Number(order.total_amount) },
      null
    );

    await db.execute('DELETE FROM inventory_movements WHERE order_id=?', [orderId]);
    await db.execute('DELETE FROM order_status_history WHERE order_id=?', [orderId]);
    await db.execute('DELETE FROM payments WHERE order_id=?', [orderId]);
    await db.execute('DELETE FROM order_items WHERE order_id=?', [orderId]);
    await db.execute('DELETE FROM orders WHERE id=?', [orderId]);
    await shipStore.removeMeta(orderId);
    return true;
  }

  async function completeNativeAutoTimer(db, order) {
    const [upd] = await db.execute(
      "UPDATE orders SET status='completed', completed_at=UTC_TIMESTAMP(3), auto_complete_at=NULL WHERE id=? AND status='shipping'",
      [order.id]
    );
    if (!upd.affectedRows) return false;
    await db.execute(
      "INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note,proof_image_url) VALUES(?,NULL,'shipping','completed',?,?)",
      [order.id, 'Hệ thống tự động xác nhận Đã giao sau 24 giờ kể từ khi Shipper gửi ảnh giao hàng.', order.delivery_proof_image || null]
    );
    await audit.record(
      db, { id: null, full_name: 'Hệ thống tự động (24h)' }, 'auto_complete', 'orders',
      order.id, order.order_code, { status: 'shipping' }, { status: 'completed' }
    );
    return true;
  }

  async function reconcile() {
    await shipStore.ensureShipperRole(pool);
    if (payments) {
      await payments.syncSepayTransactions({ markOrderPaidFn: markOrderQrPaid });
    }

    // 1. Tự động xóa sạch các đơn "Đang thanh toán" quá 10 phút chưa chuyển khoản và hoàn lại kho
    const hasPayCol = await hasPayExpCol(pool);
    let expiredIds = [];
    if (hasPayCol) {
      const [expRows] = await pool.query(
        `SELECT o.id FROM orders o
         LEFT JOIN payments p ON p.order_id = o.id
         WHERE o.status = 'pending'
           AND (p.status IS NULL OR p.status <> 'paid')
           AND o.payment_expires_at IS NOT NULL
           AND o.payment_expires_at <= UTC_TIMESTAMP(3)
         ORDER BY o.id LIMIT 25`
      );
      expiredIds = expRows.map(r => Number(r.id));
    } else {
      const allMeta = await shipStore.readAll();
      const nowMs = Date.now();
      expiredIds = Object.entries(allMeta)
        .filter(([, m]) => m && m.paymentExpiresAt && new Date(m.paymentExpiresAt).getTime() <= nowMs)
        .map(([k]) => Number(k))
        .filter(n => Number.isSafeInteger(n) && n > 0);
    }
    if (expiredIds.length) {
      await transaction(pool, async db => {
        for (const oid of expiredIds) {
          await deleteExpiredUnpaidOrder(db, oid);
        }
      });
    }

    // 2. Tự động hoàn tất Đã giao sau 24 giờ kể từ khi Shipper gửi ảnh POD
    if (await shipStore.isNative(pool)) {
      const [due] = await pool.query(
        "SELECT id FROM orders WHERE status='shipping' AND shipper_delivered_at IS NOT NULL AND delivery_proof_image IS NOT NULL AND auto_complete_at IS NOT NULL AND auto_complete_at<=UTC_TIMESTAMP(3) ORDER BY id LIMIT 25"
      );
      if (!due.length) return 0;
      let count = 0;
      await transaction(pool, async db => {
        for (const r of due) {
          const [locked] = await db.execute(
            "SELECT * FROM orders WHERE id=? AND status='shipping' AND shipper_delivered_at IS NOT NULL AND delivery_proof_image IS NOT NULL AND auto_complete_at IS NOT NULL AND auto_complete_at<=UTC_TIMESTAMP(3) FOR UPDATE",
            [r.id]
          );
          if (locked[0] && await completeNativeAutoTimer(db, locked[0])) count++;
        }
      });
      return count;
    }

    const allMeta = await shipStore.readAll();
    const now = Date.now();
    const dueIds = Object.entries(allMeta)
      .filter(([, m]) => m && m.stage === 'shipping' && m.shipperDeliveredAt && m.deliveryProofImage && m.autoCompleteAt && new Date(m.autoCompleteAt).getTime() <= now)
      .map(([k]) => Number(k))
      .filter(n => Number.isSafeInteger(n) && n > 0);
    if (!dueIds.length) return 0;
    let count = 0;
    await transaction(pool, async db => {
      for (const oid of dueIds) {
        const [locked] = await db.execute("SELECT * FROM orders WHERE id=? AND status='shipping' FOR UPDATE", [oid]);
        if (!locked[0]) continue;
        await db.execute("UPDATE orders SET status='completed', completed_at=UTC_TIMESTAMP(3) WHERE id=?", [oid]);
        await db.execute(
          "INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note) VALUES(?,NULL,'shipping','completed',?)",
          [oid, 'Hệ thống tự động xác nhận Đã giao sau 24 giờ kể từ khi Shipper gửi ảnh giao hàng.']
        );
        await audit.record(
          db, { id: null, full_name: 'Hệ thống tự động (24h)' }, 'auto_complete', 'orders',
          oid, locked[0].order_code, { status: 'shipping' }, { status: 'completed' }
        );
        await shipStore.patchMeta(oid, cur => ({ ...cur, stage: 'completed', autoCompleteAt: null }));
        count++;
      }
    });
    return count;
  }

  async function saveProofImage(value) {
    fail(value && typeof value === 'string', 'Vui lòng chụp hoặc tải ảnh minh chứng giao hàng.', 'proofImage');
    if (value.startsWith('/uploads/')) {
      fail(/^\/uploads\/[a-f0-9-]+\.(jpg|png|webp)$/.test(value), 'Đường dẫn ảnh minh chứng không hợp lệ.', 'proofImage');
      return value;
    }
    const match = value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$/);
    fail(match, 'Ảnh minh chứng phải có định dạng JPEG, PNG hoặc WebP.', 'proofImage');
    const bytes = Buffer.from(match[2], 'base64');
    fail(bytes.length > 0 && bytes.length <= 10 * 1024 * 1024, 'Ảnh minh chứng vượt giới hạn 10MB.', 'proofImage');
    const kind = match[1];
    fail(
      (kind === 'jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
      (kind === 'png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
      (kind === 'webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'),
      'Nội dung tệp không đúng định dạng hình ảnh.',
      'proofImage'
    );
    const name = crypto.randomUUID() + '.' + (kind === 'jpeg' ? 'jpg' : kind);
    await fs.mkdir(uploadDir, { recursive: true });
    await fs.writeFile(path.join(uploadDir, name), bytes, { flag: 'wx' });
    return '/uploads/' + name;
  }

  async function lockStock(db, productIds, variantIds) {
    if (productIds.length) await db.query('SELECT id FROM products WHERE id IN (?) ORDER BY id FOR UPDATE', [[...new Set(productIds)].sort((a, b) => a - b)]);
    if (variantIds.length) await db.query('SELECT id FROM product_variants WHERE id IN (?) ORDER BY id FOR UPDATE', [[...new Set(variantIds)].sort((a, b) => a - b)]);
  }

  async function place(req, body) {
    await reconcile();
    const rawCust = body.customer || {};
    let structured = null;
    if (rawCust.provinceCode || rawCust.wardCode) {
      structured = validateStructuredInput({
        name: rawCust.name,
        phone: rawCust.phone,
        provinceCode: rawCust.provinceCode,
        wardCode: rawCust.wardCode,
        street: rawCust.street,
        type: rawCust.addressType
      });
    }
    const profile = structured
      ? { name: structured.name, phone: structured.phone, address: structured.fullAddress }
      : person(rawCust, true);
    const mail = email(rawCust.email || '', false), note = text(rawCust.note || '', 2000);
    fail(['COD', 'QR'].includes(body.payment), 'Phương thức thanh toán không hợp lệ.');
    const holdPendingPayment = body.payment === 'QR' && Boolean(body.holdPendingPayment);
    const requestedQrCode = body.payment === 'QR' && body.qrOrderCode
      ? text(String(body.qrOrderCode), 40).toUpperCase()
      : '';
    const hasBuyNow = body.buyNow !== undefined && body.buyNow !== null;
    if (hasBuyNow) {
      fail(typeof body.buyNow === 'object' && !Array.isArray(body.buyNow), 'Dữ liệu mua ngay không hợp lệ.');
    }
    const rawBuyCoupon = hasBuyNow ? (body.buyNow.couponCode || body.buyNow.coupon || '') : '';
    const buySpec = hasBuyNow ? {
      pid: text(body.buyNow.pid, 40),
      option: text(body.buyNow.option || '', 80),
      color: text(body.buyNow.color || '', 80),
      qty: quantity(body.buyNow.qty ?? 1),
      couponCode: rawBuyCoupon ? text(rawBuyCoupon, 40).toUpperCase() : null
    } : null;
    fail(!buySpec || buySpec.pid, 'Sản phẩm mua ngay không hợp lệ.');

    const id = await transaction(pool, async db => {
      const user = await authorize(db, req, 'order.place', true);
      if (structured && addresses) {
        await addresses.saveFromOrderIfEmpty(db, user, structured);
      }
      let cart = null, cartBefore = null, lines = [], total = null;
      if (buySpec) {
        const [found] = await db.execute(`SELECT v.id AS variant_id, v.product_id
          FROM product_variants v JOIN products p ON p.id=v.product_id
          JOIN product_options o ON o.id=v.option_id JOIN product_colors c ON c.id=v.color_id
          WHERE p.public_code=? AND o.value=? AND c.name=?`, [buySpec.pid, buySpec.option, buySpec.color]);
        fail(found[0], 'Lựa chọn sản phẩm không còn tồn tại.');
        await lockStock(db, [found[0].product_id], [found[0].variant_id]);
        const [lockedRows] = await db.execute(`SELECT v.id AS variant_id, v.sku, v.stock, v.is_active,
          p.id AS product_id, p.public_code, p.name, p.price, p.status AS product_status, p.main_image_url,
          o.value AS option_value, c.name AS color_name, c.image_url
          FROM product_variants v JOIN products p ON p.id=v.product_id
          JOIN product_options o ON o.id=v.option_id JOIN product_colors c ON c.id=v.color_id
          WHERE v.id=? FOR UPDATE`, [found[0].variant_id]);
        const vRow = lockedRows[0];
        fail(vRow && vRow.is_active && vRow.product_status === 'active', 'Sản phẩm đã ngừng bán.', undefined, 409);
        fail(buySpec.qty <= vRow.stock, `Sản phẩm ${vRow.name} không đủ tồn kho cho lựa chọn đã chọn.`, undefined, 409);
        lines = [{ ...vRow, quantity: buySpec.qty }];
        let couponId = null;
        if (buySpec.couponCode) {
          if (vouchers) {
            const c = await vouchers.validateByCode(db, user.id, buySpec.couponCode, vRow.price * buySpec.qty, true);
            couponId = c.id;
          } else {
            const [coupons] = await db.execute('SELECT * FROM coupons WHERE code=? AND is_active=TRUE AND (starts_at IS NULL OR starts_at<=UTC_TIMESTAMP(3)) AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP(3)) FOR UPDATE', [buySpec.couponCode]);
            const c = coupons[0];
            fail(c, 'Mã giảm giá không hợp lệ hoặc đã hết hạn.');
            fail(vRow.price * buySpec.qty >= c.min_order_amount, `Mã chỉ áp dụng cho đơn từ ${c.min_order_amount.toLocaleString('vi-VN')}đ.`);
            couponId = c.id;
          }
        }
        total = await carts.totals(db, { coupon_id: couponId, user_id: user.id }, lines, user.id);
      } else {
        cart = await carts.parent(db, req, true);
        lines = await carts.lines(db, cart.id);
        fail(lines.length, 'Giỏ hàng đang trống.');
        await lockStock(db, lines.map(l => l.product_id), lines.map(l => l.variant_id));
        lines = await carts.lines(db, cart.id, true);
        for (const line of lines) {
          fail(line.is_active && line.product_status === 'active', 'Một sản phẩm trong giỏ đã ngừng bán.', undefined, 409);
          fail(Number.isSafeInteger(line.quantity) && line.quantity > 0 && line.quantity <= line.stock, `Sản phẩm ${line.name} không đủ tồn kho cho lựa chọn đã chọn.`, undefined, 409);
        }
        if (cart.coupon_id && vouchers) {
          const [lockedCoupons] = await db.execute('SELECT * FROM coupons WHERE id=? FOR UPDATE', [cart.coupon_id]);
          const sub = lines.reduce((s, l) => s + l.price * l.quantity, 0);
          const check = await vouchers.checkCouponUsable(db, lockedCoupons[0], user.id, sub);
          if (!check.ok && check.status === 409) {
            await db.execute('UPDATE carts SET coupon_id=NULL WHERE id=?', [cart.id]);
            fail(false, check.reason, undefined, 409);
          }
        }
        total = await carts.totals(db, cart, lines, user.id);
        cartBefore = await audit.cartSnapshot(db, cart.id);
      }

      const hasPayCol = await hasPayExpCol(db);
      let qrResolution = null;
      if (body.payment === 'QR' && (requestedQrCode || holdPendingPayment) && payments) {
        if (requestedQrCode) {
          qrResolution = await payments.consumeSessionForOrder(req, requestedQrCode, total.total, { allowUnpaid: holdPendingPayment });
        } else if (holdPendingPayment) {
          const dayShort = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: '2-digit', month: '2-digit', day: '2-digit' }).format(new Date()).replaceAll('-', '');
          qrResolution = { orderCode: `APX${dayShort}${crypto.randomBytes(3).toString('hex').toUpperCase()}`, paid: total.total === 0, transactionRef: null };
        }
      }

      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replaceAll('-', '');
      const code = qrResolution?.orderCode || `APX-${day}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const isPaidQr = Boolean(qrResolution?.paid);
      const isAwaiting10m = Boolean(holdPendingPayment && !isPaidQr);
      const expIso = isAwaiting10m ? new Date(Date.now() + 10 * 60 * 1000).toISOString() : null;

      let result;
      if (hasPayCol && isAwaiting10m) {
        [result] = await db.execute(
          `INSERT INTO orders(order_code,user_id,coupon_id,coupon_code,recipient_name,recipient_phone,recipient_email,shipping_address,customer_note,subtotal,discount_amount,shipping_fee,payment_expires_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE))`,
          [code, user.id, total.coupon?.id || null, total.coupon?.code || null, profile.name, profile.phone, mail, profile.address, note, total.subtotal, total.discount, total.shipping]
        );
      } else {
        [result] = await db.execute(
          `INSERT INTO orders(order_code,user_id,coupon_id,coupon_code,recipient_name,recipient_phone,recipient_email,shipping_address,customer_note,subtotal,discount_amount,shipping_fee)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
          [code, user.id, total.coupon?.id || null, total.coupon?.code || null, profile.name, profile.phone, mail, profile.address, note, total.subtotal, total.discount, total.shipping]
        );
      }
      const orderId = result.insertId;
      if (!hasPayCol && isAwaiting10m) {
        await shipStore.patchMeta(orderId, cur => ({ ...cur, stage: 'awaiting_payment', paymentExpiresAt: expIso }));
      }
      for (const l of lines) {
        await db.execute(`INSERT INTO order_items(order_id,variant_id,product_code,product_name,sku,option_value,color_name,image_url,unit_price,quantity) VALUES(?,?,?,?,?,?,?,?,?,?)`,
          [orderId, l.variant_id, l.public_code, l.name, l.sku, l.option_value, l.color_name, l.image_url || l.main_image_url, l.price, l.quantity]);
        const [updated] = await db.execute('UPDATE product_variants SET stock=stock-? WHERE id=? AND stock>=?', [l.quantity, l.variant_id, l.quantity]);
        fail(updated.affectedRows === 1, 'Tồn kho vừa thay đổi, vui lòng kiểm tra lại.', undefined, 409);
        await db.execute('UPDATE products SET sold_count=sold_count+? WHERE id=?', [l.quantity, l.product_id]);
        await db.execute("INSERT INTO inventory_movements(variant_id,order_id,changed_by,movement_type,quantity_delta,stock_after) VALUES(?,?,?,'sale',?,?)", [l.variant_id, orderId, user.id, -l.quantity, l.stock - l.quantity]);
      }
      if (isPaidQr) {
        const txRef = String(qrResolution.transactionRef || ('QR-' + code)).slice(0, 120);
        await db.execute("INSERT INTO payments(order_id,method,status,amount,transaction_reference,paid_at) VALUES(?,?,'paid',?,?,UTC_TIMESTAMP(3))", [orderId, body.payment, total.total, txRef]);
      } else {
        await db.execute('INSERT INTO payments(order_id,method,amount) VALUES(?,?,?)', [orderId, body.payment, total.total]);
      }
      const initHistoryNote = isAwaiting10m
        ? 'Đơn hàng đang chờ chuyển khoản VietQR trong 10 phút (quá 10 phút chưa thanh toán sẽ tự động xóa).'
        : isPaidQr
          ? 'Đã xác nhận chuyển khoản VietQR thành công, chờ Shop xác nhận đơn.'
          : 'Đơn hàng mới được tạo, chờ Shop xác nhận.';
      const tierNote = total.tierDiscount ? ` Ưu đãi hạng ${total.tier.name} ${total.tier.percent}%: giảm ${total.tierDiscount.toLocaleString('vi-VN')}đ.` : '';
      await db.execute("INSERT INTO order_status_history(order_id,changed_by,to_status,note) VALUES(?,?,'pending',?)", [orderId, user.id, initHistoryNote + tierNote]);
      if (!buySpec && cart) {
        await db.execute('DELETE FROM cart_items WHERE cart_id=?', [cart.id]);
        await db.execute('UPDATE carts SET coupon_id=NULL WHERE id=?', [cart.id]);
        await audit.record(db, user, 'checkout', 'carts', cart.id, 'Giỏ hàng #' + cart.id, cartBefore, await audit.cartSnapshot(db, cart.id));
      }
      await audit.record(db, user, 'create', 'orders', orderId, code, null, {
        order_code: code,
        status: isAwaiting10m ? 'awaiting_payment' : 'pending',
        payment_method: body.payment,
        payment_status: isPaidQr ? 'paid' : 'unpaid',
        checkout_mode: buySpec ? 'buy_now' : 'cart',
        customer_tier: total.tier?.name, tier_discount: total.tierDiscount,
        subtotal: total.subtotal, discount_amount: total.discount, shipping_fee: total.shipping, total_amount: total.total,
        items: lines.map(l => ({ product_code: l.public_code, product_name: l.name, sku: l.sku, option_value: l.option_value, color_name: l.color_name, quantity: l.quantity, unit_price: l.price }))
      });
      return orderId;
    });
    return (await repo.orders(pool, req.user, shipStore)).find(o => o.id === String(id));
  }

  async function change(req, id, body) {
    fail(Number.isSafeInteger(Number(id)) && Number(id) > 0, 'Mã đơn không hợp lệ.');
    await reconcile();
    const native = await shipStore.isNative(pool);
    const act = body.action;

    if (act === 'shipper_deliver') {
      if (!req.user) fail(false, 'Vui lòng đăng nhập để tiếp tục.', undefined, 401);
      const canShip = await allowed(pool, req.user.role_code, 'shipping.manage');
      const canManage = await allowed(pool, req.user.role_code, 'order.manage');
      fail(canShip || canManage, 'Bạn không có quyền xác nhận giao hàng Shipper.', undefined, 403);
      const savedProof = await saveProofImage(body.proofImage);
      const noteText = text(body.note || '', 500) || 'Đã giao kiện hàng tận nơi kèm ảnh xác nhận.';

      return transaction(pool, async db => {
        const actor = await authorize(db, req, canShip ? 'shipping.manage' : 'order.manage', true);
        const [rows] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [id]);
        const order = rows[0];
        fail(order, 'Không tìm thấy đơn hàng.', undefined, 404);
        const meta = native ? null : await shipStore.getMeta(id);
        const effStatus = shipStore.effectiveStatusCode(order.status, meta);
        fail(effStatus === 'shipping', 'Chỉ xác nhận giao hàng khi đơn đang ở trạng thái Đang giao.', undefined, 409);

        if (native) {
          if (actor.role_code === 'shipper' && order.shipper_id && order.shipper_id !== actor.id) {
            fail(false, 'Đơn hàng này đang do Shipper khác phụ trách.', undefined, 403);
          }
          const nextShipperId = order.shipper_id || (actor.role_code === 'shipper' ? actor.id : null);
          await db.execute(
            `UPDATE orders SET shipper_id=?, delivery_proof_image=?, delivery_note=?,
             shipper_delivered_at=UTC_TIMESTAMP(3), auto_complete_at=DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 24 HOUR)
             WHERE id=?`,
            [nextShipperId, savedProof, noteText, id]
          );
          await db.execute(
            "INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note,proof_image_url) VALUES(?,?,'shipping','shipping',?,?)",
            [id, actor.id, `Shipper đã chụp ảnh xác nhận giao hàng: ${noteText} (Tự động chuyển sang Đã giao sau 24 giờ nếu khách chưa bấm nhận)`, savedProof]
          );
          await audit.record(
            db, actor, 'shipper_deliver', 'orders', id, order.order_code,
            { delivery_proof_image: order.delivery_proof_image || null, delivery_note: order.delivery_note || '' },
            { delivery_proof_image: savedProof, delivery_note: noteText }
          );
        } else {
          if (actor.role_code === 'shipper' && meta?.shipperCode && meta.shipperCode !== actor.public_code) {
            fail(false, 'Đơn hàng này đang do Shipper khác phụ trách.', undefined, 403);
          }
          const nowIso = new Date().toISOString();
          const autoIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
          await shipStore.patchMeta(id, cur => ({
            ...cur,
            stage: 'shipping',
            shipperCode: cur.shipperCode || (actor.role_code === 'shipper' ? actor.public_code : ''),
            shipperName: cur.shipperName || (actor.role_code === 'shipper' ? actor.full_name : ''),
            shipperPhone: cur.shipperPhone || (actor.role_code === 'shipper' ? actor.phone : ''),
            deliveryProofImage: savedProof,
            deliveryNote: noteText,
            shipperDeliveredAt: nowIso,
            autoCompleteAt: autoIso,
            extraHistory: [...(cur.extraHistory || []), {
              fromStatus: 'shipping',
              toStatus: 'shipping',
              createdAt: nowIso,
              note: `Shipper đã chụp ảnh xác nhận giao hàng: ${noteText} (Tự động chuyển sang Đã giao sau 24 giờ nếu khách chưa bấm nhận)`,
              proofImage: savedProof,
              actorName: actor.full_name
            }]
          }));
          await audit.record(
            db, actor, 'shipper_deliver', 'orders', id, order.order_code,
            { delivery_proof_image: meta?.deliveryProofImage || null, delivery_note: meta?.deliveryNote || '' },
            { delivery_proof_image: savedProof, delivery_note: noteText }
          );
        }
      });
    }

    if (act === 'confirm_qr_paid') {
      const actor = await authorize(pool, req, 'order.manage', true);
      const ok = await markOrderQrPaid(id, 'MANUAL-ADM-' + Date.now(), actor);
      fail(ok, 'Không tìm thấy đơn hàng hoặc đơn đã hủy.', undefined, 404);
      return;
    }

    if (act === 'simulate_expire_10m') {
      fail(demoResetCodes, 'Chức năng giả lập hết hạn 10 phút chỉ mở ở chế độ demo đồ án.', undefined, 403);
      fail(req.user, 'Vui lòng đăng nhập để tiếp tục.', undefined, 401);
      const hasPayCol = await hasPayExpCol(pool);
      if (hasPayCol) {
        await pool.execute(
          "UPDATE orders SET payment_expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 SECOND) WHERE id=? AND status='pending'",
          [id]
        );
      } else {
        await shipStore.patchMeta(id, cur => ({
          ...cur,
          paymentExpiresAt: new Date(Date.now() - 5000).toISOString()
        }));
      }
      await reconcile();
      return;
    }

    return transaction(pool, async db => {
      if (act === 'cancel') {
        const actor = await authorize(db, req, req.user?.role_code === 'user' ? 'order.cancelOwn' : 'order.manage', true);
        const [rows] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [id]);
        const order = rows[0];
        fail(order, 'Không tìm thấy đơn hàng.', undefined, 404);
        const [paymentsRows] = await db.execute('SELECT * FROM payments WHERE order_id=? FOR UPDATE', [id]);
        const meta = native ? null : await shipStore.getMeta(id);
        const effStatus = shipStore.effectiveStatusCode(order.status, meta, paymentsRows[0]?.status, order.payment_expires_at || null);
        if (!await allowed(db, actor.role_code, 'order.manage')) fail(order.user_id === actor.id, 'Bạn không được thao tác đơn của người khác.', undefined, 403);
        fail(effStatus === 'pending' || effStatus === 'awaiting_payment', 'Chỉ được hủy đơn khi đang Chờ xác nhận hoặc Đang thanh toán.', undefined, 409);
        fail(!paymentsRows[0] || paymentsRows[0].status !== 'paid', 'Đơn đã thanh toán cần được xử lý hoàn tiền trước khi hủy.', undefined, 409);
        const [items] = await db.execute('SELECT i.*,v.product_id FROM order_items i JOIN product_variants v ON v.id=i.variant_id WHERE i.order_id=?', [id]);
        await lockStock(db, items.map(i => i.product_id), items.map(i => i.variant_id));
        for (const i of items) {
          await db.execute('UPDATE product_variants SET stock=stock+? WHERE id=?', [i.quantity, i.variant_id]);
          await db.execute('UPDATE products SET sold_count=GREATEST(0,CAST(sold_count AS SIGNED)-?) WHERE id=?', [i.quantity, i.product_id]);
          await db.execute("INSERT INTO inventory_movements(variant_id,order_id,changed_by,movement_type,quantity_delta,stock_after) SELECT id,?,?,'cancellation',?,stock FROM product_variants WHERE id=?", [id, actor.id, i.quantity, i.variant_id]);
        }
        const hasPayCol = await hasPayExpCol(db);
        if (native && hasPayCol) {
          await db.execute("UPDATE orders SET status='cancelled',cancelled_at=UTC_TIMESTAMP(3),auto_complete_at=NULL,payment_expires_at=NULL WHERE id=?", [id]);
        } else if (native) {
          await db.execute("UPDATE orders SET status='cancelled',cancelled_at=UTC_TIMESTAMP(3),auto_complete_at=NULL WHERE id=?", [id]);
        } else {
          await db.execute("UPDATE orders SET status='cancelled',cancelled_at=UTC_TIMESTAMP(3) WHERE id=?", [id]);
          await shipStore.patchMeta(id, cur => ({ ...cur, stage: 'cancelled', paymentExpiresAt: null }));
        }
        await db.execute("INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note) VALUES(?,?,?,'cancelled','Đơn hàng đã hủy và hoàn lại tồn kho.')", [id, actor.id, order.status]);
        await audit.record(db, actor, 'cancel', 'orders', id, order.order_code, { status: effStatus }, { status: 'cancelled' });
        return;
      }

      if (act === 'shipper_pickup') {
        if (!req.user) fail(false, 'Vui lòng đăng nhập để tiếp tục.', undefined, 401);
        const canShip = await allowed(db, req.user.role_code, 'shipping.manage');
        const canManage = await allowed(db, req.user.role_code, 'order.manage');
        fail(canShip || canManage, 'Bạn không có quyền nhận giao đơn hàng.', undefined, 403);
        const actor = await authorize(db, req, canShip ? 'shipping.manage' : 'order.manage', true);
        const [rows] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [id]);
        const order = rows[0];
        fail(order, 'Không tìm thấy đơn hàng.', undefined, 404);
        const meta = native ? null : await shipStore.getMeta(id);
        const effStatus = shipStore.effectiveStatusCode(order.status, meta);
        fail(effStatus === 'handed_over', 'Đơn hàng chưa ở bước Đã bàn giao vận chuyển.', undefined, 409);

        if (native) {
          if (actor.role_code === 'shipper' && order.shipper_id && order.shipper_id !== actor.id) {
            fail(false, 'Đơn hàng này đã được phân công cho Shipper khác.', undefined, 403);
          }
          const assignedShipperId = actor.role_code === 'shipper' ? actor.id : order.shipper_id;
          const tracking = order.tracking_code || makeTrackingCode();
          await db.execute(
            "UPDATE orders SET status='shipping', shipper_id=?, tracking_code=?, shipping_started_at=UTC_TIMESTAMP(3) WHERE id=?",
            [assignedShipperId, tracking, id]
          );
          await db.execute(
            "INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note) VALUES(?,?,'handed_over','shipping',?)",
            [id, actor.id, `Shipper ${actor.full_name} đã nhận kiện hàng (${tracking}) và bắt đầu đi giao.`]
          );
        } else {
          if (actor.role_code === 'shipper' && meta?.shipperCode && meta.shipperCode !== actor.public_code) {
            fail(false, 'Đơn hàng này đã được phân công cho Shipper khác.', undefined, 403);
          }
          const tracking = meta?.trackingCode || makeTrackingCode();
          const nowIso = new Date().toISOString();
          await shipStore.patchMeta(id, cur => ({
            ...cur,
            stage: 'shipping',
            trackingCode: tracking,
            shipperCode: actor.role_code === 'shipper' ? actor.public_code : (cur.shipperCode || ''),
            shipperName: actor.role_code === 'shipper' ? actor.full_name : (cur.shipperName || ''),
            shipperPhone: actor.role_code === 'shipper' ? actor.phone : (cur.shipperPhone || ''),
            shippingStartedAt: nowIso,
            extraHistory: [...(cur.extraHistory || []), {
              fromStatus: 'handed_over',
              toStatus: 'shipping',
              createdAt: nowIso,
              note: `Shipper ${actor.full_name} đã nhận kiện hàng (${tracking}) và bắt đầu đi giao.`,
              actorName: actor.full_name
            }]
          }));
        }
        await audit.record(db, actor, 'shipper_pickup', 'orders', id, order.order_code, { status: 'handed_over' }, { status: 'shipping' });
        return;
      }

      if (act === 'customer_confirm') {
        const actor = await authorize(db, req, 'order.viewOwn', true);
        const [rows] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [id]);
        const order = rows[0];
        fail(order, 'Không tìm thấy đơn hàng.', undefined, 404);
        fail(order.user_id === actor.id, 'Bạn không được xác nhận đơn của người khác.', undefined, 403);
        const meta = native ? null : await shipStore.getMeta(id);
        const effStatus = shipStore.effectiveStatusCode(order.status, meta);
        const shipperDelivered = native
          ? Boolean(order.status === 'shipping' && order.shipper_delivered_at && order.delivery_proof_image)
          : Boolean(effStatus === 'shipping' && meta?.shipperDeliveredAt && meta?.deliveryProofImage);
        fail(shipperDelivered, 'Shipper chưa xác nhận đã giao hàng nên bạn chưa thể bấm Đã nhận được hàng.', undefined, 409);

        if (native) {
          await db.execute("UPDATE orders SET status='completed', completed_at=UTC_TIMESTAMP(3), auto_complete_at=NULL WHERE id=?", [id]);
          await db.execute(
            "INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note) VALUES(?,?,?,'completed',?)",
            [id, actor.id, order.status, 'Khách hàng xác nhận đã nhận được hàng thành công.']
          );
        } else {
          await db.execute("UPDATE orders SET status='completed', completed_at=UTC_TIMESTAMP(3) WHERE id=?", [id]);
          await db.execute(
            "INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note) VALUES(?,?,'shipping','completed',?)",
            [id, actor.id, 'Khách hàng xác nhận đã nhận được hàng thành công.']
          );
          await shipStore.patchMeta(id, cur => ({ ...cur, stage: 'completed', autoCompleteAt: null }));
        }
        await audit.record(db, actor, 'customer_confirm', 'orders', id, order.order_code, { status: effStatus }, { status: 'completed' });
        return;
      }

      if (act === 'simulate_24h') {
        fail(demoResetCodes, 'Chức năng giả lập 24h chỉ dùng trong môi trường demo đồ án.', undefined, 403);
        if (!req.user) fail(false, 'Vui lòng đăng nhập để tiếp tục.', undefined, 401);
        const canShip = await allowed(db, req.user.role_code, 'shipping.manage');
        const canManage = await allowed(db, req.user.role_code, 'order.manage');
        fail(canShip || canManage, 'Bạn không có quyền chạy giả lập này.', undefined, 403);
        await authorize(db, req, canManage ? 'order.manage' : 'shipping.manage', true);
        const [rows] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [id]);
        const order = rows[0];
        fail(order, 'Không tìm thấy đơn hàng.', undefined, 404);
        if (native) {
          fail(order.status === 'shipping' && order.shipper_delivered_at && order.delivery_proof_image, 'Đơn hàng cần được Shipper gửi ảnh xác nhận giao trước khi giả lập qua 24h.', undefined, 409);
          await db.execute(
            "UPDATE orders SET shipper_delivered_at=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 25 HOUR), auto_complete_at=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 MINUTE) WHERE id=?",
            [id]
          );
          const [updatedRows] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [id]);
          await completeNativeAutoTimer(db, updatedRows[0]);
        } else {
          const meta = await shipStore.getMeta(id);
          fail(order.status === 'shipping' && meta?.shipperDeliveredAt && meta?.deliveryProofImage, 'Đơn hàng cần được Shipper gửi ảnh xác nhận giao trước khi giả lập qua 24h.', undefined, 409);
          await db.execute("UPDATE orders SET status='completed', completed_at=UTC_TIMESTAMP(3) WHERE id=?", [id]);
          await db.execute(
            "INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note) VALUES(?,NULL,'shipping','completed',?)",
            [id, 'Hệ thống tự động xác nhận Đã giao sau 24 giờ kể từ khi Shipper gửi ảnh giao hàng.']
          );
          await audit.record(
            db, { id: null, full_name: 'Hệ thống tự động (24h)' }, 'auto_complete', 'orders',
            id, order.order_code, { status: 'shipping' }, { status: 'completed' }
          );
          await shipStore.patchMeta(id, cur => ({
            ...cur,
            stage: 'completed',
            shipperDeliveredAt: new Date(Date.now() - 25 * 3600 * 1000).toISOString(),
            autoCompleteAt: null
          }));
        }
        return;
      }

      fail(act === 'advance', 'Thao tác đơn hàng không hợp lệ.');
      const actor = await authorize(db, req, 'order.manage', true);
      const [rows] = await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [id]);
      const order = rows[0];
      fail(order, 'Không tìm thấy đơn hàng.', undefined, 404);
      const [payRows] = await db.execute('SELECT status FROM payments WHERE order_id=? FOR UPDATE', [id]);
      const meta = native ? null : await shipStore.getMeta(id);
      const effStatus = shipStore.effectiveStatusCode(order.status, meta, payRows[0]?.status, order.payment_expires_at || null);
      fail(effStatus !== 'awaiting_payment', 'Đơn hàng đang ở trạng thái Đang thanh toán (chờ chuyển khoản trong 10 phút), chưa thể xác nhận chuẩn bị hàng.', undefined, 409);
      fail(body.expectedStatus === statusNames[effStatus], 'Trạng thái đơn vừa thay đổi. Hãy tải lại danh sách.', undefined, 409);

      const nextMap = {
        pending: 'preparing',
        preparing: 'handed_over',
        handed_over: 'shipping',
        shipping: 'completed'
      };
      const next = nextMap[effStatus];
      fail(next, 'Đơn không thể chuyển tiếp trạng thái.', undefined, 409);

      if (native) {
        let note = '';
        if (next === 'preparing') {
          await db.execute("UPDATE orders SET status='preparing', confirmed_at=UTC_TIMESTAMP(3) WHERE id=?", [id]);
          note = 'Shop đã xác nhận đơn hàng và bắt đầu chuẩn bị hàng.';
        } else if (next === 'handed_over') {
          let assignedShipperId = order.shipper_id || null;
          let shipperLabel = '';
          if (body.shipperCode) {
            const code = text(body.shipperCode, 40);
            const [shRows] = await db.execute("SELECT id, full_name FROM users WHERE public_code=? AND role_code='shipper' AND status='active' LIMIT 1", [code]);
            fail(shRows[0], 'Shipper được chọn không tồn tại hoặc đang bị khóa.');
            assignedShipperId = shRows[0].id;
            shipperLabel = shRows[0].full_name;
          }
          const tracking = order.tracking_code || makeTrackingCode();
          await db.execute(
            "UPDATE orders SET status='handed_over', tracking_code=?, shipper_id=?, handed_over_at=UTC_TIMESTAMP(3) WHERE id=?",
            [tracking, assignedShipperId, id]
          );
          note = shipperLabel
            ? `Shop đã đóng gói xong (${tracking}) và bàn giao cho Shipper ${shipperLabel}.`
            : `Shop đã đóng gói xong (${tracking}) và bàn giao cho đơn vị vận chuyển.`;
        } else if (next === 'shipping') {
          const tracking = order.tracking_code || makeTrackingCode();
          await db.execute(
            "UPDATE orders SET status='shipping', tracking_code=?, shipping_started_at=COALESCE(shipping_started_at, UTC_TIMESTAMP(3)) WHERE id=?",
            [tracking, id]
          );
          note = 'Đơn vị vận chuyển đang trên đường giao hàng đến người nhận.';
        } else if (next === 'completed') {
          await db.execute("UPDATE orders SET status='completed', completed_at=UTC_TIMESTAMP(3), auto_complete_at=NULL WHERE id=?", [id]);
          note = 'Xác nhận đơn hàng đã giao thành công.';
        }
        await db.execute('INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note) VALUES(?,?,?,?,?)', [id, actor.id, effStatus, next, note]);
      } else {
        const nowIso = new Date().toISOString();
        if (next === 'preparing') {
          await db.execute("UPDATE orders SET status='shipping' WHERE id=?", [id]);
          await db.execute("INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note) VALUES(?,?,'pending','shipping','Shop đã xác nhận đơn hàng và bắt đầu chuẩn bị hàng.')", [id, actor.id]);
          await shipStore.patchMeta(id, cur => ({ ...cur, stage: 'preparing', confirmedAt: nowIso }));
        } else if (next === 'handed_over') {
          let shObj = null;
          if (body.shipperCode) {
            const code = text(body.shipperCode, 40);
            const [shRows] = await db.execute("SELECT public_code, full_name, phone FROM users WHERE public_code=? AND role_code='shipper' AND status='active' LIMIT 1", [code]);
            fail(shRows[0], 'Shipper được chọn không tồn tại hoặc đang bị khóa.');
            shObj = shRows[0];
          }
          const tracking = meta?.trackingCode || makeTrackingCode();
          const note = shObj
            ? `Shop đã đóng gói xong (${tracking}) và bàn giao cho Shipper ${shObj.full_name}.`
            : `Shop đã đóng gói xong (${tracking}) và bàn giao cho đơn vị vận chuyển.`;
          await shipStore.patchMeta(id, cur => ({
            ...cur,
            stage: 'handed_over',
            trackingCode: tracking,
            shipperCode: shObj ? shObj.public_code : (cur.shipperCode || ''),
            shipperName: shObj ? shObj.full_name : (cur.shipperName || ''),
            shipperPhone: shObj ? shObj.phone : (cur.shipperPhone || ''),
            handedOverAt: nowIso,
            extraHistory: [...(cur.extraHistory || []), { fromStatus: 'preparing', toStatus: 'handed_over', createdAt: nowIso, note, actorName: actor.full_name }]
          }));
        } else if (next === 'shipping') {
          const tracking = meta?.trackingCode || makeTrackingCode();
          await shipStore.patchMeta(id, cur => ({
            ...cur,
            stage: 'shipping',
            trackingCode: tracking,
            shippingStartedAt: cur.shippingStartedAt || nowIso,
            extraHistory: [...(cur.extraHistory || []), { fromStatus: 'handed_over', toStatus: 'shipping', createdAt: nowIso, note: 'Đơn vị vận chuyển đang trên đường giao hàng đến người nhận.', actorName: actor.full_name }]
          }));
        } else if (next === 'completed') {
          await db.execute("UPDATE orders SET status='completed', completed_at=UTC_TIMESTAMP(3) WHERE id=?", [id]);
          await db.execute("INSERT INTO order_status_history(order_id,changed_by,from_status,to_status,note) VALUES(?,?,'shipping','completed','Xác nhận đơn hàng đã giao thành công.')", [id, actor.id]);
          await shipStore.patchMeta(id, cur => ({ ...cur, stage: 'completed', autoCompleteAt: null }));
        }
      }

      await audit.record(db, actor, 'advance', 'orders', id, order.order_code, { status: effStatus }, { status: next });
    });
  }

  async function detail(req, id) {
    await reconcile();
    const native = await shipStore.isNative(pool);
    const manages = req.user && await allowed(pool, req.user.role_code, 'order.manage');
    const ships = req.user && !manages && await allowed(pool, req.user.role_code, 'shipping.manage');
    const actor = await authorize(pool, req, manages ? 'order.manage' : (ships ? 'shipping.manage' : 'order.viewOwn'));
    const list = await repo.orders(pool, actor, shipStore), found = list.find(o => o.id === String(id));
    fail(found, 'Không tìm thấy đơn hoặc bạn không có quyền xem.', undefined, 404);
    if (native) {
      const [history] = await pool.execute(`SELECT h.from_status,h.to_status,h.created_at,h.note,h.proof_image_url,u.full_name AS actor_name
        FROM order_status_history h LEFT JOIN users u ON u.id=h.changed_by WHERE h.order_id=? ORDER BY h.created_at, h.id`, [found.id]);
      found.history = history.map(h => ({
        fromStatus: h.from_status ? statusNames[h.from_status] : null,
        toStatus: statusNames[h.to_status],
        createdAt: h.created_at,
        note: h.note,
        proofImage: h.proof_image_url || '',
        actorName: h.actor_name || 'Hệ thống tự động'
      }));
    } else {
      const [history] = await pool.execute(`SELECT h.from_status,h.to_status,h.created_at,h.note,u.full_name AS actor_name
        FROM order_status_history h LEFT JOIN users u ON u.id=h.changed_by WHERE h.order_id=? ORDER BY h.created_at, h.id`, [found.id]);
      const meta = await shipStore.getMeta(found.id);
      const mapped = history.map(h => {
        const isConfirmBridge = h.from_status === 'pending' && h.to_status === 'shipping' && meta?.confirmedAt;
        return {
          fromStatus: h.from_status ? statusNames[h.from_status] : null,
          toStatus: statusNames[isConfirmBridge ? 'preparing' : h.to_status],
          createdAt: h.created_at,
          note: h.note,
          proofImage: '',
          actorName: h.actor_name || 'Hệ thống tự động'
        };
      });
      const extras = (meta?.extraHistory || []).map(e => ({
        fromStatus: e.fromStatus ? statusNames[e.fromStatus] : null,
        toStatus: statusNames[e.toStatus],
        createdAt: e.createdAt,
        note: e.note || '',
        proofImage: e.proofImage || '',
        actorName: e.actorName || 'Hệ thống tự động'
      }));
      found.history = [...mapped, ...extras].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    }
    return found;
  }

  async function paymentStatus(req, id) {
    fail(Number.isSafeInteger(Number(id)) && Number(id) > 0, 'Mã đơn không hợp lệ.');
    if (!req.user) fail(false, 'Vui lòng đăng nhập để tiếp tục.', undefined, 401);
    await reconcile();
    const manages = await allowed(pool, req.user.role_code, 'order.manage');
    const actor = await authorize(pool, req, manages ? 'order.manage' : 'order.viewOwn');
    const list = await repo.orders(pool, actor, shipStore);
    const found = list.find(o => o.id === String(id));
    if (!found) {
      return { ok: true, expiredAndDeleted: true, paid: false };
    }
    const bank = payments ? await payments.publicBankInfo() : null;
    const urls = payments && bank ? payments.orderQrUrls(bank, found.total, found.code) : { qrUrl: '', fallbackQrUrl: '' };
    return {
      ok: true,
      expiredAndDeleted: false,
      paid: found.paymentStatus === 'paid',
      status: found.status,
      awaitingPayment: Boolean(found.awaitingPayment),
      paymentExpiresAt: found.paymentExpiresAt || null,
      order: found,
      bank,
      ...urls
    };
  }

  return { place, change, detail, reconcile, markOrderQrPaid, paymentStatus };
}

module.exports = { orderService };

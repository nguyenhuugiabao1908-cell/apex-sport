const { adminCatalog } = require('../services/catalog-service');
const { reviewStats, adminReviews, hasReviewTable } = require('../services/review-service');
const { statusNames, userDTO, authorize, allowed } = require('../security/index');
const { TIERS, tierFor, hasTierColumn, userTier, spendingByUser } = require('../services/tier-service');

async function products(db) {
  const [rows] = await db.query(`SELECT p.*,b.name AS brand,c.code AS category_code,parent.code AS parent_code
    FROM products p JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id
    LEFT JOIN categories parent ON parent.id=c.parent_id WHERE p.status='active' ORDER BY p.id`);
  const [variants] = await db.query(`SELECT v.*,o.value AS option_value,o.sort_order AS option_order,c.name AS color_name,
    c.image_url,c.sort_order AS color_order FROM product_variants v
    JOIN product_options o ON o.id=v.option_id JOIN product_colors c ON c.id=v.color_id
    WHERE v.is_active=TRUE ORDER BY v.product_id,o.sort_order,c.sort_order,v.id`);
  const stats = await reviewStats(db);
  return rows.map(p => {
    const list = variants.filter(v => v.product_id === p.id), colorImages = {};
    for (const v of list) if (v.color_name && v.image_url) colorImages[v.color_name] = v.image_url;
    return { id: p.public_code, name: p.name, brand: p.brand, category: p.parent_code || p.category_code,
      sub: p.parent_code ? p.category_code.split('.').at(-1) : '', price: p.price, oldPrice: p.old_price || 0,
      stock: list.reduce((s, v) => s + v.stock, 0), optLabel: p.option_label,
      options: [...new Set(list.map(v => v.option_value).filter(Boolean))], colors: [...new Set(list.map(v => v.color_name).filter(Boolean))],
      colorImages, image: p.main_image_url || '', description: p.description, rating: stats.get(p.id)?.rating ?? p.rating, reviewCount: stats.get(p.id)?.reviews || 0, sold: p.sold_count,
      featured: Boolean(p.featured), variants: list.map(v => ({ id: v.id, sku: v.sku, option: v.option_value, color: v.color_name, stock: v.stock })) };
  });
}

async function orders(db, user, shipStore = null) {
  if (!user) return [];
  const native = shipStore ? await shipStore.isNative(db) : true;
  const canManage = await allowed(db, user.role_code, 'order.manage');
  const canShip = !canManage && await allowed(db, user.role_code, 'shipping.manage');

  if (native) {
    let whereSql = 'WHERE o.user_id=?';
    let params = [user.id];
    if (canManage) {
      whereSql = '';
      params = [];
    } else if (canShip) {
      whereSql = "WHERE (o.status = 'handed_over' AND (o.shipper_id IS NULL OR o.shipper_id = ?)) OR o.shipper_id = ?";
      params = [user.id, user.id];
    }
    const [rows] = await db.execute(`SELECT o.*, u.public_code AS user_code,
        sh.public_code AS shipper_code, sh.full_name AS shipper_name, sh.phone AS shipper_phone,
        p.method, p.status AS payment_status
      FROM orders o
      JOIN users u ON u.id=o.user_id
      LEFT JOIN users sh ON sh.id=o.shipper_id
      LEFT JOIN payments p ON p.order_id=o.id
      ${whereSql} ORDER BY o.created_at DESC, o.id DESC`, params);
    if (!rows.length) return [];
    const ids = rows.map(r => r.id);
    const [items] = await db.query('SELECT * FROM order_items WHERE order_id IN (?) ORDER BY id', [ids]);
    return rows.map(o => {
      const effCode = shipStore
        ? shipStore.effectiveStatusCode(o.status, null, o.payment_status, o.payment_expires_at || null)
        : o.status;
      return {
        id: String(o.id),
        userId: o.user_code,
        code: o.order_code,
        trackingCode: o.tracking_code || '',
        createdAt: o.created_at,
        confirmedAt: o.confirmed_at || null,
        handedOverAt: o.handed_over_at || null,
        shippingStartedAt: o.shipping_started_at || null,
        shipperDelivered: Boolean(o.shipper_delivered_at && o.delivery_proof_image),
        shipperDeliveredAt: o.shipper_delivered_at || null,
        autoCompleteAt: o.auto_complete_at || null,
        paymentExpiresAt: o.payment_status !== 'paid' ? (o.payment_expires_at || null) : null,
        awaitingPayment: effCode === 'awaiting_payment',
        completedAt: o.completed_at || null,
        deliveryProofImage: o.delivery_proof_image || '',
        deliveryNote: o.delivery_note || '',
        shipperId: o.shipper_code || '',
        shipperName: o.shipper_name || '',
        shipperPhone: o.shipper_phone || '',
        customer: { name: o.recipient_name, phone: o.recipient_phone, email: o.recipient_email, address: o.shipping_address, note: o.customer_note || '' },
        status: statusNames[effCode],
        payment: o.method,
        paymentStatus: o.payment_status,
        subtotal: o.subtotal,
        discount: o.discount_amount,
        shipping: o.shipping_fee,
        total: o.total_amount,
        coupon: o.coupon_code,
        items: items.filter(i => i.order_id === o.id).map(i => ({
          pid: i.product_code, variantId: i.variant_id, name: i.product_name,
          image: i.image_url || '', option: i.option_value, color: i.color_name, price: i.unit_price, qty: i.quantity
        }))
      };
    });
  }

  // Fallback khi bảng orders chưa chạy ALTER TABLE bằng quyền root
  const allMeta = shipStore ? await shipStore.readAll() : {};
  const [rows] = await db.execute(`SELECT o.*, u.public_code AS user_code, p.method, p.status AS payment_status
    FROM orders o JOIN users u ON u.id=o.user_id LEFT JOIN payments p ON p.order_id=o.id
    ${canManage || canShip ? '' : 'WHERE o.user_id=?'} ORDER BY o.created_at DESC, o.id DESC`, canManage || canShip ? [] : [user.id]);
  if (!rows.length) return [];
  const filtered = canShip
    ? rows.filter(o => {
        const m = allMeta[String(o.id)];
        const st = shipStore ? shipStore.effectiveStatusCode(o.status, m, o.payment_status, o.payment_expires_at || null) : o.status;
        return (st === 'handed_over' && (!m?.shipperCode || m.shipperCode === user.public_code)) || m?.shipperCode === user.public_code;
      })
    : rows;
  if (!filtered.length) return [];
  const ids = filtered.map(r => r.id);
  const [items] = await db.query('SELECT * FROM order_items WHERE order_id IN (?) ORDER BY id', [ids]);
  return filtered.map(o => {
    const m = allMeta[String(o.id)] || {};
    const effCode = shipStore ? shipStore.effectiveStatusCode(o.status, m, o.payment_status, o.payment_expires_at || null) : o.status;
    return {
      id: String(o.id),
      userId: o.user_code,
      code: o.order_code,
      trackingCode: m.trackingCode || '',
      createdAt: o.created_at,
      confirmedAt: m.confirmedAt || null,
      handedOverAt: m.handedOverAt || null,
      shippingStartedAt: m.shippingStartedAt || null,
      shipperDelivered: Boolean(m.shipperDeliveredAt && m.deliveryProofImage),
      shipperDeliveredAt: m.shipperDeliveredAt || null,
      autoCompleteAt: m.autoCompleteAt || null,
      paymentExpiresAt: o.payment_status !== 'paid' ? (o.payment_expires_at || m.paymentExpiresAt || null) : null,
      awaitingPayment: effCode === 'awaiting_payment',
      completedAt: o.completed_at || null,
      deliveryProofImage: m.deliveryProofImage || '',
      deliveryNote: m.deliveryNote || '',
      shipperId: m.shipperCode || '',
      shipperName: m.shipperName || '',
      shipperPhone: m.shipperPhone || '',
      customer: { name: o.recipient_name, phone: o.recipient_phone, email: o.recipient_email, address: o.shipping_address, note: o.customer_note || '' },
      status: statusNames[effCode],
      payment: o.method,
      paymentStatus: o.payment_status,
      subtotal: o.subtotal,
      discount: o.discount_amount,
      shipping: o.shipping_fee,
      total: o.total_amount,
      coupon: o.coupon_code,
      items: items.filter(i => i.order_id === o.id).map(i => ({
        pid: i.product_code, variantId: i.variant_id, name: i.product_name,
        image: i.image_url || '', option: i.option_value, color: i.color_name, price: i.unit_price, qty: i.quantity
      }))
    };
  });
}

async function categories(db) {
  const [rows] = await db.query('SELECT * FROM categories WHERE is_active=TRUE ORDER BY parent_id IS NOT NULL, sort_order, id');
  const map = {};
  const byId = new Map();
  for (const r of rows) {
    byId.set(r.id, r);
    if (!r.parent_id) {
      map[r.code] = {
        name: r.name,
        icon: r.icon || 'fa-medal',
        desc: r.description || 'Sản phẩm chính hãng tuyển chọn tại APEX SPORT',
        subs: {}
      };
    }
  }
  for (const r of rows) {
    if (r.parent_id) {
      const parent = byId.get(r.parent_id);
      if (parent && map[parent.code]) {
        const subKey = r.code.includes('.') ? r.code.split('.').at(-1) : r.code;
        map[parent.code].subs[subKey] = r.name;
      }
    }
  }
  return map;
}

async function bootstrap(db, req, carts, addresses, shipStore = null, vouchers = null, payments = null) {
  if (shipStore) await shipStore.ensureShipperRole(db);
  const [permissionRows] = await db.query('SELECT role_code,permission_code FROM role_permissions');
  const permissions = { guest: [], user: [], staff: [], shipper: [], admin: [] };
  for (const row of permissionRows) (permissions[row.role_code] ||= []).push(row.permission_code);
  let users = [];
  if (req.user?.role_code === 'admin') {
    await authorize(db, req, 'user.manage');
    const [rows] = await db.query("SELECT * FROM users WHERE status<>'deleted' ORDER BY created_at,id");
    const spending = await spendingByUser(db);
    users = rows.map(u => ({ ...userDTO(u), tier: u.role_code === 'user' ? { ...tierFor(spending.get(u.id) || 0, u.tier_override), auto: tierFor(spending.get(u.id) || 0) } : null }));
  }
  let shippers = [];
  if (req.user && await allowed(db, req.user.role_code, 'order.manage')) {
    const [shRows] = await db.query("SELECT public_code, full_name, phone FROM users WHERE role_code='shipper' AND status='active' ORDER BY id");
    shippers = shRows.map(r => ({ id: r.public_code, name: r.full_name, phone: r.phone }));
  }
  const canCatalog = Boolean(req.user && await allowed(db, req.user.role_code, 'product.manage'));
  const catalog = canCatalog ? await adminCatalog(db) : null;
  const reviewList = canCatalog ? await adminReviews(db) : [];
  const reviewsReady = canCatalog && await hasReviewTable(db);
  let adminVouchers = [];
  if (req.user && vouchers && await allowed(db, req.user.role_code, 'product.manage')) {
    adminVouchers = await vouchers.adminList(db);
  }
  const cart = req.user && !await allowed(db, req.user.role_code, 'cart.use') ? { lines: [], coupon: null, appliedCoupon: null } : await carts.read(db, req);
  const coupons = vouchers
    ? await vouchers.publicCouponsMap(db, req.user)
    : Object.fromEntries((await db.query('SELECT * FROM coupons WHERE is_active=TRUE AND (starts_at IS NULL OR starts_at<=UTC_TIMESTAMP(3)) AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP(3))'))[0].map(c => [c.code, { type: c.discount_type, value: c.value, label: c.label, min: c.min_order_amount }]));
  if (cart.appliedCoupon && !coupons[cart.appliedCoupon.code]) {
    coupons[cart.appliedCoupon.code] = {
      type: cart.appliedCoupon.type,
      value: cart.appliedCoupon.value,
      label: cart.appliedCoupon.label,
      min: cart.appliedCoupon.min,
      secretApplied: true
    };
  }
  const addressBook = req.user && addresses ? await addresses.list(db, req.user) : [];
  const paymentBank = payments ? await payments.publicBankInfo() : null;
  const tier = req.user?.role_code === 'user' ? await userTier(db, req.user.id) : null;
  return {
    tier,
    catalog,
    adminReviews: reviewList,
    reviewsReady,
    tiers: TIERS.map(({ name, percent, minSpent }) => ({ name, percent, minSpent })),
    tierEditable: users.length > 0 && await hasTierColumn(db),
    products: await products(db), categories: await categories(db), orders: await orders(db, req.user, shipStore),
    users, shippers, adminVouchers, paymentBank, user: userDTO(req.user), addresses: addressBook, cart: cart.lines, coupon: cart.coupon, permissions,
    coupons,
    storage: 'mysql'
  };
}

module.exports = { products, categories, orders, bootstrap };

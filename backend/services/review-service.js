// Đánh giá sản phẩm: khách đã nhận hàng mới được viết; chủ đánh giá sửa/xóa; Admin ẩn/hiện/xóa.
const { transaction } = require('../database/db');
const { fail, authorize, allowed, text } = require('../security/index');
const audit = require('./audit-service');

const NOT_READY = 'Chưa bật chức năng đánh giá. Hãy chạy UPGRADE_DATABASE.cmd.';
const snap = r => r ? { rating: r.rating, comment: r.comment, status: r.status } : null;

// Bảng chỉ có sau khi chạy database/11_product_reviews.sql.
async function hasReviewTable(db) {
  const [rows] = await db.query("SHOW TABLES LIKE 'product_reviews'");
  return rows.length > 0;
}

// Điểm trung bình của các đánh giá đang hiển thị, theo id sản phẩm.
async function reviewStats(db) {
  if (!await hasReviewTable(db)) return new Map();
  const [rows] = await db.query("SELECT product_id, AVG(rating) AS average, COUNT(*) AS total FROM product_reviews WHERE status='visible' GROUP BY product_id");
  return new Map(rows.map(r => [r.product_id, { rating: Math.round(Number(r.average) * 10) / 10, reviews: Number(r.total) }]));
}

async function adminReviews(db) {
  if (!await hasReviewTable(db)) return [];
  const [rows] = await db.query(`SELECT r.*, p.public_code AS pid, p.name AS product_name, u.full_name AS user_name
    FROM product_reviews r JOIN products p ON p.id=r.product_id JOIN users u ON u.id=r.user_id ORDER BY r.id DESC LIMIT 200`);
  return rows.map(r => ({ id: String(r.id), pid: r.pid, product: r.product_name, user: r.user_name, rating: r.rating, comment: r.comment, status: r.status, createdAt: r.created_at }));
}

async function hasBought(db, userId, productCode) {
  const [rows] = await db.execute(`SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id
    WHERE o.user_id=? AND o.status='completed' AND i.product_code=? LIMIT 1`, [userId, productCode]);
  return rows.length > 0;
}

function reviewService(pool) {
  async function product(db, code) {
    const [rows] = await db.execute("SELECT id, name FROM products WHERE public_code=? AND status='active'", [text(String(code || ''), 40)]);
    fail(rows[0], 'Sản phẩm không còn tồn tại.', undefined, 404);
    return rows[0];
  }
  async function list(req, code) {
    const p = await product(pool, code);
    if (!await hasReviewTable(pool)) return { ok: true, ready: false, reviews: [], mine: null, canReview: false };
    const userId = req.user?.id || 0;
    const [rows] = await pool.execute(`SELECT r.*, u.full_name AS user_name FROM product_reviews r JOIN users u ON u.id=r.user_id
      WHERE r.product_id=? AND (r.status='visible' OR r.user_id=?) ORDER BY r.created_at DESC, r.id DESC LIMIT 100`, [p.id, userId]);
    const dto = r => ({ id: String(r.id), user: r.user_name, rating: r.rating, comment: r.comment, hidden: r.status === 'hidden', createdAt: r.created_at, mine: r.user_id === userId });
    const mine = rows.find(r => r.user_id === userId);
    const canReview = Boolean(req.user && await allowed(pool, req.user.role_code, 'order.viewOwn') && await hasBought(pool, userId, code));
    return { ok: true, ready: true, reviews: rows.map(dto), mine: mine ? dto(mine) : null, canReview };
  }
  async function save(req, code, body) {
    const rating = Number(body.rating), comment = text(body.comment || '', 1000);
    fail(Number.isInteger(rating) && rating >= 1 && rating <= 5, 'Vui lòng chọn từ 1 đến 5 sao.', 'rating');
    fail(await hasReviewTable(pool), NOT_READY, undefined, 409);
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'order.viewOwn', true);
      const p = await product(db, code);
      fail(await hasBought(db, actor.id, code), 'Bạn chỉ đánh giá được sản phẩm đã nhận hàng.', undefined, 403);
      const [rows] = await db.execute('SELECT * FROM product_reviews WHERE user_id=? AND product_id=? FOR UPDATE', [actor.id, p.id]);
      const before = rows[0];
      if (before) await db.execute('UPDATE product_reviews SET rating=?, comment=? WHERE id=?', [rating, comment, before.id]);
      else await db.execute('INSERT INTO product_reviews(product_id,user_id,rating,comment) VALUES(?,?,?,?)', [p.id, actor.id, rating, comment]);
      const [[after]] = await db.execute('SELECT * FROM product_reviews WHERE user_id=? AND product_id=?', [actor.id, p.id]);
      await audit.record(db, actor, before ? 'update' : 'create', 'reviews', after.id, p.name, snap(before), snap(after));
      return { ok: true };
    });
  }
  async function locked(db, id) {
    fail(Number.isSafeInteger(Number(id)) && Number(id) > 0, 'Mã đánh giá không hợp lệ.');
    const [rows] = await db.execute(`SELECT r.*, p.name AS product_name FROM product_reviews r JOIN products p ON p.id=r.product_id WHERE r.id=? FOR UPDATE`, [Number(id)]);
    fail(rows[0], 'Đánh giá không còn tồn tại.', undefined, 404);
    return rows[0];
  }
  async function remove(req, id) {
    fail(req.user, 'Vui lòng đăng nhập để tiếp tục.', undefined, 401);
    fail(await hasReviewTable(pool), NOT_READY, undefined, 409);
    return transaction(pool, async db => {
      const manages = await allowed(db, req.user.role_code, 'product.manage');
      const actor = await authorize(db, req, manages ? 'product.manage' : 'order.viewOwn', true);
      const r = await locked(db, id);
      fail(manages || r.user_id === actor.id, 'Bạn không được xóa đánh giá của người khác.', undefined, 403);
      await db.execute('DELETE FROM product_reviews WHERE id=?', [r.id]);
      await audit.record(db, actor, 'delete', 'reviews', r.id, r.product_name, snap(r), null);
    });
  }
  async function setStatus(req, id, body) {
    fail(['visible', 'hidden'].includes(body.status), 'Trạng thái không hợp lệ.');
    fail(await hasReviewTable(pool), NOT_READY, undefined, 409);
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'product.manage', true);
      const r = await locked(db, id);
      await db.execute('UPDATE product_reviews SET status=? WHERE id=?', [body.status, r.id]);
      await audit.record(db, actor, 'update', 'reviews', r.id, r.product_name, snap(r), snap({ ...r, status: body.status }));
    });
  }
  return { list, save, remove, setStatus };
}
module.exports = { reviewService, reviewStats, adminReviews, hasReviewTable };

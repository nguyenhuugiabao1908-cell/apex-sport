// Thống kê doanh thu cho Admin (quyền audit.view). Chỉ đọc dữ liệu.
// Doanh thu tính theo đơn Đã giao, lọc theo ngày giao (giờ Việt Nam, UTC+7).
const { fail, authorize, statusNames } = require('../security/index');
const { workbook } = require('./xlsx');

const VN_OFFSET = 7 * 3600000, DAY = 86400000;
const STATUS_ORDER = ['awaiting_payment', 'pending', 'preparing', 'handed_over', 'shipping', 'completed', 'cancelled'];

// 'YYYY-MM-DD' theo giờ Việt Nam -> thời điểm UTC bắt đầu ngày đó.
function dayStart(value, field) {
  if (value === undefined || value === '') return null;
  const time = /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? Date.parse(value + 'T00:00:00Z') : NaN;
  fail(Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value, 'Ngày không hợp lệ.', field);
  return new Date(time - VN_OFFSET);
}

function period(query = {}) {
  const from = dayStart(query.from, 'from'), to = dayStart(query.to, 'to');
  fail(!from || !to || from <= to, 'Ngày bắt đầu phải trước ngày kết thúc.', 'from');
  return { from: query.from || '', to: query.to || '', start: from, end: to ? new Date(to.getTime() + DAY) : null };
}

function between(column, { start, end }) {
  const parts = [], params = [];
  if (start) { parts.push(`${column} >= ?`); params.push(start); }
  if (end) { parts.push(`${column} < ?`); params.push(end); }
  return { sql: parts.map(p => ' AND ' + p).join(''), params };
}

const numbers = (row, keys) => { for (const k of keys) row[k] = Number(row[k] || 0); return row; };

async function collect(db, range) {
  const done = between('o.completed_at', range), created = between('o.created_at', range);
  const base = `FROM orders o WHERE o.status='completed'${done.sql}`;
  const items = `FROM orders o
    JOIN order_items i ON i.order_id=o.id
    JOIN products p ON p.public_code=i.product_code`;
  const filter = `WHERE o.status='completed'${done.sql}`;
  const rows = async (sql, params) => (await db.execute(sql, params))[0];

  const [summary] = await rows(`SELECT COUNT(*) AS orders, COALESCE(SUM(o.total_amount),0) AS revenue,
    COALESCE(SUM(o.subtotal),0) AS goods, COALESCE(SUM(o.discount_amount),0) AS discount,
    COALESCE(SUM(o.shipping_fee),0) AS shipping ${base}`, done.params);
  const products = await rows(`SELECT p.public_code AS pid, p.name, SUM(i.quantity) AS quantity, SUM(i.line_total) AS amount
    ${items} ${filter} GROUP BY p.id, p.public_code, p.name ORDER BY quantity DESC, amount DESC, p.id`, done.params);
  const categories = await rows(`SELECT COALESCE(parent.name,c.name) AS name, SUM(i.quantity) AS quantity, SUM(i.line_total) AS amount
    ${items} JOIN categories c ON c.id=p.category_id LEFT JOIN categories parent ON parent.id=c.parent_id
    ${filter} GROUP BY COALESCE(parent.id,c.id), COALESCE(parent.name,c.name) ORDER BY amount DESC`, done.params);
  const brands = await rows(`SELECT b.name, SUM(i.quantity) AS quantity, SUM(i.line_total) AS amount
    ${items} JOIN brands b ON b.id=p.brand_id ${filter} GROUP BY b.id, b.name ORDER BY amount DESC`, done.params);
  const customers = await rows(`SELECT u.full_name AS name, u.email, COUNT(*) AS orders, SUM(o.total_amount) AS amount
    FROM orders o JOIN users u ON u.id=o.user_id ${filter} GROUP BY u.id, u.full_name, u.email ORDER BY amount DESC, u.id`, done.params);
  // Tình trạng của mọi đơn được đặt trong khoảng thời gian.
  const statuses = await rows(`SELECT CASE WHEN o.status='pending' AND o.payment_expires_at IS NOT NULL AND p.status='unpaid'
      THEN 'awaiting_payment' ELSE o.status END AS code, COUNT(*) AS orders
    FROM orders o LEFT JOIN payments p ON p.order_id=o.id WHERE 1=1${created.sql} GROUP BY code`, created.params);

  numbers(summary, ['orders', 'revenue', 'goods', 'discount', 'shipping']);
  for (const list of [products, categories, brands]) list.forEach(r => numbers(r, ['quantity', 'amount']));
  customers.forEach(r => numbers(r, ['orders', 'amount']));
  summary.items = products.reduce((s, p) => s + p.quantity, 0);
  summary.average = summary.orders ? Math.round(summary.revenue / summary.orders) : 0;
  return {
    from: range.from, to: range.to, summary, products, categories, brands, customers,
    statuses: statuses.map(s => ({ code: s.code, name: statusNames[s.code] || s.code, orders: Number(s.orders) }))
      .sort((a, b) => STATUS_ORDER.indexOf(a.code) - STATUS_ORDER.indexOf(b.code))
  };
}

const local = value => {
  if (!value) return '';
  const d = new Date(new Date(value).getTime() + VN_OFFSET), two = n => String(n).padStart(2, '0');
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
};
const dmy = value => value ? value.split('-').reverse().join('/') : '';

function reportService(pool) {
  async function summary(req) {
    await authorize(pool, req, 'audit.view');
    return { ok: true, ...await collect(pool, period(req.query)) };
  }
  async function excel(req) {
    await authorize(pool, req, 'audit.view');
    const range = period(req.query), data = await collect(pool, range), s = data.summary;
    const done = between('o.completed_at', range);
    const [orders] = await pool.execute(`SELECT o.order_code, o.completed_at, o.recipient_name, p.method,
        o.subtotal, o.discount_amount, o.shipping_fee, o.total_amount
      FROM orders o LEFT JOIN payments p ON p.order_id=o.id
      WHERE o.status='completed'${done.sql} ORDER BY o.completed_at DESC, o.id DESC`, done.params);
    const periodText = range.from || range.to ? `${dmy(range.from) || 'đầu'} đến ${dmy(range.to) || 'nay'}` : 'Toàn bộ thời gian';
    const buffer = workbook([
      { name: 'Tổng quan', widths: [34, 24], header: ['Chỉ tiêu', 'Giá trị'], rows: [
        ['Khoảng thời gian (ngày giao)', periodText], ['Xuất lúc', local(new Date())],
        ['Số đơn đã giao', s.orders], ['Số sản phẩm đã bán', s.items], ['Tiền hàng (VND)', s.goods],
        ['Giảm giá (VND)', s.discount], ['Phí giao hàng (VND)', s.shipping], ['Doanh thu thực thu (VND)', s.revenue],
        ['Giá trị đơn trung bình (VND)', s.average]] },
      { name: 'Sản phẩm bán chạy', widths: [8, 56, 14, 18], header: ['Hạng', 'Sản phẩm', 'Số lượng', 'Tiền hàng (VND)'],
        rows: data.products.map((p, i) => [i + 1, p.name, p.quantity, p.amount]) },
      { name: 'Theo danh mục', widths: [30, 14, 18], header: ['Danh mục', 'Số lượng', 'Tiền hàng (VND)'],
        rows: data.categories.map(c => [c.name, c.quantity, c.amount]) },
      { name: 'Theo thương hiệu', widths: [30, 14, 18], header: ['Thương hiệu', 'Số lượng', 'Tiền hàng (VND)'],
        rows: data.brands.map(b => [b.name, b.quantity, b.amount]) },
      { name: 'Khách hàng', widths: [30, 34, 12, 18], header: ['Khách hàng', 'Email', 'Số đơn', 'Đã chi (VND)'],
        rows: data.customers.map(c => [c.name, c.email, c.orders, c.amount]) },
      { name: 'Đơn đã giao', widths: [24, 18, 28, 14, 16, 14, 14, 16],
        header: ['Mã đơn', 'Ngày giao', 'Người nhận', 'Thanh toán', 'Tiền hàng', 'Giảm giá', 'Phí giao', 'Tổng thu'],
        rows: orders.map(o => [o.order_code, local(o.completed_at), o.recipient_name, String(o.method || '').toUpperCase(),
          Number(o.subtotal), Number(o.discount_amount), Number(o.shipping_fee), Number(o.total_amount)]) }
    ]);
    const suffix = range.from || range.to ? `${range.from || 'dau'}_${range.to || 'nay'}` : 'toan-bo';
    return { buffer, filename: `bao-cao-doanh-thu_${suffix}.xlsx` };
  }
  return { summary, excel };
}
module.exports = { reportService };

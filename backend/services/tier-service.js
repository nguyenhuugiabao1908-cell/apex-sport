// Hạng khách hàng: tính trực tiếp từ MySQL theo tổng tiền các đơn "Đã giao".
// Muốn đổi mốc chi tiêu hoặc phần trăm giảm thì chỉ sửa bảng TIERS dưới đây (xếp theo minSpent tăng dần).
const TIERS = [
  { name: 'Thành viên', minSpent: 0, percent: 0 },
  { name: 'Bạc', minSpent: 2000000, percent: 5 },
  { name: 'Vàng', minSpent: 5000000, percent: 10 },
  { name: 'Bạch kim', minSpent: 10000000, percent: 15 },
  { name: 'Kim cương', minSpent: 20000000, percent: 20 }
];

// override: hạng Admin chọn tay (0..4); null = tự động theo chi tiêu.
function tierFor(spent, override = null) {
  const manual = override !== null && override !== undefined && Boolean(TIERS[override]);
  let level = 0;
  if (manual) level = Number(override);
  else while (level + 1 < TIERS.length && spent >= TIERS[level + 1].minSpent) level++;
  const current = TIERS[level], next = manual ? null : TIERS[level + 1];
  return {
    level, name: current.name, percent: current.percent, spent, manual,
    next: next ? { name: next.name, percent: next.percent, minSpent: next.minSpent, remaining: next.minSpent - spent } : null
  };
}

// Cột tier_override chỉ có sau khi chạy database/10_customer_tier.sql.
async function hasTierColumn(db) {
  const [rows] = await db.query("SHOW COLUMNS FROM users LIKE 'tier_override'");
  return rows.length > 0;
}

async function userTier(db, userId) {
  let override = null;
  if (await hasTierColumn(db)) {
    const [users] = await db.execute('SELECT tier_override FROM users WHERE id=?', [userId]);
    override = users[0]?.tier_override ?? null;
  }
  const [rows] = await db.execute("SELECT COALESCE(SUM(total_amount),0) AS spent FROM orders WHERE user_id=? AND status='completed'", [userId]);
  return tierFor(Number(rows[0].spent), override);
}

// Tổng chi tiêu của mọi khách trong một truy vấn, dùng cho bảng người dùng của Admin.
async function spendingByUser(db) {
  const [rows] = await db.query("SELECT user_id, SUM(total_amount) AS spent FROM orders WHERE status='completed' GROUP BY user_id");
  return new Map(rows.map(r => [r.user_id, Number(r.spent)]));
}

module.exports = { TIERS, tierFor, hasTierColumn, userTier, spendingByUser };

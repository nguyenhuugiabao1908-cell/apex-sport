const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

class HttpError extends Error {
  constructor(status, message, field, extra = {}) { super(message); Object.assign(this, { status, field }, extra); }
}
const fail = (condition, message, field, status = 400) => { if (!condition) throw new HttpError(status, message, field); };
const token = () => crypto.randomBytes(32).toString('hex');
const digest = value => crypto.createHash('sha256').update(value).digest();
const publicCode = prefix => prefix + crypto.randomUUID().replaceAll('-', '');
const statusNames = {
  awaiting_payment: 'Đang thanh toán',
  pending: 'Chờ xác nhận',
  preparing: 'Đang chuẩn bị hàng',
  handed_over: 'Đã bàn giao vận chuyển',
  shipping: 'Đang giao',
  completed: 'Đã giao',
  cancelled: 'Đã hủy'
};
const text = (value, max = 500) => { fail(typeof value === 'string' && value.length <= max, 'Dữ liệu văn bản không hợp lệ.'); return value.trim(); };
function person(input, checkout = false) {
  const name = text(input.name, 120).replace(/\s+/g, ' '), phone = text(input.phone, 20), address = text(input.address || '', 500);
  fail(name.split(' ').length >= 2, 'Họ và tên cần ít nhất hai từ.', 'name');
  fail(/^0\d{9}$/.test(phone), 'Số điện thoại phải có 10 chữ số và bắt đầu bằng 0.', 'phone');
  fail((!checkout && !address) || address.length >= 10, 'Địa chỉ cần ít nhất 10 ký tự.', 'address');
  return { name, phone, address };
}
const VALID_EMAIL_TLDS = new Set([
  'com', 'vn', 'net', 'org', 'edu', 'gov', 'info', 'io', 'co', 'me', 'ai', 'app', 'dev',
  'tech', 'store', 'shop', 'online', 'site', 'xyz', 'asia', 'biz', 'pro', 'name', 'mobi',
  'tv', 'cc', 'ws', 'us', 'uk', 'jp', 'kr', 'cn', 'tw', 'hk', 'sg', 'my', 'th', 'id', 'ph',
  'au', 'nz', 'ca', 'de', 'fr', 'it', 'es', 'nl', 'se', 'no', 'fi', 'dk', 'ch', 'at', 'be',
  'pl', 'cz', 'ru', 'in', 'br', 'mx', 'ar', 'za', 'test'
]);
const TYPO_EMAIL_DOMAINS = new Set([
  'm.com', 'g.com', 'gm.com', 'gma.com', 'gmai.com', 'gmal.com', 'gamil.com', 'gmial.com',
  'gnail.com', 'gmil.com', 'gmail.co', 'gmail.vn', 'yaho.com', 'yahooo.com', 'hotmai.com',
  'hotmial.com', 'outlok.com', 'outllok.com', 'iclod.com'
]);
function checkEmailString(raw) {
  const mail = String(raw || '').trim().toLowerCase();
  if (!mail) return 'Vui lòng nhập địa chỉ email.';
  if (mail.length > 254) return 'Email quá dài (tối đa 254 ký tự).';
  const parts = mail.split('@');
  if (parts.length !== 2) return 'Email không đúng định dạng (ví dụ: ten@gmail.com).';
  const [local, domain] = parts;
  if (!local || local.length > 64 || !/^[a-z0-9]+([._+-][a-z0-9]+)*$/.test(local)) {
    return 'Phần tên email trước @ không hợp lệ (chỉ dùng chữ không dấu, số và dấu chấm).';
  }
  if (TYPO_EMAIL_DOMAINS.has(domain)) {
    return 'Tên miền email không hợp lệ (bạn có muốn nhập @gmail.com không?).';
  }
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some(l => !l || l.length > 63 || !/^[a-z0-9-]+$/.test(l) || l.startsWith('-') || l.endsWith('-'))) {
    return 'Email không đúng định dạng (ví dụ: ten@gmail.com).';
  }
  const tld = labels.at(-1), sld = labels.at(-2);
  if (!VALID_EMAIL_TLDS.has(tld)) {
    return 'Phần đuôi tên miền email (.' + tld + ') không hợp lệ.';
  }
  if (sld.length < 2 || !/[a-z]/.test(sld)) {
    return 'Tên miền email sau @ cần tối thiểu 2 ký tự chữ (ví dụ: @gmail.com).';
  }
  return '';
}
function email(value, required = true) {
  const mail = text(value || '', 254).toLowerCase();
  if (!required && !mail) return '';
  const errMsg = checkEmailString(mail);
  fail(!errMsg, errMsg || 'Email không đúng định dạng.', 'email');
  return mail;
}
function password(value) {
  fail(typeof value === 'string' && value.length >= 6 && value.length <= 256, 'Mật khẩu cần từ 6 đến 256 ký tự.', 'newPassword');
  return value;
}
function quantity(value) { fail(Number.isSafeInteger(value) && value > 0 && value <= 1000000, 'Số lượng phải là số nguyên dương.'); return value; }
async function hashPassword(value) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(value, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `$scrypt$N=16384,r=8,p=1$${salt}$${hash.toString('hex')}`;
}
async function verifyPassword(value, encoded) {
  if (typeof value !== 'string' || value.length > 256) return false;
  const parts = String(encoded).split('$');
  if (parts.length !== 5 || parts[1] !== 'scrypt' || parts[2] !== 'N=16384,r=8,p=1') return false;
  const expected = Buffer.from(parts[4], 'hex');
  if (expected.length !== 64) return false;
  const actual = await scrypt(value, parts[3], 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return crypto.timingSafeEqual(actual, expected);
}
function userDTO(u) {
  return u ? { id: u.public_code, name: u.full_name, email: u.email, username: u.username || '', phone: u.phone,
    address: u.default_address, role: u.role_code, status: u.status, createdAt: u.created_at } : null;
}
async function allowed(db, role, permission) {
  const [rows] = await db.execute('SELECT 1 FROM role_permissions WHERE role_code=? AND permission_code=?', [role, permission]);
  return rows.length > 0;
}
async function authorize(db, req, permission, lock = false) {
  if (!req.user) throw new HttpError(401, 'Vui lòng đăng nhập để tiếp tục.');
  const [rows] = await db.execute('SELECT * FROM users WHERE id=?' + (lock ? ' FOR UPDATE' : ''), [req.user.id]);
  const u = rows[0];
  fail(u && u.status === 'active', 'Phiên đăng nhập không còn hợp lệ.', undefined, 401);
  fail(await allowed(db, u.role_code, permission), 'Bạn không có quyền thực hiện thao tác này.', undefined, 403);
  return u;
}
module.exports = { HttpError, fail, token, digest, publicCode, statusNames, text, person, email, password, quantity, hashPassword, verifyPassword, userDTO, allowed, authorize };

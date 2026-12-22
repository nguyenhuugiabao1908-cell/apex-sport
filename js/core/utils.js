'use strict';
/* utils.js
   Tiện ích chung: định dạng tiền, escape HTML, toast, modal, confirm. */

/* =====================================================================
   3. TIỆN ÍCH CHUNG
   ===================================================================== */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const vndFmt = new Intl.NumberFormat('vi-VN');
const vnd = n => vndFmt.format(Math.round(Number(n) || 0)) + '₫';
const numFmt = n => vndFmt.format(n);

/* Chống XSS: mọi dữ liệu người dùng/Admin nhập phải qua hàm này trước khi chèn vào HTML */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Bỏ dấu tiếng Việt để tìm kiếm */
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();

/* Kiểm tra định dạng email chặt chẽ (chặn tên miền 1 ký tự như @m.com, lỗi gõ @gmai.com, đuôi lạ) */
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
function checkEmailFormat(raw, required = true) {
  const mail = String(raw || '').trim().toLowerCase();
  if (!mail) return required ? 'Vui lòng nhập địa chỉ email.' : '';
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

const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const getProduct = id => state.products.find(p => p.id === id);
const discountPct = p => (p.oldPrice && p.oldPrice > p.price) ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
const statusClass = s => 'st-' + String(s).replace(/ /g, '-');
const fmtDay = iso => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; };
const fmtTime = iso => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const fmtDate = iso => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const compactVnd = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + 'tr' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);

/* Ảnh placeholder (SVG) khi ảnh lỗi hoặc chưa có link */
const PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#0f172a"/></linearGradient>' +
  '<linearGradient id="o" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb923c"/><stop offset="1" stop-color="#ef4444"/></linearGradient></defs>' +
  '<rect width="400" height="400" fill="url(#g)"/><polygon points="200,110 290,160 290,260 200,310 110,260 110,160" fill="url(#o)" opacity=".95"/>' +
  '<path d="M212 135 L150 215 H192 L182 285 L252 195 H210 Z" fill="#fff"/>' +
  '<text x="200" y="352" text-anchor="middle" font-family="Arial,sans-serif" font-size="22" font-weight="700" fill="#94a3b8" letter-spacing="4">APEX SPORT</text></svg>');
window.imgFallback = el => { el.onerror = null; el.src = PLACEHOLDER; };
const imgSrc = p => p && p.image ? esc(p.image) : PLACEHOLDER;
const imgTag = (src, alt, cls = '') => `<img src="${src}" alt="${esc(alt)}" loading="lazy" class="${cls}" onerror="imgFallback(this)">`;

const stars = r => {
  let h = '';
  for (let i = 1; i <= 5; i++) {
    if (r >= i) h += '<i class="fa-solid fa-star"></i>';
    else if (r >= i - 0.5) h += '<i class="fa-solid fa-star-half-stroke"></i>';
    else h += '<i class="fa-regular fa-star"></i>';
  }
  return `<span class="text-amber-400 text-xs tracking-tight" aria-label="${r} trên 5 sao">${h}</span>`;
};

/* ---- Toast ---- */
function toast(msg, type = 'info') {
  const wrap = $('#toasts');
  const icon = type === 'success' ? 'fa-circle-check text-emerald-400' : type === 'error' ? 'fa-circle-exclamation text-red-400' : 'fa-circle-info text-orange-400';
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `<i class="fa-solid ${icon}"></i><span class="text-sm font-medium">${esc(msg)}</span>`;
  wrap.appendChild(el);
  while (wrap.children.length > 4) wrap.firstElementChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 3200);
}

/* ---- Modal (quản lý ngăn xếp để Esc đóng đúng lớp trên cùng) ---- */
const modalStack = [];
function openModal(id, html) {
  const m = document.getElementById(id);
  if (html != null) $('.modal-content', m).innerHTML = html;
  if (!m.classList.contains('open')) {
    m.classList.add('open');
    m._opener = document.activeElement;
    modalStack.push(id);
    document.body.style.overflow = 'hidden';
  }
  setTimeout(() => { const f = $('[autofocus]', m) || focusables(m)[0]; if (f && !m.contains(document.activeElement)) f.focus(); }, 30);
}
function closeModal(id) {
  const m = document.getElementById(id);
  if (!m || !m.classList.contains('open')) return;
  if (id === 'modal-address-form' && typeof destroyAddressPreviewMap === 'function') destroyAddressPreviewMap();
  m.classList.remove('open');
  const i = modalStack.lastIndexOf(id);
  if (i >= 0) modalStack.splice(i, 1);
  if (!modalStack.length) document.body.style.overflow = '';
  if (m._opener && document.contains(m._opener) && m._opener.focus) { try { m._opener.focus(); } catch (e) { /* bỏ qua */ } }
}
function focusables(root) {
  return $$('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])', root)
    .filter(el => el.offsetParent !== null);
}

/* ---- Hộp thoại xác nhận (thay cho confirm()) ---- */
let confirmResolve = null;
function confirmDialog({ title, message, okText = 'Đồng ý', cancelText = 'Hủy bỏ', danger = false, icon = 'fa-triangle-exclamation' }) {
  return new Promise(resolve => {
    confirmResolve = resolve;
    openModal('modal-confirm', `
      <div class="p-6 text-center">
        <div class="w-16 h-16 mx-auto grid place-items-center rounded-full ${danger ? 'bg-red-100 text-red-500' : 'bg-orange-100 text-orange-500'} text-2xl"><i class="fa-solid ${icon}"></i></div>
        <h1 id="confirm-dialog-title" class="mt-4 text-xl font-extrabold">${esc(title)}</h1>
        <p id="confirm-dialog-desc" class="mt-2 text-slate-600 text-sm">${message}</p>
        <div class="mt-6 grid grid-cols-2 gap-3">
          <button type="button" class="btn-outline" data-act="confirm-no" autofocus>${esc(cancelText)}</button>
          <button type="button" class="btn-primary ${danger ? 'btn-danger' : ''}" style="${danger ? 'background:#ef4444;box-shadow:none' : ''}" data-act="confirm-yes">${esc(okText)}</button>
        </div>
      </div>`);
  });
}
function resolveConfirm(v) {
  closeModal('modal-confirm');
  if (confirmResolve) { const r = confirmResolve; confirmResolve = null; r(v); }
}

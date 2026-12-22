'use strict';
/* account.js
   Giao diện tài khoản: menu người dùng ở header, hộp thoại đăng nhập / đăng ký,
   trang "Tài khoản của tôi" (hồ sơ, đơn hàng của tôi, đổi mật khẩu). */

/* ---------------------------------------------------------------------
   1. Kiểm tra dữ liệu form tài khoản
   Quy ước: trường "xxx2" phải trùng với trường "xxx" (nhập lại mật khẩu).
   --------------------------------------------------------------------- */
const AUTH_VALIDATORS = {
  name: v => v.trim().split(/\s+/).filter(Boolean).length >= 2 ? '' : 'Vui lòng nhập họ và tên đầy đủ (tối thiểu 2 từ).',
  email: v => checkEmailFormat(v, true),
  phone: v => /^0\d{9}$/.test(v.trim()) ? '' : 'Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0.',
  address: v => (!v.trim() || v.trim().length >= 10) ? '' : 'Địa chỉ quá ngắn (tối thiểu 10 ký tự).',
  password: v => v.length >= MIN_PASSWORD ? '' : `Mật khẩu tối thiểu ${MIN_PASSWORD} ký tự.`,
  oldPassword: v => v ? '' : 'Vui lòng nhập mật khẩu hiện tại.',
  newPassword: v => v.length >= MIN_PASSWORD ? '' : `Mật khẩu mới tối thiểu ${MIN_PASSWORD} ký tự.`,
  code: v => /^\d{6}$/.test(v.trim()) ? '' : 'Mã xác nhận gồm đúng 6 chữ số.'
};

function getAuthFieldMsg(form, name) {
  const el = form.elements.namedItem(name);
  if (!el) return '';
  if (/2$/.test(name)) {
    const base = form.elements.namedItem(name.slice(0, -1));
    return base && el.value === base.value && el.value.length >= MIN_PASSWORD ? '' : 'Mật khẩu nhập lại không khớp.';
  }
  if (name === 'newPassword') {
    const oldEl = form.elements.namedItem('oldPassword');
    if (oldEl && oldEl.value && el.value === oldEl.value) return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  }
  return AUTH_VALIDATORS[name] ? AUTH_VALIDATORS[name](el.value) : '';
}

function setAErr(form, name, msg, showValid = false) {
  const el = form.elements.namedItem(name), err = $(`[data-aerr="${name}"]`, form);
  if (el && el.classList) {
    const hasVal = Boolean(el.value.trim() || (el.type === 'password' && el.value));
    const isBad = Boolean(msg);
    const isGood = !isBad && showValid && hasVal;
    el.classList.toggle('is-invalid', isBad);
    el.classList.toggle('is-valid', isGood);
    el.setAttribute('aria-invalid', isBad ? 'true' : 'false');
  }
  if (err) err.textContent = msg || '';
}
function validateAuthField(form, name) {
  const el = form.elements.namedItem(name);
  if (!el) return true;
  el.dataset.touched = '1';
  const msg = getAuthFieldMsg(form, name);
  setAErr(form, name, msg, true);
  return !msg;
}
function validateAuthForm(form, names) {
  const results = names.map(n => validateAuthField(form, n));
  const firstBad = names[results.indexOf(false)];
  if (firstBad) form.elements.namedItem(firstBad).focus();
  return !firstBad;
}
/* Kiểm tra trực tiếp khi gõ / rời ô: khi nhập đúng sẽ xóa ngay chữ đỏ và hiện tích xanh */
function liveValidateAuth(el, kind) {
  const form = el.form;
  if (!form || !form.dataset.authform || !el.name) return;
  if (kind === 'blur') {
    if (el.value || el.dataset.touched || el.classList.contains('is-invalid')) {
      validateAuthField(form, el.name);
    }
  } else if (kind === 'input') {
    const msg = getAuthFieldMsg(form, el.name);
    const hasVal = Boolean(el.value.trim() || (el.type === 'password' && el.value));
    if (!msg && hasVal) {
      el.dataset.touched = '1';
      setAErr(form, el.name, '', true);
    } else if (el.dataset.touched || el.classList.contains('is-invalid') || el.classList.contains('is-valid')) {
      setAErr(form, el.name, el.dataset.touched || el.classList.contains('is-invalid') ? msg : '', false);
    }
  }
  if (el.name === 'password' || el.name === 'newPassword') {
    const confirmName = el.name + '2';
    const confirmEl = form.elements.namedItem(confirmName);
    if (confirmEl && (confirmEl.value || confirmEl.dataset.touched || confirmEl.classList.contains('is-invalid'))) {
      const cMsg = getAuthFieldMsg(form, confirmName);
      if (!cMsg && confirmEl.value) setAErr(form, confirmName, '', true);
      else if (confirmEl.dataset.touched || confirmEl.classList.contains('is-invalid')) setAErr(form, confirmName, cMsg, false);
    }
  }
}

/* ---------------------------------------------------------------------
   2. Menu người dùng ở header
   --------------------------------------------------------------------- */
function renderUserArea() {
  const u = state.user, box = $('#userArea');
  if (!u) {
    box.innerHTML = `<button type="button" class="btn-primary !py-2.5 !px-3.5 text-sm" data-act="open-auth" data-tab="login" aria-label="Đăng nhập">
      <i class="fa-solid fa-user"></i><span class="hidden sm:inline">Đăng nhập</span></button>`;
  } else {
    const last = u.name.replace(/\(.*?\)/g, '').trim().split(/\s+/).pop() || '?';
    const isAdmin = u.role === 'admin', isShipper = u.role === 'shipper';
    const roleCls = isAdmin ? 'bg-orange-100 text-orange-700' : isShipper ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-sky-700';
    const roleIc = isAdmin ? 'fa-user-shield' : isShipper ? 'fa-truck-fast' : 'fa-user';
    const wsLabel = isShipper ? 'Trạm giao hàng Shipper' : u.role === 'staff' ? 'Khu vực nhân viên' : 'Trang quản trị';
    box.innerHTML = `
      <button type="button" id="userBtn" class="flex items-center gap-2 pl-1 pr-2 sm:pr-3 h-11 rounded-full bg-white/10 border border-white/15 hover:bg-white/15 transition"
              data-act="toggle-usermenu" aria-haspopup="menu" aria-expanded="false" aria-label="Tài khoản của ${esc(u.name)}">
        <span class="w-9 h-9 grid place-items-center rounded-full bg-grad font-extrabold">${esc(last.charAt(0).toUpperCase())}</span>
        <span class="hidden md:inline text-sm font-semibold max-w-[110px] truncate">${esc(last)}</span>
        <i class="fa-solid fa-chevron-down text-[10px] text-slate-300 hidden sm:inline"></i>
      </button>
      <div id="userMenu" class="hidden absolute right-0 top-[calc(100%+12px)] w-64 rounded-2xl bg-white text-slate-800 shadow-2xl overflow-hidden z-50" role="menu">
        <div class="p-4 bg-slate-50 border-b border-slate-100">
          <div class="font-bold truncate">${esc(u.name)}</div>
          <div class="text-xs text-slate-500 truncate">${esc(u.email)}</div>
          <span class="badge mt-2 ${roleCls}"><i class="fa-solid ${roleIc}"></i>${esc(ROLES[u.role] || u.role)}</span>
        </div>
        <div class="p-2 text-sm">
          <button type="button" role="menuitem" class="menu-item" data-act="goto-account" data-tab="profile"><i class="fa-regular fa-id-card"></i>Hồ sơ của tôi</button>
          ${can('order.place') ? `<button type="button" role="menuitem" class="menu-item" data-act="goto-account" data-tab="addresses"><i class="fa-solid fa-location-dot"></i>Địa chỉ giao hàng</button>` : ''}
          ${can('order.viewOwn') ? `<button type="button" role="menuitem" class="menu-item" data-act="goto-account" data-tab="orders"><i class="fa-solid fa-box"></i>Đơn hàng của tôi</button>` : ''}
          ${can('dashboard.access') ? `<button type="button" role="menuitem" class="menu-item" data-act="goto-admin"><i class="fa-solid ${isShipper ? 'fa-truck-fast' : 'fa-gauge-high'}"></i>${wsLabel}</button>` : ''}
          <button type="button" role="menuitem" class="menu-item !text-red-600" data-act="logout"><i class="fa-solid fa-right-from-bracket !text-red-500"></i>Đăng xuất</button>
        </div>
      </div>`;
  }
  /* Ẩn/hiện các mục điều hướng theo quyền (data-need="tên.quyền") */
  $$('[data-need]').forEach(el => el.classList.toggle('hidden', !can(el.dataset.need)));
  $$('[data-workspace-label]').forEach(el => {
    el.textContent = state.user?.role === 'shipper' ? 'Trạm Shipper' : state.user?.role === 'staff' ? 'Nhân viên bán hàng' : 'Quản trị Admin';
  });
}
function toggleUserMenu(force) {
  const menu = $('#userMenu');
  if (!menu) return;
  const open = force !== undefined ? force : menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !open);
  $('#userBtn').setAttribute('aria-expanded', String(open));
}
const closeUserMenu = () => toggleUserMenu(false);

/* ---------------------------------------------------------------------
   3. Hộp thoại đăng nhập / đăng ký
   --------------------------------------------------------------------- */
let authTab = 'login';
let authMessage = '';       // thông báo hiển thị phía trên form (vd: "Vui lòng đăng nhập để đặt hàng")

function openAuthModal(tab = 'login', message = '', after = null) {
  authTab = tab;
  state.authAfter = after;
  closeUserMenu();
  authMessage = message;
  authKind = 'info';
  forgot = { email: '', step: 'email', code: '' };
  renderAuthModal();
  openModal('modal-auth');
}

function passField(id, name, label, autocomplete, errName) {
  return `<div><label class="lbl" for="${id}">${label}</label>
    <div class="relative"><input id="${id}" name="${name}" type="password" class="inp !pr-11" autocomplete="${autocomplete}">
      <button type="button" class="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 text-slate-400 hover:text-orange-600" data-act="toggle-pass" data-target="${id}" aria-pressed="false" aria-label="Hiện hoặc ẩn mật khẩu"><i class="fa-regular fa-eye"></i></button></div>
    ${errName ? `<p class="field-err" data-aerr="${errName}"></p>` : ''}</div>`;
}

let authKind = 'info';                 // kiểu thông báo: 'info' (vàng) | 'success' (xanh)
let forgot = { email: '', step: 'email', code: '' };   // trạng thái luồng "Quên mật khẩu"
const AUTH_WIDTH = { login: 460, forgot: 460, register: 700 };   // thẻ đăng ký rộng hơn (2 cột) nên ngắn hơn

/* Ô nhập kiểu kính mờ có biểu tượng bên trái, dấu tích xanh khi hợp lệ (và nút hiện/ẩn mật khẩu) */
function authField({ id, name, label, icon, type = 'text', placeholder = '', autocomplete = '', errName = '', extra = '', wrap = '', value = '' }) {
  const isPass = type === 'password';
  return `<div class="${wrap}">
    <label class="auth-lbl" for="${id}">${label}</label>
    <div class="auth-field">
      <i class="${icon} lead" aria-hidden="true"></i>
      <input id="${id}" name="${name}" type="${type}" class="${isPass ? 'has-eye' : ''}" value="${esc(value)}" placeholder="${placeholder}" autocomplete="${autocomplete}" ${extra}>
      ${errName ? `<span class="auth-valid-icon ${isPass ? 'with-eye' : ''}" aria-hidden="true"><i class="fa-solid fa-circle-check"></i></span>` : ''}
      ${isPass ? `<button type="button" class="auth-eye" data-act="toggle-pass" data-target="${id}" aria-pressed="false" aria-label="Hiện hoặc ẩn mật khẩu"><i class="fa-regular fa-eye"></i></button>` : ''}
    </div>
    ${errName ? `<p class="field-err" data-aerr="${errName}"></p>` : ''}
  </div>`;
}

const authBrand = `
  <div class="flex items-center gap-2.5">
    <svg width="36" height="36" viewBox="0 0 32 32" aria-hidden="true"><polygon points="16,1.5 29,8.8 29,23.2 16,30.5 3,23.2 3,8.8" fill="url(#lg1)"/><path d="M18.6 5 L8 17.4 H14.2 L12.4 27 L24 13.2 H17.6 Z" fill="#fff"/></svg>
    <span class="font-black text-lg text-grad tracking-tight">APEX SPORT</span>
  </div>`;

function authNotice() {
  if (!authMessage) return '';
  const ok = authKind === 'success';
  return `<div class="rounded-xl border ${ok ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'} text-sm px-3.5 py-2.5"><i class="fa-solid ${ok ? 'fa-circle-check' : 'fa-circle-info'} mr-1.5"></i>${esc(authMessage)}</div>`;
}
const authHeading = (title, sub) => `<div><h2 class="text-3xl font-black leading-tight text-white">${title}</h2><p class="mt-1.5 text-sm text-slate-400">${sub}</p></div>`;
const authSwitch = (text, tab, label) => `<p class="text-center text-sm text-slate-400">${text} <button type="button" class="auth-link" data-act="auth-tab" data-tab="${tab}">${label}</button></p>`;

/* Nội dung bên trong thẻ - dựng lại mỗi lần đổi giữa Đăng nhập / Đăng ký / Quên mật khẩu */
function authInnerHTML() {
  if (authTab === 'register') {
    return authBrand
      + authHeading('Tạo tài khoản <span class="text-grad">mới</span>', 'Đăng ký miễn phí chỉ trong 30 giây')
      + `<form id="registerForm" novalidate data-authform="1" class="grid sm:grid-cols-2 gap-x-4 gap-y-3">
          ${authField({ id: 'r-name', name: 'name', label: 'Họ và tên', icon: 'fa-regular fa-user', placeholder: 'Nguyễn Văn A', autocomplete: 'name', errName: 'name', wrap: 'sm:col-span-2' })}
          ${authField({ id: 'r-email', name: 'email', label: 'Email', icon: 'fa-regular fa-envelope', type: 'email', placeholder: 'ban@gmail.com', autocomplete: 'email', errName: 'email', extra: 'spellcheck="false" autocorrect="off" autocapitalize="none"' })}
          ${authField({ id: 'r-phone', name: 'phone', label: 'Số điện thoại', icon: 'fa-solid fa-phone', type: 'tel', placeholder: '0912345678', autocomplete: 'tel', errName: 'phone', extra: 'inputmode="numeric" maxlength="10"' })}
          ${authField({ id: 'r-pass', name: 'password', label: 'Mật khẩu (tối thiểu ' + MIN_PASSWORD + ' ký tự)', icon: 'fa-solid fa-lock', type: 'password', autocomplete: 'new-password', errName: 'password' })}
          ${authField({ id: 'r-pass2', name: 'password2', label: 'Nhập lại mật khẩu', icon: 'fa-solid fa-shield-halved', type: 'password', autocomplete: 'new-password', errName: 'password2' })}
          <button type="submit" class="btn-primary w-full !py-3.5 text-base sm:col-span-2 mt-1">Tạo tài khoản <i class="fa-solid fa-arrow-right"></i></button>
        </form>`
      + authSwitch('Đã có tài khoản?', 'login', 'Đăng nhập');
  }

  if (authTab === 'forgot') {
    if (forgot.step === 'reset') {
      return authBrand
        + authHeading('Đặt lại <span class="text-grad">mật khẩu</span>', 'Nhập mã xác nhận và chọn mật khẩu mới cho tài khoản của bạn')
        + `<div class="rounded-2xl border border-orange-400/30 bg-orange-400/10 px-4 py-3 text-sm">
            <div class="text-slate-300">Mã xác nhận cho <b class="text-white break-all">${esc(forgot.email)}</b> (hiệu lực 5 phút):</div>
            <div class="mt-2 flex items-center justify-between gap-3">
              <span class="font-mono text-3xl font-black tracking-[.3em] text-orange-300" id="resetCodeShown">${esc(forgot.code)}</span>
              <button type="button" class="auth-demo !py-1.5 !px-3 !text-xs" data-act="forgot-fill"><i class="fa-regular fa-paste"></i> Điền mã</button>
            </div>
            <div class="mt-2 text-xs text-slate-400"><i class="fa-solid fa-flask mr-1"></i>Bản demo chưa có máy chủ gửi email nên mã hiển thị tại đây. Hệ thống thật sẽ gửi mã qua email.</div>
          </div>`
        + `<form id="resetForm" novalidate data-authform="1" class="space-y-3">
            ${authField({ id: 'rs-code', name: 'code', label: 'Mã xác nhận (6 chữ số)', icon: 'fa-solid fa-key', placeholder: '123456', autocomplete: 'one-time-code', errName: 'code', extra: 'inputmode="numeric" maxlength="6"' })}
            ${authField({ id: 'rs-pass', name: 'newPassword', label: 'Mật khẩu mới', icon: 'fa-solid fa-lock', type: 'password', placeholder: '••••••••', autocomplete: 'new-password', errName: 'newPassword' })}
            ${authField({ id: 'rs-pass2', name: 'newPassword2', label: 'Nhập lại mật khẩu mới', icon: 'fa-solid fa-shield-halved', type: 'password', placeholder: '••••••••', autocomplete: 'new-password', errName: 'newPassword2' })}
            <button type="submit" class="btn-primary w-full !py-3.5 text-base">Đặt lại mật khẩu <i class="fa-solid fa-check"></i></button>
          </form>`
        + `<div class="flex items-center justify-between text-sm">
            <button type="button" class="auth-link" data-act="forgot-resend"><i class="fa-solid fa-rotate-right mr-1"></i>Gửi lại mã</button>
            <button type="button" class="auth-link" data-act="auth-tab" data-tab="login"><i class="fa-solid fa-arrow-left mr-1"></i>Quay lại đăng nhập</button>
          </div>`;
    }
    return authBrand
      + authHeading('Quên <span class="text-grad">mật khẩu?</span>', 'Nhập email đã đăng ký, chúng tôi sẽ gửi mã xác nhận để bạn đặt lại mật khẩu')
      + `<form id="forgotForm" novalidate data-authform="1" class="space-y-4">
          ${authField({ id: 'fp-email', name: 'email', label: 'Email đã đăng ký', icon: 'fa-regular fa-envelope', type: 'email', placeholder: 'email@vidu.com', autocomplete: 'email', errName: 'email', value: forgot.email })}
          <button type="submit" class="btn-primary w-full !py-3.5 text-base">Gửi mã xác nhận <i class="fa-solid fa-paper-plane"></i></button>
        </form>`
      + `<p class="text-center text-sm"><button type="button" class="auth-link" data-act="auth-tab" data-tab="login"><i class="fa-solid fa-arrow-left mr-1"></i>Quay lại đăng nhập</button></p>`;
  }

  /* Đăng nhập */
  return authBrand
    + authHeading('Chào mừng <span class="text-grad">trở lại</span>', 'Đăng nhập để đặt hàng và theo dõi đơn của bạn')
    + authNotice()
    + `<form id="loginForm" novalidate class="space-y-4">
        ${authField({ id: 'l-id', name: 'identifier', label: 'Email hoặc tên đăng nhập', icon: 'fa-regular fa-envelope', placeholder: 'email@vidu.com', autocomplete: 'username', extra: 'required autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="next"' })}
        ${authField({ id: 'l-pass', name: 'password', label: 'Mật khẩu', icon: 'fa-solid fa-lock', type: 'password', placeholder: '••••••••', autocomplete: 'current-password', extra: 'required enterkeyhint="done"' })}
        <div class="flex items-center justify-between gap-3 flex-wrap">
          <label class="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer"><input id="l-remember" type="checkbox" checked class="accent-orange-500 w-4 h-4">Ghi nhớ đăng nhập</label>
          ${state.features?.passwordReset ? '<button type="button" class="auth-link text-sm" data-act="auth-tab" data-tab="forgot">Quên mật khẩu?</button>' : ''}
        </div>
        <p id="l-err" class="field-err" role="alert"></p>
        <button type="submit" class="btn-primary w-full !py-3.5 text-base">Đăng nhập <i class="fa-solid fa-arrow-right"></i></button>
      </form>`
    + authSwitch('Chưa có tài khoản?', 'register', 'Đăng ký ngay');
}

function authPanel() { return $('#modal-auth .modal-panel'); }

function renderAuthModal() {
  authPanel().style.maxWidth = AUTH_WIDTH[authTab] + 'px';
  $('#modal-auth .modal-content').innerHTML = `
    <div class="auth-card" id="authCard">
      <span class="auth-corner tl" aria-hidden="true"></span>
      <span class="auth-corner br" aria-hidden="true"></span>
      <span class="auth-glow" aria-hidden="true"></span>
      <div class="auth-inner" id="authInner">${authInnerHTML()}</div>
    </div>`;
  setTimeout(() => { const f = $('#modal-auth input'); if (f) f.focus(); }, 60);
}

/* Đổi nội dung thẻ có hoạt ảnh: thẻ co giãn mượt (cả chiều rộng lẫn chiều cao) sang kích thước mới,
   nội dung mới nảy vào. update() là hàm thay đổi trạng thái (authTab, forgot.step...). */
function morphAuthCard(update) {
  const card = $('#authCard'), inner = $('#authInner'), panel = authPanel();
  if (!card || !inner || reduceMotion) { update(); renderAuthModal(); return; }

  const fromH = card.offsetHeight, fromW = AUTH_WIDTH_CURRENT();
  update();
  const toW = AUTH_WIDTH[authTab];

  /* Đo chiều cao đích: đặt tạm chiều rộng mới (không hoạt ảnh) cho nội dung mới rồi đo, sau đó trả về chiều rộng cũ */
  panel.style.transition = 'none';
  panel.style.maxWidth = toW + 'px';
  card.style.height = '';
  inner.innerHTML = authInnerHTML();
  const toH = inner.offsetHeight;
  panel.style.maxWidth = fromW + 'px';
  card.style.height = fromH + 'px';
  void card.offsetWidth;                                  // chốt trạng thái "từ"
  panel.style.transition = '';

  card.classList.remove('auth-pulse'); void card.offsetWidth;
  card.classList.toggle('growing', toH > fromH || toW > fromW);
  card.classList.add('auth-pulse');
  requestAnimationFrame(() => { panel.style.maxWidth = toW + 'px'; card.style.height = toH + 'px'; });

  let finished = false;
  const done = () => { if (finished) return; finished = true; card.style.height = ''; card.removeEventListener('transitionend', onEnd); };
  const onEnd = e => { if (e.target === card && e.propertyName === 'height') done(); };
  card.addEventListener('transitionend', onEnd);
  setTimeout(done, 1000);                                 // phòng khi transitionend không chạy
  setTimeout(() => { const f = $('#modal-auth input'); if (f) f.focus(); }, 300);
}
const AUTH_WIDTH_CURRENT = () => parseFloat(authPanel().style.maxWidth) || AUTH_WIDTH[authTab];

function switchAuthTab(tab) {
  if (tab === authTab && tab !== 'forgot') return;
  morphAuthCard(() => {
    authTab = tab;
    if (tab === 'forgot') forgot = { email: forgot.email || '', step: 'email', code: '' };
    if (tab !== 'login') { authMessage = ''; }
  });
}

/* ---- Quên mật khẩu: gửi mã / đặt lại ---- */
async function submitForgot() {
  const f = $('#forgotForm');
  if (!validateAuthForm(f, ['email'])) return;
  const r = await requestPasswordReset(f.elements.namedItem('email').value);
  if (!r.ok) { setAErr(f, r.field || 'email', r.msg); f.elements.namedItem(r.field || 'email')?.focus(); return; }
  morphAuthCard(() => { forgot = { email: r.email, step: 'reset', code: r.code }; });
}
async function resendResetCode() {
  const r = await requestPasswordReset(forgot.email);
  if (!r.ok) { toast(r.msg, 'error'); return; }
  forgot.code = r.code;
  const el = $('#resetCodeShown');
  if (el) el.textContent = r.code;
  toast('Đã gửi lại mã xác nhận mới', 'success');
}
async function submitReset() {
  const f = $('#resetForm');
  if (!validateAuthForm(f, ['code', 'newPassword', 'newPassword2'])) return;
  const val = n => f.elements.namedItem(n).value;
  const r = await resetPassword(forgot.email, val('code'), val('newPassword'));
  if (!r.ok) {
    setAErr(f, r.field || 'code', r.msg);
    f.elements.namedItem(r.field || 'code')?.focus();
    if (r.expired) morphAuthCard(() => { forgot = { email: forgot.email, step: 'email', code: '' }; });
    return;
  }
  const email = forgot.email;
  toast('Đặt lại mật khẩu thành công', 'success');
  morphAuthCard(() => {
    authTab = 'login';
    authMessage = 'Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.';
    authKind = 'success';
    forgot = { email: '', step: 'email', code: '' };
  });
  setTimeout(() => { const i = $('#l-id'), p = $('#l-pass'); if (i) i.value = email; if (p) p.focus(); }, 340);
}

/* Sau khi xác thực thành công: cập nhật giao diện, chạy hành động đang chờ (nếu có) */
function onAuthSuccess(user, welcome) {
  closeModal('modal-auth');
  renderUserArea();
  updateCartBadge();
  const after = state.authAfter;
  state.authAfter = null;
  renderCurrent();
  if (modalStack.includes('modal-product')) rerenderProductModal();
  toast(welcome, 'success');
  if (after) after(user);
}

async function submitLogin() {
  const r = await loginUser($('#l-id').value, $('#l-pass').value, $('#l-remember').checked);
  if (!r.ok) {
    $('#l-err').textContent = r.msg;
    $('#l-pass').classList.add('is-invalid');
    $('#l-pass').focus();
    return;
  }
  onAuthSuccess(r.user, `Xin chào ${r.user.name}!`);
}

async function submitRegister() {
  const f = $('#registerForm');
  if (!validateAuthForm(f, ['name', 'email', 'phone', 'password', 'password2'])) return;
  const val = n => f.elements.namedItem(n).value;
  const r = await registerUser({ name: val('name'), email: val('email'), phone: val('phone'), password: val('password') });
  if (!r.ok) {
    setAErr(f, r.field || 'email', r.msg);
    f.elements.namedItem(r.field || 'email')?.focus();
    return;
  }
  onAuthSuccess(r.user, 'Đăng ký thành công! Chào mừng bạn đến với APEX SPORT.');
}

/* ---------------------------------------------------------------------
   4. Trang "Tài khoản của tôi"
   --------------------------------------------------------------------- */
function renderAccount() {
  const root = $('#accountRoot'), u = state.user;
  if (!u) {
    root.innerHTML = `
    <div class="max-w-md mx-auto px-4 py-16">
      <div class="bg-white rounded-3xl shadow-card p-8 text-center fade-up">
        <div class="w-16 h-16 mx-auto grid place-items-center rounded-2xl bg-orange-100 text-orange-500 text-2xl"><i class="fa-solid fa-user-lock"></i></div>
        <h1 class="text-2xl font-black mt-4">Bạn chưa đăng nhập</h1>
        <p class="text-slate-500 mt-1">Đăng nhập để xem hồ sơ và theo dõi đơn hàng của bạn.</p>
        <button type="button" class="btn-primary mt-6" data-act="open-auth" data-tab="login"><i class="fa-solid fa-right-to-bracket"></i> Đăng nhập / Đăng ký</button>
      </div>
    </div>`;
    return;
  }
  if (state.account.tab === 'orders' && !can('order.viewOwn')) state.account.tab = 'profile';
  if (state.account.tab === 'addresses' && !can('profile.edit')) state.account.tab = 'profile';
  const tab = state.account.tab;
  const myOrders = state.orders.filter(o => o.userId === u.id);
  const nav = [
    ['profile', 'fa-regular fa-id-card', 'Hồ sơ của tôi', ''],
    ...(can('profile.edit') ? [['addresses', 'fa-solid fa-location-dot', 'Sổ địa chỉ', state.addresses.length || '']] : []),
    ...(can('order.viewOwn') ? [['orders', 'fa-solid fa-box', 'Đơn hàng của tôi', myOrders.length || '']] : []),
    ['password', 'fa-solid fa-key', 'Đổi mật khẩu', '']
  ];
  root.innerHTML = `
  <div class="bg-hero text-white">
    <div class="max-w-7xl mx-auto px-4 py-8 flex items-center gap-4">
      <span class="w-16 h-16 grid place-items-center rounded-2xl bg-grad text-2xl font-black shadow-lg shadow-orange-500/30">${esc((u.name.replace(/\(.*?\)/g, '').trim().split(/\s+/).pop() || '?').charAt(0).toUpperCase())}</span>
      <div class="min-w-0">
        <h1 class="text-2xl sm:text-3xl font-black truncate">${esc(u.name)}</h1>
        <p class="text-slate-300 text-sm truncate">${esc(u.email)} · <span class="text-orange-300 font-semibold">${esc(ROLES[u.role] || u.role)}</span></p>
      </div>
    </div>
  </div>
  <div class="max-w-7xl mx-auto px-4 py-8 grid lg:grid-cols-[270px_1fr] gap-6 items-start">
    <aside class="bg-white rounded-2xl shadow-card p-3 lg:sticky lg:top-24">
      <nav class="grid gap-1 sm:grid-cols-3 lg:grid-cols-1">
        ${nav.map(([id, ic, label, badge]) => `<button type="button" class="acc-link ${tab === id ? 'on' : ''}" data-act="acc-tab" data-tab="${id}"><i class="${ic} w-5 text-center"></i><span class="flex-1 text-left">${label}</span>${badge !== '' ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${tab === id ? 'bg-white/25' : 'bg-slate-100 text-slate-600'}">${badge}</span>` : ''}</button>`).join('')}
        ${can('dashboard.access') ? `<button type="button" class="acc-link" data-act="goto-admin"><i class="fa-solid fa-gauge-high w-5 text-center"></i><span class="flex-1 text-left">${u.role==='staff'?'Khu vực nhân viên':'Trang quản trị'}</span></button>` : ''}
        <button type="button" class="acc-link !text-red-600" data-act="logout"><i class="fa-solid fa-right-from-bracket w-5 text-center"></i><span class="flex-1 text-left">Đăng xuất</span></button>
      </nav>
    </aside>
    <section class="min-w-0">${tab === 'addresses' ? accountAddressesHTML() : tab === 'orders' ? accountOrdersHTML(myOrders) : tab === 'password' ? accountPasswordHTML() : accountProfileHTML(u)}</section>
  </div>`;
}

function accountAddressesHTML() {
  const list = state.addresses;
  return `
  <div class="bg-white rounded-2xl shadow-card overflow-hidden fade-up">
    <div class="addr-stripe" aria-hidden="true"></div>
    <div class="p-5 sm:p-7 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="font-extrabold text-xl text-slate-900">Địa chỉ của tôi</h2>
        <p class="text-sm text-slate-500 mt-0.5">Chuẩn đơn vị hành chính 2 cấp sau sáp nhập (34 Tỉnh/Thành phố · Phường/Xã/Đặc khu)</p>
      </div>
      <button type="button" class="btn-primary !py-2.5" data-act="addr-open-form">
        <i class="fa-solid fa-plus"></i> Thêm địa chỉ mới
      </button>
    </div>

    <div class="divide-y divide-slate-100">
      ${list.length ? list.map(a => {
        const sug = a.suggested;
        const canOneClick = a.isLegacy && sug && sug.provinceCode && sug.wardCode && sug.fullAddress;
        return `
        <div class="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span class="font-extrabold text-base text-slate-900">${esc(a.name)}</span>
              <span class="text-slate-300">|</span>
              <span class="text-sm font-medium text-slate-600">${esc(formatPhoneVN(a.phone))}</span>
            </div>
            <p class="mt-1.5 text-sm text-slate-700 leading-relaxed">${esc(a.fullAddress)}</p>
            <div class="mt-2.5 flex flex-wrap items-center gap-2">
              ${a.isDefault ? '<span class="addr-tag addr-tag-default">Mặc định</span>' : ''}
              ${addrTypeBadge(a.type)}
              ${a.isLegacy
                ? '<span class="addr-tag bg-amber-100 text-amber-800 border-amber-300"><i class="fa-solid fa-triangle-exclamation"></i> Chưa cập nhật sáp nhập</span>'
                : '<span class="addr-tag addr-tag-verified"><i class="fa-solid fa-circle-check"></i> Đã chuẩn hóa 2 cấp</span>'}
            </div>
            ${a.isLegacy ? `
            <div class="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs">
              <div class="text-amber-900 font-semibold">
                ${canOneClick
                  ? `Đề xuất chuẩn hóa: <b class="text-slate-900">${esc(sug.fullAddress)}</b>`
                  : 'Địa chỉ đang dùng Quận/Huyện hoặc Tỉnh cũ trước sáp nhập.'}
              </div>
              <div class="mt-2 flex flex-wrap gap-2">
                ${canOneClick ? `<button type="button" class="btn-primary !py-1.5 !px-3 !text-xs" data-act="addr-apply-suggest" data-id="${esc(a.id)}"><i class="fa-solid fa-wand-magic-sparkles"></i> Áp dụng ngay</button>` : ''}
                <button type="button" class="btn-outline !py-1.5 !px-3 !text-xs bg-white" data-act="addr-edit-suggest" data-id="${esc(a.id)}">Chọn lại Phường/Xã</button>
              </div>
            </div>` : ''}
          </div>

          <div class="flex sm:flex-col items-end gap-2 shrink-0">
            <div class="flex items-center gap-3 text-sm">
              <button type="button" class="font-bold text-sky-600 hover:underline" data-act="addr-edit" data-id="${esc(a.id)}">Cập nhật</button>
              ${!a.isDefault || list.length === 1 ? `<button type="button" class="font-bold text-red-600 hover:underline" data-act="addr-del" data-id="${esc(a.id)}">Xóa</button>` : ''}
            </div>
            ${!a.isDefault ? `<button type="button" class="btn-outline !py-1.5 !px-3 !text-xs" data-act="addr-set-default" data-id="${esc(a.id)}">Thiết lập mặc định</button>` : ''}
          </div>
        </div>`;
      }).join('') : `
      <div class="py-14 px-6 text-center">
        <div class="w-16 h-16 mx-auto grid place-items-center rounded-full bg-orange-100 text-orange-500 text-2xl"><i class="fa-solid fa-map-location-dot"></i></div>
        <h3 class="mt-4 font-extrabold text-lg">Chưa có địa chỉ giao hàng</h3>
        <p class="text-sm text-slate-500 mt-1">Thêm địa chỉ theo Tỉnh/Thành phố và Phường/Xã mới để đặt hàng nhanh như Shopee, Lazada.</p>
        <button type="button" class="btn-primary mt-5" data-act="addr-open-form"><i class="fa-solid fa-plus"></i> Thêm địa chỉ đầu tiên</button>
      </div>`}
    </div>
  </div>`;
}

function accountTierHTML() {
  const t = state.tier;
  if (!t) return '';
  const pct = t.next ? Math.min(100, Math.round(t.spent / t.next.minSpent * 100)) : 100;
  return `
  <div class="bg-white rounded-2xl shadow-card p-5 sm:p-7 mb-6 fade-up">
    <div class="flex items-center justify-between flex-wrap gap-2">
      <h2 class="font-extrabold text-lg"><i class="fa-solid fa-medal text-amber-500 mr-2"></i>Hạng ${esc(t.name)}</h2>
      <span class="badge bg-amber-100 text-amber-700">${t.percent ? `Giảm ${t.percent}% mọi đơn` : 'Chưa có ưu đãi hạng'}</span>
    </div>
    <p class="text-sm text-slate-500 mt-1">Đã chi tiêu <b class="text-slate-900">${vnd(t.spent)}</b> (tính các đơn đã giao)</p>
    <div class="h-2 rounded-full bg-slate-100 overflow-hidden mt-3"><div class="h-full bg-grad rounded-full" style="width:${pct}%"></div></div>
    <p class="text-xs text-slate-600 mt-2">${t.manual ? 'Hạng do cửa hàng cấp riêng cho bạn.' : t.next ? `Chi thêm <b class="text-orange-600">${vnd(t.next.remaining)}</b> để lên hạng <b>${esc(t.next.name)}</b> (giảm ${t.next.percent}%)` : 'Bạn đang ở hạng cao nhất.'}</p>
  </div>`;
}

function accountProfileHTML(u) {
  return accountTierHTML() + `
  <form id="profileForm" novalidate data-authform="1" class="bg-white rounded-2xl shadow-card p-5 sm:p-7 fade-up">
    <h2 class="font-extrabold text-lg">Thông tin cá nhân</h2>
    <p class="text-sm text-slate-500">${can('order.place') ? 'Thông tin này sẽ được điền sẵn khi bạn đặt hàng.' : 'Cập nhật thông tin liên hệ của bạn.'}</p>
    <div class="mt-5 grid sm:grid-cols-2 gap-x-4 gap-y-1">
      <div><label class="lbl" for="p-name">Họ và tên *</label><input id="p-name" name="name" class="inp" value="${esc(u.name)}" autocomplete="name"><p class="field-err" data-aerr="name"></p></div>
      <div><label class="lbl" for="p-email">Email (không thể đổi)</label><input id="p-email" class="inp bg-slate-100 text-slate-500" value="${esc(u.email)}" disabled></div>
      <div><label class="lbl" for="p-phone">Số điện thoại *</label><input id="p-phone" name="phone" class="inp" value="${esc(u.phone)}" inputmode="numeric" maxlength="10" autocomplete="tel"><p class="field-err" data-aerr="phone"></p></div>
      <div><label class="lbl">Vai trò</label><div class="inp bg-slate-100 text-slate-600 flex items-center gap-2"><i class="fa-solid ${u.role === 'admin' ? 'fa-user-shield' : 'fa-user'} text-orange-500"></i>${esc(ROLES[u.role] || u.role)}</div></div>
      <div class="sm:col-span-2">
        <div class="flex items-center justify-between gap-2 mb-1">
          <label class="lbl !mb-0" for="p-address">${can('order.place') ? 'Địa chỉ giao hàng mặc định' : 'Địa chỉ liên hệ'}</label>
          <button type="button" class="text-xs font-bold text-orange-600 hover:underline" data-act="acc-tab" data-tab="addresses"><i class="fa-solid fa-map-location-dot mr-1"></i>Chọn theo chuẩn 34 Tỉnh/Thành (Sổ địa chỉ)</button>
        </div>
        <input id="p-address" name="address" class="inp" value="${esc(u.address)}" autocomplete="street-address" placeholder="Số nhà, đường, Phường/Xã/Đặc khu, Tỉnh/Thành phố">
        <p class="field-err" data-aerr="address"></p>
      </div>
    </div>
    <div class="mt-5 flex items-center justify-between flex-wrap gap-3">
      <span class="text-xs text-slate-400">Tham gia từ ${fmtDay(u.createdAt)}</span>
      <button type="submit" class="btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu thay đổi</button>
    </div>
  </form>`;
}

function accountPasswordHTML() {
  return `
  <form id="passwordForm" novalidate data-authform="1" class="bg-white rounded-2xl shadow-card p-5 sm:p-7 max-w-xl fade-up">
    <h2 class="font-extrabold text-lg">Đổi mật khẩu</h2>
    <p class="text-sm text-slate-500">Mật khẩu mới tối thiểu ${MIN_PASSWORD} ký tự và phải khác mật khẩu hiện tại.</p>
    <div class="mt-5 space-y-3">
      ${passField('pw-old', 'oldPassword', 'Mật khẩu hiện tại *', 'current-password', 'oldPassword')}
      ${passField('pw-new', 'newPassword', 'Mật khẩu mới *', 'new-password', 'newPassword')}
      ${passField('pw-new2', 'newPassword2', 'Nhập lại mật khẩu mới *', 'new-password', 'newPassword2')}
    </div>
    <div class="mt-5 text-right"><button type="submit" class="btn-primary"><i class="fa-solid fa-key"></i> Cập nhật mật khẩu</button></div>
  </form>`;
}

function accountOrdersHTML(list) {
  if (!list.length) {
    return `<div class="bg-white rounded-2xl shadow-card text-center py-14 px-6 fade-up">
      <div class="w-20 h-20 mx-auto grid place-items-center rounded-full bg-orange-100 text-orange-500 text-3xl"><i class="fa-solid fa-box-open"></i></div>
      <h2 class="mt-4 text-xl font-extrabold">Bạn chưa có đơn hàng nào</h2>
      <p class="text-slate-500 mt-1">Hãy chọn vài món đồ thể thao yêu thích để bắt đầu.</p>
      <a href="#shop" class="btn-primary mt-5"><i class="fa-solid fa-store"></i> Mua sắm ngay</a></div>`;
  }
  return `<div class="space-y-4">${list.map((o, i) => `
    <article class="bg-white rounded-2xl shadow-card p-4 sm:p-5 fade-up" style="animation-delay:${Math.min(i, 6) * 50}ms">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span class="font-mono font-extrabold text-orange-600">${esc(o.code)}</span>
          ${o.trackingCode ? `<span class="ml-2 font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">${esc(o.trackingCode)}</span>` : ''}
          <span class="text-xs text-slate-500 ml-2">${fmtDay(o.createdAt)} ${fmtTime(o.createdAt)}</span>
        </div>
        <span class="badge ${statusClass(o.status)}">${o.awaitingPayment ? `<i class="fa-regular fa-clock" aria-hidden="true"></i> Đang thanh toán · <span class="font-mono" data-pay-countdown="${esc(o.paymentExpiresAt || '')}" data-order-id="${esc(o.id)}">${esc(formatCountdown10m(o.paymentExpiresAt).mmss)}</span>` : o.status === 'Đang giao' && o.shipperDelivered ? '📸 Shipper đã giao · Chờ xác nhận' : o.status}</span>
      </div>
      ${orderSteps(o)}
      ${o.deliveryProofImage ? orderShippingBannerHTML(o) : ''}
      <div class="mt-4 flex items-center gap-3">
        <div class="flex -space-x-3 shrink-0">${o.items.slice(0, 3).map(it => imgTag(it.image ? esc(it.image) : PLACEHOLDER, it.name, 'w-12 h-12 rounded-xl object-cover bg-slate-100 border-2 border-white')).join('')}</div>
        <div class="min-w-0 flex-1 text-sm"><div class="font-semibold line-clamp-1">${esc(o.items[0].name)}</div><div class="text-xs text-slate-500">${o.items.length > 1 ? `và ${o.items.length - 1} sản phẩm khác` : `Số lượng: ${o.items[0].qty}`} · ${o.payment === 'QR' ? (o.paymentStatus === 'paid' ? '<span class="text-emerald-700 font-semibold">Chuyển khoản QR (Đã trả)</span>' : '<span class="text-amber-700 font-semibold">Chuyển khoản QR (Chờ trả)</span>') : 'COD'}</div></div>
        <div class="text-right shrink-0"><div class="text-xs text-slate-500">Tổng tiền</div><div class="font-black">${vnd(o.total)}</div></div>
      </div>
      <div class="mt-4 flex flex-wrap items-center justify-end gap-2">
        ${o.status === 'Đang giao' && !o.shipperDelivered ? `<span class="text-xs text-sky-700 font-medium mr-auto"><i class="fa-solid fa-motorcycle mr-1" aria-hidden="true"></i>Shipper đang giao hàng — nút xác nhận nhận hàng sẽ mở khi Shipper báo đã giao</span>` : ''}
        ${canCancelOrder(o) ? `<button type="button" class="btn-outline !py-2 !text-sm !text-red-600 !border-red-200 hover:!bg-red-50" data-act="order-cancel" data-id="${esc(o.id)}"><i class="fa-solid fa-ban"></i> Hủy đơn</button>` : ''}
        <button type="button" class="btn-outline !py-2 !text-sm" data-act="order-view" data-id="${esc(o.id)}"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i> Xem chi tiết</button>
        ${o.awaitingPayment ? `<button type="button" class="btn-primary !py-2 !px-4 !text-sm" data-act="order-open-qr" data-id="${esc(o.id)}"><i class="fa-solid fa-qrcode" aria-hidden="true"></i> Quét QR thanh toán ngay</button>` : ''}
        ${canCustomerConfirmOrder(o) ? `<button type="button" class="btn-primary !py-2 !px-4 !text-sm" style="background:linear-gradient(135deg,#059669,#10b981)" data-act="order-confirm-received" data-id="${esc(o.id)}"><i class="fa-solid fa-house-circle-check" aria-hidden="true"></i> Đã nhận được hàng</button>` : ''}
      </div>
    </article>`).join('')}</div>`;
}

async function submitProfile() {
  const f = $('#profileForm');
  if (!validateAuthForm(f, ['name', 'phone', 'address'])) return;
  const val = n => f.elements.namedItem(n).value;
  const r = await updateProfile({ name: val('name'), phone: val('phone'), address: val('address') });
  if (!r.ok) {
    if (r.msg) {
      setAErr(f, r.field || 'phone', r.msg, false);
      f.elements.namedItem(r.field || 'phone')?.focus();
    }
    return;
  }
  renderUserArea();
  renderAccount();
  toast('Đã cập nhật thông tin cá nhân', 'success');
}

async function submitPassword() {
  const f = $('#passwordForm');
  if (!validateAuthForm(f, ['oldPassword', 'newPassword', 'newPassword2'])) return;
  const val = n => f.elements.namedItem(n).value;
  const r = await changePassword(val('oldPassword'), val('newPassword'));
  if (!r.ok) {
    setAErr(f, r.field || 'newPassword', r.msg);
    f.elements.namedItem(r.field || 'newPassword')?.focus();
    return;
  }
  f.reset();
  toast('Đã đổi mật khẩu thành công', 'success');
}

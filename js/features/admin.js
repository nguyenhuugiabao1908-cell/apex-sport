'use strict';
/* admin.js
   Trang quản trị: đăng nhập, tổng quan, CRUD sản phẩm, đơn hàng. */

/* =====================================================================
   13. TRANG QUẢN TRỊ ADMIN
   ===================================================================== */
function renderAdmin() {
  const root = $('#adminRoot');
  if (!state.user) { root.innerHTML = adminGuestHTML(); return; }
  if (!can('dashboard.access')) { root.innerHTML = adminForbiddenHTML(); return; }
  if (can('shipping.manage') && !can('order.manage')) { renderShipperPortal(); return; }
  const a = state.admin;
  const newCount = state.orders.filter(o => o.status === 'Chờ xác nhận' || o.status === 'Đang chuẩn bị hàng').length;
  const transitCount = state.orders.filter(o => o.status === 'Đã bàn giao vận chuyển' || o.status === 'Đang giao').length;
  const tabPermissions = { overview: 'admin.access', products: 'product.view', vouchers: 'product.manage', orders: 'order.manage', shipping: 'order.manage', users: 'user.manage', history: 'audit.view', catalog: 'product.manage', reviews: 'product.manage', reports: 'audit.view' };
  const nav = [
    ['overview', 'fa-chart-pie', 'Tổng quan', ''],
    ['reports', 'fa-chart-column', 'Thống kê', ''],
    ['products', 'fa-box-open', can('product.manage') ? 'Quản lý sản phẩm' : 'Tra cứu sản phẩm', state.products.length],
    ['catalog', 'fa-sitemap', 'Danh mục & Thương hiệu', ''],
    ['reviews', 'fa-star', 'Đánh giá', (state.adminReviews || []).length || ''],
    ['vouchers', 'fa-ticket', 'Kho Voucher', (state.adminVouchers || []).length],
    ['orders', 'fa-receipt', 'Quản lý đơn hàng', newCount ? newCount + ' mới' : ''],
    ['shipping', 'fa-truck-fast', 'Điều phối Shipper', transitCount || ''],
    ['users', 'fa-users-gear', 'Quản lý người dùng', state.users.length],
    ['history', 'fa-clock-rotate-left', 'Lịch sử thay đổi', '']
  ].filter(([tab]) => can(tabPermissions[tab]));
  if (!nav.some(([tab]) => tab === a.tab)) a.tab = nav.some(([tab]) => tab === 'orders') ? 'orders' : nav[0]?.[0];
  root.innerHTML = `
  <div class="max-w-[1440px] mx-auto px-4 py-6 grid lg:grid-cols-[264px_1fr] gap-5 items-start">
    <aside class="bg-slate-900 text-white rounded-2xl p-3 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
      <div class="flex items-center gap-2.5 p-1 mb-2">
        <span class="w-9 h-9 shrink-0 grid place-items-center rounded-lg bg-grad"><i class="fa-solid fa-user-shield"></i></span>
        <div class="min-w-0"><div class="font-bold leading-tight truncate">${esc(state.user.name)}</div><div class="text-xs text-slate-400 truncate">${esc(state.user.email)}</div></div>
      </div>
      <nav class="grid gap-1 sm:grid-cols-3 lg:grid-cols-1">
        ${nav.map(([id, ic, label, badge]) => `<button type="button" class="side-link ${a.tab === id ? 'on' : ''}" data-act="adm-tab" data-tab="${id}"><i class="fa-solid ${ic} w-5 text-center"></i><span class="flex-1 whitespace-nowrap">${label}</span>${badge !== '' ? `<span class="shrink-0 whitespace-nowrap text-[11px] font-bold px-2 rounded-full bg-white/20">${badge}</span>` : ''}</button>`).join('')}
      </nav>
      <div class="mt-2 pt-2 border-t border-white/10">
        <button type="button" class="side-link w-full" data-act="logout"><i class="fa-solid fa-right-from-bracket w-5 text-center"></i>Đăng xuất</button>
      </div>
    </aside>
    <section id="adminContent" class="min-w-0">${a.tab === 'reports' ? adminReportsHTML() : a.tab === 'catalog' ? adminCatalogHTML() : a.tab === 'reviews' ? adminReviewsHTML() : a.tab === 'vouchers' ? adminVouchersHTML() : a.tab === 'shipping' ? adminShippingDispatchHTML() : a.tab === 'history' ? adminHistoryHTML() : a.tab === 'products' ? adminProductsHTML() : a.tab === 'orders' ? adminOrdersHTML() : a.tab === 'users' ? adminUsersHTML() : a.tab === 'overview' ? adminOverviewHTML() : 'Chưa được cấp chức năng làm việc.'}</section>
  </div>`;
  if (a.tab === 'products') renderAdminProductRows();
  if (a.tab === 'users') renderAdminUserRows();
  if (a.tab === 'history') loadAdminHistory();
  if (a.tab === 'reports') loadAdminReport();
  if (a.tab === 'overview') growBars();
}

function adminHistoryHTML() {
  return `<div class="bg-white rounded-2xl shadow-card p-5 sm:p-6">
    <h1 class="text-2xl font-black">Lịch sử thay đổi</h1>
    <p class="text-sm text-slate-500 mt-2">Xem người thực hiện, thời gian và dữ liệu trước/sau. Lịch sử được ghi từ khi bật chức năng.</p>
    <div class="flex flex-wrap gap-3 my-5 items-center">
      <label for="admHistoryType" class="font-semibold text-sm">Nhóm dữ liệu</label>
      <select id="admHistoryType" class="inp !w-auto">
        ${[['','Tất cả'],['products','Sản phẩm'],['vouchers','Kho Voucher'],['users','Tài khoản'],['carts','Giỏ hàng'],['orders','Đơn hàng'],['categories','Danh mục'],['brands','Thương hiệu'],['reviews','Đánh giá']].map(([v,l])=>`<option value="${v}" ${v===(state.admin.historyType||'')?'selected':''}>${l}</option>`).join('')}
      </select>
      <button class="btn-outline !py-2" data-act="adm-history-refresh"><i class="fa-solid fa-rotate"></i>Tải mới nhất</button>
    </div>
    <div id="admHistoryRows" aria-live="polite">Đang tải lịch sử…</div>
    <div id="admHistoryPager" class="mt-4"></div>
  </div>`;
}

let historyRequest = 0;
async function loadAdminHistory(before='') {
  const ticket=++historyRequest,box=$('#admHistoryRows'),pager=$('#admHistoryPager'),actorId=state.user?.id;
  if (!box || !can('audit.view')) return;
  box.textContent='Đang tải lịch sử…';pager.innerHTML='';
  try {
    const params=new URLSearchParams({type:state.admin.historyType||''});if(before)params.set('before',before);
    const data=await apiRequest('/admin/audit-logs?'+params);
    if(ticket!==historyRequest || state.user?.id!==actorId || !can('audit.view') || !box.isConnected) return;
    const actions={create:'Thêm mới',update:'Chỉnh sửa',delete:'Xóa',add_item:'Thêm vào giỏ',remove_item:'Xóa dòng giỏ',clear:'Xóa giỏ',coupon:'Đổi mã giảm giá',merge:'Gộp giỏ',checkout:'Đặt hàng từ giỏ',qr_paid:'Xác nhận chuyển khoản VietQR',expire_unpaid:'Tự xóa đơn quá hạn 10 phút',advance:'Chuyển trạng thái',shipper_pickup:'Shipper nhận kiện',shipper_deliver:'Shipper gửi ảnh giao hàng',customer_confirm:'Khách xác nhận nhận hàng',auto_complete:'Tự động hoàn tất (24h)',cancel:'Hủy đơn',password_change:'Đổi mật khẩu',password_reset:'Khôi phục mật khẩu',admin_password_reset:'Admin đặt lại mật khẩu'};
    const types={products:'Sản phẩm',vouchers:'Kho Voucher',users:'Tài khoản',carts:'Giỏ hàng',orders:'Đơn hàng',categories:'Danh mục',brands:'Thương hiệu',reviews:'Đánh giá'};
    const fields={code:'Mã Voucher',label:'Mô tả ưu đãi',discount_type:'Loại ưu đãi',value:'Mức giảm',min_order_amount:'Đơn tối thiểu',is_public:'Hiển thị công khai',usage_limit:'Giới hạn lượt dùng',expires_at:'Hạn sử dụng',is_active:'Đang hoạt động',price:'Giá bán',old_price:'Giá gốc',name:'Tên sản phẩm',description:'Mô tả',brand:'Thương hiệu',category:'Danh mục',option_label:'Nhãn quy cách',main_image_url:'Ảnh chính',featured:'Nổi bật',status:'Trạng thái',delivery_proof_image:'Ảnh chụp giao hàng',delivery_note:'Ghi chú giao hàng',variants:'Size, màu, ảnh và tồn kho SKU',full_name:'Họ tên',email:'Email',phone:'Điện thoại',default_address:'Địa chỉ',role_code:'Vai trò',tier_override:'Hạng chọn tay',password_changed:'Đã thay đổi mật khẩu',items:'Các sản phẩm',coupon_id:'ID mã giảm giá',payment_method:'Phương thức thanh toán',payment_status:'Trạng thái thanh toán',subtotal:'Tiền hàng',discount_amount:'Giảm giá',shipping_fee:'Phí giao hàng',total_amount:'Tổng tiền',order_code:'Mã đơn',public_code:'Mã dữ liệu',parent_id:'ID danh mục cha',icon:'Biểu tượng',rating:'Số sao',comment:'Nội dung'};
    const value=(v,field)=>v===null?(field==='tier_override'?'Tự động':'—'):field==='tier_override'?(state.tiers[v]?.name||String(v)):typeof v==='object'?JSON.stringify(v,null,2):['price','old_price','subtotal','discount_amount','shipping_fee','total_amount','min_order_amount'].includes(field)?vnd(v):String(v);
    box.innerHTML=data.logs.length?data.logs.map(log=>`<details class="border border-slate-200 rounded-xl mb-3 overflow-hidden">
      <summary class="cursor-pointer p-4 bg-slate-50"><span class="font-bold">${esc(actions[log.action]||log.action)} · ${esc(types[log.entity_type]||log.entity_type)}</span>
      <span class="block break-words mt-1">${esc(log.entity_label)} <span class="text-xs text-slate-500">#${esc(log.entity_id)}</span></span>
      <span class="block text-xs text-slate-500 mt-1">${esc(log.actor_name)} · ${fmtDate(log.created_at)} · Nhật ký #${esc(log.id)}</span></summary>
      <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left"><th class="p-3">Thông số</th><th class="p-3">Trước thay đổi</th><th class="p-3">Sau thay đổi</th></tr></thead><tbody>
      ${log.changes.map(c=>`<tr class="border-t border-slate-100 align-top"><td class="p-3 font-semibold">${esc(fields[c.field]||c.field)}</td><td class="p-3"><pre class="whitespace-pre-wrap break-words max-h-64 overflow-auto min-w-[140px] max-w-sm font-sans">${esc(value(c.before,c.field))}</pre></td><td class="p-3"><pre class="whitespace-pre-wrap break-words max-h-64 overflow-auto min-w-[140px] max-w-sm font-sans">${esc(value(c.after,c.field))}</pre></td></tr>`).join('')}
      </tbody></table></div></details>`).join(''):'<p class="text-slate-500 py-5">Chưa có thay đổi trong nhóm này.</p>';
    if(data.next)pager.innerHTML=`<button class="btn-outline" data-act="adm-history-older" data-before="${esc(data.next)}">Xem 50 bản ghi cũ hơn</button>`;
  } catch(error) {
    if(ticket===historyRequest && box.isConnected){box.textContent=error.message||'Không thể tải lịch sử.';}
  }
}

/* Chưa đăng nhập: mời đăng nhập bằng tài khoản quản trị */
function adminGuestHTML() {
  return `
  <div class="max-w-md mx-auto px-4 py-16">
    <div class="bg-white rounded-3xl shadow-card p-8 text-center fade-up">
      <div class="w-16 h-16 mx-auto grid place-items-center rounded-2xl bg-grad text-white text-2xl shadow-lg shadow-orange-500/30"><i class="fa-solid fa-lock"></i></div>
      <h1 class="text-2xl font-black mt-4">Khu vực làm việc &amp; vận chuyển</h1>
      <p class="text-slate-500 mt-1">Vui lòng đăng nhập bằng tài khoản <b>quản trị viên, nhân viên bán hàng hoặc Shipper</b> để tiếp tục.</p>
      <button type="button" class="btn-primary mt-6" data-act="open-auth" data-tab="login"><i class="fa-solid fa-right-to-bracket"></i> Đăng nhập</button>
    </div>
  </div>`;
}

/* Đã đăng nhập nhưng không phải Admin: từ chối truy cập (403) */
function adminForbiddenHTML() {
  return `
  <div class="max-w-md mx-auto px-4 py-16">
    <div class="bg-white rounded-3xl shadow-card p-8 text-center fade-up">
      <div class="w-16 h-16 mx-auto grid place-items-center rounded-2xl bg-red-100 text-red-500 text-2xl"><i class="fa-solid fa-ban"></i></div>
      <div class="text-5xl font-black text-grad mt-3">403</div>
      <h1 class="text-xl font-extrabold mt-1">Bạn không có quyền truy cập</h1>
      <p class="text-slate-500 mt-1">Tài khoản <b>${esc(state.user.email)}</b> thuộc vai trò <b>${esc(ROLES[state.user.role] || state.user.role)}</b> nên không thể vào trang quản trị.</p>
      <div class="mt-6 flex justify-center gap-3">
        <a href="#home" class="btn-primary"><i class="fa-solid fa-house"></i> Về trang chủ</a>
        <button type="button" class="btn-outline" data-act="logout">Đổi tài khoản</button>
      </div>
    </div>
  </div>`;
}

/* Biểu đồ doanh số: một khung, đổi khoảng thời gian bằng nút (không tính đơn hủy). */
const CHART_RANGES = {
  week:  { label: '7 ngày',  title: 'Doanh số 7 ngày gần nhất',   days: 7 },
  month: { label: '1 tháng', title: 'Doanh số 30 ngày gần nhất',  days: 30 },
  year:  { label: '1 năm',   title: 'Doanh số 12 tháng gần nhất', months: 12 }
};

function salesBuckets(range) {
  const two = n => String(n).padStart(2, '0'), now = new Date(), list = [];
  const keyOf = range.months ? d => dayKey(d).slice(0, 7) : d => dayKey(d);
  for (let i = (range.months || range.days) - 1; i >= 0; i--) {
    const d = range.months
      ? new Date(now.getFullYear(), now.getMonth() - i, 1)
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const label = range.months ? `${two(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}` : `${two(d.getDate())}/${two(d.getMonth() + 1)}`;
    list.push({ key: keyOf(d), label, v: 0, count: 0 });
  }
  state.orders.filter(o => o.status !== 'Đã hủy').forEach(o => {
    const bucket = list.find(x => x.key === keyOf(o.createdAt));
    if (bucket) { bucket.v += o.total; bucket.count++; }
  });
  return list;
}

function adminSalesChartHTML() {
  const current = CHART_RANGES[state.admin.chartRange] ? state.admin.chartRange : 'week';
  const range = CHART_RANGES[current], list = salesBuckets(range), dense = list.length > 15;
  const max = Math.max(1, ...list.map(x => x.v));
  const total = list.reduce((s, x) => s + x.v, 0), count = list.reduce((s, x) => s + x.count, 0);
  return `
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div><h2 class="font-extrabold">${range.title}</h2><p class="text-xs text-slate-500">Tổng giá trị đơn đặt hàng (không tính đơn đã hủy)</p></div>
      <div class="inline-flex gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Khoảng thời gian của biểu đồ">
        ${Object.entries(CHART_RANGES).map(([id, r]) => `<button type="button" class="px-2.5 py-1 rounded-md text-xs font-bold ${id === current ? 'bg-grad text-white shadow' : 'text-slate-600 hover:bg-white'}" data-act="adm-chart-range" data-range="${id}" aria-pressed="${id === current}">${r.label}</button>`).join('')}
      </div>
    </div>
    <p class="mt-2 text-sm text-slate-600">Tổng: <b class="text-orange-600">${vnd(total)}</b> · ${count} đơn</p>
    <div class="mt-3 flex items-end ${dense ? 'gap-0.5 sm:gap-1' : 'gap-1.5 sm:gap-3'} h-52">
      ${list.map((x, i) => `<div class="flex-1 flex flex-col items-center justify-end h-full min-w-0" title="${x.label}: ${vnd(x.v)} (${x.count} đơn)">
        <span class="text-[10px] font-bold text-slate-600 mb-1 whitespace-nowrap">${!dense && x.v ? compactVnd(x.v) : ''}</span>
        <div class="bar w-full max-w-[44px] rounded-t-lg bg-gradient-to-t from-orange-500 to-red-400" style="height:0" data-h="${Math.max(x.v ? 3 : 1, x.v / max * 78)}%"></div>
        <span class="text-[10px] text-slate-500 mt-2 h-4 whitespace-nowrap">${!dense || (list.length - 1 - i) % 5 === 0 ? x.label : ''}</span></div>`).join('')}
    </div>`;
}

function growBars() {
  requestAnimationFrame(() => requestAnimationFrame(() => $$('#adminContent .bar').forEach(b => { b.style.height = b.dataset.h; })));
}

function setChartRange(range) {
  state.admin.chartRange = range;
  const box = $('#admSalesChart');
  if (!box) return;
  box.innerHTML = adminSalesChartHTML();
  box.querySelector('[aria-pressed="true"]')?.focus();
  growBars();
}

function adminOverviewHTML() {
  const done = state.orders.filter(o => o.status === 'Đã giao');
  const revenue = done.reduce((s, o) => s + o.total, 0);
  const newOrders = state.orders.filter(o => o.status === 'Chờ xác nhận' || o.status === 'Đang chuẩn bị hàng').length;
  const stock = state.products.reduce((s, p) => s + (Number(p.stock) || 0), 0);
  const customers = new Set(state.orders.map(o => o.customer.phone)).size;
  const cards = [
    ['Tổng doanh thu', vnd(revenue), `Từ ${done.length} đơn đã giao`, 'fa-sack-dollar', 'from-orange-500 to-red-500'],
    ['Đơn chờ xử lý', numFmt(newOrders), `Trên tổng ${state.orders.length} đơn`, 'fa-bag-shopping', 'from-sky-500 to-indigo-500'],
    ['Tồn kho', numFmt(stock), `${state.products.length} mã sản phẩm`, 'fa-boxes-stacked', 'from-emerald-500 to-teal-500'],
    ['Khách hàng', numFmt(customers), `${state.users.filter(u => u.role === 'user').length} tài khoản đã đăng ký`, 'fa-users', 'from-fuchsia-500 to-purple-500']
  ];
  const low = state.products.filter(p => p.stock < 5).sort((a, b) => a.stock - b.stock).slice(0, 5);
  const recent = state.orders.slice(0, 5);
  return `
  <div class="grid sm:grid-cols-2 gap-4">
    ${cards.map(c => `<div class="bg-white rounded-2xl shadow-card p-5 flex items-center gap-4">
      <span class="w-14 h-14 shrink-0 grid place-items-center rounded-2xl text-white text-xl bg-gradient-to-br ${c[4]} shadow-lg"><i class="fa-solid ${c[3]}"></i></span>
      <div class="min-w-0"><div class="text-xs font-semibold text-slate-500">${c[0]}</div><div class="text-2xl font-black text-slate-900">${c[1]}</div><div class="text-[11px] text-slate-400">${c[2]}</div></div>
    </div>`).join('')}
  </div>
  <div class="mt-5 grid xl:grid-cols-[1.6fr_1fr] gap-5">
    <div id="admSalesChart" class="bg-white rounded-2xl shadow-card p-5 min-w-0">${adminSalesChartHTML()}</div>
    <div class="bg-white rounded-2xl shadow-card p-5">
      <h2 class="font-extrabold"><i class="fa-solid fa-triangle-exclamation text-amber-500 mr-1.5"></i>Sắp hết hàng</h2>
      <ul class="mt-3 divide-y divide-slate-100">
        ${low.length ? low.map(p => `<li class="py-2.5 flex items-center gap-3">${imgTag(imgSrc(p), p.name, 'w-10 h-10 rounded-lg object-cover bg-slate-100')}<span class="flex-1 min-w-0 text-sm font-semibold line-clamp-1">${esc(p.name)}</span><span class="badge ${p.stock === 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}">${p.stock === 0 ? 'Hết hàng' : 'Còn ' + p.stock}</span></li>`).join('')
          : '<li class="py-6 text-sm text-center text-slate-500">Tất cả sản phẩm đều còn đủ hàng.</li>'}
      </ul>
    </div>
  </div>
  <div class="mt-5 bg-white rounded-2xl shadow-card overflow-hidden">
    <div class="px-5 py-4 flex items-center justify-between border-b border-slate-100"><h2 class="font-extrabold">Đơn hàng gần nhất</h2><button type="button" class="text-sm font-semibold text-orange-600" data-act="adm-tab" data-tab="orders">Xem tất cả</button></div>
    <div class="overflow-x-auto"><table class="tbl"><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Ngày đặt</th><th>Tổng tiền</th><th>Trạng thái</th><th class="text-center">Chi tiết</th></tr></thead><tbody>
      ${recent.map(o => `<tr>
        <td class="whitespace-nowrap"><button type="button" class="font-mono text-xs sm:text-[13px] font-bold text-orange-600 hover:underline" data-act="order-view" data-id="${esc(o.id)}">${esc(o.code)}</button></td>
        <td>${esc(o.customer.name)}</td>
        <td class="whitespace-nowrap">${fmtDay(o.createdAt)} <span class="text-xs text-slate-500">${fmtTime(o.createdAt)}</span></td>
        <td class="font-semibold whitespace-nowrap">${vnd(o.total)}</td>
        <td class="whitespace-nowrap"><span class="badge ${statusClass(o.status)}">${o.status}</span></td>
        <td class="text-center whitespace-nowrap">
          <button type="button" class="order-inspect-btn" data-act="order-view" data-id="${esc(o.id)}" aria-label="Xem chi tiết đơn ${esc(o.code)}" title="Xem chi tiết đơn hàng">
            <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
          </button>
        </td>
      </tr>`).join('') || '<tr><td colspan="6" class="text-center text-slate-500 py-8">Chưa có đơn hàng nào.</td></tr>'}
    </tbody></table></div>
  </div>`;
}

function adminProductsHTML() {
  const a = state.admin;
  return `
  <div class="bg-white rounded-2xl shadow-card">
    <div class="p-5 flex flex-wrap items-center gap-3 border-b border-slate-100">
      <div class="mr-auto"><h2 class="font-extrabold text-lg">${can('product.manage')?'Quản lý sản phẩm':'Tra cứu sản phẩm'}</h2><p id="admProdCount" class="text-xs text-slate-500"></p></div>
      <div class="relative"><i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i><input id="admProdQ" class="inp !pl-9 !py-2 w-52" placeholder="Tìm tên, thương hiệu..." value="${esc(a.prodQ)}"></div>
      <select id="admProdCat" class="inp !py-2 w-auto">
        <option value="all">Tất cả danh mục</option>
        ${Object.entries(CATEGORIES).map(([id, c]) => `<option value="${id}" ${a.prodCat === id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>
      ${can('product.manage')?'<button type="button" class="btn-primary !py-2" data-act="adm-add"><i class="fa-solid fa-plus"></i> Thêm sản phẩm mới</button>':''}
    </div>
    <div class="overflow-auto max-h-[640px]">
      <table class="tbl"><thead><tr><th>Sản phẩm</th><th>Danh mục</th><th>Giá bán</th><th>Tồn kho</th><th class="text-right">Thao tác</th></tr></thead><tbody id="admProdBody"></tbody></table>
    </div>
  </div>`;
}
function renderAdminProductRows() {
  const a = state.admin, q = norm(a.prodQ);
  const list = state.products.filter(p => (a.prodCat === 'all' || p.category === a.prodCat) && (!q || norm(p.name + ' ' + p.brand).includes(q)));
  $('#admProdCount').textContent = `${list.length} / ${state.products.length} sản phẩm`;
  $('#admProdBody').innerHTML = list.length ? list.map(p => {
    const cat = CATEGORIES[p.category] || { name: p.category, subs: {} }, sub = cat.subs ? cat.subs[p.sub] : '';
    const vars = p.variants || [];
    const zeroVars = vars.filter(v => v.stock <= 0).length;
    const minVar = vars.length ? Math.min(...vars.map(v => v.stock)) : p.stock;
    const maxVar = vars.length ? Math.max(...vars.map(v => v.stock)) : p.stock;
    const varMeta = vars.length > 1
      ? `<div class="text-[11px] text-slate-400 mt-0.5">${vars.length} loại (${numFmt(minVar)}–${numFmt(maxVar)}/loại)${zeroVars ? ` · <span class="text-amber-600 font-semibold">${zeroVars} hết</span>` : ''}</div>`
      : '';
    const stBadge = p.stock === 0
      ? `<span class="badge bg-red-100 text-red-700">Hết hàng</span>${varMeta}`
      : p.stock < 5
        ? `<span class="badge bg-amber-100 text-amber-700">Còn ${p.stock}</span>${varMeta}`
        : `<span class="font-semibold">${numFmt(p.stock)}</span>${varMeta}`;
    return `<tr>
      <td><div class="flex items-center gap-3 min-w-[240px]">${imgTag(imgSrc(p), p.name, 'w-12 h-12 rounded-lg object-cover bg-slate-100 shrink-0')}<div class="min-w-0"><div class="font-semibold line-clamp-1">${esc(p.name)}${p.featured ? ' <i class="fa-solid fa-star text-amber-400 text-xs" title="Hiển thị ở vòng xoay"></i>' : ''}</div><div class="text-xs text-slate-500">${esc(p.brand)}</div></div></div></td>
      <td class="whitespace-nowrap">${esc(cat.name)}${sub ? `<div class="text-xs text-slate-500">${esc(sub)}</div>` : ''}</td>
      <td class="whitespace-nowrap"><div class="font-bold">${vnd(p.price)}</div>${p.oldPrice > p.price ? `<div class="text-xs text-slate-400 line-through">${vnd(p.oldPrice)}</div>` : ''}</td>
      <td>${stBadge}</td>
      <td class="text-right whitespace-nowrap">
        ${can('product.manage')?`
        <button type="button" class="w-9 h-9 rounded-lg text-sky-600 hover:bg-sky-50" data-act="adm-edit" data-id="${esc(p.id)}" aria-label="Sửa ${esc(p.name)}"><i class="fa-solid fa-pen-to-square"></i></button>
        <button type="button" class="w-9 h-9 rounded-lg text-red-600 hover:bg-red-50" data-act="adm-del" data-id="${esc(p.id)}" aria-label="Xóa ${esc(p.name)}"><i class="fa-solid fa-trash"></i></button>
        `:`<button type="button" class="btn-outline !py-1.5 !text-xs" data-act="open-product" data-id="${esc(p.id)}">Xem chi tiết</button>`}
      </td></tr>`;
  }).join('') : `<tr><td colspan="5" class="text-center text-slate-500 py-10">Không có sản phẩm nào phù hợp.</td></tr>`;
}

function adminOrdersHTML() {
  const a = state.admin;
  const count = s => s === 'all' ? state.orders.length : state.orders.filter(o => o.status === s).length;
  const list = state.orders.filter(o => a.orderStatus === 'all' || o.status === a.orderStatus);
  return `
  <div class="bg-white rounded-2xl shadow-card">
    <div class="p-5 border-b border-slate-100">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="font-extrabold text-lg">Quản lý đơn hàng</h2>
        ${can('admin.access') ? `<button type="button" class="btn-outline !py-1.5 !px-3 !text-xs !border-emerald-300 !bg-emerald-50/70 !text-emerald-800 hover:!bg-emerald-100" data-act="adm-payment-cfg">
          <i class="fa-solid fa-qrcode text-emerald-600" aria-hidden="true"></i> Cổng VietQR &amp; SePay (${esc(state.paymentBank?.accountNumber || '1055594063')})
        </button>` : ''}
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        ${['all', ...STATUSES].map(s => `<button type="button" class="pill !py-1.5 !text-[13px] ${a.orderStatus === s ? 'on' : ''}" data-act="adm-order-filter" data-status="${s}">${s === 'all' ? 'Tất cả' : s} (${count(s)})</button>`).join('')}
      </div>
    </div>
    <div class="overflow-auto max-h-[640px]">
      <table class="tbl"><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Ngày đặt</th><th>Thanh toán</th><th>Tổng tiền</th><th>Trạng thái</th><th class="text-center">Chi tiết</th></tr></thead><tbody>
      ${list.length ? list.map(o => {
        const totalQty = (o.items || []).reduce((s, i) => s + (i.qty || 0), 0);
        return `<tr>
          <td class="whitespace-nowrap">
            <button type="button" class="font-mono text-xs sm:text-[13px] font-bold text-orange-600 hover:underline text-left" data-act="order-view" data-id="${esc(o.id)}">${esc(o.code)}</button>
            <div class="text-[11px] text-slate-400 mt-0.5">${totalQty} sản phẩm</div>
          </td>
          <td class="min-w-[130px]"><div class="font-semibold leading-snug">${esc(o.customer.name)}</div><div class="text-xs text-slate-500">${esc(o.customer.phone)}</div></td>
          <td class="whitespace-nowrap text-xs sm:text-sm">${fmtDay(o.createdAt)}<div class="text-xs text-slate-500">${fmtTime(o.createdAt)}</div></td>
          <td class="whitespace-nowrap">${o.payment === 'QR' ? `<span class="badge ${o.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-sky-700'}"><i class="fa-solid fa-qrcode" aria-hidden="true"></i>${o.paymentStatus === 'paid' ? 'QR · Đã trả' : 'QR · Chờ trả'}</span>` : '<span class="badge bg-emerald-100 text-emerald-700"><i class="fa-solid fa-money-bill-wave" aria-hidden="true"></i>COD</span>'}</td>
          <td class="font-bold whitespace-nowrap tabular-nums">${vnd(o.total)}</td>
          <td class="whitespace-nowrap">
            <span class="badge ${statusClass(o.status)}">${o.awaitingPayment ? `⏳ Đang thanh toán (<span class="font-mono" data-pay-countdown="${esc(o.paymentExpiresAt || '')}" data-order-id="${esc(o.id)}">${esc(formatCountdown10m(o.paymentExpiresAt).mmss)}</span>)` : o.status === 'Đang giao' && o.shipperDelivered ? '📸 Chờ xác nhận (24h)' : o.status}</span>
            ${o.shipperName ? `<div class="text-[11px] text-slate-400 mt-0.5 truncate max-w-[140px]"><i class="fa-solid fa-truck-fast mr-1" aria-hidden="true"></i>${esc(o.shipperName)}</div>` : ''}
          </td>
          <td class="text-center whitespace-nowrap">
            <button type="button" class="order-inspect-btn" data-act="order-view" data-id="${esc(o.id)}" aria-label="Xem chi tiết đơn ${esc(o.code)}" title="Xem chi tiết &amp; cập nhật trạng thái">
              <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
            </button>
          </td></tr>`;
      }).join('') : `<tr><td colspan="7" class="text-center text-slate-500 py-10">Không có đơn hàng nào ở trạng thái này.</td></tr>`}
      </tbody></table>
    </div>
  </div>`;
}

async function openOrderDetail(id) {
  const { order: o } = await apiRequest('/orders/' + encodeURIComponent(id));
  const next = NEXT_STATUS[o.status];
  const stepBtn = SHOP_STEP_BTN[o.status];
  const isShopStage = o.status === 'Chờ xác nhận' || o.status === 'Đang chuẩn bị hàng';
  const isShipperOnly = can('shipping.manage') && !can('order.manage');
  const totalQty = (o.items || []).reduce((s, i) => s + (i.qty || 0), 0);
  openModal('modal-order', `
  <div class="p-6 sm:p-8">
    <div class="flex items-center gap-2.5 flex-wrap pr-10">
      <span class="w-9 h-9 rounded-xl bg-sky-100 text-sky-600 grid place-items-center shrink-0"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i></span>
      <div>
        <div class="flex items-center gap-2.5 flex-wrap">
          <h2 class="text-xl font-black font-mono text-slate-900">${esc(o.code)}</h2>
          <span class="badge ${statusClass(o.status)}">${o.status === 'Đang giao' && o.shipperDelivered ? '📸 Shipper đã giao · Chờ xác nhận' : o.status}</span>
        </div>
        <p class="text-xs text-slate-500 mt-0.5">Đặt lúc ${fmtDate(o.createdAt)} · ${o.payment === 'QR' ? 'Chuyển khoản QR' : 'Thanh toán khi nhận hàng (COD)'}</p>
      </div>
    </div>

    ${o.status === 'Đã hủy'
      ? `<div class="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700"><i class="fa-solid fa-ban mr-1.5" aria-hidden="true"></i>Đơn hàng này đã hủy và tồn kho đã được hoàn lại.</div>`
      : `<div class="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">${orderSteps(o)}</div>`}

    ${orderShippingBannerHTML(o, { showSimButton: can('order.manage') || can('shipping.manage') })}

    <div class="mt-4 grid sm:grid-cols-2 gap-3.5 text-sm">
      <div class="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
        <div class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5"><i class="fa-regular fa-user text-orange-500 mr-1" aria-hidden="true"></i>Thông tin người nhận</div>
        <div class="font-bold text-slate-900">${esc(o.customer.name)}</div>
        <div class="text-slate-700 mt-0.5"><i class="fa-solid fa-phone text-xs text-slate-400 mr-1" aria-hidden="true"></i>${esc(o.customer.phone)}</div>
        ${o.customer.email ? `<div class="text-slate-500 text-xs mt-0.5"><i class="fa-regular fa-envelope mr-1" aria-hidden="true"></i>${esc(o.customer.email)}</div>` : ''}
      </div>
      <div class="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
        <div class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5"><i class="fa-solid fa-location-dot text-orange-500 mr-1" aria-hidden="true"></i>Địa chỉ giao hàng</div>
        <div class="text-slate-800 leading-relaxed font-medium">${esc(o.customer.address)}</div>
        ${o.customer.note ? `<div class="mt-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200/70 rounded-lg px-2.5 py-1.5"><i class="fa-regular fa-comment-dots mr-1" aria-hidden="true"></i>Ghi chú: ${esc(o.customer.note)}</div>` : ''}
      </div>
    </div>

    <div class="mt-4">
      <div class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Sản phẩm trong đơn (${totalQty} sản phẩm)</div>
      <div class="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden bg-white">
        ${o.items.map(i => `<div class="flex items-center gap-3 p-3">
          ${imgTag(i.image ? esc(i.image) : PLACEHOLDER, i.name, 'w-14 h-14 rounded-lg object-cover bg-slate-100 shrink-0')}
          <div class="flex-1 min-w-0">
            <div class="font-semibold text-sm text-slate-900 line-clamp-1">${esc(i.name)}</div>
            <div class="text-xs text-slate-500 mt-0.5">${esc([i.option, i.color].filter(Boolean).join(' · ') || 'Mặc định')} · <span class="tabular-nums">${vnd(i.price)}</span> × <b>${i.qty}</b></div>
          </div>
          <div class="text-right shrink-0"><div class="font-bold text-sm text-slate-900 tabular-nums">${vnd(i.price * i.qty)}</div>
            ${o.status === 'Đã giao' && o.userId === state.user?.id && getProduct(i.pid) ? `<button type="button" class="mt-1 text-xs font-semibold text-orange-600" data-act="rv-open" data-id="${esc(i.pid)}"><i class="fa-solid fa-star mr-1"></i>Đánh giá</button>` : ''}</div>
        </div>`).join('')}
      </div>
    </div>

    <dl class="mt-4 rounded-xl bg-slate-50 p-4 text-sm space-y-1.5">
      <div class="flex justify-between"><dt class="text-slate-600">Tạm tính</dt><dd class="font-semibold tabular-nums">${vnd(o.subtotal)}</dd></div>
      <div class="flex justify-between"><dt class="text-slate-600">Giảm giá${o.coupon ? ` (mã <span class="font-mono font-bold text-emerald-700">${esc(o.coupon)}</span>)` : ''}</dt><dd class="font-semibold tabular-nums ${o.discount ? 'text-emerald-600' : ''}">${o.discount ? '-' + vnd(o.discount) : '0₫'}</dd></div>
      <div class="flex justify-between"><dt class="text-slate-600">Phí vận chuyển</dt><dd class="font-semibold ${o.shipping ? 'tabular-nums' : 'text-emerald-600'}">${o.shipping ? vnd(o.shipping) : 'Miễn phí'}</dd></div>
      <div class="flex justify-between text-lg font-black pt-2 border-t border-slate-200"><dt>Tổng thanh toán</dt><dd class="text-orange-600 tabular-nums">${vnd(o.total)}</dd></div>
    </dl>

    ${can('order.manage') && o.status === 'Đang chuẩn bị hàng' ? `
    <div class="mt-4 rounded-xl border border-violet-200 bg-violet-50/60 p-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div>
        <label for="ord-assign-shipper" class="font-bold text-violet-900 block"><i class="fa-solid fa-truck-fast mr-1.5 text-violet-600" aria-hidden="true"></i>Chọn đơn vị / bưu tá vận chuyển</label>
        <span class="text-xs text-slate-500">Để mặc định thì mọi tài khoản Shipper đều thấy trên Kho đơn chung để nhận.</span>
      </div>
      <select id="ord-assign-shipper" class="inp !w-auto !py-2 !text-sm bg-white">
        <option value="">-- Kho đơn chung SPX (Mọi Shipper) --</option>
        ${state.shippers.map(s => `<option value="${esc(s.id)}" ${o.shipperId === s.id ? 'selected' : ''}>${esc(s.name)}${s.phone ? ' (' + esc(s.phone) + ')' : ''}</option>`).join('')}
      </select>
    </div>` : ''}

    ${can('order.manage') && (o.status === 'Đã bàn giao vận chuyển' || o.status === 'Đang giao') ? `
    <div class="mt-4 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 flex items-center gap-2">
      <i class="fa-solid fa-circle-info text-sky-600 text-sm" aria-hidden="true"></i>
      <span>Đơn đã chuyển sang khâu vận chuyển — <b>Shipper</b> và <b>Khách hàng</b> sẽ chủ động xác nhận giao nhận (Admin không cần tự bấm từng đơn, hoặc chỉ bấm nút hỗ trợ khi cần).</span>
    </div>` : ''}

    ${o.history?.length ? `<div class="mt-5 border-t border-slate-100 pt-4">
      <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5"><i class="fa-solid fa-clock-rotate-left mr-1" aria-hidden="true"></i>Lịch sử xử lý đơn</h3>
      <ol class="space-y-2 text-sm">
        ${o.history.map(h => `<li class="flex items-baseline justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <div>
            <span class="font-semibold text-slate-800">${esc(h.fromStatus ? h.fromStatus + ' → ' + h.toStatus : h.toStatus)}</span>
            ${h.note ? `<span class="block text-xs text-slate-500">${esc(h.note)}</span>` : ''}
            ${h.proofImage ? `<a href="${esc(h.proofImage)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline mt-0.5"><i class="fa-solid fa-camera" aria-hidden="true"></i>Xem ảnh minh chứng</a>` : ''}
          </div>
          <span class="text-xs text-slate-500 shrink-0">${esc(h.actorName)} · ${fmtDate(h.createdAt)}</span>
        </li>`).join('')}
      </ol>
    </div>` : ''}

    <div class="mt-6 flex flex-wrap gap-2.5 justify-end items-center">
      ${canCancelOrder(o) ? `<button type="button" class="btn-outline !text-red-600 !border-red-200 hover:!bg-red-50" data-act="order-cancel" data-id="${esc(o.id)}"><i class="fa-solid fa-ban" aria-hidden="true"></i> Hủy đơn</button>` : ''}
      ${o.awaitingPayment && o.userId === state.user?.id ? `<button type="button" class="btn-primary" data-act="order-open-qr" data-id="${esc(o.id)}"><i class="fa-solid fa-qrcode" aria-hidden="true"></i> Mở mã QR thanh toán</button>` : ''}
      ${o.awaitingPayment && can('order.manage') ? `<button type="button" class="btn-primary" style="background:linear-gradient(135deg,#059669,#10b981)" data-act="adm-confirm-qr-paid" data-id="${esc(o.id)}"><i class="fa-solid fa-circle-check" aria-hidden="true"></i> Xác nhận đã nhận tiền QR</button>` : ''}
      ${canCustomerConfirmOrder(o) ? `<button type="button" class="btn-primary" style="background:linear-gradient(135deg,#059669,#10b981)" data-act="order-confirm-received" data-id="${esc(o.id)}"><i class="fa-solid fa-house-circle-check" aria-hidden="true"></i> Đã nhận được hàng</button>` : ''}
      ${isShipperOnly && o.status === 'Đã bàn giao vận chuyển' ? `<button type="button" class="btn-primary" data-act="shipper-pickup" data-id="${esc(o.id)}"><i class="fa-solid fa-motorcycle" aria-hidden="true"></i> Nhận kiện &amp; Bắt đầu giao</button>` : ''}
      ${isShipperOnly && o.status === 'Đang giao' ? `<button type="button" class="btn-primary" style="background:linear-gradient(135deg,#059669,#10b981)" data-act="shipper-open-pod" data-id="${esc(o.id)}"><i class="fa-solid fa-camera" aria-hidden="true"></i> ${o.shipperDelivered ? 'Cập nhật ảnh giao hàng' : 'Chụp ảnh & Xác nhận đã giao'}</button>` : ''}
      ${next && can('order.manage') ? (isShopStage
        ? `<button type="button" class="btn-primary" data-act="adm-order-next" data-id="${esc(o.id)}"><i class="fa-solid ${stepBtn.icon}" aria-hidden="true"></i> ${stepBtn.label}</button>`
        : `<button type="button" class="btn-outline !text-xs" data-act="adm-order-next" data-id="${esc(o.id)}"><i class="fa-solid ${stepBtn.icon}" aria-hidden="true"></i> ${stepBtn.label}</button>`) : ''}
      <button type="button" class="btn-outline" data-act="close-modal">Đóng</button>
    </div>
  </div>`);
}

/* ---- Form thêm / sửa sản phẩm ---- */
function defaultVariants(cat, sub) {
  if (cat === 'giay') return { label: 'Size giày', options: ['39', '40', '41', '42', '43'] };
  if (cat === 'quanao') return { label: 'Size áo', options: ['S', 'M', 'L', 'XL'] };
  if (cat === 'dungcu') {
    if (sub === 'ta') return { label: 'Trọng lượng', options: ['5kg', '7kg', '10kg'] };
    if (sub === 'vot') return { label: 'Cán vợt', options: ['3U', '4U'] };
    if (sub === 'bong') return { label: 'Size bóng', options: ['4', '5'] };
  }
  return { label: 'Phân loại', options: [] };
}
function subOptionsHTML(cat, selected, defaultFirst = true) {
  const subs = CATEGORIES[cat] ? CATEGORIES[cat].subs : {};
  const entries = Object.entries(subs);
  const effSelected = (selected !== undefined && selected !== null && (selected !== '' || !defaultFirst)) ? selected : (entries[0]?.[0] || '');
  return entries.map(([id, n]) => `<option value="${esc(id)}" ${effSelected === id ? 'selected' : ''}>${esc(n)}</option>`).join('')
    + `<option value="" ${effSelected === '' ? 'selected' : ''}>-- Không phân nhóm con --</option>`
    + `<option value="__new__">➕ Nhập nhóm con mới...</option>`;
}
const vStockKey = (opt, col) => String(opt || '').trim().toLocaleLowerCase('vi') + '||' + String(col || '').trim().toLocaleLowerCase('vi');
const pfComboSig = (opts, cols) => opts.map(o => o.toLocaleLowerCase('vi')).join(',') + '||' + cols.map(c => c.toLocaleLowerCase('vi')).join(',');

function renderPfCategoryControls(selectedCat = 'giay', selectedSub = '') {
  const catWrap = $('#pf-cat-wrap'), subWrap = $('#pf-sub-wrap');
  if (!catWrap || !subWrap) return;

  if (state.formCatCustom) {
    catWrap.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-1">
        <label class="lbl !mb-0" for="pf-cat-new">Danh mục mới *</label>
        <button type="button" class="text-xs font-bold text-orange-600 hover:underline" data-act="pf-cat-mode" data-mode="select">
          <i class="fa-solid fa-list mr-0.5"></i>Chọn danh mục có sẵn
        </button>
      </div>
      <input id="pf-cat-new" class="inp" value="${esc(state.formCatNewVal || '')}" placeholder="Nhập tên danh mục mới (VD: Đồ bơi, Pickleball...)">
      <p class="field-err" data-perr="category"></p>`;
  } else {
    const catEntries = Object.entries(CATEGORIES);
    const curCat = CATEGORIES[selectedCat] ? selectedCat : (catEntries[0]?.[0] || 'giay');
    catWrap.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-1">
        <label class="lbl !mb-0" for="pf-cat">Danh mục *</label>
        <button type="button" class="text-xs font-bold text-orange-600 hover:underline" data-act="pf-cat-mode" data-mode="new">
          <i class="fa-solid fa-plus mr-0.5"></i>Thêm danh mục
        </button>
      </div>
      <select id="pf-cat" class="inp" data-change="pf-cat">
        ${catEntries.map(([k, c]) => `<option value="${esc(k)}" ${curCat === k ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        <option value="__new__">➕ Nhập danh mục mới...</option>
      </select>
      <p class="field-err" data-perr="category"></p>`;
    selectedCat = curCat;
  }

  const subs = (!state.formCatCustom && CATEGORIES[selectedCat]) ? CATEGORIES[selectedCat].subs : {};
  const hasSubs = Object.keys(subs).length > 0;

  if (state.formCatCustom || !hasSubs || state.formSubCustom) {
    subWrap.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-1">
        <label class="lbl !mb-0" for="pf-sub">Nhóm con (tùy chọn)</label>
        ${!state.formCatCustom && hasSubs ? `<button type="button" class="text-xs font-bold text-orange-600 hover:underline" data-act="pf-sub-mode" data-mode="select"><i class="fa-solid fa-list mr-0.5"></i>Chọn có sẵn</button>` : ''}
      </div>
      <input id="pf-sub" class="inp" value="${esc(state.formSubCustom ? (state.formSubNewVal || '') : (hasSubs ? '' : selectedSub))}" placeholder="Tùy chọn (VD: Chạy bộ, Bóng rổ...)">`;
  } else {
    subWrap.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-1">
        <label class="lbl !mb-0" for="pf-sub">Nhóm con</label>
        <button type="button" class="text-xs font-bold text-orange-600 hover:underline" data-act="pf-sub-mode" data-mode="new">
          <i class="fa-solid fa-plus mr-0.5"></i>Thêm nhóm con
        </button>
      </div>
      <select id="pf-sub" class="inp" data-change="pf-cat">${subOptionsHTML(selectedCat, selectedSub, !state.editingId)}</select>`;
  }
}

function togglePfCategoryMode(mode) {
  state.formCatCustom = mode === 'new';
  if (!state.formCatCustom) { state.formCatNewVal = ''; state.formSubCustom = false; state.formSubNewVal = ''; }
  const curCat = Object.keys(CATEGORIES)[0] || 'giay';
  renderPfCategoryControls(curCat, '');
  if (state.formCatCustom) {
    if ($('#pf-options') && !$('#pf-options').dataset.touched && !state.editingId) $('#pf-options').value = '';
    $('#pf-cat-new')?.focus();
  } else {
    if ($('#pf-options') && !$('#pf-options').dataset.touched && !state.editingId) {
      const subVal = ($('#pf-sub') || {}).value || '';
      $('#pf-options').value = defaultVariants(curCat, subVal).options.join(', ');
    }
    $('#pf-cat')?.focus();
  }
  renderFormVariantStocks();
}

function togglePfSubMode(mode) {
  state.formSubCustom = mode === 'new';
  if (!state.formSubCustom) state.formSubNewVal = '';
  const curCat = ($('#pf-cat') || {}).value || 'giay';
  renderPfCategoryControls(curCat, '');
  $('#pf-sub')?.focus();
  renderFormVariantStocks();
}

function openProductForm(id) {
  state.editingId = id || null;
  const p = id ? getProduct(id) : null;
  const defaultCat = Object.keys(CATEGORIES)[0] || 'giay';
  const v = p || { name: '', category: defaultCat, sub: '', brand: '', price: '', oldPrice: '', stock: '', options: defaultVariants(defaultCat, '').options, colors: [], image: '', description: '', featured: false };
  const existingBrands = [...new Set([...state.products.map(x => x.brand), ...(state.catalog?.brands || []).map(b => b.name)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  state.formImages = { main: v.image || '', colors: { ...(v.colorImages || {}) } };
  state.formVariantStocks = {};
  state.formCatCustom = false;
  state.formSubCustom = false;
  state.formCatNewVal = '';
  state.formSubNewVal = '';
  if (p && Array.isArray(p.variants)) {
    p.variants.forEach(vr => { state.formVariantStocks[vStockKey(vr.option, vr.color)] = vr.stock; });
  }
  openModal('modal-prodform', `
  <form id="prodForm" novalidate class="p-6 sm:p-8">
    <h2 class="text-xl font-black pr-10">${p ? 'Sửa sản phẩm' : 'Thêm sản phẩm mới'}</h2>
    <div class="mt-5 grid sm:grid-cols-2 gap-x-4 gap-y-1">
      <div class="sm:col-span-2"><label class="lbl" for="pf-name">Tên sản phẩm *</label><input id="pf-name" class="inp" value="${esc(v.name)}" placeholder="VD: Giày chạy bộ Nike Pegasus"><p class="field-err" data-perr="name"></p></div>
      <div id="pf-cat-wrap"></div>
      <div id="pf-sub-wrap"></div>
      <div class="sm:col-span-2"><label class="lbl" for="pf-brand">Thương hiệu * <span class="text-xs font-normal text-slate-400">(chọn có sẵn hoặc gõ thương hiệu mới)</span></label><input id="pf-brand" list="pf-brand-datalist" class="inp" value="${esc(v.brand)}" placeholder="VD: Nike, Adidas, Asics..."><datalist id="pf-brand-datalist">${existingBrands.map(b => `<option value="${esc(b)}"></option>`).join('')}</datalist><p class="field-err" data-perr="brand"></p></div>
      <div><label class="lbl" for="pf-price">Giá bán (₫) *</label><input id="pf-price" type="number" min="0" step="1000" class="inp" value="${esc(v.price)}" placeholder="1500000"><p class="field-err" data-perr="price"></p></div>
      <div><label class="lbl" for="pf-old">Giá gốc (₫, tùy chọn)</label><input id="pf-old" type="number" min="0" step="1000" class="inp" value="${v.oldPrice ? esc(v.oldPrice) : ''}" placeholder="1900000"><p class="field-err" data-perr="oldPrice"></p></div>

      <div class="sm:col-span-2 mt-1"><label class="lbl" for="pf-options">Biến thể (size / trọng lượng... cách nhau bởi dấu phẩy)</label><input id="pf-options" class="inp" value="${esc(v.options.join(', '))}" placeholder="VD: 39, 40, 41, 42, 43 (để trống nếu không có size)"></div>
      <div class="sm:col-span-2 mt-1"><label class="lbl" for="pf-colors">Màu sắc (cách nhau bởi dấu phẩy)</label><input id="pf-colors" class="inp" value="${esc(v.colors.join(', '))}" placeholder="VD: Đỏ, Trắng/Cam (để trống nếu chỉ có 1 màu)"></div>

      <!-- Trường hợp sản phẩm đơn lẻ (không chia size / màu): nhập trực tiếp 1 ô tồn kho -->
      <div id="pf-single-stock-wrap" class="sm:col-span-2 mt-2">
        <label class="lbl" for="pf-stock" id="pf-stock-lbl">Số lượng tồn kho *</label>
        <input id="pf-stock" type="number" min="0" step="1" class="inp" value="${esc(v.stock)}" placeholder="20">
        <p class="field-err" data-perr="stock"></p>
      </div>

      <!-- Trường hợp sản phẩm có phân loại (Size / Màu): nhập tồn kho riêng cho từng loại -->
      <div id="pf-variant-wrap" class="sm:col-span-2 mt-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 hidden">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <div id="pf-var-caption" class="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <i class="fa-solid fa-boxes-stacked text-orange-500"></i>
              <span>Tồn kho riêng từng phân loại</span>
              <span id="pf-var-count" class="badge bg-orange-100 text-orange-700"></span>
            </div>
            <p class="text-xs text-slate-500 mt-0.5">Mỗi tổ hợp Size / Màu có số lượng tồn kho riêng (nhập <b>0</b> nếu phân loại đó tạm hết hàng).</p>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <input id="pf-bulk-stock" type="text" inputmode="numeric" pattern="[0-9]*" class="inp !w-28 !py-1.5 !px-2.5 !text-xs text-center bg-white" placeholder="SL điền nhanh" aria-label="Số lượng điền nhanh cho mọi phân loại">
            <button type="button" class="btn-outline !py-1.5 !px-3 !text-xs bg-white" data-act="pf-apply-all-stock">
              <i class="fa-solid fa-bolt text-orange-500"></i> Áp dụng tất cả
            </button>
          </div>
        </div>

        <div id="pf-variant-stocks" tabindex="0" role="region" aria-labelledby="pf-var-caption" class="pf-stock-table-wrap"></div>

        <div class="mt-2.5 flex items-center justify-between flex-wrap gap-2 text-xs">
          <span id="pf-zero-summary" class="text-slate-500"></span>
          <span class="font-bold text-slate-700">Tổng số lượng kho (tự cộng): <b id="pf-total-badge" class="text-base font-black text-orange-600 ml-1">0</b></span>
        </div>
        <p class="field-err !mb-0" data-perr="vstock"></p>
      </div>

      <div class="sm:col-span-2 mt-2">
        <label class="lbl">Hình ảnh sản phẩm</label>
        <div id="pf-images" class="grid sm:grid-cols-2 gap-3"></div>
        <p class="text-xs text-slate-500 mt-2"><i class="fa-solid fa-circle-info mr-1"></i>Chọn ảnh từ máy tính (JPG, PNG, WebP...), ảnh được tự động thu nhỏ. Mỗi màu nhập ở ô "Màu sắc" có một ô ảnh riêng - khách đổi màu thì ảnh đổi theo.</p>
      </div>
      <div class="sm:col-span-2"><label class="lbl" for="pf-desc">Mô tả</label><textarea id="pf-desc" rows="3" class="inp" placeholder="Mô tả ngắn gọn về sản phẩm...">${esc(v.description)}</textarea></div>
      <label class="sm:col-span-2 flex items-center gap-2.5 text-sm cursor-pointer mt-1"><input id="pf-featured" type="checkbox" class="accent-orange-500 w-4 h-4" ${v.featured ? 'checked' : ''}>Hiển thị ở vòng xoay 3D trang chủ (tối đa 6 sản phẩm)</label>
      ${p
        ? `<div class="sm:col-span-2 text-xs text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2 mt-2 flex items-center gap-2"><i class="fa-solid fa-star text-amber-400"></i><span>Chỉ số hiện tại trên cửa hàng: <b>${(p.rating || 0).toFixed(1)}★</b> · Đã bán <b>${numFmt(p.sold || 0)}</b></span></div>`
        : `<div class="sm:col-span-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200/80 rounded-xl px-3.5 py-2 mt-2 flex items-center gap-2"><i class="fa-solid fa-wand-magic-sparkles text-emerald-600"></i><span>Sản phẩm mới sẽ tự động khởi tạo <b>đánh giá tốt (4.6★ – 4.9★)</b> và <b>lượt đã bán vừa phải (28 – 78)</b> khi lưu.</span></div>`}
    </div>
    <div class="mt-6 flex justify-end gap-3">
      <button type="button" class="btn-outline" data-act="close-modal">Hủy</button>
      <button type="submit" class="btn-primary"><i class="fa-solid fa-floppy-disk"></i> ${p ? 'Lưu thay đổi' : 'Thêm sản phẩm'}</button>
    </div>
  </form>`);
  renderPfCategoryControls(v.category, v.sub);
  renderFormImages();
  renderFormVariantStocks();
}

function getVariantStockValue(opt, col) {
  const k = vStockKey(opt, col);
  if (Object.prototype.hasOwnProperty.call(state.formVariantStocks, k)) {
    return state.formVariantStocks[k];
  }
  // Nếu sản phẩm cũ chỉ có tồn theo opt (khi mới thêm màu) hoặc theo màu (khi mới thêm size), gợi ý mặc định 0 để Admin chủ động nhập
  return 0;
}

function syncVariantTotalsUI() {
  const inputs = $$('#pf-variant-stocks [data-vstock="1"]');
  if (!inputs.length) return;
  let total = 0, zeroCount = 0;
  const rowSums = new Map();
  inputs.forEach(inp => {
    const n = Math.max(0, parseInt(inp.value, 10) || 0);
    total += n;
    if (n === 0) zeroCount++;
    inp.classList.toggle('is-zero', n === 0);
    const opt = inp.dataset.opt || '';
    rowSums.set(opt, (rowSums.get(opt) || 0) + n);
    const statusBadge = inp.closest('tr')?.querySelector(`[data-vstatus="${CSS.escape(vStockKey(opt, inp.dataset.col || ''))}"]`);
    if (statusBadge) {
      statusBadge.className = 'badge ' + (n === 0 ? 'bg-red-100 text-red-700' : n <= 5 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700');
      statusBadge.textContent = n === 0 ? 'Hết hàng' : n <= 5 ? 'Sắp hết' : 'Còn hàng';
    }
  });
  rowSums.forEach((sum, opt) => {
    const el = $(`#pf-variant-stocks [data-row-sum="${CSS.escape(opt)}"]`);
    if (el) el.textContent = numFmt(sum);
  });
  const totalEl = $('#pf-total-badge');
  if (totalEl) totalEl.textContent = numFmt(total);
  const stockInp = $('#pf-stock');
  if (stockInp) stockInp.value = String(total);
  const zeroEl = $('#pf-zero-summary');
  if (zeroEl) {
    zeroEl.innerHTML = zeroCount > 0
      ? `<i class="fa-solid fa-circle-info text-amber-500 mr-1"></i>Có <b class="text-amber-700">${zeroCount}/${inputs.length}</b> phân loại đang có tồn kho = 0 (sẽ hiện Hết hàng riêng phân loại đó).`
      : `<i class="fa-solid fa-circle-check text-emerald-500 mr-1"></i>Tất cả <b>${inputs.length}</b> phân loại đều đang còn hàng.`;
  }
}

function renderFormVariantStocks() {
  const box = $('#pf-variant-stocks');
  const wrap = $('#pf-variant-wrap');
  const singleWrap = $('#pf-single-stock-wrap');
  if (!box || !wrap || !singleWrap) return;

  const opts = parseList(($('#pf-options') || {}).value);
  const cols = parseList(($('#pf-colors') || {}).value);
  const hasVariants = opts.length > 0 || cols.length > 0;

  singleWrap.classList.toggle('hidden', hasVariants);
  wrap.classList.toggle('hidden', !hasVariants);

  if (!hasVariants) {
    box.innerHTML = '';
    delete box.dataset.comboSig;
    return;
  }

  const effOpts = opts.length ? opts : [''];
  const effCols = cols.length ? cols : [''];
  const count = effOpts.length * effCols.length;
  const countEl = $('#pf-var-count');
  if (countEl) countEl.textContent = `${count} phân loại`;

  const cat = ($('#pf-cat') || {}).value || 'giay';
  const sub = $('#pf-sub-wrap')?.classList.contains('hidden') ? '' : (($('#pf-sub') || {}).value || '');
  const optTitle = opts.length ? (defaultVariants(cat, sub).label || 'Biến thể') : 'Phân loại';

  if (opts.length > 0 && cols.length > 0) {
    // Bảng ma trận 2 chiều: Hàng = Size / Trọng lượng, Cột = Màu sắc
    box.innerHTML = `
      <table class="pf-stock-tbl">
        <thead>
          <tr>
            <th>${esc(optTitle)} \\ Màu sắc</th>
            ${cols.map(c => `<th>Màu: ${esc(c)}</th>`).join('')}
            <th>Cộng theo ${esc(optTitle.toLowerCase())}</th>
          </tr>
        </thead>
        <tbody>
          ${opts.map(o => {
            let rowSum = 0;
            const cells = cols.map(c => {
              const st = getVariantStockValue(o, c);
              rowSum += st;
              return `<td>
                <input type="text" inputmode="numeric" pattern="[0-9]*"
                       class="pf-vstock-inp ${st === 0 ? 'is-zero' : ''}"
                       data-vstock="1" data-opt="${esc(o)}" data-col="${esc(c)}"
                       value="${st}" aria-label="Tồn kho ${esc(optTitle)} ${esc(o)} màu ${esc(c)}">
              </td>`;
            }).join('');
            return `<tr>
              <th scope="row">${esc(o)}</th>
              ${cells}
              <td class="font-bold text-slate-700" data-row-sum="${esc(o)}">${numFmt(rowSum)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  } else {
    // Bảng 1 chiều: chỉ có Biến thể hoặc chỉ có Màu sắc
    const items = opts.length ? opts.map(o => ({ opt: o, col: '', label: `${optTitle}: ${o}` })) : cols.map(c => ({ opt: '', col: c, label: `Màu: ${c}` }));
    box.innerHTML = `
      <table class="pf-stock-tbl">
        <thead>
          <tr>
            <th>Phân loại</th>
            <th>Số lượng tồn kho</th>
            <th>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          ${items.map(it => {
            const st = getVariantStockValue(it.opt, it.col);
            const k = vStockKey(it.opt, it.col);
            const stCls = st === 0 ? 'bg-red-100 text-red-700' : st <= 5 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700';
            const stTxt = st === 0 ? 'Hết hàng' : st <= 5 ? 'Sắp hết' : 'Còn hàng';
            return `<tr>
              <th scope="row">${esc(it.label)}</th>
              <td>
                <input type="text" inputmode="numeric" pattern="[0-9]*"
                       class="pf-vstock-inp ${st === 0 ? 'is-zero' : ''}"
                       data-vstock="1" data-opt="${esc(it.opt)}" data-col="${esc(it.col)}"
                       value="${st}" aria-label="Tồn kho ${esc(it.label)}">
              </td>
              <td><span class="badge ${stCls}" data-vstatus="${esc(k)}">${stTxt}</span></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  }

  box.dataset.comboSig = pfComboSig(opts, cols);
  syncVariantTotalsUI();
}

function onVariantStockInput(inp) {
  const raw = inp.value.replace(/\D+/g, '').slice(0, 7);
  if (raw === '') {
    inp.value = '';
    state.formVariantStocks[vStockKey(inp.dataset.opt, inp.dataset.col)] = 0;
    syncVariantTotalsUI();
    return;
  }
  const n = Math.min(1000000, parseInt(raw, 10) || 0);
  inp.value = String(n);
  state.formVariantStocks[vStockKey(inp.dataset.opt, inp.dataset.col)] = n;
  setPErr('vstock', '');
  syncVariantTotalsUI();
}

function applyBulkVariantStock() {
  const bulkInp = $('#pf-bulk-stock');
  if (!bulkInp) return;
  const raw = bulkInp.value.trim();
  if (!/^\d+$/.test(raw)) {
    toast('Vui lòng nhập số nguyên từ 0 trở lên vào ô "SL điền nhanh".', 'info');
    bulkInp.focus();
    return;
  }
  const n = Math.min(1000000, parseInt(raw, 10));
  const opts = parseList(($('#pf-options') || {}).value);
  const cols = parseList(($('#pf-colors') || {}).value);
  const effOpts = opts.length ? opts : [''];
  const effCols = cols.length ? cols : [''];
  effOpts.forEach(o => effCols.forEach(c => {
    state.formVariantStocks[vStockKey(o, c)] = n;
  }));
  renderFormVariantStocks();
  toast(`Đã điền nhanh tồn kho = ${numFmt(n)} cho tất cả phân loại. Bạn có thể chỉnh riêng từng ô.`, 'success');
}

function setPErr(name, msg) {
  const el = $(`[data-perr="${name}"]`);
  const input = { name: '#pf-name', category: state.formCatCustom ? '#pf-cat-new' : '#pf-cat', brand: '#pf-brand', price: '#pf-price', oldPrice: '#pf-old', stock: '#pf-stock' }[name];
  if (el) el.textContent = msg || '';
  if (input && $(input)) $(input).classList.toggle('is-invalid', !!msg);
}
async function saveProductForm() {
  if (!requirePerm('product.manage')) return;
  const val = id => ($(id)?.value || '').trim();
  const options = parseList(val('#pf-options')), colors = parseList(val('#pf-colors'));
  const hasVariants = options.length > 0 || colors.length > 0;
  const box = $('#pf-variant-stocks');
  const curSig = pfComboSig(options, colors);
  const useVariantMatrix = hasVariants && box && box.dataset.comboSig === curSig && $$('#pf-variant-stocks [data-vstock="1"]').length > 0;

  let variantStocks = null;
  let totalStock = 0;
  if (useVariantMatrix) {
    variantStocks = $$('#pf-variant-stocks [data-vstock="1"]').map(inp => ({
      option: inp.dataset.opt || '',
      color: inp.dataset.col || '',
      stock: inp.value.trim() === '' ? 0 : Number(inp.value.trim())
    }));
    totalStock = variantStocks.reduce((s, x) => s + (Number.isFinite(x.stock) ? x.stock : 0), 0);
  } else {
    totalStock = Number(val('#pf-stock'));
  }

  const rawCategory = state.formCatCustom ? val('#pf-cat-new') : val('#pf-cat');
  const rawSub = val('#pf-sub') === '__new__' ? '' : val('#pf-sub');

  const data = {
    name: val('#pf-name'), category: rawCategory === '__new__' ? '' : rawCategory, sub: rawSub,
    brand: val('#pf-brand'), price: Number(val('#pf-price')), oldPrice: val('#pf-old') === '' ? 0 : Number(val('#pf-old')),
    stock: totalStock, image: state.formImages.main, description: val('#pf-desc'), featured: $('#pf-featured').checked
  };
  const errs = {};
  if (data.name.length < 3) errs.name = 'Tên sản phẩm tối thiểu 3 ký tự.';
  if (!data.category) errs.category = 'Vui lòng chọn hoặc nhập tên danh mục.';
  if (!data.brand) errs.brand = 'Vui lòng nhập thương hiệu.';
  if (!(data.price > 0) || !Number.isFinite(data.price)) errs.price = 'Giá bán phải lớn hơn 0.';
  if (val('#pf-old') !== '' && !(data.oldPrice >= data.price)) errs.oldPrice = 'Giá gốc phải lớn hơn hoặc bằng giá bán.';
  if (useVariantMatrix) {
    if (variantStocks.some(x => !Number.isInteger(x.stock) || x.stock < 0 || x.stock > 1000000)) {
      errs.vstock = 'Tồn kho từng phân loại phải là số nguyên từ 0 đến 1.000.000.';
    }
  } else if (val('#pf-stock') === '' || !Number.isInteger(data.stock) || data.stock < 0) {
    errs.stock = 'Số lượng kho phải là số nguyên từ 0 trở lên.';
  }
  ['name', 'category', 'brand', 'price', 'oldPrice', 'stock', 'vstock'].forEach(k => setPErr(k, errs[k]));
  const firstKey = Object.keys(errs)[0];
  if (firstKey) {
    const map = { name: '#pf-name', category: state.formCatCustom ? '#pf-cat-new' : '#pf-cat', brand: '#pf-brand', price: '#pf-price', oldPrice: '#pf-old', stock: '#pf-stock', vstock: '#pf-variant-stocks input' };
    $(map[firstKey])?.focus();
    return;
  }
  const existing = state.editingId ? getProduct(state.editingId) : null;
  const variantLabel = options.length ? ((existing && existing.optLabel) || defaultVariants(data.category, data.sub).label) : '';

  /* Chỉ giữ ảnh của những màu còn tồn tại; chưa có ảnh chính thì lấy ảnh của màu đầu tiên có ảnh */
  const colorImages = {};
  colors.forEach(c => { if (state.formImages.colors[c]) colorImages[c] = state.formImages.colors[c]; });
  if (!data.image) data.image = colorImages[colors[0]] || Object.values(colorImages)[0] || '';

  const payload = { ...data, options, colors, optLabel: variantLabel, colorImages, ...(useVariantMatrix ? { variantStocks } : {}) };
  await apiMutation('/admin/products' + (existing ? '/' + encodeURIComponent(existing.id) : ''), existing ? 'PUT' : 'POST', payload);
  toast(`Đã ${existing ? 'cập nhật' : 'thêm'} sản phẩm "${data.name}" trong MySQL.`, 'success');
  closeModal('modal-prodform');
  refreshAfterDataChange();
}

/* Đồng bộ lại giao diện + giỏ hàng sau khi dữ liệu thay đổi */
function refreshAfterDataChange() {
  updateCartBadge();
  renderCurrent();
}

/* ---------------------------------------------------------------------
   Quản lý người dùng (quyền user.manage)
   --------------------------------------------------------------------- */
function adminUsersHTML() {
  const total = state.users.length, admins = state.users.filter(u => u.role === 'admin').length;
  const employees = state.users.filter(u => u.role === 'staff').length;
  const shippers = state.users.filter(u => u.role === 'shipper').length;
  const locked = state.users.filter(u => u.status === 'locked').length;
  return `
  <div class="bg-white rounded-2xl shadow-card">
    <div class="p-5 flex flex-wrap items-center gap-3 border-b border-slate-100">
      <div class="mr-auto"><h2 class="font-extrabold text-lg">Quản lý người dùng</h2>
        <p class="text-xs text-slate-500">${total} tài khoản · ${admins} quản trị viên · ${employees} nhân viên · ${shippers} shipper · ${locked} bị khóa</p></div>
      <div class="relative"><i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i>
        <input id="admUserQ" class="inp !pl-9 !py-2 w-60" placeholder="Tìm tên, email, số điện thoại..." value="${esc(state.admin.userQ)}"></div>
      <button type="button" class="btn-primary !py-2 !text-sm" data-act="adm-user-new"><i class="fa-solid fa-user-plus"></i> Thêm tài khoản</button>
    </div>
    <div class="overflow-auto max-h-[640px]">
      <table class="tbl tbl-users"><thead><tr><th>Người dùng</th><th>Vai trò</th><th>Hạng khách hàng</th><th>Trạng thái</th><th>Đơn</th><th>Thao tác</th></tr></thead>
      <tbody id="admUserBody"></tbody></table>
    </div>
  </div>`;
}

function renderAdminUserRows() {
  const q = norm(state.admin.userQ), me = state.user ? state.user.id : null;
  const list = state.users.filter(u => !q || norm(u.name + ' ' + u.email + ' ' + u.phone).includes(q));
  $('#admUserBody').innerHTML = list.length ? list.map(u => {
    const self = u.id === me, isAdmin = u.role === 'admin', isStaff = u.role === 'staff', isShipper = u.role === 'shipper', isLocked = u.status === 'locked';
    const orders = state.orders.filter(o => o.userId === u.id).length;
    const avatarCls = isAdmin ? 'bg-grad' : isStaff ? 'bg-indigo-500' : isShipper ? 'bg-emerald-600' : 'bg-slate-400';
    const selId = 'role-sel-' + u.id;
    return `<tr>
      <td><div class="flex items-center gap-2.5">
        <span class="w-9 h-9 shrink-0 grid place-items-center rounded-full text-sm font-extrabold text-white ${avatarCls}">${esc((u.name.replace(/\(.*?\)/g, '').trim().split(/\s+/).pop() || '?').charAt(0).toUpperCase())}</span>
        <div class="min-w-0 max-w-[230px]"><div class="font-semibold truncate" title="${esc(u.name)}">${esc(u.name)}${self ? ' <span class="text-xs text-orange-600">(Bạn)</span>' : ''}</div><div class="text-xs text-slate-500 truncate" title="${esc(u.email)}">${esc(u.email)}</div><div class="text-xs text-slate-400 truncate" title="Tham gia ${fmtDay(u.createdAt)}">${esc(u.phone || '-')}</div></div></div></td>
      <td>${self ? `<span class="badge bg-orange-100 text-orange-700"><i class="fa-solid fa-user-shield"></i>${esc(ROLES[u.role] || u.role)}</span>` : `
        <label for="${esc(selId)}" class="addr-sr-only">Chọn quyền cho ${esc(u.name)}</label>
        <select id="${esc(selId)}" name="role-${esc(u.id)}" class="role-select" data-change="adm-user-role" data-id="${esc(u.id)}">
          ${Object.entries(ROLES).map(([role, label]) => `<option value="${role}" ${role === u.role ? 'selected' : ''}>${esc(label)}</option>`).join('')}
        </select>`}</td>
      <td>${adminTierCellHTML(u)}</td>
      <td><span class="badge ${isLocked ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}">${isLocked ? 'Bị khóa' : 'Hoạt động'}</span></td>
      <td class="font-semibold">${orders}</td>
      <td class="whitespace-nowrap">
        <div class="inline-flex items-center justify-center gap-0.5">
          ${iconBtn('adm-user-edit', u.id, 'fa-pen', 'Sửa thông tin ' + u.name)}
          <button type="button" class="w-8 h-8 rounded-lg text-orange-600 hover:bg-orange-50" data-act="adm-user-pw" data-id="${esc(u.id)}" aria-label="Đổi mật khẩu cho ${esc(u.name)}" title="Đổi mật khẩu (không cần mật khẩu cũ)"><i class="fa-solid fa-key"></i></button>${self ? '' : `
          <button type="button" class="w-8 h-8 rounded-lg ${isLocked ? 'text-emerald-600 hover:bg-emerald-50' : 'text-amber-600 hover:bg-amber-50'}" data-act="adm-user-lock" data-id="${esc(u.id)}" aria-label="${isLocked ? 'Mở khóa' : 'Khóa'} tài khoản ${esc(u.name)}" title="${isLocked ? 'Mở khóa' : 'Khóa tài khoản'}"><i class="fa-solid ${isLocked ? 'fa-lock-open' : 'fa-lock'}"></i></button>
          <button type="button" class="w-8 h-8 rounded-lg text-red-600 hover:bg-red-50" data-act="adm-user-del" data-id="${esc(u.id)}" aria-label="Xóa tài khoản ${esc(u.name)}" title="Xóa tài khoản"><i class="fa-solid fa-trash"></i></button>`}
        </div></td>
    </tr>`;
  }).join('') : `<tr><td colspan="6" class="text-center text-slate-500 py-10">Không có người dùng nào phù hợp.</td></tr>`;
}

function adminTierCellHTML(u) {
  const t = u.tier;
  if (!t) return '<span class="text-slate-400">—</span>';
  const label = x => x.name + (x.percent ? ` -${x.percent}%` : '');
  const hint = state.tierEditable ? 'Chọn hạng cho khách hàng' : 'Chạy database/10_customer_tier.sql để chỉnh được hạng';
  return `<select class="role-select" data-change="adm-user-tier" data-id="${esc(u.id)}" aria-label="Hạng của ${esc(u.name)}" title="${hint}" ${state.tierEditable ? '' : 'disabled'}>
      <option value="" ${t.manual ? '' : 'selected'}>Tự động: ${esc(label(t.auto))}</option>
      ${state.tiers.map((x, i) => `<option value="${i}" ${t.manual && t.level === i ? 'selected' : ''}>${esc(label(x))}</option>`).join('')}
    </select>
    <div class="text-xs text-slate-400 mt-1">Đã chi ${vnd(t.spent)}</div>`;
}

/* ---- Hộp thoại Admin đổi mật khẩu tài khoản (không cần mật khẩu cũ) ---- */
let admPwTargetId = null;

function linkFieldErrorAria(input, shown) {
  const errId = input?.dataset?.error;
  if (!errId) return;
  const ids = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== errId);
  if (shown) ids.push(errId);
  if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
  else input.removeAttribute('aria-describedby');
}

function setAdminPwError(msg) {
  const inp = $('#apw-new'), errEl = $('#apw-err'), errTxt = $('#apw-err-text');
  if (!inp || !errEl || !errTxt) return;
  const hasErr = Boolean(msg);
  inp.classList.toggle('is-invalid', hasErr);
  inp.setAttribute('aria-invalid', hasErr ? 'true' : 'false');
  errTxt.textContent = msg || '';
  errEl.classList.toggle('hidden', !hasErr);
  linkFieldErrorAria(inp, hasErr);
}

function validateAdminPwInput(force = false) {
  const inp = $('#apw-new');
  if (!inp) return true;
  if (!force && !inp.dataset.interacted) return true;
  const val = inp.value;
  const msg = val.length >= MIN_PASSWORD ? '' : `Mật khẩu mới cần tối thiểu ${MIN_PASSWORD} ký tự.`;
  setAdminPwError(msg);
  return !msg;
}

function openAdminPasswordModal(userId) {
  if (!requirePerm('user.manage')) return;
  const u = getUser(userId);
  if (!u) return;
  admPwTargetId = u.id;
  const self = state.user && u.id === state.user.id;
  const isAdmin = u.role === 'admin', isStaff = u.role === 'staff';
  const roleBadgeCls = isAdmin ? 'bg-orange-100 text-orange-700' : isStaff ? 'bg-indigo-100 text-indigo-700' : 'bg-sky-100 text-sky-700';

  openModal('modal-admin-pw', `
  <form id="adminPwForm" novalidate aria-labelledby="admPwTitle" class="p-6 sm:p-7">
    <div class="pr-10">
      <h2 id="admPwTitle" class="text-xl font-black text-slate-900"><i class="fa-solid fa-key text-orange-500 mr-2"></i>Đổi mật khẩu tài khoản</h2>
      <p class="text-xs text-slate-500 mt-1">Quyền Quản trị viên: đặt mật khẩu mới trực tiếp, không cần nhập mật khẩu cũ.</p>
    </div>

    <div class="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 flex items-center gap-3">
      <span class="w-11 h-11 shrink-0 grid place-items-center rounded-full font-extrabold text-white ${isAdmin ? 'bg-grad' : isStaff ? 'bg-indigo-500' : 'bg-slate-400'}">
        ${esc((u.name.replace(/\(.*?\)/g, '').trim().split(/\s+/).pop() || '?').charAt(0).toUpperCase())}
      </span>
      <div class="min-w-0 flex-1">
        <div class="font-bold text-slate-900 truncate">${esc(u.name)}${self ? ' <span class="text-xs text-orange-600">(Bạn)</span>' : ''}</div>
        <div class="text-xs text-slate-500 truncate">${esc(u.email)}</div>
      </div>
      <span class="badge ${roleBadgeCls} shrink-0">${esc(ROLES[u.role] || u.role)}</span>
    </div>

    <div class="mt-4">
      <div class="flex items-center justify-between gap-2 mb-1">
        <label class="lbl !mb-0" for="apw-new">Mật khẩu mới *</label>
        <div class="flex items-center gap-2">
          <button type="button" class="text-xs font-bold text-orange-600 hover:underline" data-act="adm-pw-gen">
            <i class="fa-solid fa-wand-magic-sparkles mr-1"></i>Tạo ngẫu nhiên
          </button>
          <button type="button" class="text-xs font-semibold text-slate-500 hover:text-orange-600" data-act="adm-pw-copy">
            <i class="fa-regular fa-copy mr-1"></i>Sao chép
          </button>
        </div>
      </div>
      <p id="apw-hint" class="text-xs text-slate-500 mb-2">Tối thiểu ${MIN_PASSWORD} ký tự.${self ? ' Các phiên đăng nhập trên thiết bị khác sẽ đăng xuất.' : ' Tài khoản này sẽ tự động đăng xuất khỏi các phiên cũ.'}</p>
      <div class="relative">
        <input id="apw-new" name="newPassword" type="password" class="inp !pr-11 apw-input"
               autocomplete="new-password" minlength="${MIN_PASSWORD}" maxlength="256" required enterkeyhint="done"
               aria-invalid="false" aria-describedby="apw-hint" data-error="apw-err"
               placeholder="Nhập mật khẩu mới...">
        <button type="button" id="apw-eye" class="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-slate-400 hover:text-orange-600"
                data-act="toggle-pass" data-target="apw-new" aria-pressed="false" aria-label="Hiện hoặc ẩn mật khẩu">
          <i class="fa-regular fa-eye"></i>
        </button>
      </div>
      <p id="apw-err" class="field-err hidden"><span role="img" aria-label="Lỗi"><i class="fa-solid fa-circle-exclamation mr-1" aria-hidden="true"></i></span><span id="apw-err-text"></span></p>
    </div>

    <div class="mt-6 pt-4 border-t border-slate-100 flex justify-end gap-3">
      <button type="button" class="btn-outline" data-act="close-modal">Hủy</button>
      <button type="submit" class="btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu mật khẩu mới</button>
    </div>
  </form>`);
}

function generateAdminRandomPw() {
  const inp = $('#apw-new'), eye = $('#apw-eye');
  if (!inp) return;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#';
  const arr = new Uint32Array(10);
  crypto.getRandomValues(arr);
  inp.value = 'Apex@' + Array.from(arr, n => chars[n % chars.length]).join('').slice(0, 7);
  inp.type = 'text';
  if (eye) {
    eye.setAttribute('aria-pressed', 'true');
    eye.innerHTML = '<i class="fa-regular fa-eye-slash"></i>';
  }
  inp.dataset.interacted = '1';
  validateAdminPwInput(true);
  inp.focus();
  inp.select();
}

async function submitAdminPasswordForm() {
  if (!requirePerm('user.manage') || !admPwTargetId) return;
  const inp = $('#apw-new');
  if (!inp) return;
  inp.dataset.interacted = '1';
  if (!validateAdminPwInput(true)) {
    inp.focus();
    return;
  }
  const u = getUser(admPwTargetId);
  const res = await adminSetUserPassword(admPwTargetId, inp.value);
  if (!res.ok) {
    setAdminPwError(res.msg || 'Không thể đổi mật khẩu.');
    inp.focus();
    return;
  }
  closeModal('modal-admin-pw');
  toast(`Đã cập nhật mật khẩu mới cho "${u ? u.name : admPwTargetId}".`, 'success');
}

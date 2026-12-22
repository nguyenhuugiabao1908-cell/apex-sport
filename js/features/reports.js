'use strict';
/* reports.js
   Trang Thống kê của Admin: doanh thu, sản phẩm bán chạy, danh mục, xuất Excel. */

const REPORT_PRESETS = { week: '7 ngày', month: '30 ngày', year: 'Năm nay', all: 'Tất cả', custom: 'Tùy chọn' };
let reportRequest = 0;

const reportFilter = () => (state.admin.report ||= { preset: 'all', from: '', to: '' });

function reportPresetRange(preset) {
  const now = new Date();
  if (preset === 'week' || preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (preset === 'week' ? 6 : 29));
    return { from: dayKey(start), to: dayKey(now) };
  }
  if (preset === 'year') return { from: now.getFullYear() + '-01-01', to: dayKey(now) };
  return { from: '', to: '' };
}

const reportQuery = () => {
  const f = reportFilter(), params = new URLSearchParams();
  if (f.from) params.set('from', f.from);
  if (f.to) params.set('to', f.to);
  const query = params.toString();
  return query ? '?' + query : '';
};

function adminReportsHTML() {
  const f = reportFilter();
  return `
  <div class="bg-white rounded-2xl shadow-card p-5">
    <div class="flex flex-wrap items-center gap-3">
      <div class="mr-auto"><h2 class="font-extrabold text-lg">Thống kê &amp; Báo cáo</h2>
        <p class="text-xs text-slate-500">Tính theo đơn <b>Đã giao</b>, lọc theo ngày giao hàng</p></div>
      <button type="button" class="btn-primary !py-2 !text-sm" data-act="adm-report-export"><i class="fa-solid fa-file-excel"></i> Xuất Excel</button>
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-3">
      <div class="inline-flex gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Khoảng thời gian thống kê">
        ${Object.entries(REPORT_PRESETS).filter(([id]) => id !== 'custom').map(([id, label]) => `<button type="button" class="px-3 py-1.5 rounded-md text-xs font-bold ${f.preset === id ? 'bg-grad text-white shadow' : 'text-slate-600 hover:bg-white'}" data-act="adm-report-range" data-range="${id}" aria-pressed="${f.preset === id}">${label}</button>`).join('')}
      </div>
      <div class="flex flex-wrap items-center gap-2 text-sm">
        <label for="rp-from" class="text-slate-500">Từ</label><input type="date" id="rp-from" class="inp !w-auto !py-1.5 !text-sm" value="${esc(f.from)}">
        <label for="rp-to" class="text-slate-500">đến</label><input type="date" id="rp-to" class="inp !w-auto !py-1.5 !text-sm" value="${esc(f.to)}">
        <button type="button" class="btn-outline !py-1.5 !text-sm" data-act="adm-report-apply">Xem</button>
      </div>
    </div>
  </div>
  <div id="admReport" class="mt-5" aria-live="polite"><p class="text-slate-500 p-5">Đang tải thống kê…</p></div>`;
}

/* Thanh ngang một màu: độ dài là giá trị, số liệu ghi trực tiếp bên cạnh. */
function reportBars(list, empty) {
  if (!list.length) return `<p class="text-sm text-slate-500 py-6 text-center">${empty}</p>`;
  const max = Math.max(1, ...list.map(x => x.amount)), total = list.reduce((s, x) => s + x.amount, 0) || 1;
  return `<ul class="mt-3 space-y-3">${list.map(x => `
    <li title="${esc(x.name)}: ${vnd(x.amount)}, ${numFmt(x.quantity)} sản phẩm">
      <div class="flex items-baseline justify-between gap-3 text-sm"><span class="font-semibold text-slate-700 truncate">${esc(x.name)}</span>
        <span class="shrink-0 tabular-nums"><b>${vnd(x.amount)}</b> <span class="text-xs text-slate-500">· ${Math.round(x.amount / total * 100)}%</span></span></div>
      <div class="mt-1 h-2.5 rounded-r bg-slate-100"><div class="h-full rounded-r bg-orange-600" style="width:${Math.max(1, x.amount / max * 100)}%"></div></div>
    </li>`).join('')}</ul>`;
}

/* Gộp phần đuôi thành "Khác" để danh sách không quá dài. */
function foldOthers(list, limit) {
  if (list.length <= limit) return list;
  const rest = list.slice(limit - 1);
  return [...list.slice(0, limit - 1), { name: `Khác (${rest.length})`, amount: rest.reduce((s, x) => s + x.amount, 0), quantity: rest.reduce((s, x) => s + x.quantity, 0) }];
}

function reportBodyHTML(data) {
  const s = data.summary;
  const tiles = [
    ['Doanh thu thực thu', vnd(s.revenue)], ['Đơn đã giao', numFmt(s.orders)],
    ['Sản phẩm đã bán', numFmt(s.items)], ['Giá trị đơn trung bình', vnd(s.average)]
  ];
  const top = data.products.slice(0, 10), maxQty = Math.max(1, ...top.map(p => p.quantity));
  const card = (title, body, note = '') => `<div class="bg-white rounded-2xl shadow-card p-5 min-w-0"><h3 class="font-extrabold">${title}</h3>${note ? `<p class="text-xs text-slate-500">${note}</p>` : ''}${body}</div>`;
  const empty = 'Chưa có đơn đã giao trong khoảng này.';
  return `
  <div class="grid grid-cols-2 xl:grid-cols-4 gap-4">
    ${tiles.map(([label, value]) => `<div class="bg-white rounded-2xl shadow-card p-4"><div class="text-xs font-semibold text-slate-500">${label}</div><div class="mt-1 text-2xl font-black text-slate-900 break-words">${value}</div></div>`).join('')}
  </div>
  <p class="mt-3 text-sm text-slate-600 bg-white rounded-xl shadow-card px-4 py-3">
    Tiền hàng <b>${vnd(s.goods)}</b> − Giảm giá <b>${vnd(s.discount)}</b> + Phí giao hàng <b>${vnd(s.shipping)}</b> = Doanh thu <b class="text-orange-600">${vnd(s.revenue)}</b></p>

  <div class="mt-5 grid lg:grid-cols-2 gap-5 items-start">
    ${card('Doanh thu theo danh mục', reportBars(data.categories, empty), 'Tiền hàng, chưa trừ giảm giá')}
    ${card('Doanh thu theo thương hiệu', reportBars(foldOthers(data.brands, 6), empty), 'Tiền hàng, chưa trừ giảm giá')}
  </div>

  <div class="mt-5 bg-white rounded-2xl shadow-card overflow-hidden">
    <div class="px-5 py-4 border-b border-slate-100"><h3 class="font-extrabold">Sản phẩm bán chạy</h3><p class="text-xs text-slate-500">10 sản phẩm bán được nhiều nhất · file Excel có đủ danh sách</p></div>
    <div class="overflow-x-auto"><table class="tbl tbl-users"><thead><tr><th>Sản phẩm</th><th>Số lượng bán</th><th>Tiền hàng</th></tr></thead><tbody>
      ${top.map((p, i) => `<tr>
        <td><div class="flex items-center gap-2.5"><b class="w-6 shrink-0 text-slate-400">${i + 1}</b><span class="font-semibold">${esc(p.name)}</span></div></td>
        <td><div class="flex items-center gap-2 justify-center"><div class="w-28 h-2.5 rounded-r bg-slate-100"><div class="h-full rounded-r bg-orange-600" style="width:${p.quantity / maxQty * 100}%"></div></div><b class="w-8 text-left tabular-nums">${numFmt(p.quantity)}</b></div></td>
        <td class="font-semibold whitespace-nowrap">${vnd(p.amount)}</td></tr>`).join('') || `<tr><td colspan="3" class="text-center text-slate-500 py-8">${empty}</td></tr>`}
    </tbody></table></div>
  </div>

  <div class="mt-5 grid lg:grid-cols-[1.5fr_1fr] gap-5 items-start">
    ${card('Khách hàng chi tiêu nhiều nhất', `<ul class="mt-3 divide-y divide-slate-100">${data.customers.slice(0, 5).map((c, i) => `<li class="py-2.5 flex items-center gap-3 text-sm"><b class="w-5 text-slate-400">${i + 1}</b><span class="flex-1 min-w-0"><span class="block font-semibold truncate">${esc(c.name)}</span><span class="block text-xs text-slate-500 truncate">${esc(c.email)}</span></span><span class="text-xs text-slate-500">${numFmt(c.orders)} đơn</span><b class="tabular-nums">${vnd(c.amount)}</b></li>`).join('') || `<li class="py-6 text-center text-sm text-slate-500">${empty}</li>`}</ul>`)}
    ${card('Tình trạng đơn hàng', `<ul class="mt-3 space-y-2">${data.statuses.map(x => `<li class="flex items-center justify-between gap-3 text-sm"><span class="badge ${statusClass(x.name)}">${esc(x.name)}</span><b class="tabular-nums">${numFmt(x.orders)} đơn</b></li>`).join('') || '<li class="py-4 text-center text-sm text-slate-500">Chưa có đơn nào.</li>'}</ul>`, 'Mọi đơn được đặt trong khoảng đã chọn')}
  </div>`;
}

async function loadAdminReport() {
  const ticket = ++reportRequest, box = $('#admReport');
  if (!box || !can('audit.view')) return;
  try {
    const data = await apiRequest('/admin/reports' + reportQuery());
    if (ticket !== reportRequest || !box.isConnected) return;
    box.innerHTML = reportBodyHTML(data);
  } catch (error) {
    if (ticket === reportRequest && box.isConnected) box.innerHTML = `<p class="bg-white rounded-2xl shadow-card p-5 text-red-600">${esc(error.message)}</p>`;
  }
}

function setReportRange(preset) {
  Object.assign(reportFilter(), reportPresetRange(preset), { preset });
  renderAdmin();
}

function applyReportDates() {
  const from = $('#rp-from').value, to = $('#rp-to').value;
  if (from && to && from > to) { toast('Ngày bắt đầu phải trước ngày kết thúc.', 'error'); return; }
  Object.assign(reportFilter(), { from, to, preset: from || to ? 'custom' : 'all' });
  renderAdmin();
}

async function exportReport() {
  const response = await fetch('/api/admin/reports/export' + reportQuery(), { credentials: 'same-origin' });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.msg || 'Không xuất được file Excel.');
  }
  const url = URL.createObjectURL(await response.blob()), link = document.createElement('a');
  link.href = url;
  link.download = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '')?.[1] || 'bao-cao.xlsx';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Đã tải file Excel.', 'success');
}

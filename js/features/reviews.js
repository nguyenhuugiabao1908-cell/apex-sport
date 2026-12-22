'use strict';
/* reviews.js
   Đánh giá sản phẩm trong hộp chi tiết và trang quản lý đánh giá của Admin. */

const reviewCache = {};              // pid -> phản hồi từ máy chủ
let reviewDraft = null;              // nội dung đang gõ, giữ lại khi hộp thoại vẽ lại

function reviewSectionHTML(pid) {
  const data = reviewCache[pid];
  if (!data) return '<p class="text-sm text-slate-400">Đang tải đánh giá…</p>';
  if (!data.ready) return '<p class="text-sm text-slate-500">Chức năng đánh giá chưa được bật.</p>';
  const mine = data.mine;
  const draft = reviewDraft?.pid === pid ? reviewDraft : { rating: mine?.rating || 5, comment: mine?.comment || '' };
  const form = data.canReview ? `
    <form id="reviewForm" data-pid="${esc(pid)}" class="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
      <div class="flex flex-wrap items-center gap-3">
        <label class="font-bold text-sm" for="rv-rating">${mine ? 'Sửa đánh giá của bạn' : 'Viết đánh giá'}</label>
        <select id="rv-rating" class="inp !w-auto !py-1.5 !text-sm">${[5, 4, 3, 2, 1].map(n => `<option value="${n}" ${n === Number(draft.rating) ? 'selected' : ''}>${'★'.repeat(n)} (${n} sao)</option>`).join('')}</select>
      </div>
      <textarea id="rv-comment" class="inp" rows="2" maxlength="1000" placeholder="Cảm nhận của bạn về sản phẩm (không bắt buộc)" aria-label="Nội dung đánh giá">${esc(draft.comment)}</textarea>
      <button type="submit" class="btn-primary !py-2 !text-sm">${mine ? 'Lưu thay đổi' : 'Gửi đánh giá'}</button>
    </form>`
    : '<p class="text-xs text-slate-500">Chỉ khách đã nhận hàng sản phẩm này mới viết được đánh giá.</p>';
  const items = data.reviews.map(r => `
    <li class="py-3">
      <div class="flex items-center gap-2 flex-wrap text-sm">
        <b>${esc(r.user)}</b>${stars(r.rating)}<span class="text-xs text-slate-400">${fmtDay(r.createdAt)}</span>
        ${r.hidden ? '<span class="badge bg-slate-200 text-slate-600">Đã bị ẩn</span>' : ''}
        ${r.mine ? `<button type="button" class="ml-auto text-xs font-semibold text-red-600" data-act="rv-delete" data-id="${esc(r.id)}" data-pid="${esc(pid)}"><i class="fa-solid fa-trash mr-1"></i>Xóa</button>` : ''}
      </div>
      ${r.comment ? `<p class="text-sm text-slate-600 mt-1 break-words">${esc(r.comment)}</p>` : ''}
    </li>`).join('');
  return `${form}${items ? `<ul class="divide-y divide-slate-100 mt-2">${items}</ul>` : '<p class="text-sm text-slate-500 mt-3">Chưa có đánh giá nào.</p>'}`;
}

function paintReviews(pid) {
  const box = $('#pm-reviews');
  if (box && box.dataset.pid === pid) box.innerHTML = reviewSectionHTML(pid);
}

async function loadReviews(pid) {
  reviewDraft = null;
  delete reviewCache[pid];
  paintReviews(pid);
  try {
    reviewCache[pid] = await apiRequest('/products/' + encodeURIComponent(pid) + '/reviews');
  } catch (error) {
    const box = $('#pm-reviews');
    if (box && box.dataset.pid === pid) box.innerHTML = `<p class="text-sm text-red-600">${esc(error.message)}</p>`;
    return;
  }
  paintReviews(pid);
}

async function submitReview() {
  const pid = $('#reviewForm').dataset.pid;
  await apiMutation('/products/' + encodeURIComponent(pid) + '/reviews', 'PUT', { rating: Number($('#rv-rating').value), comment: $('#rv-comment').value.trim() });
  reviewDraft = null;
  toast('Đã lưu đánh giá của bạn.', 'success');
  renderCurrent();
  rerenderProductModal();
  await loadReviews(pid);
}

async function deleteReview(id, pid) {
  const ok = await confirmDialog({ title: 'Xóa đánh giá?', message: 'Đánh giá này sẽ bị xóa khỏi sản phẩm.', okText: 'Xóa', danger: true, icon: 'fa-trash' });
  if (!ok) return;
  await apiMutation('/reviews/' + encodeURIComponent(id), 'DELETE');
  toast('Đã xóa đánh giá.', 'success');
  renderCurrent();
  if (pid) { rerenderProductModal(); await loadReviews(pid); }
}

async function toggleReview(id) {
  const r = (state.adminReviews || []).find(x => x.id === String(id));
  if (!r) return;
  const next = r.status === 'visible' ? 'hidden' : 'visible';
  await apiMutation('/admin/reviews/' + encodeURIComponent(r.id), 'PUT', { status: next });
  toast(next === 'hidden' ? 'Đã ẩn đánh giá.' : 'Đã hiện lại đánh giá.', 'success');
  renderAdmin();
}

function adminReviewsHTML() {
  const list = state.adminReviews || [];
  return `
  <div class="bg-white rounded-2xl shadow-card">
    <div class="p-5 border-b border-slate-100"><h2 class="font-extrabold text-lg">Đánh giá sản phẩm</h2>
      <p class="text-xs text-slate-500">${state.reviewsReady ? `${list.length} đánh giá gần nhất · ẩn để không hiện trên cửa hàng và không tính điểm` : 'Chưa bật. Hãy chạy UPGRADE_DATABASE.cmd để tạo bảng product_reviews.'}</p></div>
    <div class="overflow-auto max-h-[640px]"><table class="tbl tbl-users">
      <thead><tr><th>Sản phẩm / Nội dung</th><th>Khách hàng</th><th>Số sao</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>${list.map(r => `<tr>
        <td><div class="font-semibold">${esc(r.product)}</div><div class="text-xs text-slate-500 max-w-[320px] break-words">${esc(r.comment || '(không có nội dung)')}</div></td>
        <td>${esc(r.user)}<div class="text-xs text-slate-400">${fmtDay(r.createdAt)}</div></td>
        <td class="whitespace-nowrap font-bold text-amber-500">${r.rating} ★</td>
        <td><span class="badge ${r.status === 'visible' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">${r.status === 'visible' ? 'Đang hiện' : 'Đang ẩn'}</span></td>
        <td class="whitespace-nowrap">${iconBtn('adm-review-toggle', r.id, r.status === 'visible' ? 'fa-eye-slash' : 'fa-eye', r.status === 'visible' ? 'Ẩn đánh giá' : 'Hiện đánh giá')}${iconBtn('adm-review-del', r.id, 'fa-trash', 'Xóa đánh giá', 'text-red-600 hover:bg-red-50')}</td>
      </tr>`).join('') || '<tr><td colspan="5" class="text-center text-slate-500 py-8">Chưa có đánh giá nào.</td></tr>'}</tbody>
    </table></div>
  </div>`;
}

document.addEventListener('input', e => {
  const form = e.target.closest?.('#reviewForm');
  if (form) reviewDraft = { pid: form.dataset.pid, rating: Number($('#rv-rating').value), comment: $('#rv-comment').value };
});

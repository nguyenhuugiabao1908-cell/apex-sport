'use strict';
/* images.js
   Ảnh sản phẩm: chọn ảnh theo màu, tải ảnh từ máy (tự thu nhỏ), giao diện tải ảnh ở form Admin.

   Dữ liệu sản phẩm:
     image        ảnh chính (mặc định) - đường dẫn hoặc data URL
     colorImages  { "Đỏ": "...", "Trắng": "..." } ảnh riêng cho từng màu (màu nào chưa có thì dùng ảnh chính) */

/* ---------------------------------------------------------------------
   1. Chọn ảnh theo màu
   --------------------------------------------------------------------- */
function productImage(p, color) {
  if (!p) return '';
  return (color && p.colorImages && p.colorImages[color]) || p.image || '';
}
/* Dùng khi chèn vào chuỗi HTML (đã escape); trả về placeholder nếu chưa có ảnh */
const imgSrcFor = (p, color) => { const s = productImage(p, color); return s ? esc(s) : PLACEHOLDER; };

/* ---------------------------------------------------------------------
   2. Đọc ảnh từ máy -> thu nhỏ -> data URL (JPEG) gửi tới backend khi lưu sản phẩm
   --------------------------------------------------------------------- */
const IMG_MAX_SIDE = 800;       // cạnh dài tối đa (px)
const IMG_QUALITY = 0.82;
const IMG_MAX_FILE = 10 * 1024 * 1024;

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error('Tệp được chọn không phải hình ảnh.')); return; }
    if (file.size > IMG_MAX_FILE) { reject(new Error('Ảnh quá lớn (tối đa 10MB).')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, IMG_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';            // ảnh PNG nền trong suốt -> nền trắng
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      try { resolve(canvas.toDataURL('image/jpeg', IMG_QUALITY)); } catch (e) { reject(new Error('Không xử lý được ảnh này.')); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Không đọc được ảnh này.')); };
    img.src = url;
  });
}

/* ---------------------------------------------------------------------
   3. Khu vực tải ảnh trong form thêm/sửa sản phẩm (Admin)
   Mã ô ảnh (slot): "main" = ảnh chính, "c:<tên màu>" = ảnh của màu đó
   --------------------------------------------------------------------- */
const parseList = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i);

function imageSlotHTML(slot, title, src, hint) {
  const has = !!src, s = esc(slot);
  return `
  <div class="img-slot" data-slot="${s}">
    <div class="img-drop ${has ? 'has' : ''}" data-act="img-pick" data-slot="${s}" role="button" tabindex="0" aria-label="Chọn ảnh: ${esc(title)}">
      ${has ? `<img src="${esc(src)}" alt="${esc(title)}" onerror="imgFallback(this)">`
            : `<div class="text-center text-slate-400 px-1"><i class="fa-solid fa-cloud-arrow-up text-xl"></i><div class="text-[10px] mt-1 font-semibold leading-tight">Bấm hoặc kéo ảnh vào</div></div>`}
    </div>
    <div class="min-w-0 flex-1">
      <div class="text-sm font-bold truncate">${esc(title)}</div>
      <div class="text-xs text-slate-500">${hint}</div>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <button type="button" class="btn-outline !py-1 !px-2.5 !text-xs" data-act="img-pick" data-slot="${s}"><i class="fa-solid fa-image"></i> ${has ? 'Đổi ảnh' : 'Chọn ảnh'}</button>
        ${has ? `<button type="button" class="btn-outline !py-1 !px-2.5 !text-xs !text-red-600 !border-red-200" data-act="img-clear" data-slot="${s}"><i class="fa-regular fa-trash-can"></i> Xóa</button>` : ''}
      </div>
    </div>
    <input type="file" accept="image/*" class="hidden" tabindex="-1" aria-hidden="true" data-imgfile="${s}">
  </div>`;
}

/* Vẽ lại các ô ảnh: 1 ô ảnh chính + 1 ô cho mỗi màu đang nhập ở ô "Màu sắc" */
function renderFormImages() {
  const box = $('#pf-images');
  if (!box) return;
  const F = state.formImages;
  const colors = parseList(($('#pf-colors') || {}).value);
  let html = imageSlotHTML('main', 'Ảnh chính (mặc định)', F.main, 'Hiển thị ở danh sách sản phẩm và khi chưa chọn màu.');
  if (colors.length) {
    html += colors.map(c => imageSlotHTML('c:' + c, 'Màu: ' + c, F.colors[c], 'Chưa có ảnh riêng thì dùng ảnh chính.')).join('');
  }
  box.innerHTML = html;
}

function slotInput(slot) {
  return $$('#pf-images input[type="file"]').find(i => i.dataset.imgfile === slot);
}

async function setSlotImage(slot, file) {
  try {
    const url = await fileToDataURL(file);
    if (slot === 'main') state.formImages.main = url;
    else state.formImages.colors[slot.slice(2)] = url;
    renderFormImages();
  } catch (e) {
    toast(e.message || 'Không thể đọc ảnh này.', 'error');
  }
}
function clearSlotImage(slot) {
  if (slot === 'main') state.formImages.main = '';
  else delete state.formImages.colors[slot.slice(2)];
  renderFormImages();
}
function onImageFileChosen(input) {
  const f = input.files && input.files[0];
  const slot = input.dataset.imgfile;
  input.value = '';
  if (f) setSlotImage(slot, f);
}

/* Kéo thả ảnh từ máy vào ô ảnh */
function bindImageDrop() {
  const zone = e => e.target.closest && e.target.closest('#pf-images .img-drop');
  document.addEventListener('dragover', e => { const z = zone(e); if (z) { e.preventDefault(); z.classList.add('drag'); } });
  document.addEventListener('dragleave', e => { const z = zone(e); if (z) z.classList.remove('drag'); });
  document.addEventListener('drop', e => {
    const z = zone(e);
    if (!z) return;
    e.preventDefault();
    z.classList.remove('drag');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) setSlotImage(z.dataset.slot, f);
  });
}

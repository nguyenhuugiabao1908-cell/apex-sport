'use strict';
/* crud-admin.js
   Admin: danh mục, thương hiệu và tài khoản (thêm / sửa / xóa). */

const catalogData = () => state.catalog || { categories: [], brands: [], icons: [] };
const iconBtn = (act, id, icon, label, color = 'text-orange-600 hover:bg-orange-50') =>
  `<button type="button" class="w-8 h-8 rounded-lg ${color}" data-act="${act}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}"><i class="fa-solid ${icon}"></i></button>`;

function adminCatalogHTML() {
  const { categories, brands } = catalogData();
  const addBtn = (act, label) => `<button type="button" class="btn-primary !py-2 !text-sm" data-act="${act}"><i class="fa-solid fa-plus"></i> ${label}</button>`;
  return `
  <div class="bg-white rounded-2xl shadow-card">
    <div class="p-5 flex flex-wrap items-center gap-3 border-b border-slate-100">
      <div class="mr-auto"><h2 class="font-extrabold text-lg">Danh mục sản phẩm</h2><p class="text-xs text-slate-500">${categories.length} danh mục (gồm danh mục con)</p></div>
      ${addBtn('adm-cat-new', 'Thêm danh mục')}
    </div>
    <div class="overflow-auto max-h-[460px]"><table class="tbl tbl-users">
      <thead><tr><th>Tên danh mục</th><th>Sản phẩm đang bán</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>${categories.map(c => `<tr>
        <td><div class="flex items-center gap-2.5 ${c.parentId ? 'pl-8' : ''}">
          <i class="fa-solid ${c.parentId ? 'fa-turn-up fa-rotate-90 text-slate-300' : esc(c.icon || 'fa-medal') + ' text-orange-500'} w-5 text-center"></i>
          <span class="${c.parentId ? '' : 'font-bold'}">${esc(c.name)}</span></div></td>
        <td>${c.activeProducts}</td>
        <td><span class="badge ${c.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">${c.isActive ? 'Đang hiện' : 'Đang ẩn'}</span></td>
        <td class="whitespace-nowrap">${iconBtn('adm-cat-edit', c.id, 'fa-pen', 'Sửa ' + c.name)}${iconBtn('adm-cat-del', c.id, 'fa-trash', 'Xóa ' + c.name, 'text-red-600 hover:bg-red-50')}</td>
      </tr>`).join('') || '<tr><td colspan="4" class="text-center text-slate-500 py-8">Chưa có danh mục.</td></tr>'}</tbody>
    </table></div>
  </div>
  <div class="mt-5 bg-white rounded-2xl shadow-card">
    <div class="p-5 flex flex-wrap items-center gap-3 border-b border-slate-100">
      <div class="mr-auto"><h2 class="font-extrabold text-lg">Thương hiệu</h2><p class="text-xs text-slate-500">${brands.length} thương hiệu</p></div>
      ${addBtn('adm-brand-new', 'Thêm thương hiệu')}
    </div>
    <div class="overflow-auto max-h-[460px]"><table class="tbl tbl-users">
      <thead><tr><th>Tên thương hiệu</th><th>Sản phẩm đang bán</th><th>Thao tác</th></tr></thead>
      <tbody>${brands.map(b => `<tr>
        <td class="font-semibold">${esc(b.name)}</td><td>${b.activeProducts}</td>
        <td class="whitespace-nowrap">${iconBtn('adm-brand-edit', b.id, 'fa-pen', 'Sửa ' + b.name)}${iconBtn('adm-brand-del', b.id, 'fa-trash', 'Xóa ' + b.name, 'text-red-600 hover:bg-red-50')}</td>
      </tr>`).join('') || '<tr><td colspan="3" class="text-center text-slate-500 py-8">Chưa có thương hiệu.</td></tr>'}</tbody>
    </table></div>
  </div>`;
}

/* ---- Hộp thoại dùng chung ---- */
function openCrudModal(formId, title, fields, okText = 'Lưu') {
  openModal('modal-crud', `
  <form id="${formId}" novalidate class="p-6 sm:p-7">
    <h1 id="crud-modal-title" class="text-xl font-black text-slate-900 pr-8">${esc(title)}</h1>
    <div class="mt-4 space-y-3">${fields}</div>
    <p class="field-err mt-2" id="crudErr" role="alert"></p>
    <div class="mt-4 grid grid-cols-2 gap-3">
      <button type="button" class="btn-outline" data-act="close-modal">Hủy bỏ</button>
      <button type="submit" class="btn-primary">${esc(okText)}</button>
    </div>
  </form>`);
}
const crudField = (id, label, value = '', attrs = '') =>
  `<div><label class="lbl" for="${id}">${label}</label><input id="${id}" class="inp" value="${esc(value)}" ${attrs}></div>`;

async function submitCrud(path, method, body, message) {
  try {
    await apiMutation(path, method, body);
  } catch (error) {
    const box = $('#crudErr');
    if (box) { box.textContent = error.message; return; }
    throw error;
  }
  closeModal('modal-crud');
  toast(message, 'success');
  renderUserArea();
  renderAdmin();
}

// Người dùng sửa lại thì ẩn dòng báo lỗi cũ.
document.addEventListener('input', e => {
  if (e.target.closest?.('#modal-crud') && $('#crudErr')) $('#crudErr').textContent = '';
});

/* ---- Danh mục ---- */
const ICON_NAMES = { 'fa-medal': 'Huy chương', 'fa-shoe-prints': 'Giày', 'fa-shirt': 'Quần áo', 'fa-dumbbell': 'Tạ', 'fa-bag-shopping': 'Túi', 'fa-futbol': 'Bóng', 'fa-person-swimming': 'Bơi lội', 'fa-table-tennis-paddle-ball': 'Vợt', 'fa-bicycle': 'Xe đạp', 'fa-person-running': 'Chạy bộ', 'fa-spa': 'Yoga', 'fa-hand-fist': 'Võ thuật', 'fa-bolt': 'Dinh dưỡng', 'fa-shield-heart': 'Bảo hộ', 'fa-golf-ball-tee': 'Golf', 'fa-mountain-sun': 'Dã ngoại' };

function openCategoryModal(id) {
  const { categories, icons } = catalogData();
  const c = categories.find(x => String(x.id) === String(id));
  state.crudId = c ? c.id : null;
  const parents = categories.filter(x => !x.parentId);
  openCrudModal('categoryForm', c ? 'Sửa danh mục' : 'Thêm danh mục', `
    ${crudField('cat-name', 'Tên danh mục *', c?.name || '', 'maxlength="120" autofocus')}
    <div><label class="lbl" for="cat-parent">Thuộc danh mục cha</label>
      <select id="cat-parent" class="inp" ${c ? 'disabled' : ''}>
        <option value="">— Là danh mục chính —</option>
        ${parents.map(p => `<option value="${p.id}" ${c?.parentId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
      </select></div>
    <div><label class="lbl" for="cat-icon">Biểu tượng (danh mục chính)</label>
      <select id="cat-icon" class="inp">${icons.map(i => `<option value="${i}" ${(c?.icon || 'fa-medal') === i ? 'selected' : ''}>${esc(ICON_NAMES[i] || i)}</option>`).join('')}</select></div>
    ${crudField('cat-desc', 'Mô tả ngắn', c?.description || '', 'maxlength="500"')}
    <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="cat-active" class="accent-orange-500 w-4 h-4" ${!c || c.isActive ? 'checked' : ''}> Hiển thị trên cửa hàng</label>`);
}
async function submitCategoryForm() {
  const id = state.crudId;
  await submitCrud('/admin/categories' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', {
    name: $('#cat-name').value.trim(), parentId: $('#cat-parent').value || null, icon: $('#cat-icon').value,
    description: $('#cat-desc').value.trim(), isActive: $('#cat-active').checked
  }, id ? 'Đã cập nhật danh mục.' : 'Đã thêm danh mục.');
}

/* ---- Thương hiệu ---- */
function openBrandModal(id) {
  const b = catalogData().brands.find(x => String(x.id) === String(id));
  state.crudId = b ? b.id : null;
  openCrudModal('brandForm', b ? 'Sửa thương hiệu' : 'Thêm thương hiệu', crudField('brand-name', 'Tên thương hiệu *', b?.name || '', 'maxlength="100" autofocus'));
}
async function submitBrandForm() {
  const id = state.crudId;
  await submitCrud('/admin/brands' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', { name: $('#brand-name').value.trim() },
    id ? 'Đã cập nhật thương hiệu.' : 'Đã thêm thương hiệu.');
}

async function deleteCatalogItem(kind, id) {
  const isCategory = kind === 'categories';
  const item = catalogData()[kind].find(x => String(x.id) === String(id));
  if (!item) return;
  const noun = isCategory ? 'danh mục' : 'thương hiệu';
  const ok = await confirmDialog({ title: `Xóa ${noun} này?`, message: `<b>${esc(item.name)}</b> sẽ bị xóa hẳn khỏi hệ thống.`, okText: 'Xóa', danger: true, icon: 'fa-trash' });
  if (!ok) return;
  await apiMutation(`/admin/${kind}/${item.id}`, 'DELETE');
  toast(`Đã xóa ${noun}.`, 'success');
  renderAdmin();
}

/* ---- Tài khoản ---- */
function openUserModal(id) {
  const u = id ? getUser(id) : null;
  state.crudId = u ? u.id : null;
  openCrudModal('userForm', u ? 'Sửa thông tin tài khoản' : 'Tạo tài khoản mới', `
    ${crudField('u-name', 'Họ và tên *', u?.name || '', 'maxlength="120" autofocus autocomplete="off"')}
    ${crudField('u-email', 'Email *', u?.email || '', 'type="email" maxlength="254" autocomplete="off"')}
    ${crudField('u-phone', 'Số điện thoại *', u?.phone || '', 'inputmode="numeric" maxlength="10" autocomplete="off"')}
    ${u ? '' : `${crudField('u-password', 'Mật khẩu * (ít nhất 6 ký tự)', '', 'type="password" autocomplete="new-password"')}
    <div><label class="lbl" for="u-role">Vai trò</label><select id="u-role" class="inp">${Object.entries(ROLES).map(([role, label]) => `<option value="${role}" ${role === 'user' ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></div>`}`,
  u ? 'Lưu thay đổi' : 'Tạo tài khoản');
}
async function submitUserForm() {
  const id = state.crudId;
  const body = { name: $('#u-name').value.trim(), email: $('#u-email').value.trim(), phone: $('#u-phone').value.trim() };
  if (!id) Object.assign(body, { password: $('#u-password').value, role: $('#u-role').value });
  await submitCrud('/admin/users' + (id ? '/' + encodeURIComponent(id) : ''), id ? 'PUT' : 'POST', body,
    id ? 'Đã cập nhật tài khoản.' : 'Đã tạo tài khoản.');
}

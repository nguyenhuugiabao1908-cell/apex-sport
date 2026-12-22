'use strict';
/* Quyền trong trình duyệt phục vụ hiển thị. Backend kiểm tra lại mọi thao tác. */
const getUser = id => state.users.find(u => u.id === id);
const currentRole = () => state.user ? state.user.role : 'guest';
const can = permission => (PERMISSIONS[currentRole()] || []).includes(permission);
function requirePerm(permission, message = 'Bạn không có quyền thực hiện thao tác này.') {
  if (can(permission)) return true;
  toast(state.user ? message : 'Vui lòng đăng nhập để tiếp tục.', 'error'); return false;
}
async function authCall(path, method, body) {
  try { return await apiMutation(path, method, body); }
  catch (error) { return { ok: false, msg: error.message, field: error.field, expired: error.expired }; }
}
async function loginUser(identifier, password, remember) { return authCall('/auth/login', 'POST', { identifier, password, remember }); }
async function registerUser(data) { return authCall('/auth/register', 'POST', data); }
async function logoutUser() { await apiMutation('/auth/logout', 'POST'); }
async function updateProfile(data) {
  if (!requirePerm('profile.edit')) return { ok: false };
  return authCall('/profile', 'PUT', data);
}
async function changePassword(oldPw, newPw) { return authCall('/password', 'PUT', { oldPassword: oldPw, newPassword: newPw }); }
async function requestPasswordReset(email) { return authCall('/auth/reset-request', 'POST', { email }); }
async function resetPassword(email, code, newPw) { return authCall('/auth/reset-password', 'POST', { email, code, newPassword: newPw }); }
async function setUserRole(id, role) {
  await apiMutation('/admin/users/' + encodeURIComponent(id) + '/action', 'POST', { action: 'role', role });
  toast('Đã cập nhật vai trò và thu hồi phiên đăng nhập cũ của tài khoản.', 'success'); return true;
}
async function setUserTier(id, tier) {
  await apiMutation('/admin/users/' + encodeURIComponent(id) + '/action', 'POST', { action: 'tier', tier });
  toast('Đã cập nhật hạng khách hàng.', 'success'); return true;
}
async function toggleUserLock(id) {
  const u = getUser(id); if (!u) return false;
  const next = u.status === 'locked' ? 'active' : 'locked';
  await apiMutation('/admin/users/' + encodeURIComponent(id) + '/action', 'POST', { action: 'status', status: next });
  toast(next === 'locked' ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.', 'success'); return true;
}
async function deleteUser(id) {
  await apiMutation('/admin/users/' + encodeURIComponent(id) + '/action', 'POST', { action: 'delete' });
  toast('Đã xóa tài khoản khỏi danh sách; lịch sử đơn hàng được giữ lại.', 'success'); return true;
}
async function adminSetUserPassword(id, newPassword) {
  return authCall('/admin/users/' + encodeURIComponent(id) + '/action', 'POST', { action: 'password', newPassword });
}

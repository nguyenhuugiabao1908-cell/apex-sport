'use strict';

async function apiRequest(path, method = 'GET', body, timeoutMs = 20000) {
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('/api' + path, { method, credentials: 'same-origin', signal: controller.signal,
      headers: { 'X-Apex-Request': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    if (!(response.headers.get('content-type') || '').includes('application/json')) throw new Error(response.status===413?'Dữ liệu ảnh quá lớn. Hãy giảm số lượng/kích thước ảnh.':'Máy chủ chưa phản hồi API hợp lệ. Hãy tải lại trang hoặc liên hệ quản trị viên.');
    const data = await response.json();
    if (!response.ok) { const error = new Error(data.msg || 'Không thể lưu dữ liệu.'); Object.assign(error, data, { status: response.status }); throw error; }
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Máy chủ phản hồi quá lâu. Hãy tải lại để kiểm tra dữ liệu trước khi thao tác tiếp.');
    if (error instanceof TypeError) throw new Error('Không kết nối được máy chủ. Hãy kiểm tra Internet hoặc khởi động backend nếu đang chạy cục bộ.');
    throw error;
  } finally { clearTimeout(timeout); }
}
let mutationQueue = Promise.resolve();
function apiMutation(path, method, body = {}) {
  const task = mutationQueue.catch(() => {}).then(async () => {
    const result = await apiRequest(path, method, body);
    await refreshServerState();
    return result;
  });
  mutationQueue = task;
  return task;
}
function showApiError(error) { toast(error.message || 'Không thể lưu dữ liệu vào máy chủ.', 'error'); }

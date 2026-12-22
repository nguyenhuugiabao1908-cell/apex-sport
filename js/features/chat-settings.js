'use strict';
/* chat-settings.js
   Admin gắn API key cho trợ lý (nút bánh răng trên đầu hộp chat). Key chỉ gửi lên máy chủ, không đọc ngược về. */

const aiSetup = { data: null };
const aiProvider = () => aiSetup.data.providers.find(p => p.id === $('#ai-provider').value);

async function openChatSettings() {
  if (!can('admin.access')) return;
  aiSetup.data = await apiRequest('/admin/chat-ai');
  const { config, providers } = aiSetup.data;
  openCrudModal('aiForm', 'Gắn API cho trợ lý', `
    <div><label class="lbl" for="ai-provider">Dịch vụ AI (có gói miễn phí)</label>
      <select id="ai-provider" class="inp">${providers.map(p => `<option value="${p.id}" ${p.id === config.provider ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></div>
    <div><label class="lbl" for="ai-key">API key</label>
      <input id="ai-key" type="password" class="inp" maxlength="300" autocomplete="new-password" spellcheck="false">
      <p class="text-xs text-slate-500 mt-1" id="ai-keyinfo"></p></div>
    <div><label class="lbl" for="ai-model">Model</label>
      <input id="ai-model" class="inp" maxlength="100" autocomplete="off" spellcheck="false">
      <select id="ai-models" class="inp mt-2" aria-label="Chọn model trong danh sách" hidden></select></div>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" class="btn-outline !text-sm !px-2" data-act="adm-ai-models"><i class="fa-solid fa-list"></i> Lấy danh sách model</button>
      <button type="button" class="btn-outline !text-sm !px-2" data-act="adm-ai-test"><i class="fa-solid fa-plug"></i> Kiểm tra kết nối</button>
    </div>
    <p class="text-sm" id="ai-status" role="status"></p>
    <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="ai-enabled" class="accent-orange-500 w-4 h-4" ${config.enabled || !providers.some(p => p.hasKey) ? 'checked' : ''}> Bật trả lời bằng AI</label>
    <button type="button" class="text-sm font-semibold text-red-600 hover:underline" id="ai-remove" data-act="adm-ai-remove"><i class="fa-solid fa-trash"></i> Xóa key đã lưu</button>`);
  $('#ai-provider').addEventListener('change', showAiProvider);
  $('#ai-models').addEventListener('change', e => { if (e.target.value) $('#ai-model').value = e.target.value; });
  showAiProvider();
}

function showAiProvider() {
  const p = aiProvider();
  $('#ai-key').value = '';
  $('#ai-key').placeholder = p.hasKey ? `Đã lưu ${p.keyHint} (để trống để giữ nguyên)` : 'Dán API key vào đây';
  $('#ai-keyinfo').innerHTML = `Lấy key tại <a class="chat-link" href="${esc(p.keyUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.keyUrl.replace('https://', ''))}</a>`;
  $('#ai-model').value = p.model;
  $('#ai-models').hidden = true;
  $('#ai-remove').hidden = !p.hasKey;
  aiStatus('');
}

function aiStatus(message, ok = true) {
  const el = $('#ai-status');
  if (!el) return;
  el.textContent = message;
  el.className = 'text-sm break-words ' + (ok ? 'text-emerald-700' : 'text-red-600');
}

const aiForm = () => ({ provider: $('#ai-provider').value, apiKey: $('#ai-key').value.trim(), model: $('#ai-model').value.trim() });

/* Lấy danh sách model hoặc gửi thử một câu, không lưu gì. */
async function checkAi(kind) {
  const buttons = $$('#aiForm button');
  buttons.forEach(b => { b.disabled = true; });
  aiStatus('Đang kết nối, có thể mất gần một phút…');
  try {
    const data = await apiRequest('/admin/chat-ai/' + kind, 'POST', aiForm(), 50000);
    if (kind === 'test') aiStatus(`Kết nối thành công với ${data.model}.`);
    else {
      const select = $('#ai-models');
      select.innerHTML = '<option value="">— Chọn một model —</option>' + data.models.map(m => `<option>${esc(m)}</option>`).join('');
      select.hidden = !data.models.length;
      aiStatus(data.models.length ? `Có ${data.models.length} model, chọn ở ô bên trên.` : 'Dịch vụ không trả về model nào.', data.models.length > 0);
    }
  } catch (error) {
    aiStatus(error.message, false);
  } finally {
    buttons.forEach(b => { b.disabled = false; });
  }
}

async function submitAiForm() {
  await saveAiConfig({ ...aiForm(), enabled: $('#ai-enabled').checked }, 'Đã lưu cấu hình trợ lý.');
}

async function removeAiKey() {
  const ok = await confirmDialog({ title: 'Xóa API key đã lưu?', message: `Trợ lý sẽ trả lời theo quy tắc cho tới khi bạn gắn key mới.`, okText: 'Xóa', danger: true, icon: 'fa-trash' });
  if (ok) await saveAiConfig({ ...aiForm(), removeKey: true }, 'Đã xóa API key.');
}

async function saveAiConfig(body, message) {
  try {
    await apiMutation('/admin/chat-ai', 'PUT', body);
  } catch (error) {
    const box = $('#crudErr');
    if (box) { box.textContent = error.message; return; }
    throw error;
  }
  closeModal('modal-crud');
  toast(message, 'success');
  chatReset();
}

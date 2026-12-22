'use strict';
/* chatbot.js
   Trợ lý APEX SPORT ở góc phải dưới, chỉ trả lời về cửa hàng này.
   - Chưa gắn API: trả lời theo quy tắc, dữ liệu lấy từ state (sản phẩm, mã công khai, đơn của chính người đăng nhập).
   - Đã gắn API (chat-settings.js): câu tự gõ được máy chủ chuyển cho AI; câu riêng tư và nút gợi ý vẫn trả lời theo quy tắc. */

// Giữ giống phần "Liên hệ" ở chân trang index.html.
const STORE_INFO = {
  address: 'Thôn 3, Quảng Khê, Quảng Xương, Thanh Hóa',
  phone: '0336676883',
  email: 'nguyenhuugiabao1908@gmail.com',
  hours: '8:00 - 21:30 mỗi ngày'
};
const CHAT_CHIPS = ['Sản phẩm bán chạy', 'Mã giảm giá', 'Phí vận chuyển', 'Đơn hàng của tôi', 'Đổi trả, bảo hành', 'Liên hệ'];
/* Từ không giúp xác định sản phẩm (đã bỏ dấu). */
const CHAT_STOPWORDS = new Set(('toi minh ban shop cua hang co khong ko k va hay hoac voi cho muon mua tim xem can hoi gia bao nhieu tien san pham nao nhung cac loai mot cai doi chiec ' +
  'duoi tren tu den khoang tam trieu tr nghin ngan dong vnd la gi nhe nha a ah oi di duoc con size mau the thao do dep tot re nhat dat mac sale giam khuyen mai ' +
  'goi y van them o day em anh chi ad vay thi nay khac chua roi ha vui long xin biet ve loai nhieu hon dang hang mon gioi thieu muc dung de phu hop trong sach').split(' '));

const chat = { open: false, owner: undefined, busy: false, history: [] };

const chatWords = value => String(value).toLowerCase().normalize('NFC').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const chatList = items => `<ul class="chat-list">${items.map(x => `<li>${x}</li>`).join('')}</ul>`;
const chatLink = (act, label, data = '') => `<button type="button" class="chat-link" data-act="${act}" ${data}>${label}</button>`;

/* ---- Giá tiền trong câu hỏi ---- */
function chatPrice(plain) {
  const text = plain.replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1');
  const money = '(\\d+(?:[.,]\\d+)?)\\s*(trieu|tr|nghin|ngan|k)?';
  const value = (n, unit) => {
    const number = Number(String(n).replace(',', '.'));
    if (unit === 'trieu' || unit === 'tr') return number * 1e6;
    if (unit) return number * 1e3;
    return number < 1000 ? number * 1e3 : number;
  };
  let m = text.match(new RegExp(`tu\\s*${money}\\s*(?:den|toi|-)\\s*${money}`));
  if (m) return { min: value(m[1], m[2] || m[4]), max: value(m[3], m[4]), used: m[0] };
  m = text.match(new RegExp(`(duoi|it hon|tren|hon|khoang|tam)\\s*${money}`));
  if (!m) {
    // "tôi có 10 triệu", "ngân sách 500k": hiểu là số tiền tối đa.
    const budget = text.match(/(\d+(?:[.,]\d+)?)\s*(trieu|tr|nghin|ngan|k)(?![a-z0-9])/);
    return budget ? { min: 0, max: value(budget[1], budget[2]), used: budget[0], budget: true } : null;
  }
  const amount = value(m[2], m[3]);
  if (m[1] === 'tren' || m[1] === 'hon') return { min: amount, max: Infinity, used: m[0] };
  if (m[1] === 'khoang' || m[1] === 'tam') return { min: amount * 0.7, max: amount * 1.3, used: m[0] };
  return { min: 0, max: amount, used: m[0] };
}

/* ---- Tìm sản phẩm theo tên, thương hiệu, danh mục ---- */
function chatFindProducts(question) {
  const raw = question.toLowerCase().normalize('NFC')
    .replace(/bán chạy|ban chay/g, ' ')
    .replace(/size\s*[a-z0-9]+/g, ' ')
    .replace(/thể hình|the hinh/g, 'gym')
    .replace(/(từ|tu|dưới|duoi|trên|tren|khoảng|khoang|tầm|tam|hơn|hon)\s*[\d.,]+\s*(triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k)?(\s*(đến|den|tới|toi|-)\s*[\d.,]+\s*(triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k)?)?/g, ' ')
    .replace(/\d[\d.,]*\s*(triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k)(?![\p{L}\d])/gu, ' ');
  // Gõ có dấu thì so có dấu, để "tạ" không bị nhầm với "ta".
  const accented = /[^\x00-\x7F]/.test(raw);
  const fix = accented ? x => x : x => norm(x);
  const tokens = [...new Set(chatWords(raw).filter(w => !CHAT_STOPWORDS.has(norm(w)) && !/^\d/.test(w)))];
  if (!tokens.length) return { tokens, list: [] };
  const scored = state.products.map(p => {
    const category = CATEGORIES[p.category];
    const words = new Set(chatWords([p.name, p.brand, category?.name, category?.subs?.[p.sub]].filter(Boolean).join(' ')).map(fix));
    // Tạ và các món mô tả cho phòng tập cũng tính là đồ "gym".
    if ((p.category === 'dungcu' && p.sub === 'ta') || /\bgym\b|\btap ta\b/.test(norm(p.description))) words.add('gym');
    return { p, hit: tokens.filter(t => words.has(fix(t))) };
  }).filter(x => x.hit.length);
  const best = Math.max(0, ...scored.map(x => x.hit.length));
  // Câu nhiều từ mà chỉ khớp một nửa trở xuống (vd: "giá vàng hôm nay") thì không đoán.
  if (!best || (tokens.length > 1 && best * 2 <= tokens.length)) return { tokens, list: [] };
  return { tokens, list: scored.filter(x => x.hit.length === best).map(x => x.p) };
}

function chatProductCards(list) {
  return `<div class="chat-cards">${list.slice(0, 4).map(p => `
    <button type="button" class="chat-card" data-act="chat-product" data-id="${esc(p.id)}">
      ${imgTag(imgSrc(p), p.name, 'w-11 h-11 rounded-lg object-cover bg-slate-100 shrink-0')}
      <span class="min-w-0"><span class="block font-semibold truncate">${esc(p.name)}</span>
        <span class="block text-orange-600 font-bold">${vnd(p.price)}${p.oldPrice > p.price ? ` <del class="text-slate-400 font-normal">${vnd(p.oldPrice)}</del>` : ''}</span>
        <span class="block text-slate-500">${p.stock > 0 ? 'Còn hàng' : 'Hết hàng'} · ${esc(p.brand)}</span></span>
    </button>`).join('')}</div>`;
}

function chatProductDetail(p) {
  const parts = [`Giá: <b class="text-orange-600">${vnd(p.price)}</b>`];
  if (p.options.length) parts.push(`${esc(p.optLabel || 'Phân loại')}: ${p.options.map(esc).join(', ')}`);
  if (p.colors.length) parts.push(`Màu: ${p.colors.map(esc).join(', ')}`);
  parts.push(p.stock > 0 ? `Tồn kho: còn ${numFmt(p.stock)}` : 'Hiện đã hết hàng');
  return `<b>${esc(p.name)}</b>${chatList(parts)}${chatProductCards([p])}<p class="chat-note">Bấm vào sản phẩm để chọn size, màu và đặt mua.</p>`;
}

/* ---- Các chủ đề ---- */
function chatCoupons() {
  const list = publicCouponEntries();
  if (!list.length) return 'Hiện không có mã công khai nào dành cho bạn. Nếu bạn có mã riêng, hãy nhập ở bước thanh toán.';
  return `Mã đang áp dụng được:${chatList(list.map(([code, c]) => `<b class="font-mono">${esc(code)}</b>: ${esc(c.label)}${c.min > 0 && !norm(c.label).includes('don tu') ? ` (đơn từ ${vnd(c.min)})` : ''}`))}Mỗi tài khoản dùng mỗi mã một lần.`;
}

function chatTiers() {
  const mine = state.user && state.tier
    ? `<p>Hạng của bạn: <b>${esc(state.tier.name)}</b> (giảm ${state.tier.percent}%).${state.tier.next ? ` Mua thêm <b>${vnd(state.tier.next.remaining)}</b> để lên ${esc(state.tier.next.name)}.` : ''}</p>` : '';
  return `${mine}Hạng tính theo tổng tiền các đơn đã giao:${chatList((state.tiers || []).map(t => `${esc(t.name)}: ${t.minSpent ? 'từ ' + vnd(t.minSpent) + ', giảm ' + t.percent + '%' : 'mặc định, chưa giảm'}`))}`;
}

function chatOrders(question) {
  if (!state.user) return `Bạn cần đăng nhập để xem đơn hàng của mình.<br>${chatLink('open-auth', 'Đăng nhập', 'data-tab="login"')}`;
  let mine = state.orders.filter(o => o.userId === state.user.id);
  const code = question.toUpperCase().match(/APX-[A-Z0-9-]+/)?.[0];
  if (code) mine = mine.filter(o => o.code.toUpperCase() === code);
  if (!mine.length) return code ? 'Mình không tìm thấy đơn mang mã này trong tài khoản của bạn.' : 'Tài khoản của bạn chưa có đơn hàng nào.';
  return `Đơn gần nhất của bạn:${chatList(mine.slice(0, 3).map(o => `${chatLink('order-view', esc(o.code), `data-id="${esc(o.id)}"`)}<br>${esc(o.status)} · ${vnd(o.total)} · ${fmtDay(o.createdAt)}`))}`;
}

function chatCategories() {
  return `APEX SPORT đang bán:${chatList(Object.entries(CATEGORIES).map(([id, c]) => chatLink('goto-cat', esc(c.name), `data-cat="${esc(id)}"`) + ` (${state.products.filter(p => p.category === id).length} sản phẩm)`))}`;
}

/* has('don hang') đúng khi câu hỏi (bỏ dấu) chứa trọn cụm từ đó. */
function chatMatcher(plain) {
  const padded = ' ' + chatWords(plain).join(' ') + ' ';
  return (...phrases) => phrases.some(p => padded.includes(' ' + p + ' '));
}

/* Trả về HTML câu trả lời theo quy tắc. Mọi dữ liệu đưa vào đều qua esc(). */
function chatReply(question) {
  const plain = norm(question);
  const has = chatMatcher(plain);
  const lower = question.toLowerCase().normalize('NFC');

  if (has('huy don', 'huy don hang')) return `Bạn hủy được đơn khi đơn đang <b>Chờ xác nhận</b> hoặc đang chờ thanh toán và chưa trả tiền. Mở đơn trong mục Đơn hàng rồi bấm <b>Hủy đơn</b>.<br>${chatOrders(question)}`;
  if (has('doi tra', 'tra hang', 'doi hang', 'doi size', 'bao hanh', 'hoan tien', 'bi loi', 'hang loi'))
    return `Chính sách của shop:${chatList(['Đổi trả trong 30 ngày', 'Bảo hành 1 đổi 1 với lỗi nhà sản xuất', 'Cam kết hàng chính hãng'])}Để đổi trả, bạn gọi hotline <b>${STORE_INFO.phone}</b> và đọc mã đơn.`;
  if (has('voucher', 'coupon', 'ma giam', 'ma giam gia', 'ma uu dai', 'ma khuyen mai', 'co ma', 'ma nao')) return chatCoupons();
  if (/apx-/i.test(question) || has('don hang', 'don cua toi', 'don cua minh', 'kiem tra don', 'theo doi don', 'trang thai don', 'xem don')) return chatOrders(question);
  if (lower.includes('hạng') || has('hang thanh vien', 'hang khach hang', 'hang cua toi', 'hang cua minh', 'len hang', 'thang hang', 'thanh vien', 'hang kim cuong', 'hang bach kim')) return chatTiers();
  if (has('ship', 'phi ship', 'freeship', 'van chuyen', 'giao hang', 'phi giao', 'bao lau nhan'))
    return `Phí giao hàng <b>${vnd(SHIP_FEE)}</b>, miễn phí cho đơn từ <b>${vnd(FREE_SHIP_FROM)}</b> tiền hàng. Shop giao toàn quốc; bạn theo dõi trạng thái trong mục Đơn hàng.`;
  if (has('thanh toan', 'cod', 'chuyen khoan', 'qr', 'tra tien', 'tra gop'))
    return `Shop nhận 2 cách:${chatList(['<b>COD</b>: trả tiền khi nhận hàng', '<b>Chuyển khoản QR</b>: quét mã VietQR, đơn được giữ 10 phút để thanh toán'])}Shop chưa hỗ trợ trả góp.`;
  if (has('quen mat khau', 'doi mat khau', 'lay lai mat khau')) return `Chưa đăng nhập: bấm <b>Quên mật khẩu</b> ở hộp đăng nhập. Đã đăng nhập: vào <b>Tài khoản</b> → đổi mật khẩu.`;
  if (has('dang ky', 'dang nhap', 'tao tai khoan', 'tai khoan')) return state.user
    ? `Bạn đang đăng nhập là <b>${esc(state.user.name)}</b>. ${chatLink('goto-account', 'Mở trang tài khoản')}`
    : `Đăng ký cần họ tên, email, số điện thoại và mật khẩu.<br>${chatLink('open-auth', 'Đăng ký', 'data-tab="register"')} ${chatLink('open-auth', 'Đăng nhập', 'data-tab="login"')}`;
  if (has('cach mua', 'mua the nao', 'mua nhu the nao', 'dat hang', 'cach dat', 'mua online'))
    return `Cách đặt hàng:${chatList(['Chọn sản phẩm, size và màu', 'Bấm <b>Thêm vào giỏ</b> hoặc <b>Mua ngay</b>', 'Đăng nhập, nhập địa chỉ nhận hàng', 'Chọn COD hoặc chuyển khoản rồi đặt hàng'])}`;
  if (has('lien he', 'hotline', 'so dien thoai', 'sdt', 'dia chi', 'o dau', 'email', 'mo cua', 'dong cua', 'gio lam viec', 'facebook', 'zalo', 'nhan vien tu van'))
    return `Thông tin liên hệ:${chatList([`Địa chỉ: ${STORE_INFO.address}`, `Hotline: <a class="chat-link" href="tel:${STORE_INFO.phone}">${STORE_INFO.phone}</a>`, `Email: <a class="chat-link" href="mailto:${STORE_INFO.email}">${STORE_INFO.email}</a>`, `Giờ mở cửa: ${STORE_INFO.hours}`])}`;
  if (has('danh gia', 'review', 'nhan xet')) return 'Bạn xem đánh giá ở cuối hộp chi tiết sản phẩm. Khách đã nhận hàng được viết đánh giá, ngay trong đơn <b>Đã giao</b>.';
  if (has('chinh hang', 'hang gia', 'hang that', 'uy tin')) return 'APEX SPORT cam kết hàng chính hãng, bảo hành 1 đổi 1 trong 30 ngày với lỗi nhà sản xuất.';
  if (has('thuong hieu', 'hang nao', 'nhung hang', 'cac hang'))
    return `Shop có các thương hiệu: <b>${[...new Set(state.products.map(p => p.brand))].sort().map(esc).join(', ')}</b>. Bạn gõ tên thương hiệu để xem sản phẩm.`;

  const found = chatFindProducts(question), price = chatPrice(plain);
  const discounted = has('giam gia', 'khuyen mai', 'sale', 'uu dai'), cheap = has('re nhat', 'gia re', 're'), pricey = has('dat nhat', 'mac nhat');
  const best = has('ban chay', 'noi bat', 'goi y', 'tu van', 'nen mua', 'gioi thieu', 'hot');
  // Có từ lạ mà không khớp sản phẩm nào thì không đoán.
  const generic = !found.tokens.length;

  if (found.list.length || (generic && (price || discounted || cheap || pricey || best))) {
    let list = found.list.length ? [...found.list] : [...state.products];
    if (price) list = list.filter(p => p.price >= price.min && p.price <= price.max);
    if (discounted) list = list.filter(p => p.oldPrice > p.price);
    const size = plain.match(/\bsize\s*([a-z0-9]+)/)?.[1];
    if (size) list = list.filter(p => p.variants.some(v => norm(v.option) === size && v.stock > 0));
    if (!list.length) {
      const target = price ? (price.max === Infinity ? price.min : price.max) : 0;
      const near = [...found.list].sort((a, b) => Math.abs(a.price - target) - Math.abs(b.price - target));
      return `Chưa có sản phẩm đúng yêu cầu này.${near.length ? ' Bạn xem thử mẫu gần nhất:' + chatProductCards(near) : ''}${discounted ? '<br>' + chatCoupons() : ''}`;
    }
    // Khách nêu ngân sách thì món gần ngân sách nhất đứng trước.
    list.sort(cheap ? (a, b) => a.price - b.price : pricey || price?.budget ? (a, b) => b.price - a.price : (a, b) => (b.sold || 0) - (a.sold || 0));
    const detail = list.length === 1 || (found.list.length && has('size', 'mau', 'con hang', 'ton kho') && list.length <= 2);
    if (detail) return chatProductDetail(list[0]);
    const category = list.every(p => p.category === list[0].category) ? list[0].category : null;
    const title = price?.budget ? `Trong tầm ${vnd(price.max)}, mình gợi ý` : discounted ? 'Sản phẩm đang giảm giá' : cheap ? 'Giá thấp nhất' : pricey ? 'Giá cao nhất' : found.list.length ? 'Mình tìm được' : 'Gợi ý cho bạn';
    // Chỉ ghi số lượng khi đã lọc; "gợi ý" chung thì không cần.
    const count = found.list.length || price || discounted || size ? ` (${list.length} sản phẩm${size ? ', còn size ' + esc(size.toUpperCase()) : ''})` : '';
    return `${title}${count}:${chatProductCards(list)}${category && found.list.length ? chatLink('goto-cat', 'Xem cả danh mục trong cửa hàng', `data-cat="${esc(category)}"`) : ''}`;
  }

  if (has('ban gi', 'co gi', 'co nhung gi', 'danh muc', 'san pham gi', 'loai nao', 'mat hang')) return chatCategories();
  if (has('xin chao', 'chao', 'chao shop', 'hello', 'hi', 'alo', 'shop oi')) return 'Chào bạn! Mình là trợ lý của APEX SPORT. Bạn cần tìm sản phẩm hay hỏi về mua hàng?';
  if (has('cam on', 'thank', 'thanks', 'tks')) return 'Cảm ơn bạn đã ghé APEX SPORT! Cần gì cứ nhắn mình nhé.';
  if (has('tam biet', 'bye')) return 'Tạm biệt, hẹn gặp lại bạn!';
  // Hỏi mua món shop không có: báo chưa có và chỉ sang danh mục.
  if (has('mua', 'tim', 'gia', 'co ban', 'ban khong', 'con khong', 'shop co', 'size') || (has('ban') && has('khong'))
    || has('giay', 'ao', 'quan', 'vot', 'bong', 'gang', 'tui', 'balo', 'tham', 'day nhay', 'day khang luc', 'xe dap', 'do tap', 'dung cu', 'phu kien', 'gym', 'yoga', 'boi loi', 'kinh boi', 'pickleball'))
    return `Mình chưa tìm thấy sản phẩm này ở APEX SPORT. Bạn thử gõ tên loại đồ hoặc thương hiệu khác nhé.<br>${chatCategories()}`;
  return `Xin lỗi, mình chỉ trả lời về <b>cửa hàng APEX SPORT</b>: sản phẩm, giá, mã giảm giá, hạng thành viên, giao hàng, thanh toán, đổi trả và đơn hàng của bạn.<br>Ví dụ: “giày chạy bộ dưới 2 triệu”. Cần hỗ trợ khác, bạn gọi <b>${STORE_INFO.phone}</b>.`;
}

/* ---- Giao diện ---- */
function chatAdd(html, who = 'bot') {
  const log = $('#chatLog'), item = document.createElement('div');
  item.className = 'chat-msg ' + who;
  item.innerHTML = html;
  log.appendChild(item);
  while (log.children.length > 60) log.firstElementChild.remove();
  // Câu trả lời dài thì cuộn về đầu câu trả lời.
  log.scrollTop = who === 'bot' ? item.offsetTop - log.offsetTop - 8 : log.scrollHeight;
  return item;
}

/* Xóa hội thoại và chào lại (đổi tài khoản, hoặc Admin vừa đổi cấu hình AI). */
function chatReset() {
  chat.owner = undefined;
  chatSyncOwner();
}

/* Đổi tài khoản thì xóa hội thoại cũ, tránh lộ đơn hàng của người trước. */
function chatSyncOwner() {
  const ai = Boolean(state.features?.chatAi);
  $('#chatSettings').hidden = !can('admin.access');
  $('#chatMode').textContent = ai ? 'AI hỗ trợ, chỉ về cửa hàng' : 'Trả lời tự động về cửa hàng';
  const owner = state.user?.id || null;
  if (chat.owner === owner) return;
  chat.owner = owner;
  chat.history = [];
  $('#chatLog').innerHTML = '';
  $('#chatChips').innerHTML = CHAT_CHIPS.map(c => `<button type="button" class="chat-chip" data-act="chat-quick" data-q="${esc(c)}">${esc(c)}</button>`).join('');
  chatAdd(`Chào ${state.user ? '<b>' + esc(state.user.name) + '</b>' : 'bạn'}! Mình là trợ lý của <b>APEX SPORT</b>. Bạn hỏi về sản phẩm, giá, ưu đãi, giao hàng hay đơn hàng đều được.${ai ? '<p class="chat-note">Câu bạn gõ được gửi tới dịch vụ AI, đừng nhập thông tin cá nhân.</p>' : ''}`);
}

function setChatOpen(open) {
  chat.open = open;
  if (open) chatSyncOwner();
  $('#chatPanel').hidden = !open;
  const button = $('#chatToggle');
  button.setAttribute('aria-expanded', String(open));
  button.setAttribute('aria-label', open ? 'Đóng trợ lý' : 'Mở trợ lý APEX SPORT');
  if (open) $('#chatInput').focus();
}

/* Câu hỏi riêng tư (đơn hàng, tài khoản, có email hoặc số điện thoại) không gửi cho AI. */
function chatIsPrivate(question) {
  return /apx-|@|\d(?:[\s.-]?\d){8,}/i.test(question) || chatMatcher(norm(question))('don hang', 'don cua toi', 'don cua minh', 'kiem tra don', 'theo doi don', 'trang thai don', 'xem don', 'huy don',
    'hang cua toi', 'hang cua minh', 'tai khoan', 'dang nhap', 'dang ky', 'mat khau', 'dia chi cua toi', 'dia chi cua minh');
}

/* Văn bản AI trả về: escape trước, chỉ nhận in đậm, gạch đầu dòng và mã sản phẩm [SP:...]. */
function chatAiHTML(answer) {
  const ids = [];
  const clean = answer.replace(/\[\s*SP\s*:\s*([^\]]+)\]/gi, (m, list) => { ids.push(...list.split(/[,;\s]+/).map(x => x.replace(/^SP:/i, ''))); return ''; });
  let html = '', items = [];
  const flush = () => { if (items.length) html += chatList(items); items = []; };
  for (const line of clean.split('\n')) {
    const safe = esc(line.trim().replace(/^#+\s*/, '')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const item = safe.match(/^(?:[-*•]|\d+\.)\s+(.*)/);
    if (item) { items.push(item[1]); continue; }
    flush();
    if (safe) html += `<p>${safe}</p>`;
  }
  flush();
  const cards = [...new Set(ids)].map(id => id && getProduct(id)).filter(Boolean);
  return html + (cards.length ? chatProductCards(cards) : '') + '<p class="chat-note">AI trả lời, giá chính xác xem ở trang sản phẩm.</p>';
}

async function chatSend(text, quick = false) {
  const question = String(text || '').trim().slice(0, 200);
  if (!question || chat.busy) return false;
  chatSyncOwner();
  chatAdd(esc(question), 'user');
  if (quick || !state.features?.chatAi || chatIsPrivate(question)) { chatAdd(chatReply(question)); return true; }

  const owner = chat.owner;
  chat.busy = true;
  const typing = chatAdd('<span class="chat-typing" role="status" aria-label="Trợ lý đang trả lời"><i></i><i></i><i></i></span>');
  let result = null;
  try { result = await apiRequest('/chat', 'POST', { question, history: chat.history }, 35000); }
  catch { /* lỗi mạng hoặc hỏi quá nhanh: dùng câu trả lời theo quy tắc */ }
  chat.busy = false;
  typing.remove();
  if (chat.owner !== owner) return true;
  if (result?.ai) {
    chat.history = [...chat.history, { role: 'user', text: question }, { role: 'assistant', text: result.answer.slice(0, 600) }].slice(-6);
    chatAdd(chatAiHTML(result.answer));
  } else chatAdd(chatReply(question) + '<p class="chat-note">AI đang bận, mình trả lời ở chế độ tự động.</p>');
  return true;
}

function submitChat() {
  const input = $('#chatInput');
  if (chat.busy) return;
  chatSend(input.value);
  input.value = '';
  input.focus();
}

// Trên điện thoại hộp chat che gần hết màn hình: bấm link chuyển trang thì tự đóng.
$('#chatPanel').addEventListener('click', e => {
  if (innerWidth < 640 && e.target.closest('[data-act="goto-cat"], [data-act="goto-account"]')) setChatOpen(false);
});

'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { fail, authorize, text, quantity } = require('../security/index');

const DEFAULT_BANK = {
  bankCode: 'VCB',
  bankBin: '970436',
  bankName: 'Vietcombank',
  accountNumber: '1055594063',
  accountName: 'NGUYEN HUU GIA BAO',
  fallbackQrUrl: '/assets/qr-vcb-1055594063.png'
};

function normTransferText(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function makeQrOrderCode() {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date()).replaceAll('-', '');
  return `APX${day}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function buildVietQrUrl(bank, amount, orderCode) {
  const amt = Math.max(0, Math.round(Number(amount) || 0));
  const cleanCode = String(orderCode || '').trim().toUpperCase();
  const params = new URLSearchParams({
    amount: String(amt),
    addInfo: cleanCode,
    accountName: bank.accountName
  });
  return `https://img.vietqr.io/image/${encodeURIComponent(bank.bankBin)}-${encodeURIComponent(bank.accountNumber)}-qr_only.png?${params.toString()}`;
}

function maskSecret(sec) {
  const s = String(sec || '').trim();
  if (!s) return '';
  if (s.length <= 6) return '******';
  return '••••••••' + s.slice(-4);
}

function paymentService(pool, carts, vouchers, { runtimeDir, sepayApiUrl } = {}) {
  const dir = runtimeDir || path.join(__dirname, '../runtime');
  const sessionsPath = path.join(dir, 'qr-sessions.json');
  const configPath = path.join(dir, 'payment-gateway.json');
  const txLedgerPath = path.join(dir, 'matched-bank-tx.json');

  let sessionsCache = null;
  let txLedgerCache = null;
  let lastSepaySyncAt = 0;
  let sepaySyncPromise = null;

  async function readJsonSafe(filePath, fallback) {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  async function writeJsonAtomic(filePath, data) {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, filePath);
  }

  async function loadGatewayConfig() {
    const saved = await readJsonSafe(configPath, {});
    const envToken = String(process.env.SEPAY_API_TOKEN || '').trim();
    const token = saved.sepayApiToken !== undefined ? String(saved.sepayApiToken || '').trim() : envToken;
    const bank = {
      bankCode: saved.bankCode || DEFAULT_BANK.bankCode,
      bankBin: saved.bankBin || DEFAULT_BANK.bankBin,
      bankName: saved.bankName || DEFAULT_BANK.bankName,
      accountNumber: saved.accountNumber || DEFAULT_BANK.accountNumber,
      accountName: saved.accountName || DEFAULT_BANK.accountName,
      fallbackQrUrl: DEFAULT_BANK.fallbackQrUrl
    };
    return { bank, sepayApiToken: token };
  }

  async function publicBankInfo() {
    const { bank, sepayApiToken } = await loadGatewayConfig();
    return {
      ...bank,
      hasSepayToken: Boolean(sepayApiToken)
    };
  }

  async function loadSessions() {
    if (!sessionsCache) sessionsCache = await readJsonSafe(sessionsPath, {});
    const now = Date.now();
    let dirty = false;
    for (const [code, s] of Object.entries(sessionsCache)) {
      // Xóa phiên hết hạn quá 2 giờ để gọn bộ nhớ
      if (!s || (s.expiresAt && new Date(s.expiresAt).getTime() + 2 * 3600 * 1000 < now)) {
        delete sessionsCache[code];
        dirty = true;
      }
    }
    if (dirty) await writeJsonAtomic(sessionsPath, sessionsCache);
    return sessionsCache;
  }

  async function saveSessions() {
    if (sessionsCache) await writeJsonAtomic(sessionsPath, sessionsCache);
  }

  async function loadTxLedger() {
    if (!txLedgerCache) txLedgerCache = await readJsonSafe(txLedgerPath, { consumedRefs: {}, pendingTxs: [] });
    if (!txLedgerCache.consumedRefs) txLedgerCache.consumedRefs = {};
    if (!Array.isArray(txLedgerCache.pendingTxs)) txLedgerCache.pendingTxs = [];
    return txLedgerCache;
  }

  async function saveTxLedger() {
    if (txLedgerCache) await writeJsonAtomic(txLedgerPath, txLedgerCache);
  }

  function ownerKeyFromReq(req) {
    if (req.user?.id) return 'u:' + req.user.id;
    if (req.guestHash) return 'g:' + req.guestHash.toString('hex');
    return '';
  }

  async function computeCheckoutAmount(req, body = {}) {
    if (body && body.buyNow && typeof body.buyNow === 'object' && !Array.isArray(body.buyNow)) {
      const pid = text(String(body.buyNow.pid || ''), 40);
      const opt = text(String(body.buyNow.option || ''), 80);
      const col = text(String(body.buyNow.color || ''), 80);
      const qty = quantity(Number(body.buyNow.qty ?? 1));
      const rawCoupon = String(body.buyNow.couponCode || body.buyNow.coupon || '').trim().toUpperCase();
      const [rows] = await pool.execute(
        `SELECT p.id AS product_id, p.price, v.id AS variant_id, v.stock, v.is_active, p.status AS product_status
         FROM product_variants v
         JOIN products p ON p.id=v.product_id
         JOIN product_options o ON o.id=v.option_id
         JOIN product_colors c ON c.id=v.color_id
         WHERE p.public_code=? AND o.value=? AND c.name=?`,
        [pid, opt, col]
      );
      const vRow = rows[0];
      fail(vRow && vRow.is_active && vRow.product_status === 'active', 'Sản phẩm chọn mua không còn khả dụng.', undefined, 409);
      let couponId = null;
      if (rawCoupon && vouchers) {
        try {
          const c = await vouchers.validateByCode(pool, req.user?.id || null, rawCoupon, Number(vRow.price) * qty, false);
          couponId = c.id;
        } catch {
          couponId = null;
        }
      }
      const t = await carts.totals(pool, { coupon_id: couponId, user_id: req.user?.id || null }, [{ ...vRow, price: Number(vRow.price), quantity: qty }], req.user?.id || null);
      return Number(t.total);
    }
    const cart = await carts.parent(pool, req);
    const rows = (await carts.lines(pool, cart.id)).filter(l => l.is_active && l.product_status === 'active');
    fail(rows.length > 0, 'Giỏ hàng đang trống.');
    const t = await carts.totals(pool, cart, rows, req.user?.id || null);
    return Number(t.total);
  }

  async function ingestTransactions(rawTxs, markOrderPaidFn = null) {
    if (!Array.isArray(rawTxs) || !rawTxs.length) return 0;
    const ledger = await loadTxLedger();
    const sessions = await loadSessions();
    let matchedCount = 0;
    let sessionsDirty = false;
    let ledgerDirty = false;

    for (const raw of rawTxs) {
      const ref = String(raw.ref || raw.id || '').trim();
      const amountIn = Math.round(Number(raw.amountIn ?? raw.amount_in ?? raw.transferAmount ?? 0));
      const content = normTransferText(raw.content || raw.transaction_content || raw.description || '');
      if (!ref || !(amountIn > 0) || !content) continue;
      if (ledger.consumedRefs[ref]) continue;

      // 1. Khớp phiên QR tại màn hình Checkout chưa đặt đơn
      let matchedSession = null;
      for (const s of Object.values(sessions)) {
        if (!s || s.consumed || s.paid) continue;
        const codeNorm = normTransferText(s.orderCode);
        if (codeNorm && content.includes(codeNorm) && amountIn >= s.amount) {
          matchedSession = s;
          break;
        }
      }
      if (matchedSession) {
        matchedSession.paid = true;
        matchedSession.paidAt = new Date().toISOString();
        matchedSession.transactionRef = ref;
        matchedSession.paidAmount = amountIn;
        ledger.consumedRefs[ref] = { type: 'session', orderCode: matchedSession.orderCode, at: matchedSession.paidAt };
        sessionsDirty = true;
        ledgerDirty = true;
        matchedCount++;
        continue;
      }

      // 2. Lưu tạm vào hàng đợi để khớp đơn "Đang thanh toán" (10 phút) trong CSDL
      if (!ledger.pendingTxs.some(p => p.ref === ref)) {
        ledger.pendingTxs.push({ ref, amountIn, content, receivedAt: new Date().toISOString() });
        if (ledger.pendingTxs.length > 100) ledger.pendingTxs = ledger.pendingTxs.slice(-100);
        ledgerDirty = true;
      }
    }

    // 3. Khớp các đơn QR đang chờ thanh toán trong bảng orders
    if (markOrderPaidFn && ledger.pendingTxs.length) {
      const [unpaidOrders] = await pool.query(
        `SELECT o.id, o.order_code, o.total_amount
         FROM orders o
         JOIN payments p ON p.order_id = o.id
         WHERE o.status = 'pending' AND p.method = 'QR' AND p.status = 'unpaid'`
      );
      for (const ord of unpaidOrders) {
        const ordNorm = normTransferText(ord.order_code);
        if (!ordNorm) continue;
        const idx = ledger.pendingTxs.findIndex(tx => !ledger.consumedRefs[tx.ref] && tx.content.includes(ordNorm) && tx.amountIn >= Number(ord.total_amount));
        if (idx >= 0) {
          const tx = ledger.pendingTxs[idx];
          const ok = await markOrderPaidFn(ord.id, tx.ref);
          if (ok) {
            ledger.consumedRefs[tx.ref] = { type: 'order', orderCode: ord.order_code, orderId: ord.id, at: new Date().toISOString() };
            ledger.pendingTxs.splice(idx, 1);
            ledgerDirty = true;
            matchedCount++;
          }
        }
      }
      // Thử khớp lại phiên Checkout bằng các pendingTxs chưa tiêu thụ (phòng trường hợp giao dịch tới trước 1 nhịp)
      for (let i = ledger.pendingTxs.length - 1; i >= 0; i--) {
        const tx = ledger.pendingTxs[i];
        if (ledger.consumedRefs[tx.ref]) { ledger.pendingTxs.splice(i, 1); ledgerDirty = true; continue; }
        const s = Object.values(sessions).find(x => x && !x.consumed && !x.paid && tx.content.includes(normTransferText(x.orderCode)) && tx.amountIn >= x.amount);
        if (s) {
          s.paid = true;
          s.paidAt = new Date().toISOString();
          s.transactionRef = tx.ref;
          s.paidAmount = tx.amountIn;
          ledger.consumedRefs[tx.ref] = { type: 'session', orderCode: s.orderCode, at: s.paidAt };
          ledger.pendingTxs.splice(i, 1);
          sessionsDirty = true;
          ledgerDirty = true;
          matchedCount++;
        }
      }
    }

    if (sessionsDirty) await saveSessions();
    if (ledgerDirty) await saveTxLedger();
    return matchedCount;
  }

  async function syncSepayTransactions({ force = false, markOrderPaidFn = null } = {}) {
    const { bank, sepayApiToken } = await loadGatewayConfig();
    if (!sepayApiToken) {
      // Ngay cả khi chưa gắn token SePay, vẫn chạy khớp hàng đợi nội bộ (webhook / demo)
      await ingestTransactions([], markOrderPaidFn);
      return { synced: false };
    }
    const now = Date.now();
    if (!force && now - lastSepaySyncAt < 3000) {
      await ingestTransactions([], markOrderPaidFn);
      return { synced: false, throttled: true };
    }
    if (sepaySyncPromise) return sepaySyncPromise;

    sepaySyncPromise = (async () => {
      lastSepaySyncAt = Date.now();
      const baseApi = sepayApiUrl || process.env.SEPAY_API_URL || 'https://my.sepay.vn/userapi/transactions/list';
      const url = new URL(baseApi);
      if (!url.searchParams.has('account_number')) url.searchParams.set('account_number', bank.accountNumber);
      if (!url.searchParams.has('limit')) url.searchParams.set('limit', '25');

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(url.toString(), {
          method: 'GET',
          signal: controller.signal,
          headers: {
            Authorization: 'Bearer ' + sepayApiToken,
            Accept: 'application/json'
          }
        });
        if (!res.ok) return { synced: false, status: res.status };
        const data = await res.json();
        const list = Array.isArray(data?.transactions) ? data.transactions : (Array.isArray(data) ? data : []);
        const normalized = list
          .filter(t => Number(t.amount_in || t.transferAmount || 0) > 0)
          .map(t => ({
            ref: 'SEPAY-' + String(t.id || t.reference_number || ''),
            amountIn: Math.round(Number(t.amount_in || t.transferAmount || 0)),
            content: String(t.transaction_content || t.content || '')
          }));
        const matched = await ingestTransactions(normalized, markOrderPaidFn);
        return { synced: true, matched };
      } catch {
        return { synced: false, error: true };
      } finally {
        clearTimeout(timer);
        sepaySyncPromise = null;
      }
    })();

    return sepaySyncPromise;
  }

  async function createOrRefreshSession(req, body = {}) {
    if (!req.user && !req.guestHash) req.newGuest();
    const ownerKey = ownerKeyFromReq(req);
    fail(ownerKey, 'Không xác định được phiên mua hàng.');
    const amount = await computeCheckoutAmount(req, body);
    const { bank, sepayApiToken } = await loadGatewayConfig();
    const sessions = await loadSessions();
    const now = Date.now();
    const mode = body?.buyNow ? 'buy_now' : 'cart';
    const forceNew = Boolean(body?.forceNew);

    let session = null;
    if (!forceNew) {
      session = Object.values(sessions).find(s =>
        s &&
        !s.consumed &&
        s.ownerKey === ownerKey &&
        s.mode === mode &&
        s.amount === amount &&
        new Date(s.expiresAt).getTime() > now
      ) || null;
    }

    if (!session) {
      let orderCode = makeQrOrderCode();
      for (let tries = 0; tries < 5; tries++) {
        const [dup] = await pool.execute('SELECT id FROM orders WHERE order_code=?', [orderCode]);
        if (!dup.length && !sessions[orderCode]) break;
        orderCode = makeQrOrderCode();
      }
      session = {
        orderCode,
        ownerKey,
        userId: req.user?.id || null,
        mode,
        amount,
        paid: amount === 0,
        paidAt: amount === 0 ? new Date().toISOString() : null,
        transactionRef: amount === 0 ? 'FREE-' + orderCode : null,
        consumed: false,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(now + 15 * 60 * 1000).toISOString()
      };
      sessions[orderCode] = session;
      await saveSessions();
    }

    return {
      ok: true,
      session: {
        orderCode: session.orderCode,
        amount: session.amount,
        paid: Boolean(session.paid),
        paidAt: session.paidAt || null,
        transactionRef: session.transactionRef || null,
        expiresAt: session.expiresAt,
        qrUrl: buildVietQrUrl(bank, session.amount, session.orderCode),
        fallbackQrUrl: bank.fallbackQrUrl,
        bank,
        hasSepayToken: Boolean(sepayApiToken)
      }
    };
  }

  async function getSessionStatus(req, codeParam, markOrderPaidFn = null) {
    const code = text(String(codeParam || ''), 40).toUpperCase();
    await syncSepayTransactions({ markOrderPaidFn });
    const sessions = await loadSessions();
    const s = sessions[code];
    fail(s && !s.consumed, 'Phiên mã QR đã hết hạn hoặc đã được đặt hàng.', undefined, 404);
    const ownerKey = ownerKeyFromReq(req);
    const allowedOwner = s.ownerKey === ownerKey || (req.user?.id && s.userId === req.user.id) || (!s.userId && req.user?.id);
    fail(allowedOwner, 'Bạn không có quyền truy cập phiên thanh toán này.', undefined, 403);
    if (!s.userId && req.user?.id) {
      s.userId = req.user.id;
      s.ownerKey = 'u:' + req.user.id;
      await saveSessions();
    }
    const { bank, sepayApiToken } = await loadGatewayConfig();
    return {
      ok: true,
      session: {
        orderCode: s.orderCode,
        amount: s.amount,
        paid: Boolean(s.paid),
        paidAt: s.paidAt || null,
        transactionRef: s.transactionRef || null,
        expiresAt: s.expiresAt,
        qrUrl: buildVietQrUrl(bank, s.amount, s.orderCode),
        fallbackQrUrl: bank.fallbackQrUrl,
        bank,
        hasSepayToken: Boolean(sepayApiToken)
      }
    };
  }

  async function consumeSessionForOrder(req, rawCode, expectedAmount, { allowUnpaid = false } = {}) {
    const code = text(String(rawCode || ''), 40).toUpperCase();
    fail(/^APX[A-Z0-9-]{6,40}$/.test(code), 'Mã đơn hàng QR không hợp lệ.');
    await syncSepayTransactions();
    const sessions = await loadSessions();
    const s = sessions[code];
    if (!s) {
      fail(allowUnpaid, 'Phiên thanh toán QR không tồn tại hoặc đã hết hạn. Vui lòng quét lại mã mới.', undefined, 409);
      return { orderCode: code, paid: false, transactionRef: null };
    }
    fail(!s.consumed, 'Mã đơn QR này đã được sử dụng.', undefined, 409);
    const ownerKey = ownerKeyFromReq(req);
    const allowedOwner = s.ownerKey === ownerKey || (req.user?.id && s.userId === req.user.id) || !s.userId;
    fail(allowedOwner, 'Mã thanh toán QR không thuộc phiên của bạn.', undefined, 403);

    if (s.paid) {
      fail(s.amount >= expectedAmount || (s.paidAmount && s.paidAmount >= expectedAmount), 'Tổng tiền đơn hàng đã thay đổi so với số tiền vừa chuyển khoản.', undefined, 409);
      s.consumed = true;
      s.consumedAt = new Date().toISOString();
      await saveSessions();
      return { orderCode: s.orderCode, paid: true, transactionRef: s.transactionRef || ('QR-' + s.orderCode) };
    }

    fail(allowUnpaid, 'Hệ thống chưa nhận được chuyển khoản với nội dung ' + s.orderCode + '. Vui lòng chuyển khoản để nút Đặt hàng ngay mở khóa, hoặc chọn Giữ đơn chờ thanh toán (10 phút).', undefined, 409);
    s.consumed = true;
    s.consumedAt = new Date().toISOString();
    await saveSessions();
    return { orderCode: s.orderCode, paid: false, transactionRef: null };
  }

  async function simulateTransfer(req, body = {}, markOrderPaidFn = null) {
    fail(req.user, 'Vui lòng đăng nhập để thực hiện.', undefined, 401);
    const rawCode = text(String(body?.orderCode || ''), 40).toUpperCase();
    fail(rawCode, 'Thiếu mã đơn hàng nội dung chuyển khoản.');

    const sessions = await loadSessions();
    let amount = Number(body?.amount || 0);
    if (sessions[rawCode] && !amount) amount = sessions[rawCode].amount;
    if (!amount) {
      const [ordRows] = await pool.execute('SELECT total_amount FROM orders WHERE order_code=?', [rawCode]);
      if (ordRows[0]) amount = Number(ordRows[0].total_amount);
    }
    fail(Number.isFinite(amount) && amount > 0, 'Số tiền giả lập chuyển khoản không hợp lệ.');

    const ref = 'VCBSIM-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
    await ingestTransactions([{
      ref,
      amountIn: Math.round(amount),
      content: `NGUYEN HUU GIA BAO CHUYEN KHOAN ${rawCode}`
    }], markOrderPaidFn);

    return { ok: true, transactionRef: ref, orderCode: rawCode, amount: Math.round(amount) };
  }

  async function handleSepayWebhook(req, markOrderPaidFn = null) {
    const { sepayApiToken } = await loadGatewayConfig();
    fail(sepayApiToken, 'Chưa cấu hình SEPAY_API_TOKEN trên máy chủ.', undefined, 503);
    const authHeader = String(req.get('Authorization') || '').trim();
    const m = authHeader.match(/^(?:Apikey|Bearer)\s+(.+)$/i);
    fail(m, 'Thiếu thông tin xác thực Webhook.', undefined, 401);
    const provided = Buffer.from(m[1].trim());
    const expected = Buffer.from(sepayApiToken);
    fail(provided.length === expected.length && crypto.timingSafeEqual(provided, expected), 'Mã xác thực Webhook không hợp lệ.', undefined, 401);

    const body = req.body || {};
    if (body.transferType && String(body.transferType).toLowerCase() !== 'in') {
      return { success: true, ignored: true };
    }
    const txId = String(body.id || body.referenceCode || '').trim();
    const amountIn = Math.round(Number(body.transferAmount ?? body.amount_in ?? 0));
    const content = String(body.content || body.transaction_content || body.description || '');
    fail(txId && amountIn > 0, 'Dữ liệu giao dịch Webhook không hợp lệ.');

    const matched = await ingestTransactions([{
      ref: 'SEPAY-' + txId,
      amountIn,
      content
    }], markOrderPaidFn);
    return { success: true, matched };
  }

  async function getAdminConfig(req) {
    await authorize(pool, req, 'admin.access');
    const { bank, sepayApiToken } = await loadGatewayConfig();
    return {
      ok: true,
      bank,
      hasSepayToken: Boolean(sepayApiToken),
      maskedToken: maskSecret(sepayApiToken),
      webhookPath: '/api/webhooks/sepay'
    };
  }

  async function saveAdminConfig(req, body = {}) {
    await authorize(pool, req, 'admin.access', true);
    const current = await readJsonSafe(configPath, {});
    const next = { ...current };
    if (body.accountNumber !== undefined) {
      const acc = text(String(body.accountNumber), 30).replace(/\s+/g, '');
      fail(/^\d{6,24}$/.test(acc), 'Số tài khoản ngân hàng chỉ gồm 6–24 chữ số.', 'accountNumber');
      next.accountNumber = acc;
    }
    if (body.accountName !== undefined) {
      const name = text(String(body.accountName), 120).toUpperCase();
      fail(name.length >= 3, 'Tên chủ tài khoản không hợp lệ.', 'accountName');
      next.accountName = name;
    }
    if (body.sepayApiToken !== undefined) {
      const tok = String(body.sepayApiToken || '').trim();
      fail(tok.length <= 256, 'API Token quá dài.', 'sepayApiToken');
      next.sepayApiToken = tok;
    }
    await writeJsonAtomic(configPath, next);
    lastSepaySyncAt = 0;
    return getAdminConfig(req);
  }

  function orderQrUrls(bank, amount, orderCode) {
    return {
      qrUrl: buildVietQrUrl(bank, amount, orderCode),
      fallbackQrUrl: bank.fallbackQrUrl
    };
  }

  return {
    DEFAULT_BANK,
    loadGatewayConfig,
    publicBankInfo,
    orderQrUrls,
    createOrRefreshSession,
    getSessionStatus,
    consumeSessionForOrder,
    simulateTransfer,
    handleSepayWebhook,
    syncSepayTransactions,
    getAdminConfig,
    saveAdminConfig
  };
}

module.exports = { paymentService, normTransferText, buildVietQrUrl };

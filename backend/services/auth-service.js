const crypto = require('node:crypto');
const { transaction } = require('../database/db');
const { HttpError, fail, token, digest, publicCode, person, email, text, password, hashPassword, verifyPassword, authorize, userDTO } = require('../security/index');
const audit = require('./audit-service');
const { TIERS, hasTierColumn } = require('./tier-service');

function authService(pool, carts, options, addresses = null) {
  async function session(db, req, res, user, remember) {
    const value = token(), days = remember ? 30 : 1;
    await db.execute('INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? DAY))', [user.id, digest(value), days]);
    if (req.sessionHash) await db.execute('UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE token_hash=?', [req.sessionHash]);
    res.cookie('apex_sid', value, { ...req.cookieOptions, ...(remember ? { maxAge: days * 86400000 } : {}) });
  }
  async function register(req, res, body) {
    const profile = person({ ...body, address: '' }), mail = email(body.email), secret = password(body.password), encoded = await hashPassword(secret);
    return transaction(pool, async db => {
      const [exists] = await db.execute("SELECT email, phone, status FROM users WHERE email=? OR (phone=? AND status<>'deleted') FOR UPDATE", [mail, profile.phone]);
      fail(!exists.some(r => r.email === mail), 'Email này đã được đăng ký.', 'email', 409);
      fail(!exists.some(r => r.phone === profile.phone && r.status !== 'deleted'), 'Số điện thoại này đã được đăng ký.', 'phone', 409);
      const [result] = await db.execute('INSERT INTO users(public_code,role_code,full_name,email,phone,password_hash) VALUES(?,?,?,?,?,?)', [publicCode('u'), 'user', profile.name, mail, profile.phone, encoded]);
      const [rows] = await db.execute('SELECT * FROM users WHERE id=?', [result.insertId]);
      const u = rows[0]; await carts.merge(db, req, u); await session(db, req, res, u, false);
      await audit.record(db,u,'create','users',u.public_code,u.full_name,null,audit.userSnapshot(u));
      return { ok: true, user: userDTO(u) };
    });
  }
  async function login(req, res, body) {
    const id = text(body.identifier || '', 254).toLowerCase();
    fail(id && typeof body.password === 'string', 'Vui lòng nhập tài khoản và mật khẩu.');
    const [rows] = await pool.execute('SELECT * FROM users WHERE (email=? OR username=?) AND status<>\'deleted\' LIMIT 1', [id, id]);
    const u = rows[0];
    fail(u && await verifyPassword(body.password, u.password_hash), 'Sai tài khoản hoặc mật khẩu.', undefined, 401);
    fail(u.status === 'active', 'Tài khoản đã bị khóa.', undefined, 403);
    return transaction(pool, async db => {
      const [locked] = await db.execute('SELECT * FROM users WHERE id=? FOR UPDATE', [u.id]);
      fail(locked[0].status === 'active' && locked[0].password_hash === u.password_hash, 'Tài khoản đã thay đổi. Vui lòng đăng nhập lại.', undefined, 401);
      await carts.merge(db, req, locked[0]); await session(db, req, res, locked[0], body.remember === true);
      return { ok: true, user: userDTO(locked[0]) };
    });
  }
  async function logout(req, res) {
    if (req.sessionHash) await pool.execute('UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE token_hash=?', [req.sessionHash]);
    res.clearCookie('apex_sid', req.cookieOptions);
  }
  async function profile(req, body) {
    const data = person(body);
    await transaction(pool, async db => {
      const u = await authorize(db, req, 'profile.edit', true);
      const [dupPhone] = await db.execute("SELECT id FROM users WHERE phone=? AND id<>? AND status<>'deleted' LIMIT 1 FOR UPDATE", [data.phone, u.id]);
      fail(!dupPhone.length, 'Số điện thoại này đã được sử dụng bởi tài khoản khác.', 'phone', 409);
      await db.execute('UPDATE users SET full_name=?,phone=?,default_address=? WHERE id=?', [data.name, data.phone, data.address, u.id]);
      if (addresses) await addresses.syncFromProfile(db, u, data);
      await audit.record(db,u,'update','users',u.public_code,u.full_name,audit.userSnapshot(u),
        audit.userSnapshot({...u,full_name:data.name,phone:data.phone,default_address:data.address}));
    });
  }
  async function changePassword(req, body) {
    const next = password(body.newPassword);
    fail(next !== body.oldPassword, 'Mật khẩu mới phải khác mật khẩu hiện tại.', 'newPassword');
    await transaction(pool, async db => {
      const u = await authorize(db, req, 'profile.edit', true);
      fail(await verifyPassword(body.oldPassword, u.password_hash), 'Mật khẩu hiện tại không đúng.', 'oldPassword');
      await db.execute('UPDATE users SET password_hash=? WHERE id=?', [await hashPassword(next), u.id]);
      await db.execute('UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND token_hash<>? AND revoked_at IS NULL', [u.id, req.sessionHash]);
      await db.execute('UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP(3) WHERE user_id=? AND used_at IS NULL', [u.id]);
      await audit.record(db,u,'password_change','users',u.public_code,u.full_name,null,{password_changed:true});
    });
  }
  const resetDigest = (mail, code) => crypto.createHmac('sha256', options.resetSecret).update(mail + ':' + code).digest();
  async function requestReset(body) {
    fail(options.demoResetCodes, 'Chưa cấu hình dịch vụ gửi mã khôi phục.', undefined, 503);
    const mail = email(body.email), code = String(crypto.randomInt(100000, 1000000));
    await transaction(pool, async db => {
      const [rows] = await db.execute("SELECT * FROM users WHERE email=? AND status='active' FOR UPDATE", [mail]);
      fail(rows[0], 'Email chưa đăng ký hoặc tài khoản không hoạt động.', 'email');
      await db.execute('UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP(3) WHERE user_id=? AND used_at IS NULL', [rows[0].id]);
      await db.execute('INSERT INTO password_reset_tokens(user_id,token_hash,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE))', [rows[0].id, resetDigest(mail, code)]);
    });
    return { ok: true, email: mail, code, mode: 'local-demo' };
  }
  async function reset(body) {
    const mail = email(body.email), code = text(body.code || '', 6), next = password(body.newPassword);
    fail(/^\d{6}$/.test(code), 'Mã xác nhận gồm 6 chữ số.', 'code');
    const result = await transaction(pool, async db => {
      const [users] = await db.execute("SELECT * FROM users WHERE email=? AND status='active' FOR UPDATE", [mail]);
      if (!users[0]) return { ok: false, expired: true, msg: 'Yêu cầu không hợp lệ hoặc đã hết hạn.', field: 'code' };
      const u = users[0];
      const [tokens] = await db.execute('SELECT * FROM password_reset_tokens WHERE user_id=? AND used_at IS NULL ORDER BY id DESC LIMIT 1 FOR UPDATE', [u.id]);
      const r = tokens[0];
      if (!r || r.expires_at <= new Date() || r.attempts >= 5) return { ok: false, expired: true, msg: 'Mã xác nhận đã hết hạn.', field: 'code' };
      if (!crypto.timingSafeEqual(r.token_hash, resetDigest(mail, code))) {
        const attempts = r.attempts + 1;
        await db.execute('UPDATE password_reset_tokens SET attempts=?,used_at=IF(? >= 5,UTC_TIMESTAMP(3),NULL) WHERE id=?', [attempts, attempts, r.id]);
        return { ok: false, expired: attempts >= 5, msg: `Mã không đúng. Còn ${5 - attempts} lần thử.`, field: 'code' };
      }
      await db.execute('UPDATE users SET password_hash=? WHERE id=?', [await hashPassword(next), u.id]);
      await db.execute('UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP(3) WHERE user_id=? AND used_at IS NULL', [u.id]);
      await db.execute('UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND revoked_at IS NULL', [u.id]);
      await audit.record(db,null,'password_reset','users',u.public_code,u.full_name,null,{password_changed:true});
      return { ok: true };
    });
    if (!result.ok) throw new HttpError(400, result.msg, result.field, { expired: result.expired });
    return result;
  }
  // Admin tạo tài khoản và sửa thông tin liên hệ.
  async function uniqueContact(db, mail, phone, exceptId = 0) {
    const [rows] = await db.execute("SELECT email, phone, status FROM users WHERE id<>? AND (email=? OR (phone=? AND status<>'deleted')) FOR UPDATE", [exceptId, mail, phone]);
    fail(!rows.some(r => r.email === mail), 'Email này đã được đăng ký.', 'email', 409);
    fail(!rows.some(r => r.phone === phone && r.status !== 'deleted'), 'Số điện thoại này đã được đăng ký.', 'phone', 409);
  }
  async function createUser(req, body) {
    await authorize(pool, req, 'user.manage');
    const profile = person({ ...body, address: '' }), mail = email(body.email), secret = password(body.password);
    fail(['user', 'staff', 'shipper', 'admin'].includes(body.role), 'Vai trò không hợp lệ.', 'role');
    const encoded = await hashPassword(secret);
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'user.manage', true);
      await uniqueContact(db, mail, profile.phone);
      const [result] = await db.execute('INSERT INTO users(public_code,role_code,full_name,email,phone,password_hash) VALUES(?,?,?,?,?,?)',
        [publicCode('u'), body.role, profile.name, mail, profile.phone, encoded]);
      const [[u]] = await db.execute('SELECT * FROM users WHERE id=?', [result.insertId]);
      await audit.record(db, actor, 'create', 'users', u.public_code, u.full_name, null, audit.userSnapshot(u));
      return { ok: true, user: userDTO(u) };
    });
  }
  async function updateUser(req, code, body) {
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'user.manage', true);
      const [users] = await db.execute("SELECT * FROM users WHERE public_code=? AND status<>'deleted' FOR UPDATE", [code]);
      const u = users[0]; fail(u, 'Tài khoản không tồn tại.', undefined, 404);
      const profile = person({ name: body.name, phone: body.phone, address: '' }), mail = email(body.email);
      await uniqueContact(db, mail, profile.phone, u.id);
      await db.execute('UPDATE users SET full_name=?, email=?, phone=? WHERE id=?', [profile.name, mail, profile.phone, u.id]);
      // Mã khôi phục đã gửi cho email cũ không còn giá trị.
      if (mail !== u.email) await db.execute('UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP(3) WHERE user_id=? AND used_at IS NULL', [u.id]);
      const [[after]] = await db.execute('SELECT * FROM users WHERE id=?', [u.id]);
      await audit.record(db, actor, 'update', 'users', u.public_code, after.full_name, audit.userSnapshot(u), audit.userSnapshot(after));
      return { ok: true };
    });
  }
  async function manageUser(req, code, body) {
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'user.manage', true);
      const [users] = await db.execute("SELECT * FROM users WHERE public_code=? AND status<>'deleted' FOR UPDATE", [code]);
      const u = users[0]; fail(u, 'Tài khoản không tồn tại.', undefined, 404);
      if (body.action === 'password') {
        const next = password(body.newPassword);
        await db.execute('UPDATE users SET password_hash=? WHERE id=?', [await hashPassword(next), u.id]);
        await db.execute('UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP(3) WHERE user_id=? AND used_at IS NULL', [u.id]);
        if (u.id === actor.id && req.sessionHash) {
          await db.execute('UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND token_hash<>? AND revoked_at IS NULL', [u.id, req.sessionHash]);
        } else {
          await db.execute('UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND revoked_at IS NULL', [u.id]);
        }
        await audit.record(db, actor, 'admin_password_reset', 'users', u.public_code, u.full_name, null, { password_changed: true });
        return { ok: true };
      }
      fail(u.id !== actor.id, 'Bạn không thể thay đổi quyền, khóa hoặc xóa chính mình.');
      // Đổi hạng không thu hồi phiên: khách vẫn đăng nhập, giá mới áp dụng ngay.
      if (body.action === 'tier') {
        fail(u.role_code === 'user', 'Chỉ tài khoản khách hàng mới có hạng.');
        fail(body.tier === null || (Number.isInteger(body.tier) && body.tier >= 0 && body.tier < TIERS.length), 'Hạng không hợp lệ.');
        fail(await hasTierColumn(db), 'Chưa bật chỉnh hạng. Hãy chạy database/10_customer_tier.sql trong MySQL Workbench.', undefined, 409);
        await db.execute('UPDATE users SET tier_override=? WHERE id=?', [body.tier, u.id]);
        const [changed] = await db.execute('SELECT * FROM users WHERE id=?', [u.id]);
        await audit.record(db, actor, 'update', 'users', u.public_code, u.full_name, audit.userSnapshot(u), audit.userSnapshot(changed[0]));
        return { ok: true };
      }
      if (body.action === 'role') {
        fail(['user', 'staff', 'shipper', 'admin'].includes(body.role), 'Vai trò không hợp lệ.');
        await db.execute('UPDATE users SET role_code=? WHERE id=?', [body.role, u.id]);
        if (body.role !== 'user') await db.execute('DELETE FROM carts WHERE user_id=?', [u.id]);
      } else if (body.action === 'status') {
        fail(['active', 'locked'].includes(body.status), 'Trạng thái không hợp lệ.');
        await db.execute('UPDATE users SET status=? WHERE id=?', [body.status, u.id]);
      } else if (body.action === 'delete') {
        await db.execute("UPDATE users SET status='deleted' WHERE id=?", [u.id]);
        await db.execute('DELETE FROM carts WHERE user_id=?', [u.id]);
      } else throw new HttpError(400, 'Thao tác không hợp lệ.');
      await db.execute('UPDATE user_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND revoked_at IS NULL', [u.id]);
      const [updated]=await db.execute('SELECT * FROM users WHERE id=?',[u.id]);
      await audit.record(db,actor,body.action==='delete'?'delete':'update','users',u.public_code,u.full_name,audit.userSnapshot(u),audit.userSnapshot(updated[0]));
    });
  }
  return { register, login, logout, profile, changePassword, requestReset, reset, manageUser, createUser, updateUser };
}
module.exports = { authService };

// Quản lý danh mục và thương hiệu. Quyền: product.manage. Mọi thay đổi ghi vào audit_logs.
const crypto = require('node:crypto');
const { transaction } = require('../database/db');
const { fail, authorize, text } = require('../security/index');
const audit = require('./audit-service');

const ICONS = ['fa-medal', 'fa-shoe-prints', 'fa-shirt', 'fa-dumbbell', 'fa-bag-shopping', 'fa-futbol', 'fa-person-swimming',
  'fa-table-tennis-paddle-ball', 'fa-bicycle', 'fa-person-running', 'fa-spa', 'fa-hand-fist', 'fa-bolt', 'fa-shield-heart',
  'fa-golf-ball-tee', 'fa-mountain-sun'];

const slug = value => String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'dm-' + crypto.randomBytes(3).toString('hex');
const recordId = value => { const id = Number(value); fail(Number.isSafeInteger(id) && id > 0, 'Mã dữ liệu không hợp lệ.'); return id; };
const categorySnap = c => c ? { name: c.name, description: c.description, icon: c.icon, parent_id: c.parent_id, is_active: Boolean(c.is_active) } : null;

// Số sản phẩm tính cả danh mục con.
async function categoryUsage(db, id) {
  const [[row]] = await db.execute(`SELECT
      (SELECT COUNT(*) FROM categories WHERE parent_id=?) AS children,
      COUNT(p.id) AS allProducts,
      COALESCE(SUM(p.status='active'),0) AS activeProducts
    FROM categories c LEFT JOIN products p ON p.category_id=c.id WHERE c.id=? OR c.parent_id=?`, [id, id, id]);
  return { children: Number(row.children), allProducts: Number(row.allProducts), activeProducts: Number(row.activeProducts) };
}

async function adminCatalog(db) {
  const [categories] = await db.query('SELECT * FROM categories ORDER BY COALESCE(parent_id,id), parent_id IS NOT NULL, sort_order, id');
  const list = [];
  for (const c of categories) {
    list.push({ id: c.id, parentId: c.parent_id, name: c.name, description: c.description, icon: c.icon, isActive: Boolean(c.is_active), ...await categoryUsage(db, c.id) });
  }
  const [brands] = await db.query(`SELECT b.id, b.name, COUNT(p.id) AS allProducts, COALESCE(SUM(p.status='active'),0) AS activeProducts
    FROM brands b LEFT JOIN products p ON p.brand_id=b.id GROUP BY b.id, b.name ORDER BY b.name`);
  return { categories: list, brands: brands.map(b => ({ id: b.id, name: b.name, allProducts: Number(b.allProducts), activeProducts: Number(b.activeProducts) })), icons: ICONS };
}

function catalogService(pool) {
  async function saveCategory(req, idParam, body) {
    const name = text(body.name || '', 120), description = text(body.description || '', 500);
    const icon = ICONS.includes(body.icon) ? body.icon : 'fa-medal', isActive = body.isActive !== false;
    fail(name.length >= 2, 'Tên danh mục cần ít nhất 2 ký tự.', 'name');
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'product.manage', true);
      let current = null, parent = null;
      if (idParam !== null) {
        const [rows] = await db.execute('SELECT * FROM categories WHERE id=? FOR UPDATE', [recordId(idParam)]);
        current = rows[0]; fail(current, 'Danh mục không tồn tại.', undefined, 404);
      }
      const parentId = current ? current.parent_id : (body.parentId ? recordId(body.parentId) : null);
      if (parentId) {
        const [rows] = await db.execute('SELECT * FROM categories WHERE id=? AND parent_id IS NULL FOR UPDATE', [parentId]);
        parent = rows[0]; fail(parent, 'Danh mục cha không hợp lệ.', 'parentId');
      }
      const [dup] = await db.execute('SELECT id FROM categories WHERE parent_id <=> ? AND LOWER(name)=LOWER(?) AND id<>?', [parentId, name, current?.id || 0]);
      fail(!dup.length, 'Tên danh mục này đã tồn tại.', 'name', 409);
      if (current && current.is_active && !isActive) {
        const usage = await categoryUsage(db, current.id);
        fail(!usage.activeProducts, `Còn ${usage.activeProducts} sản phẩm đang bán trong danh mục. Hãy chuyển hoặc xóa sản phẩm trước khi ẩn.`, undefined, 409);
      }
      let id = current?.id;
      if (current) {
        await db.execute('UPDATE categories SET name=?,description=?,icon=?,is_active=? WHERE id=?', [name, description, icon, isActive, id]);
      } else {
        const base = (parent ? parent.code.slice(0, 24) + '.' : '') + slug(name);
        let code = base;
        for (let n = 2; n < 100; n++) {
          const [used] = await db.execute('SELECT id FROM categories WHERE code=?', [code]);
          if (!used.length) break;
          code = base.slice(0, 45) + '-' + n;
        }
        const [[order]] = await db.execute('SELECT COALESCE(MAX(sort_order),0)+1 AS next FROM categories WHERE parent_id <=> ?', [parentId]);
        const [result] = await db.execute('INSERT INTO categories(parent_id,code,name,description,icon,sort_order,is_active) VALUES(?,?,?,?,?,?,?)',
          [parentId, code, name, description, icon, order.next, isActive]);
        id = result.insertId;
      }
      const [[saved]] = await db.execute('SELECT * FROM categories WHERE id=?', [id]);
      await audit.record(db, actor, current ? 'update' : 'create', 'categories', id, name, categorySnap(current), categorySnap(saved));
      return { ok: true, id };
    });
  }
  async function removeCategory(req, idParam) {
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'product.manage', true);
      const [rows] = await db.execute('SELECT * FROM categories WHERE id=? FOR UPDATE', [recordId(idParam)]);
      const current = rows[0]; fail(current, 'Danh mục không tồn tại.', undefined, 404);
      const usage = await categoryUsage(db, current.id);
      fail(!usage.children, 'Danh mục còn danh mục con. Hãy xóa danh mục con trước.', undefined, 409);
      fail(!usage.allProducts, 'Danh mục đã có sản phẩm (kể cả sản phẩm đã xóa) nên không xóa hẳn được. Bạn có thể ẩn danh mục.', undefined, 409);
      await db.execute('DELETE FROM categories WHERE id=?', [current.id]);
      await audit.record(db, actor, 'delete', 'categories', current.id, current.name, categorySnap(current), null);
    });
  }
  async function saveBrand(req, idParam, body) {
    const name = text(body.name || '', 100);
    fail(name, 'Vui lòng nhập tên thương hiệu.', 'name');
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'product.manage', true);
      let current = null;
      if (idParam !== null) {
        const [rows] = await db.execute('SELECT * FROM brands WHERE id=? FOR UPDATE', [recordId(idParam)]);
        current = rows[0]; fail(current, 'Thương hiệu không tồn tại.', undefined, 404);
      }
      const [dup] = await db.execute('SELECT id FROM brands WHERE LOWER(name)=LOWER(?) AND id<>?', [name, current?.id || 0]);
      fail(!dup.length, 'Thương hiệu này đã tồn tại.', 'name', 409);
      let id = current?.id;
      if (current) await db.execute('UPDATE brands SET name=? WHERE id=?', [name, id]);
      else { const [result] = await db.execute('INSERT INTO brands(name) VALUES(?)', [name]); id = result.insertId; }
      await audit.record(db, actor, current ? 'update' : 'create', 'brands', id, name, current ? { name: current.name } : null, { name });
      return { ok: true, id };
    });
  }
  async function removeBrand(req, idParam) {
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'product.manage', true);
      const [rows] = await db.execute('SELECT * FROM brands WHERE id=? FOR UPDATE', [recordId(idParam)]);
      const current = rows[0]; fail(current, 'Thương hiệu không tồn tại.', undefined, 404);
      const [[usage]] = await db.execute('SELECT COUNT(*) AS n FROM products WHERE brand_id=?', [current.id]);
      fail(!Number(usage.n), 'Thương hiệu đã gắn với sản phẩm (kể cả sản phẩm đã xóa) nên không xóa được.', undefined, 409);
      await db.execute('DELETE FROM brands WHERE id=?', [current.id]);
      await audit.record(db, actor, 'delete', 'brands', current.id, current.name, { name: current.name }, null);
    });
  }
  return { saveCategory, removeCategory, saveBrand, removeBrand };
}
module.exports = { catalogService, adminCatalog, ICONS };

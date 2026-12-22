// Business history uses explicit safe snapshots, never request bodies or secret columns.
const { authorize, fail } = require('../security/index');

const userSnapshot = u => u ? Object.fromEntries(['public_code','full_name','email','phone','default_address','role_code','status','tier_override'].map(k => [k,u[k]])) : null;

async function productSnapshot(db, id) {
  // Locking reads see the latest committed row, even if the transaction already has an older RR snapshot.
  const [rows] = await db.execute(`SELECT public_code,name,description,price,old_price,option_label,
    main_image_url,featured,status,brand_id,category_id FROM products WHERE id=? FOR UPDATE`,[id]);
  if (!rows[0]) return null;
  const {brand_id,category_id,...product}=rows[0];
  const [[meta]]=await db.execute('SELECT b.name AS brand,c.code AS category FROM brands b CROSS JOIN categories c WHERE b.id=? AND c.id=?',[brand_id,category_id]);
  const [variants] = await db.execute(`SELECT v.sku,o.value AS option_value,c.name AS color_name,c.image_url,v.stock
    FROM product_variants v JOIN product_options o ON o.id=v.option_id JOIN product_colors c ON c.id=v.color_id
    WHERE v.product_id=? AND v.is_active=TRUE ORDER BY v.id FOR UPDATE`,[id]);
  return {...product,...meta,variants};
}
async function cartSnapshot(db,id) {
  const [rows] = await db.execute('SELECT coupon_id FROM carts WHERE id=? FOR UPDATE',[id]);
  if (!rows[0]) return null;
  const [currentItems]=await db.execute('SELECT variant_id,quantity FROM cart_items WHERE cart_id=? ORDER BY variant_id FOR UPDATE',[id]);
  const [items] = await db.execute(`SELECT ci.variant_id,p.public_code AS product_code,p.name AS product_name,
    o.value AS option_value,c.name AS color_name,ci.quantity FROM cart_items ci
    JOIN product_variants v ON v.id=ci.variant_id JOIN products p ON p.id=v.product_id
    JOIN product_options o ON o.id=v.option_id JOIN product_colors c ON c.id=v.color_id
    WHERE ci.cart_id=? ORDER BY ci.variant_id`,[id]);
  // Names are descriptive metadata; quantities must use the current locked rows.
  return {...rows[0],items:currentItems.map(item=>({...items.find(i=>i.variant_id===item.variant_id),...item}))};
}
async function record(db, actor, action, entityType, entityId, label, before, after) {
  const keys = new Set([...Object.keys(before || {}),...Object.keys(after || {})]);
  const changes = [...keys].filter(k => JSON.stringify(before?.[k] ?? null)!==JSON.stringify(after?.[k] ?? null))
    .map(field => ({field,before:before?.[field] ?? null,after:after?.[field] ?? null}));
  if (!changes.length) return;
  await db.execute(`INSERT INTO audit_logs(actor_id,actor_name,action,entity_type,entity_id,entity_label,before_data,after_data,changes)
    VALUES(?,?,?,?,?,?,?,?,?)`,[actor?.id || null,actor?.full_name || 'Khách / yêu cầu khôi phục',action,entityType,String(entityId),String(label).slice(0,255),
    before===null ? null : JSON.stringify(before),after===null ? null : JSON.stringify(after),JSON.stringify(changes)]);
}
async function list(pool,req) {
  const actor=await authorize(pool,req,'audit.view');
  fail(actor.role_code==='admin','Chỉ Admin được xem nhật ký.',undefined,403);
  const type=req.query.type || '',before=req.query.before || '';
  fail(typeof type==='string' && ['', 'products','users','carts','orders','vouchers','categories','brands','reviews'].includes(type),'Nhóm lịch sử không hợp lệ.');
  fail(!before || (typeof before==='string' && /^[1-9]\d{0,18}$/.test(before)),'Mốc phân trang không hợp lệ.');
  const where=[],values=[];
  if (type) {where.push('entity_type=?');values.push(type);}
  if (before) {where.push('id<?');values.push(before);}
  const [rows]=await pool.execute(`SELECT CAST(id AS CHAR) AS id,actor_id,actor_name,action,entity_type,entity_id,
    entity_label,before_data,after_data,changes,created_at FROM audit_logs
    ${where.length?'WHERE '+where.join(' AND '):''} ORDER BY audit_logs.id DESC LIMIT 51`,values);
  return {ok:true,logs:rows.slice(0,50),next:rows.length>50?rows[49].id:null};
}
module.exports={record,userSnapshot,productSnapshot,cartSnapshot,list};

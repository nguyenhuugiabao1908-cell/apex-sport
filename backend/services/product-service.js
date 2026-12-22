const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {transaction}=require('../database/db');
const {fail,authorize,text,publicCode}=require('../security/index');
const audit=require('./audit-service');

function slugifyVi(str) {
  const s = String(str || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
  return s || ('dm-' + crypto.randomBytes(3).toString('hex'));
}

function inferCategoryVisuals(catName) {
  const n = slugifyVi(catName).replace(/-/g, ' ');
  if (/\b(boi|lan|kinh boi|ao boi)\b/.test(n)) return { icon: 'fa-person-swimming', desc: 'Trang phục và dụng cụ bơi lội chính hãng' };
  if (/\b(pickleball|cau long|tennis|bong ban|vot)\b/.test(n)) return { icon: 'fa-table-tennis-paddle-ball', desc: 'Vợt, bóng và phụ kiện thi đấu chuyên nghiệp' };
  if (/\b(xe dap|dap xe|dua xe)\b/.test(n)) return { icon: 'fa-bicycle', desc: 'Trang bị và phụ kiện xe đạp thể thao' };
  if (/\b(vo|boxing|muay|karate|taekwondo|gang)\b/.test(n)) return { icon: 'fa-hand-fist', desc: 'Dụng cụ tập luyện và bảo hộ võ thuật' };
  if (/\b(yoga|pilates|tham)\b/.test(n)) return { icon: 'fa-spa', desc: 'Thảm tập và dụng cụ Yoga - Pilates' };
  if (/\b(chay|trail|marathon)\b/.test(n)) return { icon: 'fa-person-running', desc: 'Trang bị chuyên dụng cho chạy bộ & marathon' };
  if (/\b(bong da|futsal|bong ro|bong chuyen)\b/.test(n)) return { icon: 'fa-futbol', desc: 'Bóng thi đấu và trang bị sân bãi' };
  if (/\b(dinh duong|whey|protein|thuc pham|gel)\b/.test(n)) return { icon: 'fa-bolt', desc: 'Dinh dưỡng và năng lượng thể thao' };
  if (/\b(bao ho|dai|bang|phuc hoi)\b/.test(n)) return { icon: 'fa-shield-heart', desc: 'Phụ kiện bảo hộ và hỗ trợ vận động' };
  if (/\b(golf)\b/.test(n)) return { icon: 'fa-golf-ball-tee', desc: 'Gậy, bóng và phụ kiện Golf cao cấp' };
  if (/\b(cam trai|leo nui|outdoor|da ngoai)\b/.test(n)) return { icon: 'fa-mountain-sun', desc: 'Trang bị dã ngoại và leo núi ngoài trời' };
  return { icon: 'fa-medal', desc: 'Sản phẩm thể thao chính hãng tại APEX SPORT' };
}

const GOOD_NEW_RATINGS = [4.6, 4.7, 4.7, 4.8, 4.8, 4.9];

function productService(pool, uploadDir) {
  async function image(value) {
    if (!value) return null;
    fail(typeof value==='string', 'Ảnh không hợp lệ.');
    if (value.startsWith('/uploads/')) {
      fail(/^\/uploads\/[a-f0-9-]+\.(jpg|png|webp)$/.test(value), 'Đường dẫn ảnh không hợp lệ.');return value;
    }
    if (!value.startsWith('data:')) {
      fail(value.length<=2048, 'URL ảnh quá dài.');
      let url;try{url=new URL(value);}catch{fail(false,'URL ảnh không hợp lệ.');}
      fail(['https:','http:'].includes(url.protocol), 'URL ảnh chỉ hỗ trợ HTTP/HTTPS.');return url.href;
    }
    const match=value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$/);
    fail(match,'Ảnh phải là JPEG, PNG hoặc WebP.');
    const bytes=Buffer.from(match[2],'base64');fail(bytes.length>0 && bytes.length<=10*1024*1024,'Ảnh vượt giới hạn 10MB.');
    const kind=match[1];
    fail((kind==='jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)||
      (kind==='png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))||
      (kind==='webp'&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'),'Nội dung tệp không đúng định dạng ảnh.');
    const name=crypto.randomUUID()+'.'+(kind==='jpeg'?'jpg':kind);
    await fs.mkdir(uploadDir,{recursive:true});
    await fs.writeFile(path.join(uploadDir,name),bytes,{flag:'wx'});return '/uploads/'+name;
  }
  function list(value) {
    fail(Array.isArray(value)&&value.length<=30,'Danh sách quy cách hoặc màu không hợp lệ.');
    const result=[];const seen=new Set();
    for(const item of value){const v=text(item,80);fail(v,'Quy cách hoặc màu không được rỗng.');const key=v.toLocaleLowerCase('vi');if(!seen.has(key)){seen.add(key);result.push(v);}}
    return result.length?result:[''];
  }
  async function save(req,code,body) {
    await authorize(pool,req,'product.manage');
    const name=text(body.name,255),brand=text(body.brand,100),category=text(body.category,120),sub=text(body.sub||'',120);
    fail(name.length>=3,'Tên sản phẩm cần ít nhất 3 ký tự.','name');fail(brand,'Vui lòng nhập thương hiệu.','brand');
    fail(category,'Vui lòng chọn hoặc nhập danh mục sản phẩm.','category');
    const price=Number(body.price),old=body.oldPrice?Number(body.oldPrice):null;
    fail(Number.isSafeInteger(price)&&price>0&&price<=1000000000000,'Giá bán phải là số nguyên dương.','price');
    fail(old===null||(Number.isSafeInteger(old)&&old>=price&&old<=1000000000000),'Giá gốc phải lớn hơn hoặc bằng giá bán.','oldPrice');
    const options=list(body.options||[]),colors=list(body.colors||[]);fail(options.length*colors.length<=300,'Tối đa 300 tổ hợp size/màu cho một sản phẩm.');
    let variantStockMap=null,stock=0;
    if(body.variantStocks!==undefined&&body.variantStocks!==null){
      fail(Array.isArray(body.variantStocks)&&body.variantStocks.length<=300,'Bảng tồn kho phân loại không hợp lệ.','stock');
      variantStockMap=new Map();
      for(const item of body.variantStocks){
        fail(item&&typeof item==='object'&&!Array.isArray(item),'Dữ liệu tồn kho phân loại không hợp lệ.','stock');
        const optKey=text(String(item.option??''),80).toLocaleLowerCase('vi');
        const colKey=text(String(item.color??''),80).toLocaleLowerCase('vi');
        const vStock=Number(item.stock);
        fail(Number.isSafeInteger(vStock)&&vStock>=0&&vStock<=1000000,'Tồn kho từng phân loại phải là số nguyên từ 0 đến 1.000.000.','stock');
        variantStockMap.set(optKey+'||'+colKey,vStock);
      }
      for(const oVal of options){
        for(const cVal of colors){
          const k=oVal.toLocaleLowerCase('vi')+'||'+cVal.toLocaleLowerCase('vi');
          stock+=(variantStockMap.get(k)??0);
        }
      }
      fail(Number.isSafeInteger(stock)&&stock>=0&&stock<=300000000,'Tổng tồn kho vượt giới hạn cho phép.','stock');
    }else{
      stock=Number(body.stock);
      fail(Number.isSafeInteger(stock)&&stock>=0&&stock<=1000000,'Tồn kho phải là số nguyên từ 0 đến 1.000.000.','stock');
    }
    const description=text(body.description||'',20000),label=text(body.optLabel||'',80);
    const primary=await image(body.image||'');const colorImages={};
    for(const color of colors) if(color && body.colorImages?.[color])colorImages[color]=await image(body.colorImages[color]);
    return transaction(pool,async db=>{
      const actor=await authorize(db,req,'product.manage',true);
      // Tìm hoặc tự động tạo mới danh mục cha (tương tự như Thương hiệu)
      const [parents]=await db.execute(
        'SELECT * FROM categories WHERE parent_id IS NULL AND (code=? OR LOWER(name)=LOWER(?)) ORDER BY is_active DESC, id LIMIT 1 FOR UPDATE',
        [category,category]
      );
      let parentCat=parents[0];
      if(!parentCat){
        const baseSlug=slugifyVi(category);
        let candidateCode=baseSlug;
        for(let n=2;n<100;n++){
          const [dup]=await db.execute('SELECT id FROM categories WHERE code=?',[candidateCode]);
          if(!dup[0])break;
          candidateCode=baseSlug.slice(0,26)+'-'+n;
        }
        const [[ord]]=await db.query('SELECT COALESCE(MAX(sort_order),0)+1 AS next_ord FROM categories WHERE parent_id IS NULL');
        const vis=inferCategoryVisuals(category);
        const [ins]=await db.execute(
          'INSERT INTO categories(parent_id,code,name,description,icon,sort_order,is_active) VALUES(NULL,?,?,?,?,?,TRUE)',
          [candidateCode,category,vis.desc,vis.icon,ord.next_ord]
        );
        parentCat={id:ins.insertId,code:candidateCode,name:category};
      }else if(!parentCat.is_active){
        await db.execute('UPDATE categories SET is_active=TRUE WHERE id=?',[parentCat.id]);
      }

      let targetCategoryId=parentCat.id;
      if(sub){
        const subFullCode=parentCat.code+'.'+sub;
        const [children]=await db.execute(
          'SELECT * FROM categories WHERE parent_id=? AND (code=? OR code=? OR LOWER(name)=LOWER(?)) ORDER BY is_active DESC, id LIMIT 1 FOR UPDATE',
          [parentCat.id,subFullCode,sub,sub]
        );
        let childCat=children[0];
        if(!childCat){
          const subSlug=slugifyVi(sub).replace(/\./g,'-');
          let childCode=(parentCat.code+'.'+subSlug).slice(0,48);
          for(let n=2;n<100;n++){
            const [dup]=await db.execute('SELECT id FROM categories WHERE code=?',[childCode]);
            if(!dup[0])break;
            childCode=(parentCat.code+'.'+subSlug.slice(0,14)+'-'+n).slice(0,48);
          }
          const [[ord]]=await db.execute('SELECT COALESCE(MAX(sort_order),0)+1 AS next_ord FROM categories WHERE parent_id=?',[parentCat.id]);
          const [ins]=await db.execute(
            'INSERT INTO categories(parent_id,code,name,description,icon,sort_order,is_active) VALUES(?,?,?,?,?,?,TRUE)',
            [parentCat.id,childCode,sub,'','',ord.next_ord]
          );
          childCat={id:ins.insertId,code:childCode,name:sub};
        }else if(!childCat.is_active){
          await db.execute('UPDATE categories SET is_active=TRUE WHERE id=?',[childCat.id]);
        }
        targetCategoryId=childCat.id;
      }

      await db.execute('INSERT IGNORE INTO brands(name) VALUES(?)',[brand]);
      const [brands]=await db.execute('SELECT id FROM brands WHERE name=?',[brand]);
      let p;
      if(code){const [rows]=await db.execute("SELECT * FROM products WHERE public_code=? AND status='active' FOR UPDATE",[code]);p=rows[0];fail(p,'Sản phẩm không còn tồn tại.',undefined,404);}
      const before=p?await audit.productSnapshot(db,p.id):null;
      if(!p){
        const initRating=GOOD_NEW_RATINGS[crypto.randomInt(0,GOOD_NEW_RATINGS.length)];
        const initSold=crypto.randomInt(28,79);
        const [result]=await db.execute('INSERT INTO products(public_code,category_id,brand_id,name,description,price,old_price,option_label,main_image_url,rating,sold_count,featured) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
          [publicCode('p'),targetCategoryId,brands[0].id,name,description,price,old,label,primary||Object.values(colorImages)[0]||null,initRating,initSold,body.featured===true]);
        p={id:result.insertId};
      }else await db.execute('UPDATE products SET category_id=?,brand_id=?,name=?,description=?,price=?,old_price=?,option_label=?,main_image_url=?,featured=? WHERE id=?',
        [targetCategoryId,brands[0].id,name,description,price,old,label,primary||Object.values(colorImages)[0]||null,body.featured===true,p.id]);
      const [oldVariants]=await db.execute('SELECT * FROM product_variants WHERE product_id=? ORDER BY id FOR UPDATE',[p.id]);
      const optionIds=[],colorIds=[];
      for(let i=0;i<options.length;i++){
        await db.execute('INSERT INTO product_options(product_id,value,sort_order) VALUES(?,?,?) ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order)',[p.id,options[i],i]);
        const [rows]=await db.execute('SELECT id FROM product_options WHERE product_id=? AND value=?',[p.id,options[i]]);optionIds.push(rows[0].id);
      }
      for(let i=0;i<colors.length;i++){
        await db.execute('INSERT INTO product_colors(product_id,name,image_url,sort_order) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE image_url=VALUES(image_url),sort_order=VALUES(sort_order)',[p.id,colors[i],colorImages[colors[i]]||null,i]);
        const [rows]=await db.execute('SELECT id FROM product_colors WHERE product_id=? AND name=?',[p.id,colors[i]]);colorIds.push(rows[0].id);
      }
      const combos=[];
      for(let oi=0;oi<optionIds.length;oi++){
        for(let ci=0;ci<colorIds.length;ci++){
          combos.push({option:optionIds[oi],color:colorIds[ci],optKey:options[oi].toLocaleLowerCase('vi'),colKey:colors[ci].toLocaleLowerCase('vi')});
        }
      }
      const activeOld=oldVariants.filter(v=>v.is_active);
      const preserve=!variantStockMap&&activeOld.length===combos.length&&activeOld.reduce((s,v)=>s+v.stock,0)===stock&&combos.every(c=>activeOld.some(v=>v.option_id===c.option&&v.color_id===c.color));
      const kept=[];
      for(let index=0;index<combos.length;index++){
        const c=combos[index];let v=oldVariants.find(v=>v.option_id===c.option&&v.color_id===c.color);
        const next=variantStockMap?(variantStockMap.get(c.optKey+'||'+c.colKey)??0):(preserve?v.stock:Math.floor(stock/combos.length)+(index<stock%combos.length?1:0));
        const previous=v?.stock||0,isNew=!v;
        if(v) await db.execute('UPDATE product_variants SET stock=?,is_active=TRUE WHERE id=?',[next,v.id]);
        else{const [r]=await db.execute('INSERT INTO product_variants(product_id,option_id,color_id,sku,stock) VALUES(?,?,?,?,?)',[p.id,c.option,c.color,'SKU-'+crypto.randomUUID(),next]);v={id:r.insertId};}
        kept.push(v.id);
        if(next!==previous)await db.execute('INSERT INTO inventory_movements(variant_id,changed_by,movement_type,quantity_delta,stock_after,note) VALUES(?,?,?,?,?,?)',[v.id,actor.id,isNew?'initial':'adjustment',next-previous,next,'Cập nhật sản phẩm qua website']);
      }
      for(const v of oldVariants.filter(v=>!kept.includes(v.id))){
        await db.execute('DELETE FROM cart_items WHERE variant_id=?',[v.id]);
        await db.execute('UPDATE product_variants SET stock=0,is_active=FALSE WHERE id=?',[v.id]);
        if(v.stock)await db.execute("INSERT INTO inventory_movements(variant_id,changed_by,movement_type,quantity_delta,stock_after,note) VALUES(?,?,'adjustment',?,0,?)",[v.id,actor.id,-v.stock,'Ngừng bán tổ hợp size/màu']);
      }
      await db.execute('DELETE ci FROM cart_items ci JOIN product_variants v ON v.id=ci.variant_id WHERE v.product_id=? AND v.stock=0',[p.id]);
      await db.execute('UPDATE cart_items ci JOIN product_variants v ON v.id=ci.variant_id SET ci.quantity=LEAST(ci.quantity,v.stock) WHERE v.product_id=? AND v.stock>0',[p.id]);
      const after=await audit.productSnapshot(db,p.id);
      await audit.record(db,actor,code?'update':'create','products',after.public_code,after.name,before,after);
    });
  }
  async function remove(req,code) {
    return transaction(pool,async db=>{
      const actor=await authorize(db,req,'product.manage',true);
      const [rows]=await db.execute("SELECT id FROM products WHERE public_code=? AND status='active' FOR UPDATE",[code]);fail(rows[0],'Sản phẩm không tồn tại.',undefined,404);
      const before=await audit.productSnapshot(db,rows[0].id);
      await db.execute("UPDATE products SET status='deleted' WHERE id=?",[rows[0].id]);
      await db.execute('DELETE ci FROM cart_items ci JOIN product_variants v ON v.id=ci.variant_id WHERE v.product_id=?',[rows[0].id]);
      await audit.record(db,actor,'delete','products',code,before.name,before,await audit.productSnapshot(db,rows[0].id));
    });
  }
  return {save,remove};
}
module.exports={productService};

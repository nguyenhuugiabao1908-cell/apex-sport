const express=require('express');
const path=require('node:path');
const {HttpError,fail,token,digest}=require('./security/index');
const {cartService}=require('./services/cart-service');
const {authService}=require('./services/auth-service');
const {productService}=require('./services/product-service');
const {orderService}=require('./services/order-service');
const {addressService}=require('./services/address-service');
const {createShippingStore}=require('./services/shipping-store');
const {voucherService}=require('./services/voucher-service');
const {paymentService}=require('./services/payment-service');
const {catalogService}=require('./services/catalog-service');
const {reviewService}=require('./services/review-service');
const {reportService}=require('./services/report-service');
const {chatService}=require('./services/chat-service');
const repo=require('./repositories/repository');
const audit=require('./services/audit-service');

function createApp({pool,resetSecret,demoResetCodes=false,uploadDir=path.join(__dirname,'uploads'),runtimeDir=path.join(__dirname,'runtime'),sepayApiUrl,aiFetch}) {
  fail(typeof resetSecret==='string'&&resetSecret.length>=32,'Cấu hình RESET_SECRET chưa hợp lệ.',undefined,500);
  const app=express(),root=path.resolve(__dirname,'..');
  app.disable('x-powered-by');
  app.use((req,res,next)=>{req.cookieOptions={httpOnly:true,sameSite:'lax',path:'/',secure:false};next();});
  app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','same-origin');res.set('X-Frame-Options','DENY');next();});
  app.use(express.json({limit:'16mb'}));

  const shipStore=createShippingStore(pool,{runtimeDir}),vouchers=voucherService(pool,{runtimeDir}),addresses=addressService(pool,{runtimeDir}),carts=cartService(pool,vouchers),payments=paymentService(pool,carts,vouchers,{runtimeDir,sepayApiUrl}),auth=authService(pool,carts,{resetSecret,demoResetCodes},addresses),products=productService(pool,uploadDir),orders=orderService(pool,carts,addresses,{uploadDir,demoResetCodes,shipStore,vouchers,payments});

  const catalog=catalogService(pool),reviews=reviewService(pool),reports=reportService(pool),chatAi=chatService(pool,{runtimeDir,vouchers,aiFetch});

  // Webhook đối soát giao dịch thật từ SePay (xác thực bằng SEPAY_API_TOKEN trong header Authorization)
  app.post('/api/webhooks/sepay',async(req,res,next)=>{
    try{const out=await payments.handleSepayWebhook(req,orders.markOrderQrPaid);res.json(out);}catch(e){next(e);}
  });

  app.use('/api',(req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(!['GET','HEAD','OPTIONS'].includes(req.method)){
      const origin=req.get('Origin');
      let originOk=true;try{if(origin)originOk=new URL(origin).host===req.get('host');}catch{originOk=false;}
      if(!originOk||req.get('X-Apex-Request')!=='1')return next(new HttpError(403,'Yêu cầu không xuất phát từ website hợp lệ.'));
      if(!req.is('application/json'))return next(new HttpError(415,'Yêu cầu phải dùng JSON.'));
    }next();
  });
  app.use('/api',(req,res,next)=>{
    if(!['GET','HEAD','OPTIONS'].includes(req.method) && (!req.body || Array.isArray(req.body) || typeof req.body!=='object')) return next(new HttpError(400,'Nội dung yêu cầu phải là một đối tượng JSON.'));
    next();
  });
  const limits=new Map();
  app.use('/api/auth',(req,res,next)=>{
    const key=req.ip,now=Date.now();let record=limits.get(key);
    if(!record||record.until<now){record={count:0,until:now+15*60000};limits.set(key,record);}
    if(++record.count>50)return next(new HttpError(429,'Bạn đã gửi quá nhiều yêu cầu xác thực. Vui lòng thử lại sau.'));
    if(limits.size>1000)for(const[k,v]of limits)if(v.until<now)limits.delete(k);
    next();
  });
  // Giữ lượt miễn phí của dịch vụ AI: mỗi máy tối đa 20 câu trong 5 phút.
  const chatLimits=new Map();
  app.use('/api/chat',(req,res,next)=>{
    const key=req.ip,now=Date.now();let record=chatLimits.get(key);
    if(!record||record.until<now){record={count:0,until:now+5*60000};chatLimits.set(key,record);}
    if(++record.count>20)return next(new HttpError(429,'Bạn hỏi hơi nhanh. Vui lòng thử lại sau ít phút.'));
    if(chatLimits.size>1000)for(const[k,v]of chatLimits)if(v.until<now)chatLimits.delete(k);
    next();
  });
  app.use('/api',async(req,res,next)=>{
    const cookies={};
    for(const pair of (req.headers.cookie||'').split(';')){const split=pair.indexOf('=');if(split>0)cookies[pair.slice(0,split).trim()]=pair.slice(split+1).trim();}
    req.user=null;req.sessionHash=null;req.guestHash=/^[a-f0-9]{64}$/.test(cookies.apex_guest||'')?digest(cookies.apex_guest):null;
    req.newGuest=()=>{const value=token();req.guestHash=digest(value);res.cookie('apex_guest',value,{...req.cookieOptions,maxAge:30*86400000});};
    if(/^[a-f0-9]{64}$/.test(cookies.apex_sid||'')){
      req.sessionHash=digest(cookies.apex_sid);
      const[users]=await pool.execute(`SELECT u.* FROM user_sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>UTC_TIMESTAMP(3) AND u.status='active'`,[req.sessionHash]);
      req.user=users[0]||null;
      if(!req.user)res.clearCookie('apex_sid',req.cookieOptions);
    }
    next();
  });
  const autoTimer=setInterval(()=>{orders.reconcile().catch(()=>{});},15000);
  if(autoTimer.unref)autoTimer.unref();
  const ok=fn=>async(req,res)=>{const result=await fn(req,res);res.json(result===undefined||Array.isArray(result)?{ok:true}:result);};
  app.get('/api/health',ok(async()=>{await pool.query('SELECT 1');return {ok:true,database:'mysql',buyNow:true,shipper:true,vouchers:true,qrPayment:true};}));
  app.get('/api/bootstrap',ok(async req=>{await orders.reconcile();return {...await repo.bootstrap(pool,req,carts,addresses,shipStore,vouchers,payments),features:{passwordReset:demoResetCodes,buyNow:true,shipper:true,vouchers:true,qrPayment:true,chatAi:await chatAi.enabled()}};}));
  app.post('/api/chat',ok(req=>chatAi.reply(req.body)));
  app.get('/api/admin/chat-ai',ok(req=>chatAi.getConfig(req)));
  app.put('/api/admin/chat-ai',ok(req=>chatAi.saveConfig(req,req.body)));
  app.post('/api/admin/chat-ai/models',ok(req=>chatAi.models(req,req.body)));
  app.post('/api/admin/chat-ai/test',ok(req=>chatAi.test(req,req.body)));
  app.get('/api/admin/audit-logs',ok(req=>audit.list(pool,req)));
  app.get('/api/admin/reports',ok(req=>reports.summary(req)));
  app.get('/api/admin/reports/export',async(req,res)=>{
    const {buffer,filename}=await reports.excel(req);
    res.set('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.set('Content-Disposition',`attachment; filename="${filename}"`);
    res.send(buffer);
  });
  app.post('/api/auth/register',ok((req,res)=>auth.register(req,res,req.body)));
  app.post('/api/auth/login',ok((req,res)=>auth.login(req,res,req.body)));
  app.post('/api/auth/logout',ok((req,res)=>auth.logout(req,res)));
  app.post('/api/auth/reset-request',ok(req=>auth.requestReset(req.body)));
  app.post('/api/auth/reset-password',ok(req=>auth.reset(req.body)));
  app.put('/api/profile',ok(req=>auth.profile(req,req.body)));
  app.put('/api/password',ok(req=>auth.changePassword(req,req.body)));
  app.post('/api/addresses/resolve-legacy',ok(req=>addresses.resolveEndpoint(req.body)));
  app.post('/api/addresses/geocode',ok(req=>addresses.geocodeEndpoint(req.body)));
  app.post('/api/addresses',ok(req=>addresses.save(req,null,req.body)));
  app.put('/api/addresses/:code',ok(req=>addresses.save(req,req.params.code,req.body)));
  app.post('/api/addresses/:code/default',ok(req=>addresses.setDefault(req,req.params.code)));
  app.delete('/api/addresses/:code',ok(req=>addresses.remove(req,req.params.code)));
  app.post('/api/cart/items',ok(req=>carts.add(req,req.body)));
  app.put('/api/cart/items',ok(req=>carts.update(req,req.body)));
  app.delete('/api/cart/items',ok(req=>carts.remove(req,req.body)));
  app.delete('/api/cart',ok(req=>carts.clear(req)));
  app.put('/api/cart/coupon',ok(req=>carts.coupon(req,req.body)));
  app.post('/api/coupons/validate',ok(req=>vouchers.validateEndpoint(req,req.body)));
  app.post('/api/payments/qr-session',ok((req,res)=>payments.createOrRefreshSession(req,req.body)));
  app.get('/api/payments/qr-session/:code',ok(req=>payments.getSessionStatus(req,req.params.code,orders.markOrderQrPaid)));
  app.post('/api/payments/simulate-transfer',ok(req=>payments.simulateTransfer(req,req.body,orders.markOrderQrPaid)));
  app.post('/api/orders',ok(async req=>({ok:true,order:await orders.place(req,req.body)})));
  app.get('/api/orders/:id',ok(async req=>({ok:true,order:await orders.detail(req,req.params.id)})));
  app.get('/api/orders/:id/payment-status',ok(req=>orders.paymentStatus(req,req.params.id)));
  app.post('/api/orders/:id/action',ok(req=>orders.change(req,req.params.id,req.body)));
  app.post('/api/admin/products',ok(req=>products.save(req,null,req.body)));
  app.put('/api/admin/products/:code',ok(req=>products.save(req,req.params.code,req.body)));
  app.delete('/api/admin/products/:code',ok(req=>products.remove(req,req.params.code)));
  app.post('/api/admin/vouchers',ok(req=>vouchers.save(req,null,req.body)));
  app.put('/api/admin/vouchers/:id',ok(req=>vouchers.save(req,req.params.id,req.body)));
  app.delete('/api/admin/vouchers/:id',ok(req=>vouchers.remove(req,req.params.id)));
  app.get('/api/admin/payment-config',ok(req=>payments.getAdminConfig(req)));
  app.put('/api/admin/payment-config',ok(req=>payments.saveAdminConfig(req,req.body)));
  app.post('/api/admin/users',ok(req=>auth.createUser(req,req.body)));
  app.put('/api/admin/users/:code',ok(req=>auth.updateUser(req,req.params.code,req.body)));
  app.post('/api/admin/categories',ok(req=>catalog.saveCategory(req,null,req.body)));
  app.put('/api/admin/categories/:id',ok(req=>catalog.saveCategory(req,req.params.id,req.body)));
  app.delete('/api/admin/categories/:id',ok(req=>catalog.removeCategory(req,req.params.id)));
  app.post('/api/admin/brands',ok(req=>catalog.saveBrand(req,null,req.body)));
  app.put('/api/admin/brands/:id',ok(req=>catalog.saveBrand(req,req.params.id,req.body)));
  app.delete('/api/admin/brands/:id',ok(req=>catalog.removeBrand(req,req.params.id)));
  app.get('/api/products/:code/reviews',ok(req=>reviews.list(req,req.params.code)));
  app.put('/api/products/:code/reviews',ok(req=>reviews.save(req,req.params.code,req.body)));
  app.delete('/api/reviews/:id',ok(req=>reviews.remove(req,req.params.id)));
  app.put('/api/admin/reviews/:id',ok(req=>reviews.setStatus(req,req.params.id,req.body)));
  app.post('/api/admin/users/:code/action',ok(req=>auth.manageUser(req,req.params.code,req.body)));
  app.use('/api',(req,res)=>res.status(404).json({ok:false,msg:'API không tồn tại.'}));
  // Only public assets are served. .env, database dumps and server source stay private.
  app.get(['/', '/index.html'],(req,res)=>res.sendFile(path.join(root,'index.html')));
  for(const dir of ['js','css','assets'])app.use('/'+dir,express.static(path.join(root,dir),{dotfiles:'deny',index:false}));
  app.use('/uploads',express.static(uploadDir,{dotfiles:'deny',index:false}));
  app.use((req,res)=>res.status(404).send('Không tìm thấy trang.'));
  app.use((error,req,res,next)=>{
    if(res.headersSent)return next(error);
    let status=error.status||500,msg=error.message;
    if(error.code==='ER_DUP_ENTRY'){status=409;msg='Dữ liệu đã tồn tại hoặc bị trùng. Vui lòng kiểm tra lại.';}
    if(['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(error.code)){status=409;msg='Dữ liệu đang được cập nhật. Vui lòng thử lại.';}
    if(error.type==='entity.too.large'){status=413;msg='Dữ liệu ảnh quá lớn. Hãy giảm số ảnh hoặc kích thước ảnh.';}
    if(error instanceof SyntaxError && 'body' in error){status=400;msg='Nội dung JSON không hợp lệ.';}
    if(status>=500&&!(error instanceof HttpError)){console.error('Backend request failed:',error.code||error.name);msg='Không thể xử lý dữ liệu lúc này. Vui lòng kiểm tra kết nối MySQL và thử lại.';}
    res.status(status).json({ok:false,msg,field:error.field,expired:error.expired});
  });
  return app;
}
module.exports={createApp};

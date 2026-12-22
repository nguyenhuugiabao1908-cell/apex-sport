const path=require('node:path');
require('dotenv').config({path:path.resolve(__dirname,'../.env'),quiet:true});
const {createRuntime}=require('./config/index');

async function start(){
  const {app,pool}=createRuntime();
  try{await pool.query('SELECT 1');}catch(error){await pool.end();throw new Error('Không kết nối được MySQL: '+error.code);}
  try{await pool.query('SELECT id FROM audit_logs LIMIT 0');}catch(error){await pool.end();throw new Error('Chưa có bảng lịch sử. Chạy database/04_audit_logs.sql bằng tài khoản có quyền tạo bảng trong Workbench.');}
  const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||3000);
  if(!['127.0.0.1','localhost','::1'].includes(host)){await pool.end();throw new Error('Bản đồ án chỉ chạy cục bộ; HOST cần là 127.0.0.1 hoặc localhost.');}
  const server=app.listen(port,host,()=>console.log(`APEX SPORT đang chạy tại http://${host}:${port} — lưu dữ liệu trong MySQL.`));
  server.on('error',error=>{console.error('Không khởi động được máy chủ:',error.code);pool.end();process.exitCode=1;});
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>pool.end().then(()=>process.exit(0))));
}
start().catch(error=>{console.error(error.message);process.exitCode=1;});

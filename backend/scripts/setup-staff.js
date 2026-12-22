// Local one-time setup. Does not reset an existing account or change its password.
const fs=require('node:fs');
const path=require('node:path');
require('dotenv').config({path:path.resolve(__dirname,'../../.env'),quiet:true});
const {createPool,transaction}=require('../database/db');
const {readConfig}=require('../config/index');
const {hashPassword}=require('../security/index');
const audit=require('../services/audit-service');
async function main(){
  const pool=createPool(readConfig().database);
  try {
    // The fixed migration contains no procedures or semicolons inside SQL strings.
    const sql=fs.readFileSync(path.resolve(__dirname,'../../database/05_staff_permissions.sql'),'utf8');
    await transaction(pool,async db=>{
      for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean)){
        if(/^(START TRANSACTION|COMMIT)$/i.test(statement))continue;
        await db.query(statement);
      }
    });
    const created=await transaction(pool,async db=>{
      const [existing]=await db.execute("SELECT * FROM users WHERE username='nhanvien' OR email='nhanvien@apexsport.vn' OR public_code='u_staff_demo' FOR UPDATE");
      if(existing.length){
        if(existing.length!==1 || existing[0].public_code!=='u_staff_demo' || existing[0].username!=='nhanvien' || existing[0].role_code!=='staff' || existing[0].status!=='active')throw new Error('Tên tài khoản mẫu đã tồn tại hoặc đã đổi vai trò/trạng thái. Không ghi đè tài khoản.');
        return false;
      }
      const encoded=await hashPassword('NhanVien@2026');
      const [result]=await db.execute(`INSERT INTO users(public_code,role_code,full_name,email,username,phone,password_hash)
        VALUES('u_staff_demo','staff','Nhân viên APEX','nhanvien@apexsport.vn','nhanvien','0900000003',?)`,[encoded]);
      const [[user]]=await db.execute('SELECT * FROM users WHERE id=?',[result.insertId]);
      await audit.record(db,{full_name:'Thiết lập hệ thống'},'create','users',user.public_code,user.full_name,null,audit.userSnapshot(user));
      return true;
    });
    console.log(JSON.stringify({ok:true,username:'nhanvien',role:'staff',created,passwordPreserved:!created}));
  }finally{await pool.end();}
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1;});

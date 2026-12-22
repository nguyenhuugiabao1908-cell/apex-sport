'use strict';

// Optional validation against a NEW temporary MySQL instance, not the installed service.
// Usage: node database/verify-isolated.cjs "C:\Program Files\MySQL\MySQL Server 8.4\bin"
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');

const bin = path.resolve(process.argv[2] || 'C:/Program Files/MySQL/MySQL Server 8.4/bin');
const exe = name => path.join(bin, name + (process.platform === 'win32' ? '.exe' : ''));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let directory, server;
const results = [];
function check(condition, label) {
  if (!condition) throw new Error('FAILED: ' + label);
  results.push(label);
}
async function getPort() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.on('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const port = listener.address().port;
      listener.close(error => error ? reject(error) : resolve(port));
    });
  });
}

(async () => {
  let args;
  try {
    for (const program of ['mysql', 'mysqld', 'mysqladmin']) {
      if (!fs.existsSync(exe(program))) throw new Error('Missing executable: ' + exe(program));
    }
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-mysql-check-'));
    const data = path.join(directory, 'data');
    fs.mkdirSync(data);
    console.log('Initializing isolated MySQL in ' + directory);
    execFileSync(exe('mysqld'), ['--no-defaults', '--initialize-insecure', '--basedir=' + path.dirname(bin),
      '--datadir=' + data, '--log-error=' + path.join(directory, 'initialize.log')],
    { windowsHide: true, stdio: 'pipe', timeout: 60000 });
    const port = await getPort();
    args = ['--no-defaults', '--protocol=TCP', '--host=127.0.0.1', '--port=' + port,
      '--user=root', '--skip-password'];
    let spawnError;
    server = spawn(exe('mysqld'), ['--no-defaults', '--basedir=' + path.dirname(bin), '--datadir=' + data,
      '--bind-address=127.0.0.1', '--port=' + port, '--mysqlx=OFF', '--skip-log-bin',
      '--innodb-buffer-pool-size=32M', '--innodb-redo-log-capacity=64M', '--performance-schema=OFF',
      '--log-error=' + path.join(directory, 'server.log')], { windowsHide: true, stdio: 'ignore' });
    server.on('error', error => { spawnError = error; });
    const query = sql => execFileSync(exe('mysql'), [...args, '--default-character-set=utf8mb4',
      '--batch', '--raw', '--skip-column-names'],
    { input: sql, encoding: 'utf8', windowsHide: true, stdio: 'pipe', timeout: 15000 }).replace(/\r\n/g, '\n').trim();
    let ready = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      if (spawnError) throw spawnError;
      if (server.exitCode !== null) throw new Error('Temporary server exited; inspect ' + directory);
      try { ready = query('SELECT 1;') === '1'; } catch { /* wait for this temporary server */ }
      if (ready) break;
      await pause(250);
    }
    if (!ready) throw new Error('Temporary server did not become ready: ' + directory);
    console.log('Importing schema and seed on isolated port ' + port);
    query(fs.readFileSync(path.join(__dirname, '01_schema.sql'), 'utf8'));
    query(fs.readFileSync(path.join(__dirname, '02_seed.sql'), 'utf8'));
    const db = sql => query("USE apex_sport; SET time_zone = '+00:00';\n" + sql);
    const fails = (sql, pattern, label) => {
      let error;
      try { db('START TRANSACTION;\n' + sql + '\nROLLBACK;'); } catch (caught) { error = caught; }
      check(error && pattern.test(String(error.stderr || error.message)), label);
    };
    check(db("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='apex_sport' AND table_type='BASE TABLE';") === '21', '21 tables imported');
    check(db("SELECT COUNT(*) FROM information_schema.views WHERE table_schema='apex_sport';") === '2', '2 views imported');
    check(db("SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema='apex_sport';") === '4', '4 role guards imported');
    check(db('SELECT COUNT(*) FROM products;') === '32', '32 products imported');
    check(db('SELECT COUNT(*) FROM product_variants;') === '159', '159 variants imported');
    check(db("SELECT COUNT(*) FROM role_permissions WHERE role_code='admin' AND permission_code IN ('cart.use','order.place');") === '0', 'Admin has no purchasing permissions');
    check(db("SELECT COUNT(*) FROM role_permissions WHERE role_code='staff' AND permission_code IN ('cart.use','order.place','product.manage','user.manage','audit.view');") === '0','Staff has no shopping or administrator-only permissions');
    check(db("SELECT COUNT(*) FROM role_permissions WHERE role_code='staff' AND permission_code IN ('dashboard.access','product.view','order.manage','profile.edit');") === '4','Staff has four sales permissions');
    check(db('SELECT COUNT(*) FROM products p WHERE NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id=p.id AND v.is_active=TRUE);') === '0', 'Every seeded product has active SKU variants');
    check(db("SELECT name FROM products WHERE public_code='p01';") === 'Nike Free RN Flyknit - Giày chạy bộ', 'Vietnamese text round-trips');
    query(fs.readFileSync(path.join(__dirname, '03_queries.sql'), 'utf8'));
    results.push('All 10 read-only example queries execute');

    fails("INSERT INTO carts(user_id) VALUES(1);", /Only active customers/, 'Admin cart creation rejected');
    fails("INSERT INTO carts(user_id) VALUES(3);", /Only active customers/, 'Staff cart creation rejected');
    fails("INSERT INTO carts(user_id) VALUES(2); UPDATE carts SET user_id=1 WHERE user_id=2;", /Only active customers/, 'Cart reassignment to admin rejected');
    fails("INSERT INTO carts(user_id) VALUES(2); UPDATE users SET status='locked' WHERE id=2; INSERT INTO carts(guest_token_hash,expires_at) VALUES(UNHEX(SHA2('temp',256)),DATE_ADD(NOW(3),INTERVAL 1 DAY)); UPDATE carts SET user_id=2,guest_token_hash=NULL WHERE guest_token_hash IS NOT NULL;", /Only active customers/, 'Locked customer cart rejected');
    fails('INSERT INTO carts() VALUES();', /3819/, 'Cart without an owner rejected');
    fails("INSERT INTO carts(user_id,guest_token_hash) VALUES(2,UNHEX(SHA2('both',256)));", /3819/, 'Cart with both owner types rejected');
    fails("INSERT INTO carts(guest_token_hash) VALUES(UNHEX(SHA2('expiry',256)));", /3819/, 'Guest cart without expiry rejected');
    fails("INSERT INTO carts(user_id) VALUES(2); SET @cart=LAST_INSERT_ID(); INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES(@cart,1,0);", /3819/, 'Zero cart quantity rejected');
    fails("INSERT INTO carts(user_id) VALUES(2); SET @cart=LAST_INSERT_ID(); INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES(@cart,1,1),(@cart,1,1);", /1062/, 'Duplicate cart SKU rejected');
    fails('UPDATE products SET price=0 WHERE id=1;', /3819/, 'Zero product price rejected');
    fails('UPDATE product_variants SET stock=-1 WHERE id=1;', /1264/, 'Negative SKU stock rejected');
    fails("UPDATE users SET role_code='guest' WHERE id=2;", /3819/, 'Registered guest account rejected');
    fails("INSERT INTO coupons(code,label,discount_type,value) VALUES('BAD','bad','percent',101);", /3819/, 'Discount greater than 100 percent rejected');
    fails("INSERT INTO product_variants(product_id,option_id,color_id,sku,stock) SELECT 1,o.id,c.id,'CROSS-PRODUCT',1 FROM product_options o JOIN product_colors c ON c.product_id=1 WHERE o.product_id=2 LIMIT 1;", /1452/, 'Size from another product rejected');
    fails("INSERT INTO password_reset_tokens(user_id,token_hash,attempts,expires_at) VALUES(2,UNHEX(SHA2('reset',256)),6,DATE_ADD(NOW(3),INTERVAL 1 DAY));", /3819/, 'Reset attempt limit enforced');

    const orderInsert = (user, code) => `INSERT INTO orders(order_code,user_id,recipient_name,recipient_phone,shipping_address,subtotal,discount_amount) VALUES('${code}',${user},'Test Customer','0901234567','12 Test Street',2890000,289000);`;
    fails(orderInsert(1, 'TEST-ADMIN'), /Only active customers/, 'Admin order creation rejected');
    fails(orderInsert(3, 'TEST-STAFF'), /Only active customers/, 'Staff order creation rejected');
    fails("UPDATE users SET status='locked' WHERE id=2;" + orderInsert(2, 'TEST-LOCKED'), /Only active customers/, 'Locked customer order rejected');
    fails(orderInsert(2, 'TEST-REASSIGN') + ' UPDATE orders SET user_id=1 WHERE order_code=\'TEST-REASSIGN\';', /cannot be reassigned/, 'Order reassignment to admin rejected');
    fails(orderInsert(2, 'TEST-STATUS') + " UPDATE orders SET status='cancelled' WHERE order_code='TEST-STATUS';", /3819/, 'Cancellation timestamp required');
    fails(orderInsert(2, 'TEST-HISTORY') + " INSERT INTO order_status_history(order_id,from_status,to_status) VALUES(LAST_INSERT_ID(),NULL,'shipping');", /3819/, 'Invalid initial status history rejected');
    fails(orderInsert(2, 'TEST-SKIP') + " INSERT INTO order_status_history(order_id,from_status,to_status) VALUES(LAST_INSERT_ID(),'pending','completed');", /3819/, 'Skipping shipping in status history rejected');

    const workflow = db('START TRANSACTION;\n' + orderInsert(2, 'TEST-WORKFLOW') + `
      SET @order=LAST_INSERT_ID();
      SELECT stock INTO @before FROM product_variants WHERE id=1 FOR UPDATE;
      INSERT INTO order_items(order_id,variant_id,product_code,product_name,sku,option_value,color_name,image_url,unit_price,quantity)
      SELECT @order,v.id,p.public_code,p.name,v.sku,o.value,c.name,COALESCE(c.image_url,p.main_image_url),p.price,1
      FROM product_variants v JOIN products p ON p.id=v.product_id
      JOIN product_options o ON o.id=v.option_id JOIN product_colors c ON c.id=v.color_id WHERE v.id=1;
      INSERT INTO payments(order_id,method,amount) SELECT id,'COD',total_amount FROM orders WHERE id=@order;
      INSERT INTO order_status_history(order_id,changed_by,to_status) VALUES(@order,2,'pending');
      UPDATE product_variants SET stock=stock-1 WHERE id=1 AND stock>=1;
      INSERT INTO inventory_movements(variant_id,order_id,changed_by,movement_type,quantity_delta,stock_after)
      SELECT 1,@order,2,'sale',-1,stock FROM product_variants WHERE id=1;
      UPDATE products SET name='Changed after order',price=2990000,old_price=3490000 WHERE id=1;
      SELECT o.total_amount,p.amount,i.unit_price,i.line_total FROM orders o JOIN payments p ON p.order_id=o.id JOIN order_items i ON i.order_id=o.id WHERE o.id=@order;
      UPDATE orders SET status='cancelled',cancelled_at=NOW(3) WHERE id=@order;
      INSERT INTO order_status_history(order_id,changed_by,from_status,to_status) VALUES(@order,2,'pending','cancelled');
      UPDATE product_variants SET stock=stock+1 WHERE id=1;
      INSERT INTO inventory_movements(variant_id,order_id,changed_by,movement_type,quantity_delta,stock_after)
      SELECT 1,@order,2,'cancellation',1,stock FROM product_variants WHERE id=1;
      SELECT stock=@before FROM product_variants WHERE id=1;
      ROLLBACK;
    `);
    check(workflow === '2601000\t2601000\t2890000\t2890000\n1', 'Order/payment totals, price snapshot and cancellation stock restoration: ' + JSON.stringify(workflow));
    check(db('SELECT COUNT(*) FROM orders;') === '0', 'Workflow validation rolls back all test orders');
    const oversell = db('START TRANSACTION; SELECT stock INTO @before FROM product_variants WHERE id=1 FOR UPDATE; UPDATE product_variants SET stock=stock-1000 WHERE id=1 AND stock>=1000; SELECT ROW_COUNT(); ROLLBACK;');
    check(oversell === '0', 'Conditional stock decrement rejects insufficient stock');

    console.log(JSON.stringify({ server: query('SELECT VERSION();'), checks: results.length, results }, null, 2));
  } catch (error) {
    process.exitCode = 1;
    console.error(String(error.stderr || error.message));
    if (directory) console.error('Validation logs retained in ' + directory);
  } finally {
    if (server && server.exitCode === null && args) {
      try { execFileSync(exe('mysqladmin'), [...args, 'shutdown'], { windowsHide: true, stdio: 'pipe', timeout: 15000 }); }
      catch { server.kill(); }
      for (let attempt = 0; attempt < 40 && server.exitCode === null; attempt++) await pause(100);
    }
    if (!process.exitCode && directory && (!server || server.exitCode !== null)) {
      // Verify the exact disposable target before recursively cleaning up on Windows.
      const actual = fs.realpathSync(directory), tempRoot = fs.realpathSync(os.tmpdir());
      if (path.dirname(actual) !== tempRoot || !path.basename(actual).startsWith('apex-mysql-check-')) {
        throw new Error('Unexpected cleanup target: ' + actual);
      }
      fs.rmSync(actual, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      console.log('Temporary instance stopped and removed. The installed MySQL service was not modified.');
    }
  }
})();

-- Add sales staff and workspace permissions without replacing existing users or orders.
USE apex_sport;
START TRANSACTION;
INSERT IGNORE INTO roles(code,name) VALUES ('staff','Nhân viên bán hàng');
INSERT IGNORE INTO permissions(code,name) VALUES
  ('dashboard.access','Vào khu vực làm việc'),
  ('product.view','Xem danh sách sản phẩm và tồn kho'),
  ('audit.view','Xem toàn bộ nhật ký thay đổi');
INSERT IGNORE INTO role_permissions(role_code,permission_code) VALUES
  ('admin','dashboard.access'),('admin','product.view'),('admin','audit.view'),
  ('staff','dashboard.access'),('staff','product.view'),('staff','order.manage'),('staff','profile.edit');
COMMIT;

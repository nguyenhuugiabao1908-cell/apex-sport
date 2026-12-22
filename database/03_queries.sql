-- Read-only examples. Run after 01_schema.sql and 02_seed.sql.
SET NAMES utf8mb4;
SET SESSION time_zone = '+00:00';
USE apex_sport;

-- 1. List active products; column aliases match the frontend where practical.
SELECT public_code AS id, name, brand, category_code AS category,
       subcategory_code AS sub, price, COALESCE(old_price, 0) AS oldPrice,
       stock, rating, sold_count AS sold, featured, main_image_url AS image
FROM v_product_catalog WHERE status = 'active'
ORDER BY featured DESC, sold_count DESC;

-- 2. Every size/color combination for a product, including its own stock/image.
SET @product_code = 'p01';
SELECT v.id AS variant_id, v.sku, o.value AS option_value, c.name AS color,
       v.stock, COALESCE(c.image_url, p.main_image_url) AS image
FROM product_variants v
JOIN products p ON p.id = v.product_id
JOIN product_options o ON o.id = v.option_id
JOIN product_colors c ON c.id = v.color_id
WHERE p.public_code = @product_code AND v.is_active = TRUE
ORDER BY o.sort_order, c.sort_order;

-- 3. Actual permissions of a user. In an API, identify the user from the session.
SET @user_code = 'u_admin';
SELECT u.public_code, u.role_code, rp.permission_code
FROM users u JOIN role_permissions rp ON rp.role_code = u.role_code
WHERE u.public_code = @user_code AND u.status = 'active'
ORDER BY rp.permission_code;

-- 4. Customer cart, using CURRENT prices, not client-submitted prices.
SET @user_code = 'u_demo';
SELECT ci.id, p.public_code, p.name, v.sku, o.value AS option_value,
       col.name AS color, ci.quantity, v.stock, p.price,
       ci.quantity * p.price AS line_total
FROM users u JOIN carts cart ON cart.user_id = u.id
JOIN cart_items ci ON ci.cart_id = cart.id
JOIN product_variants v ON v.id = ci.variant_id
JOIN products p ON p.id = v.product_id
JOIN product_options o ON o.id = v.option_id
JOIN product_colors col ON col.id = v.color_id
WHERE u.public_code = @user_code AND u.status = 'active' AND u.role_code = 'user';

-- 5. Customer order history. Backend must use the authenticated user's ID.
SELECT s.* FROM v_order_summary s JOIN users u ON u.id = s.user_id
WHERE u.public_code = @user_code ORDER BY s.created_at DESC, s.id DESC;

-- 6. Admin order list; validate order.manage in the API first.
SELECT * FROM v_order_summary ORDER BY created_at DESC, id DESC LIMIT 20;

-- 7. Revenue by local business day (Vietnam = UTC+07:00), completed orders only.
SELECT DATE(CONVERT_TZ(created_at, '+00:00', '+07:00')) AS business_day,
       COUNT(*) AS completed_orders, SUM(total_amount) AS order_revenue
FROM orders WHERE status = 'completed'
GROUP BY business_day ORDER BY business_day DESC;

-- 8. Low inventory by SKU, rather than just by product.
SELECT p.public_code, p.name, v.sku, o.value AS option_value, c.name AS color, v.stock
FROM product_variants v
JOIN products p ON p.id = v.product_id
JOIN product_options o ON o.id = v.option_id
JOIN product_colors c ON c.id = v.color_id
WHERE p.status = 'active' AND v.is_active = TRUE AND v.stock < 5
ORDER BY v.stock, p.id, v.id;

-- 9. Consistency check: an empty result means each order's subtotal matches its lines.
SELECT o.order_code, o.subtotal, COALESCE(SUM(i.line_total), 0) AS items_subtotal
FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
GROUP BY o.id, o.order_code, o.subtotal
HAVING o.subtotal <> COALESCE(SUM(i.line_total), 0);

-- 10. Payment/order amount consistency; empty until orders/payments are created.
SELECT o.order_code, o.total_amount, p.amount
FROM orders o JOIN payments p ON p.order_id = o.id
WHERE o.total_amount <> p.amount;

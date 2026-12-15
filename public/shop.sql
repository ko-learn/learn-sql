-- Practice dataset for Learn SQL: a small online coffee shop.
-- Load it with `.read shop.sql` in sqlite3. Running it again resets the data.

DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS customers;

CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT,
  email TEXT UNIQUE,
  signup_date TEXT NOT NULL
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  stock INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers (id),
  order_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new', 'shipped', 'completed', 'cancelled'))
);

CREATE TABLE order_items (
  order_id INTEGER NOT NULL REFERENCES orders (id),
  product_id INTEGER NOT NULL REFERENCES products (id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL,
  PRIMARY KEY (order_id, product_id)
);

INSERT INTO customers (id, name, city, email, signup_date) VALUES
  (1, 'Andi Pratama', 'Bandung', 'andi@example.com', '2025-11-03'),
  (2, 'Sari Wulandari', 'Jakarta', 'sari@example.com', '2025-11-20'),
  (3, 'Budi Santoso', 'Surabaya', 'budi@example.com', '2025-12-05'),
  (4, 'Dewi Anggraini', 'Bandung', NULL, '2025-12-18'),
  (5, 'Eko Saputra', 'Medan', 'eko@example.com', '2026-01-07'),
  (6, 'Fitri Handayani', 'Jakarta', 'fitri@example.com', '2026-01-15'),
  (7, 'Gilang Pradipta', NULL, 'gilang@example.com', '2026-02-02'),
  (8, 'Hana Putri', 'Yogyakarta', 'hana@example.com', '2026-02-20');

INSERT INTO products (id, name, category, price, stock) VALUES
  (1, 'Coffee Gayo Arabica 250g', 'coffee', 85000, 24),
  (2, 'Coffee Lampung Robusta 250g', 'coffee', 55000, 40),
  (3, 'Coffee Toraja 250g', 'coffee', 92000, 0),
  (4, 'Tea Jasmine Green 100g', 'tea', 28000, 35),
  (5, 'Tea Kayu Aro Black 100g', 'tea', 32000, 18),
  (6, 'Palm Sugar Liquid 500ml', 'extras', 38000, 30),
  (7, 'French Press 350ml', 'equipment', 150000, 7),
  (8, 'Manual Grinder', 'equipment', 275000, 4),
  (9, 'V60 Paper Filter', 'equipment', 45000, 50),
  (10, 'Cocoa Powder 200g', 'extras', 42000, 12);

INSERT INTO orders (id, customer_id, order_date, status) VALUES
  (1, 1, '2026-01-05', 'completed'),
  (2, 2, '2026-01-09', 'completed'),
  (3, 1, '2026-01-21', 'completed'),
  (4, 3, '2026-01-28', 'cancelled'),
  (5, 4, '2026-02-03', 'completed'),
  (6, 2, '2026-02-11', 'completed'),
  (7, 5, '2026-02-14', 'shipped'),
  (8, 6, '2026-02-19', 'completed'),
  (9, 1, '2026-02-27', 'shipped'),
  (10, 7, '2026-03-02', 'new'),
  (11, 3, '2026-03-06', 'new'),
  (12, 6, '2026-03-09', 'shipped');

-- unit_price stores the price at the time the order was placed. Gayo Arabica is still 80000 in order number 1.
INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES
  (1, 1, 2, 80000),
  (1, 9, 1, 45000),
  (2, 4, 3, 28000),
  (2, 6, 1, 38000),
  (3, 2, 2, 55000),
  (3, 7, 1, 150000),
  (4, 8, 1, 275000),
  (5, 1, 1, 85000),
  (5, 5, 2, 32000),
  (6, 2, 4, 55000),
  (7, 3, 2, 92000),
  (7, 9, 2, 45000),
  (8, 4, 2, 28000),
  (8, 6, 2, 38000),
  (8, 7, 1, 150000),
  (9, 1, 1, 85000),
  (9, 8, 1, 275000),
  (10, 5, 1, 32000),
  (11, 2, 1, 55000),
  (11, 6, 1, 38000),
  (12, 4, 1, 28000),
  (12, 9, 1, 45000);

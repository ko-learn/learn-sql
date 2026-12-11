-- Dataset latihan Learn SQL: toko kopi online kecil.
-- Muat dengan `.read toko.sql` di sqlite3. Menjalankannya lagi akan mengembalikan data ke kondisi awal.

DROP TABLE IF EXISTS item_pesanan;
DROP TABLE IF EXISTS pesanan;
DROP TABLE IF EXISTS produk;
DROP TABLE IF EXISTS pelanggan;

CREATE TABLE pelanggan (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL,
  kota TEXT,
  email TEXT UNIQUE,
  tanggal_daftar TEXT NOT NULL
);

CREATE TABLE produk (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL,
  kategori TEXT NOT NULL,
  harga INTEGER NOT NULL CHECK (harga > 0),
  stok INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE pesanan (
  id INTEGER PRIMARY KEY,
  pelanggan_id INTEGER NOT NULL REFERENCES pelanggan (id),
  tanggal TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('baru', 'dikirim', 'selesai', 'batal'))
);

CREATE TABLE item_pesanan (
  pesanan_id INTEGER NOT NULL REFERENCES pesanan (id),
  produk_id INTEGER NOT NULL REFERENCES produk (id),
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  harga_satuan INTEGER NOT NULL,
  PRIMARY KEY (pesanan_id, produk_id)
);

INSERT INTO pelanggan (id, nama, kota, email, tanggal_daftar) VALUES
  (1, 'Andi Pratama', 'Bandung', 'andi@example.com', '2025-11-03'),
  (2, 'Sari Wulandari', 'Jakarta', 'sari@example.com', '2025-11-20'),
  (3, 'Budi Santoso', 'Surabaya', 'budi@example.com', '2025-12-05'),
  (4, 'Dewi Anggraini', 'Bandung', NULL, '2025-12-18'),
  (5, 'Eko Saputra', 'Medan', 'eko@example.com', '2026-01-07'),
  (6, 'Fitri Handayani', 'Jakarta', 'fitri@example.com', '2026-01-15'),
  (7, 'Gilang Pradipta', NULL, 'gilang@example.com', '2026-02-02'),
  (8, 'Hana Putri', 'Yogyakarta', 'hana@example.com', '2026-02-20');

INSERT INTO produk (id, nama, kategori, harga, stok) VALUES
  (1, 'Kopi Arabika Gayo 250g', 'kopi', 85000, 24),
  (2, 'Kopi Robusta Lampung 250g', 'kopi', 55000, 40),
  (3, 'Kopi Toraja 250g', 'kopi', 92000, 0),
  (4, 'Teh Hijau Melati 100g', 'teh', 28000, 35),
  (5, 'Teh Hitam Kayu Aro 100g', 'teh', 32000, 18),
  (6, 'Gula Aren Cair 500ml', 'pelengkap', 38000, 30),
  (7, 'French Press 350ml', 'alat', 150000, 7),
  (8, 'Grinder Manual', 'alat', 275000, 4),
  (9, 'Filter Kertas V60', 'alat', 45000, 50),
  (10, 'Cokelat Bubuk 200g', 'pelengkap', 42000, 12);

INSERT INTO pesanan (id, pelanggan_id, tanggal, status) VALUES
  (1, 1, '2026-01-05', 'selesai'),
  (2, 2, '2026-01-09', 'selesai'),
  (3, 1, '2026-01-21', 'selesai'),
  (4, 3, '2026-01-28', 'batal'),
  (5, 4, '2026-02-03', 'selesai'),
  (6, 2, '2026-02-11', 'selesai'),
  (7, 5, '2026-02-14', 'dikirim'),
  (8, 6, '2026-02-19', 'selesai'),
  (9, 1, '2026-02-27', 'dikirim'),
  (10, 7, '2026-03-02', 'baru'),
  (11, 3, '2026-03-06', 'baru'),
  (12, 6, '2026-03-09', 'dikirim');

-- harga_satuan menyimpan harga saat pesanan dibuat. Arabika Gayo masih 80000 di pesanan nomor 1.
INSERT INTO item_pesanan (pesanan_id, produk_id, jumlah, harga_satuan) VALUES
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

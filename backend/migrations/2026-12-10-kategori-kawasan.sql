-- Luar bangunan (`130101 / KAW / 01`) tiada bangunan/aras.
-- Tambah kategori ruang & bangunan pseudo supaya `locations.building_id` (NOT NULL)
-- kekal sah tanpa mencipta bangunan palsu bernama `01`, `JSKK`, dsb.

INSERT OR IGNORE INTO room_categories (id, nama) VALUES
  ('LUAR_BANGUNAN', 'Luar Bangunan');

INSERT OR IGNORE INTO buildings (id, kod, nama, kampus_zon) VALUES
  ('BGN-KAW', 'KAW', 'Luar Bangunan (KAW)', 'Zon Lain');
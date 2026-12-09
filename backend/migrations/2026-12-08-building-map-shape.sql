-- Kedudukan bangunan pada imej peta kampus yang dimuat naik dalam Tetapan.
-- Nilai ialah peratus (0–100) daripada saiz imej; map_w/map_h = saiz kotak.
-- Bangunan tanpa kotak (map_w/map_h NULL atau 0) dipaparkan sebagai pin.
ALTER TABLE buildings ADD COLUMN map_x REAL;
ALTER TABLE buildings ADD COLUMN map_y REAL;
ALTER TABLE buildings ADD COLUMN map_w REAL;
ALTER TABLE buildings ADD COLUMN map_h REAL;

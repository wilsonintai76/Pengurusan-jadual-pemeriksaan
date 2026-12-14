-- Pin lokasi pada imej peta kampus (peratus 0–100).
-- Diperlukan untuk Luar Bangunan (KAW): lokasi ini tiada bangunan, tetapi masih
-- mempunyai kedudukan sebenar (parking, legar, kuarters) yang boleh ditanda.
ALTER TABLE locations ADD COLUMN map_x REAL;
ALTER TABLE locations ADD COLUMN map_y REAL;

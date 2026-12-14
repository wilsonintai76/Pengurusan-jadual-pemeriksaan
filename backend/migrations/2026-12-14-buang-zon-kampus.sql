-- Zon kampus tidak bermakna untuk kampus POLIKU yang berselerak: bangunan dikenal
-- pasti melalui nama/kod dan pin pada imej peta. Buang lajur sepenuhnya.
-- Views digugurkan dahulu kerana SQLite menyemak semua view semasa DROP COLUMN;
-- `backend/schema.sql` mencipta semula kedua-duanya selepas migrasi ini.
DROP VIEW IF EXISTS v_schedules_full;
DROP VIEW IF EXISTS v_locations_full;

ALTER TABLE buildings DROP COLUMN kampus_zon;

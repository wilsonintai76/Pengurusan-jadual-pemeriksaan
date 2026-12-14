-- Seed bangunan lama dalam schema.sql telah dibuang supaya bangunan yang dipadam
-- tidak dicipta semula. Migrasi ini membersihkan baki seed yang masih ada dan
-- tidak mempunyai sebarang lokasi. `BGN-KAW` dikecualikan kerana ia bangunan
-- pseudo yang diperlukan oleh ruang luar bangunan.
DELETE FROM buildings
WHERE id IN (
    'BLOK-E',
    'BLOK-C',
    'BLOK-B',
    'BENGKEL-JKM',
    'BLOK-D',
    'BLOK-A',
    'BGN-PENT',
    'BGN-PSA',
    'BGN-HEP',
    'BGN-STOR'
  )
  AND NOT EXISTS (SELECT 1 FROM locations l WHERE l.building_id = buildings.id);

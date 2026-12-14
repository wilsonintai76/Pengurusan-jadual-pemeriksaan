-- Buang koordinat GPS sepenuhnya: peta visual kini menggunakan imej peta kampus
-- (kedudukan bangunan disimpan sebagai peratus dalam buildings.map_x/map_y).
-- Views mesti digugurkan dahulu kerana ia merujuk lajur yang akan dibuang.

DROP VIEW IF EXISTS v_schedules_full;
DROP VIEW IF EXISTS v_locations_full;

ALTER TABLE locations DROP COLUMN latitude;
ALTER TABLE locations DROP COLUMN longitude;
ALTER TABLE buildings DROP COLUMN default_latitude;
ALTER TABLE buildings DROP COLUMN default_longitude;

CREATE VIEW v_locations_full AS
SELECT 
  l.id,
  l.kod_ruang AS kodRuang,
  l.nama,
  l.department_id AS jabatan,
  d.nama AS namaJabatan,
  rc.nama AS kategoriRuang,
  CASE WHEN l.category_id = 'LUAR_BANGUNAN' THEN '' ELSE b.nama END AS bangunan,
  l.aras,
  l.kumpulan_aras AS kumpulanAras,
  l.kumpulan_nama AS kumpulanNama,
  s.nama AS statusPemeriksaan,
  l.tarikh_terakhir_diperiksa AS tarikhTerakhirDiperiksa,
  (SELECT COUNT(*) FROM assets a WHERE a.location_id = l.id) AS anggaranAset,
  COALESCE(
    (SELECT o.nama FROM role_assignments ra
       JOIN officers o ON o.id = ra.officer_id
      WHERE ra.scope_type = 'LOCATION' AND ra.scope_id = l.id
        AND ra.role_id = 'PENYELIA_LOKASI' AND ra.status = 'AKTIF'
        AND (ra.valid_to IS NULL OR ra.valid_to >= date('now'))
      ORDER BY ra.valid_from DESC LIMIT 1),
    (SELECT o.nama FROM location_custodians lc JOIN officers o ON lc.officer_id = o.id WHERE lc.location_id = l.id LIMIT 1),
    'Belum Dilantik'
  ) AS penjaga,
  COALESCE(
    (SELECT r.nama FROM role_assignments ra
       JOIN roles r ON r.id = ra.role_id
      WHERE ra.scope_type = 'LOCATION' AND ra.scope_id = l.id
        AND ra.role_id = 'PENYELIA_LOKASI' AND ra.status = 'AKTIF'
        AND (ra.valid_to IS NULL OR ra.valid_to >= date('now'))
      ORDER BY ra.valid_from DESC LIMIT 1),
    (SELECT r.nama FROM location_custodians lc
       JOIN role_assignments ra ON ra.officer_id = lc.officer_id AND ra.status = 'AKTIF'
       JOIN roles r ON r.id = ra.role_id
      WHERE lc.location_id = l.id LIMIT 1),
    ''
  ) AS penjagaJawatan,
  COALESCE(
    (SELECT o.emel FROM role_assignments ra
       JOIN officers o ON o.id = ra.officer_id
      WHERE ra.scope_type = 'LOCATION' AND ra.scope_id = l.id
        AND ra.role_id = 'PENYELIA_LOKASI' AND ra.status = 'AKTIF'
        AND (ra.valid_to IS NULL OR ra.valid_to >= date('now'))
      ORDER BY ra.valid_from DESC LIMIT 1),
    (SELECT o.emel FROM location_custodians lc JOIN officers o ON lc.officer_id = o.id WHERE lc.location_id = l.id LIMIT 1),
    ''
  ) AS penjagaEmel,
  COALESCE(
    (SELECT o.telefon FROM role_assignments ra
       JOIN officers o ON o.id = ra.officer_id
      WHERE ra.scope_type = 'LOCATION' AND ra.scope_id = l.id
        AND ra.role_id = 'PENYELIA_LOKASI' AND ra.status = 'AKTIF'
        AND (ra.valid_to IS NULL OR ra.valid_to >= date('now'))
      ORDER BY ra.valid_from DESC LIMIT 1),
    (SELECT o.telefon FROM location_custodians lc JOIN officers o ON lc.officer_id = o.id WHERE lc.location_id = l.id LIMIT 1),
    ''
  ) AS penjagaTel,
  (SELECT s.id FROM inspection_schedules s WHERE s.location_id = l.id ORDER BY s.tarikh_mula DESC LIMIT 1) AS jadualId,
  (SELECT k.id FROM kewpa7_documents k WHERE k.location_id = l.id ORDER BY k.created_at DESC LIMIT 1) AS kewpa7TerkiniId,
  (SELECT k.created_at FROM kewpa7_documents k WHERE k.location_id = l.id ORDER BY k.created_at DESC LIMIT 1) AS tarikhKemaskiniKewpa7
FROM locations l
JOIN departments d ON l.department_id = d.id
JOIN buildings b ON l.building_id = b.id
JOIN room_categories rc ON l.category_id = rc.id
JOIN inspection_statuses s ON l.status_id = s.id;

CREATE VIEW v_schedules_full AS
SELECT
  s.id,
  s.kod,
  s.siri,
  s.department_id AS jabatan,
  s.location_id AS locationId,
  CASE WHEN s.aras IS NULL OR s.aras = '' THEN loc.nama ELSE COALESCE(loc.kumpulan_nama, loc.nama || ' – ' || s.aras) END AS lokasi,
  loc.kod_ruang AS kodRuang,
  ac.nama AS kategori,
  (SELECT COUNT(*) FROM assets a WHERE a.location_id = s.location_id) AS kuantitiLokasi,
  COALESCE(
    s.kuantiti_aras,
    CASE WHEN s.aras IS NULL OR s.aras = ''
      THEN (SELECT COUNT(*) FROM assets a WHERE a.location_id = s.location_id)
      ELSE (SELECT COUNT(*) FROM assets a JOIN locations lg ON lg.id = a.location_id WHERE lg.kumpulan_aras = s.aras)
    END
  ) AS kuantiti,
  (SELECT COUNT(*) FROM locations lg WHERE lg.kumpulan_aras = s.aras AND s.aras <> '') AS bilBilik,
  s.aras AS aras,
  COALESCE(s.tarikh_mula, '') AS tarikhMula,
  COALESCE(s.tarikh_tamat, '') AS tarikhTamat,
  COALESCE(p1.nama, '') AS pemeriksa1,
  p1.emel AS pemeriksa1Email,
  COALESCE(p2.nama, '') AS pemeriksa2,
  p2.emel AS pemeriksa2Email,
  COALESCE(vl.penjaga, 'Belum Dilantik') AS penjaga,
  COALESCE(vl.penjagaTel, '') AS penjagaTel,
  COALESCE(vl.penjagaEmel, '') AS penjagaEmel,
  (
    SELECT GROUP_CONCAT(o.nama || '||' || COALESCE(o.telefon, '') || '||' || COALESCE(o.emel, ''), '~~')
      FROM location_custodians lc
      JOIN officers o ON o.id = lc.officer_id
     WHERE lc.location_id = s.location_id
  ) AS penjagaSenarai,
  st.nama AS status,
  s.catatan,
  s.kewpa11_r2_key AS kewpa11DocKey,
  cb.nama AS createdBy,
  s.created_at AS createdAt,
  r.bil_elok AS bilElok,
  r.bil_rosak AS bilRosak,
  r.bil_usang AS bilUsang,
  r.bil_hilang AS bilHilang,
  r.pecahan_status AS pecahanStatus,
  r.justifikasi_status AS justifikasiStatus,
  r.syor_tindakan AS syorTindakan,
  r.tarikh_pengesahan AS tarikhPengesahan
FROM inspection_schedules s
JOIN locations loc ON loc.id = s.location_id
LEFT JOIN v_locations_full vl ON vl.id = s.location_id
JOIN asset_categories ac ON ac.id = s.asset_category_id
JOIN inspection_statuses st ON st.id = s.status_id
LEFT JOIN officers p1 ON p1.id = s.pemeriksa1_id
LEFT JOIN officers p2 ON p2.id = s.pemeriksa2_id
LEFT JOIN officers cb ON cb.id = s.created_by_id
LEFT JOIN inspection_reports r ON r.schedule_id = s.id;

-- Laporan digital PP AM 2.4: penemuan tiga elemen (fizikal, rekod, penyimpanan)
-- disimpan bersama KEW.PA-11 supaya muat naik PDF sahaja tidak mencukupi.

ALTER TABLE inspection_reports ADD COLUMN pematuhan_elemen TEXT;
ALTER TABLE inspection_reports ADD COLUMN tahap_pematuhan TEXT;

DROP VIEW IF EXISTS v_schedules_full;
CREATE VIEW v_schedules_full AS
SELECT
  s.id,
  s.kod,
  s.siri,
  ss.tahun AS tahun,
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
  p1.gred AS pemeriksa1Gred,
  COALESCE(p2.nama, '') AS pemeriksa2,
  p2.emel AS pemeriksa2Email,
  p2.gred AS pemeriksa2Gred,
  -- Penyelia Lokasi (lantikan aktif mengatasi penjaga KEW.PA-7) + no. telefon untuk paparan jadual.
  COALESCE(vl.penjaga, 'Belum Dilantik') AS penjaga,
  COALESCE(vl.penjagaTel, '') AS penjagaTel,
  COALESCE(vl.penjagaEmel, '') AS penjagaEmel,
  -- Semua pegawai bertanggungjawab ruang (selaras Direktori Lokasi): "nama||telefon||emel" dipisah "~~".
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
  r.pematuhan_elemen AS pematuhanElemen,
  r.tahap_pematuhan AS tahapPematuhan,
  r.syor_tindakan AS syorTindakan,
  r.tarikh_pengesahan AS tarikhPengesahan,
  dv.nama AS disahkanOleh
FROM inspection_schedules s
JOIN locations loc ON loc.id = s.location_id
-- Penyelia lokasi + telefon diambil daripada pandangan direktori lokasi (satu sumber).
LEFT JOIN v_locations_full vl ON vl.id = s.location_id
JOIN asset_categories ac ON ac.id = s.asset_category_id
JOIN inspection_statuses st ON st.id = s.status_id
-- Pemeriksa boleh belum dituntut (NULL) sehingga pemeriksa self-assign.
LEFT JOIN officers p1 ON p1.id = s.pemeriksa1_id
LEFT JOIN officers p2 ON p2.id = s.pemeriksa2_id
LEFT JOIN officers cb ON cb.id = s.created_by_id
LEFT JOIN inspection_sessions ss ON ss.id = s.session_id
LEFT JOIN inspection_reports r ON r.schedule_id = s.id
LEFT JOIN officers dv ON dv.id = r.disahkan_oleh_id;

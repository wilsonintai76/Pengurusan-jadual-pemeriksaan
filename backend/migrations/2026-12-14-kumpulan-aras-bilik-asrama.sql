-- Backfill kumpulan asrama/kamsis: bilik kediaman dikumpulkan mengikut bangunan + aras.
-- Data KEW.PA-7 asrama lazimnya menamakan bilik sebagai "Bilik 01" tanpa perkataan
-- "asrama", jadi bilik bernombor juga dikira kediaman. Ruang utiliti (stor, bilik
-- rekreasi, bilik pam) dikekalkan berasingan.
--
-- `kk.k` = kod ruang tanpa jarak (cth. 130101/BGN/ALC/01/B01). Kod KEW.PA-7
-- mempunyai lima segmen dengan segmen bilik tiga aksara (`B01`), jadi kumpulan
-- (empat segmen pertama) ialah kod tanpa 4 aksara terakhir (`/B01`).
UPDATE locations
SET kumpulan_aras = UPPER(substr(kk.k, 1, length(kk.k) - 4)),
    kumpulan_nama = b.nama || CASE
      WHEN TRIM(locations.aras) <> '' THEN ' – ' || TRIM(locations.aras)
      ELSE ''
    END
FROM (
  SELECT id, REPLACE(kod_ruang, ' ', '') AS k
  FROM locations
) AS kk, buildings b
WHERE kk.id = locations.id
  AND b.id = locations.building_id
  AND (length(kk.k) - length(REPLACE(kk.k, '/', ''))) = 4
  AND b.id IN (
    -- Bangunan kediaman: mempunyai sekurang-kurangnya satu bilik bernombor/asrama.
    SELECT l2.building_id FROM locations l2
    WHERE LOWER(TRIM(l2.nama)) LIKE '%asrama%'
       OR LOWER(TRIM(l2.nama)) LIKE '%kamsis%'
       OR (
         LOWER(TRIM(l2.nama)) LIKE 'bilik %'
         AND SUBSTR(LTRIM(SUBSTR(LOWER(TRIM(l2.nama)), 6)), 1, 1) BETWEEN '0' AND '9'
       )
  );

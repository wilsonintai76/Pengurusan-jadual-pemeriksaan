-- Buang aset yang No. Siri Pendaftaran bukan format POLIKU `KPT/PKS/H|I|R/...`.
-- Baris seperti label model (`TV/SONY/BRAVIA`, `TYPE/YORK/24000`) atau awalan lain
-- (`KPM/T1/020`) bukan nombor pendaftaran aset dan menyebabkan jumlah aset melebihi SPPA.
DELETE FROM assets
WHERE NOT (
  no_siri_pendaftaran LIKE 'KPT/PKS/H/%'
  OR no_siri_pendaftaran LIKE 'KPT/PKS/I/%'
  OR no_siri_pendaftaran LIKE 'KPT/PKS/R/%'
);

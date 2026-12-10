-- --------------------------------------------------------------------
-- KEW.PA-7: jejak audit pengekstrakan.
--
-- Sebelum ini `kewpa7_documents` hanya menyimpan `extracted_json`. Tanpa hash fail,
-- versi penghurai dan status semakan, hasil lama tidak boleh dibandingkan atau
-- dijana semula, dan pengekstrakan ragu tidak dapat ditapis.
-- --------------------------------------------------------------------

ALTER TABLE kewpa7_documents ADD COLUMN file_sha256 TEXT;
ALTER TABLE kewpa7_documents ADD COLUMN parser_version TEXT;
ALTER TABLE kewpa7_documents ADD COLUMN status TEXT DEFAULT 'yakin';
ALTER TABLE kewpa7_documents ADD COLUMN issues_json TEXT;
ALTER TABLE kewpa7_documents ADD COLUMN sumber_teks TEXT;
ALTER TABLE kewpa7_documents ADD COLUMN imported_at TEXT;

-- Indeks carian: kunci idempotensi import CLI ialah id deterministik (`K7-CLI-<sha>-<n>`).
-- Ia SENGAJA tidak unik: memuat naik semula fail yang sama ialah sejarah sah (versi baharu).
CREATE INDEX IF NOT EXISTS idx_kewpa7_sha ON kewpa7_documents(file_sha256);
CREATE INDEX IF NOT EXISTS idx_kewpa7_status ON kewpa7_documents(status);

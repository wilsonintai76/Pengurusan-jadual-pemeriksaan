-- Jabatan/unit pejabat pengurusan tertinggi:
--   TPA  — Pejabat Timbalan Pengarah Akademik
--   TPSA — Pejabat Timbalan Pengarah Sokongan Akademik
-- (Pejabat Pengarah: PENGARAH, dicipta oleh migrasi peranan PEMANTAU.)
--
-- `INSERT OR IGNORE` supaya baris yang telah diuruskan pentadbir (nama, pasangan
-- silang) tidak ditimpa jika migrasi dijalankan berulang kali.
INSERT OR IGNORE INTO departments (id, nama) VALUES
  ('TPA',  'Pejabat Timbalan Pengarah Akademik'),
  ('TPSA', 'Pejabat Timbalan Pengarah Sokongan Akademik');

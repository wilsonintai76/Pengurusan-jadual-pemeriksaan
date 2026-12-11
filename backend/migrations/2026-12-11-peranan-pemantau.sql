-- Peranan PEMANTAU: pegawai yang **dinamakan** sebagai Penyelia Lokasi (PIC) pada
-- KEW.PA-7 tetapi tidak mengurus aset (cth. Pengarah, TPA, TPSA, KJ/KU yang tugas
-- sebenar dijalankan oleh PPAJ/PPAU). Skop LOCATION, tiada kebenaran tambahan —
-- hanya kebenaran asas `lihat`, supaya nama tetap tercetak pada borang.
INSERT INTO roles (id, nama, scope_type, default_tenure_months, keterangan)
VALUES (
  'PEMANTAU',
  'Pemantau / Penyelia Lokasi (Atas Nama)',
  'LOCATION',
  NULL,
  'Pegawai dinamakan sebagai PIC/Penyelia Lokasi pada KEW.PA-7 tetapi tidak mengurus aset (baca-sahaja) — cth. Pengarah, TPA, TPSA, KJ/KU yang diwakilkan.'
)
ON CONFLICT(id) DO UPDATE SET
  nama = excluded.nama,
  scope_type = excluded.scope_type,
  default_tenure_months = excluded.default_tenure_months,
  keterangan = excluded.keterangan;

INSERT INTO role_category (role_id, kategori) VALUES ('PEMANTAU', 'JAWATAN')
ON CONFLICT(role_id) DO UPDATE SET kategori = excluded.kategori;

-- Jabatan/unit "Pejabat Pengarah" — pendaftaran Pengarah, TPA dan TPSA.
-- (TPA/TPSA boleh diletakkan di bawah unit pengurusan jika pihak sekolah mahu.)
INSERT OR IGNORE INTO departments (id, nama) VALUES
  ('PENGARAH', 'Pejabat Pengarah');

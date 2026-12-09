-- Peranan PELAWAT: pengurusan tertinggi (Pengarah / Timbalan Pengarah) —
-- akses baca-sahaja global kepada dashboard dan kompilasi Pra-JKPAK.
-- Akaun kekal individu (jejak audit); peranan ini hanya memberi akses baca.

INSERT INTO roles (id, nama, scope_type, default_tenure_months, keterangan)
VALUES (
  'PELAWAT',
  'Pelawat Pengurusan (Baca-Sahaja)',
  'GLOBAL',
  NULL,
  'Pengurusan tertinggi (Pengarah/Timbalan Pengarah): akses baca-sahaja kepada dashboard & kompilasi Pra-JKPAK.'
)
ON CONFLICT(id) DO UPDATE SET
  nama = excluded.nama,
  scope_type = excluded.scope_type,
  default_tenure_months = excluded.default_tenure_months,
  keterangan = excluded.keterangan;

INSERT INTO role_category (role_id, kategori) VALUES ('PELAWAT', 'LANTIKAN')
ON CONFLICT(role_id) DO UPDATE SET kategori = excluded.kategori;

-- ====================================================================
-- Cloudflare D1 Database Schema - 3NF (Third Normal Form)
-- Database: poliku-aset-d1 (SQLite)
-- Pematuhan 1PP AM 2.4 & Sistem e-JAS Politeknik Kuching Sarawak
-- ====================================================================

-- PRAGMA Foreign Keys
PRAGMA foreign_keys = ON;

-- --------------------------------------------------------------------
-- 1. ENTITI INDUK & JADUAL RUJUKAN (LOOKUP TABLES - 3NF)
-- --------------------------------------------------------------------

-- 1.1 Jabatan & Unit (Menghapuskan pergantungan transitif nama/pasangan jabatan)
CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,                       -- cth: 'JTMK', 'JKM', 'JKE', 'JKA'
  nama TEXT NOT NULL,                        -- cth: 'Jabatan Teknologi Maklumat & Komunikasi'
  cross_partner_id TEXT,                     -- cth: 'JKE' (Pasangan Pemeriksaan Silang PBAC)
  ketua_jabatan TEXT,
  penolong_pegawai_aset TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (cross_partner_id) REFERENCES departments(id)
);

-- 1.2 Bangunan & Blok Kampus (Menghapuskan pergantungan atribut blok/zon dalam lokasi)
CREATE TABLE IF NOT EXISTS buildings (
  id TEXT PRIMARY KEY,                       -- cth: 'BLOK-E', 'BLOK-C', 'BENGKEL-JKM'
  kod TEXT NOT NULL UNIQUE,                  -- cth: 'BGN-E'
  nama TEXT NOT NULL,                        -- cth: 'Blok E (Teknologi Maklumat)'
  -- Kedudukan pada imej peta kampus (peratus 0–100 dari kiri atas).
  -- map_w/map_h = saiz kotak; NULL/0 bermakna pin sahaja.
  map_x REAL,
  map_y REAL,
  map_w REAL,
  map_h REAL,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 1.3 Kategori Ruang Fizikal
CREATE TABLE IF NOT EXISTS room_categories (
  id TEXT PRIMARY KEY,                       -- cth: 'MAKMAL_KOMPUTER', 'BENGKEL_TEKNIKAL'
  nama TEXT NOT NULL UNIQUE,                 -- cth: 'Makmal Komputer'
  keterangan TEXT
);

-- 1.4 Status Pemeriksaan (1PP AM 2.4)
CREATE TABLE IF NOT EXISTS inspection_statuses (
  id TEXT PRIMARY KEY,                       -- cth: 'BELUM_MULA', 'SEDANG', 'SELESAI', 'TANGGUH'
  nama TEXT NOT NULL UNIQUE,                 -- cth: 'Belum Mula', 'Sedang Dijalankan', 'Selesai'
  warna_kod TEXT DEFAULT '#475569'
);

-- 1.5 Kategori Aset Alih Kerajaan
CREATE TABLE IF NOT EXISTS asset_categories (
  id TEXT PRIMARY KEY,                       -- cth: 'HARTA_MODAL', 'ASET_RENDAH', 'SEMUA'
  nama TEXT NOT NULL UNIQUE                  -- cth: 'Harta Modal Sahaja', 'Aset Alih Bernilai Rendah'
);

-- --------------------------------------------------------------------
-- 2. ENTITI PEGAWAI & PENGGUNA (OFFICERS & USERS - 3NF)
-- Memisahkan maklumat peribadi/jawatan pegawai dari entiti bilik/jadual
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS officers (
  id TEXT PRIMARY KEY,                       -- cth: 'PEG-001', 'OFF-WILSON'
  nama TEXT NOT NULL,
  emel TEXT NOT NULL UNIQUE,
  gred TEXT NOT NULL,                        -- cth: 'FA29', 'DH41', 'N32'
  telefon TEXT,                              -- cth: '082-845512'
  sambungan TEXT,                            -- cth: 'Ext 124'
  department_id TEXT NOT NULL,
  -- Peranan TIDAK disimpan di sini: satu-satunya sumber ialah `role_assignments`
  -- (peranan + skop + tempoh). Paparan diterbitkan melalui `primaryRoleSql()`.
  status TEXT DEFAULT 'Aktif',
  -- Sesi tunggal: id sesi aktif (JWT `sid`). Log masuk baharu menggantikannya
  -- serta-merta, jadi peranti lama ditolak pada permintaan berikutnya.
  current_session_id TEXT,
  -- Aktiviti terakhir sesi aktif (UTC). Sesi tamat jika tiada aktiviti > had melahu.
  last_active_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (department_id) REFERENCES departments(id)
);

CREATE INDEX IF NOT EXISTS idx_officers_dept ON officers(department_id);
CREATE INDEX IF NOT EXISTS idx_officers_emel ON officers(emel);

-- Token set semula kata laluan (hash SHA-256 sahaja; sekali guna & luput).
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  officer_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (officer_id) REFERENCES officers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reset_token_officer ON password_reset_tokens(officer_id);
CREATE INDEX IF NOT EXISTS idx_reset_token_luput ON password_reset_tokens(expires_at);

-- --------------------------------------------------------------------
-- 3. ENTITI LOKASI & RUANG ASET (3NF NORMALIZED)
-- Hanya menyimpan kunci asing (FK). Tiada data bertindih penjaga/bangunan/jabatan.
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY,                       -- cth: 'LOK-001'
  kod_ruang TEXT NOT NULL UNIQUE,            -- cth: 'MAK-JTMK-01'
  nama TEXT NOT NULL,                        -- cth: 'Makmal Multimedia & Pengaturcaraan 1'
  department_id TEXT NOT NULL,               -- FK ke departments
  building_id TEXT NOT NULL,                 -- FK ke buildings
  aras TEXT NOT NULL,                        -- cth: 'Aras 2', 'Aras Bawah'
  map_x REAL,                                -- Pin lokasi pada imej peta kampus (%, 0–100)
  map_y REAL,                                -- Pin lokasi pada imej peta kampus (%, 0–100)
  kumpulan_aras TEXT,                        -- Asrama: kunci blok+aras, cth. '130101/BGN/ALA/01' (NULL = bukan asrama)
  kumpulan_nama TEXT,                        -- Nama paparan kumpulan, cth. 'Asrama Lelaki Blok A Aras 1'
  category_id TEXT NOT NULL,                 -- FK ke room_categories
  status_id TEXT NOT NULL DEFAULT 'BELUM_MULA', -- FK ke inspection_statuses
  tarikh_terakhir_diperiksa TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (department_id) REFERENCES departments(id),
  FOREIGN KEY (building_id) REFERENCES buildings(id),
  FOREIGN KEY (category_id) REFERENCES room_categories(id),
  FOREIGN KEY (status_id) REFERENCES inspection_statuses(id)
);

CREATE INDEX IF NOT EXISTS idx_loc_dept ON locations(department_id);
CREATE INDEX IF NOT EXISTS idx_loc_building ON locations(building_id);
CREATE INDEX IF NOT EXISTS idx_loc_status ON locations(status_id);
CREATE INDEX IF NOT EXISTS idx_loc_kod ON locations(kod_ruang);

-- --------------------------------------------------------------------
-- 4. JADUAL PERHUBUNGAN PENJAGA RUANG (LOCATION CUSTODIANS - 3NF)
-- Menyokong hubungan N:M (Satu bilik boleh ada >1 pegawai bertanggungjawab KEW.PA-7)
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS location_custodians (
  id TEXT PRIMARY KEY,
  location_id TEXT NOT NULL,
  officer_id TEXT NOT NULL,
  jenis_penjaga TEXT DEFAULT 'Pegawai Bertanggungjawab Utama', -- 'Utama', 'Pembantu', 'Pengesah'
  tarikh_lantikan TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE,
  FOREIGN KEY (officer_id) REFERENCES officers(id) ON DELETE RESTRICT,
  UNIQUE(location_id, officer_id)
);

CREATE INDEX IF NOT EXISTS idx_loc_cust_loc ON location_custodians(location_id);
CREATE INDEX IF NOT EXISTS idx_loc_cust_off ON location_custodians(officer_id);

-- --------------------------------------------------------------------
-- 5. ENTITI INDIVIDU ASET ALIH (ASSETS - 3NF)
-- Memisahkan item inventori daripada bilik, membolehkan perpindahan lokasi
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  no_siri_pendaftaran TEXT NOT NULL UNIQUE,  -- cth: 'KPT/PKS/H/07/13'
  keterangan TEXT NOT NULL,
  kategori_id TEXT NOT NULL,                 -- FK ke asset_categories
  location_id TEXT NOT NULL,                 -- Lokasi penempatan fizikal semasa
  tarikh_penempatan TEXT,
  status_fizikal TEXT DEFAULT 'Baik',        -- 'Baik', 'Rosak', 'Usang', 'Hilang'
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE RESTRICT,
  FOREIGN KEY (kategori_id) REFERENCES asset_categories(id)
);

CREATE INDEX IF NOT EXISTS idx_assets_loc ON assets(location_id);
CREATE INDEX IF NOT EXISTS idx_assets_siri ON assets(no_siri_pendaftaran);

-- --------------------------------------------------------------------
-- 6. SESI & JADUAL PEMERIKSAAN FIZIKAL (1PP AM 2.4 - 3NF)
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inspection_sessions (
  id TEXT PRIMARY KEY,                       -- cth: 'SESI-2026'
  tahun INTEGER NOT NULL UNIQUE,             -- cth: 2026
  tarikh_mula TEXT NOT NULL,
  tarikh_tamat TEXT NOT NULL,
  tarikh_pra_jkpak TEXT NOT NULL,
  sasaran_peratus INTEGER DEFAULT 100,
  status TEXT DEFAULT 'Aktif'
);

CREATE TABLE IF NOT EXISTS inspection_schedules (
  id TEXT PRIMARY KEY,                       -- cth: 'JAD-2026-001'
  session_id TEXT NOT NULL,                  -- FK ke inspection_sessions
  kod TEXT NOT NULL UNIQUE,                  -- cth: 'JAD/JTMK/2026/01'
  location_id TEXT NOT NULL,                 -- FK ke locations (satu ruang = satu jadual per sesi)
  department_id TEXT NOT NULL,               -- FK ke departments
  asset_category_id TEXT NOT NULL,           -- FK ke asset_categories
  siri INTEGER NOT NULL DEFAULT 1,           -- Siri pemeriksaan 1/2/3 (sukuan)
  aras TEXT,                                 -- Asrama/kamsis: aras pada blok (NULL = seluruh lokasi)
  kuantiti_aras INTEGER,                     -- Bilangan aset aras itu (dipecah daripada jumlah KEW.PA-7)
  tarikh_mula TEXT,                          -- NULL = belum ditetapkan oleh Penyelia Lokasi
  tarikh_tamat TEXT,                         -- NULL = belum ditetapkan oleh Penyelia Lokasi
  pemeriksa1_id TEXT,                        -- NULL = slot belum dituntut (self-assign pemeriksa)
  pemeriksa2_id TEXT,                        -- NULL = slot belum dituntut (self-assign pemeriksa)
  status_id TEXT NOT NULL DEFAULT 'BELUM_MULA',
  catatan TEXT,
  kewpa11_r2_key TEXT,                       -- Kunci objek fail R2 untuk KEW.PA-11 bertandatangan
  created_by_id TEXT,                        -- FK ke officers
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES inspection_sessions(id),
  FOREIGN KEY (location_id) REFERENCES locations(id),
  FOREIGN KEY (department_id) REFERENCES departments(id),
  FOREIGN KEY (asset_category_id) REFERENCES asset_categories(id),
  FOREIGN KEY (pemeriksa1_id) REFERENCES officers(id),
  FOREIGN KEY (pemeriksa2_id) REFERENCES officers(id),
  FOREIGN KEY (status_id) REFERENCES inspection_statuses(id),
  FOREIGN KEY (created_by_id) REFERENCES officers(id)
);

CREATE INDEX IF NOT EXISTS idx_sched_loc ON inspection_schedules(location_id);
CREATE INDEX IF NOT EXISTS idx_sched_dept ON inspection_schedules(department_id);
CREATE INDEX IF NOT EXISTS idx_sched_status ON inspection_schedules(status_id);
-- Setiap ruang diperiksa SEKALI sahaja dalam satu sesi; ruang asrama boleh dipecah
-- kepada beberapa jadual mengikut aras (satu jadual bagi setiap aras).
DROP INDEX IF EXISTS idx_sched_session_loc;
CREATE UNIQUE INDEX IF NOT EXISTS idx_sched_session_loc_aras
  ON inspection_schedules(session_id, location_id, COALESCE(aras, ''));

-- --------------------------------------------------------------------
-- 7. LAPORAN PEMERIKSAAN & PRA-JKPAK (3NF)
-- Memisahkan metrik penemuan fizikal daripada jadual
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inspection_reports (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL UNIQUE,
  kuantiti_diperiksa INTEGER NOT NULL DEFAULT 0,
  bil_elok INTEGER NOT NULL DEFAULT 0,
  bil_rosak INTEGER NOT NULL DEFAULT 0,
  bil_usang INTEGER NOT NULL DEFAULT 0,
  bil_hilang INTEGER NOT NULL DEFAULT 0,
  justifikasi_kerosakan TEXT,
  syor_tindakan TEXT,
  pematuhan_elemen TEXT,                     -- JSON penemuan 3 elemen PP AM 2.4
  tahap_pematuhan TEXT,                      -- CEMERLANG|BAIK|MEMUASKAN|KURANG MEMUASKAN
  disahkan_oleh_id TEXT,
  tarikh_pengesahan TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (schedule_id) REFERENCES inspection_schedules(id) ON DELETE CASCADE,
  FOREIGN KEY (disahkan_oleh_id) REFERENCES officers(id)
);

-- --------------------------------------------------------------------
-- 8. LOG AUDIT PBAC & DOKUMEN R2 CLOUDFLARE
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pbac_audit_logs (
  id TEXT PRIMARY KEY,
  timestamp TEXT DEFAULT (datetime('now')),
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL,
  department_id TEXT NOT NULL,
  status TEXT NOT NULL,
  FOREIGN KEY (department_id) REFERENCES departments(id)
);

CREATE INDEX IF NOT EXISTS idx_audit_time ON pbac_audit_logs(timestamp);

CREATE TABLE IF NOT EXISTS kewpa7_documents (
  id TEXT PRIMARY KEY,
  location_id TEXT,
  r2_file_key TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size INTEGER,
  mime_type TEXT DEFAULT 'application/pdf',
  extracted_json TEXT,
  ai_model_used TEXT DEFAULT '@cf/meta/llama-3.1-8b-instruct',
  -- Jejak audit pengekstrakan (lihat migrations/2026-12-10-kewpa7-audit.sql).
  file_sha256 TEXT,
  parser_version TEXT,
  status TEXT DEFAULT 'yakin',
  issues_json TEXT,
  sumber_teks TEXT,
  imported_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (location_id) REFERENCES locations(id)
);

CREATE INDEX IF NOT EXISTS idx_kewpa7_sha ON kewpa7_documents(file_sha256);
CREATE INDEX IF NOT EXISTS idx_kewpa7_status ON kewpa7_documents(status);
-- `v_locations_full` mencari dokumen terkini setiap ruang; tanpa indeks ini ia men-scan
-- seluruh jadual setiap kali paparan direktori dimuatkan.
CREATE INDEX IF NOT EXISTS idx_kewpa7_loc ON kewpa7_documents(location_id, created_at);

-- --------------------------------------------------------------------
-- 8b. KREDENSIAL PEGAWAI (AUTH - PBKDF2-SHA256, TIADA KATA LALUAN MENTAH)
-- Satu baris bagi setiap pegawai yang telah mengaktifkan akaun portal.
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS officer_credentials (
  officer_id TEXT PRIMARY KEY,
  emel TEXT NOT NULL UNIQUE,                 -- salinan untuk carian pantas
  password_hash TEXT NOT NULL,               -- hex PBKDF2-SHA256
  salt TEXT NOT NULL,                        -- hex 16 bait rawak
  iterations INTEGER NOT NULL DEFAULT 25000,
  activated_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (officer_id) REFERENCES officers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cred_emel ON officer_credentials(emel);

-- Bendera keselamatan kredensial (jadual sampingan supaya ALTER TABLE tidak diperlukan).
-- must_change = 1 apabila pentadbir menjana kata laluan sementara; pengguna wajib
-- menukarnya sebelum boleh menggunakan portal.
CREATE TABLE IF NOT EXISTS credential_flags (
  officer_id TEXT PRIMARY KEY,
  must_change INTEGER NOT NULL DEFAULT 1,
  issued_by TEXT,
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (officer_id) REFERENCES officers(id) ON DELETE CASCADE
);

-- --------------------------------------------------------------------
-- 9. PBAC: PERANAN (ROLES) & LANTIKAN BERSKOP (ROLE ASSIGNMENTS - 3NF)
-- Peranan = keupayaan; sekatan konteks disimpan sebagai lantikan berskop
-- dan bertempoh (valid_from/valid_to), bukan sebagai atribut pengguna.
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,                       -- 'PEMERIKSA', 'PENYELIA_LOKASI', ...
  nama TEXT NOT NULL,
  scope_type TEXT NOT NULL DEFAULT 'GLOBAL', -- 'GLOBAL' | 'DEPARTMENT' | 'LOCATION'
  default_tenure_months INTEGER,             -- PEMERIKSA = 24 bulan, NULL = sehingga ditamatkan
  keterangan TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS role_assignments (
  id TEXT PRIMARY KEY,
  officer_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  scope_type TEXT NOT NULL DEFAULT 'GLOBAL',
  scope_id TEXT,                             -- department_id / location_id / NULL bagi GLOBAL
  valid_from TEXT NOT NULL,                  -- YYYY-MM-DD (tarikh lantikan)
  valid_to TEXT,                             -- NULL = sehingga ditamatkan
  status TEXT NOT NULL DEFAULT 'AKTIF',      -- 'AKTIF' | 'DITAMATKAN'
  notes TEXT,
  created_by_id TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (officer_id) REFERENCES officers(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES roles(id),
  FOREIGN KEY (created_by_id) REFERENCES officers(id)
);

CREATE INDEX IF NOT EXISTS idx_role_assign_officer ON role_assignments(officer_id, role_id, valid_from, valid_to);
CREATE INDEX IF NOT EXISTS idx_role_assign_scope ON role_assignments(scope_type, scope_id);

-- Kamus peranan sistem (idempotent: selamat dijalankan berulang kali)
-- `roles` menyimpan kedua-dua dimensi: JAWATAN (jawatan hakiki HR) dan LANTIKAN
-- (kuasa bertempoh). Kategori disimpan dalam jadual sampingan `role_category`
-- supaya tiada ALTER TABLE diperlukan.
INSERT INTO roles (id, nama, scope_type, default_tenure_months, keterangan) VALUES
  ('KETUA_JABATAN', 'Ketua Jabatan / Unit (KJ/KU)', 'DEPARTMENT', NULL, 'Ketua jabatan / unit pemilik aset.'),
  ('KETUA_PROGRAM', 'Ketua Program (KP)', 'DEPARTMENT', NULL, 'Ketua program pengajian.'),
  ('PEGAWAI_ASET', 'Pegawai Aset (PA)', 'DEPARTMENT', NULL, 'Pegawai aset jabatan/unit pemilik aset.'),
  ('PENOLONG_PEGAWAI_ASET', 'Penolong Pegawai Aset Jabatan/Unit (PPAJ/PPAU)', 'DEPARTMENT', NULL, 'Penolong pegawai aset jabatan/unit pemilik aset.'),
  ('PENYELIA_LOKASI', 'Penyelia Lokasi (PL)', 'LOCATION', NULL, 'Pegawai penjaga/pengawal ruang aset (KEW.PA-7).'),
  ('PEMANTAU', 'Pemantau / Penyelia Lokasi (Atas Nama)', 'LOCATION', NULL, 'Pegawai dinamakan sebagai PIC/Penyelia Lokasi pada KEW.PA-7 tetapi tidak mengurus aset (baca-sahaja) — cth. Pengarah, TPA, TPSA, KJ/KU yang diwakilkan.'),
  ('PEMERIKSA', 'Pegawai Pemeriksa (PP)', 'GLOBAL', 24, 'LANTIKAN pemeriksa fizikal aset (1PP AM 2.4). Tempoh 2 tahun, boleh diperbaharui.'),
  ('PENTADBIR_SISTEM', 'Pentadbir Sistem', 'GLOBAL', NULL, 'Pentadbir sistem (superadmin) — unit SISTEM, bukan unit operasi.'),
  ('PELAWAT', 'Pelawat Pengurusan (Baca-Sahaja)', 'GLOBAL', NULL, 'Pengurusan tertinggi (Pengarah/Timbalan Pengarah): akses baca-sahaja kepada dashboard & kompilasi Pra-JKPAK.')
ON CONFLICT(id) DO UPDATE SET
  nama = excluded.nama,
  scope_type = excluded.scope_type,
  default_tenure_months = excluded.default_tenure_months,
  keterangan = excluded.keterangan;

-- Kategori peranan: JAWATAN (1 pegawai = 1, kekal) vs LANTIKAN (0..n, bertempoh).
CREATE TABLE IF NOT EXISTS role_category (
  role_id TEXT PRIMARY KEY,
  kategori TEXT NOT NULL CHECK (kategori IN ('JAWATAN', 'LANTIKAN')),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
);

INSERT INTO role_category (role_id, kategori) VALUES
  ('KETUA_JABATAN', 'JAWATAN'),
  ('KETUA_PROGRAM', 'JAWATAN'),
  ('PEGAWAI_ASET', 'JAWATAN'),
  ('PENOLONG_PEGAWAI_ASET', 'JAWATAN'),
  ('PENYELIA_LOKASI', 'JAWATAN'),
  ('PEMANTAU', 'JAWATAN'),
  ('PEMERIKSA', 'LANTIKAN'),
  ('PENTADBIR_SISTEM', 'LANTIKAN'),
  ('PELAWAT', 'LANTIKAN')
ON CONFLICT(role_id) DO UPDATE SET kategori = excluded.kategori;

-- Migrasi data daripada `officers.peranan` telah dibuang: lajur itu tidak lagi wujud.
-- Peranan kini hanya dalam `role_assignments`; backfill data lama dilakukan sekali
-- oleh migrasi `2026-11-03-buang-officers-jawatan-peranan.sql`.

-- --------------------------------------------------------------------
-- 9b. KITARAN PEMERIKSAAN & AGIHAN (INSPECTION CYCLES & ASSIGNMENTS)
-- Kitaran dijana setiap sesi; senarai lokasi layak dijana untuk tuntutan
-- oleh pegawai pemeriksa (model tuntutan kendiri yang sedia ada).
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inspection_cycles (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  kod TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL DEFAULT 'SEHALA',        -- 'SEHALA' | 'TIMBAL_BALIK'
  tarikh_mula TEXT NOT NULL,
  tarikh_tamat TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAF',        -- 'DRAF' | 'AKTIF' | 'SELESAI'
  snapshot_at TEXT,                           -- masa pasangan timbal balik dikunci
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES inspection_sessions(id)
);

CREATE TABLE IF NOT EXISTS inspection_assignments (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL,
  schedule_id TEXT,                           -- diisi apabila slot dituntut
  location_id TEXT NOT NULL,
  asset_id TEXT,                              -- agihan per-aset (pilihan)
  inspector_id TEXT,                          -- NULL = masih dalam kolam layak
  slot INTEGER,                               -- 1 atau 2 apabila dituntut
  status TEXT NOT NULL DEFAULT 'DITAWARKAN',  -- 'DITAWARKAN' | 'DITUNTUT' | 'DIBATALKAN'
  claimed_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (cycle_id) REFERENCES inspection_cycles(id) ON DELETE CASCADE,
  FOREIGN KEY (schedule_id) REFERENCES inspection_schedules(id) ON DELETE SET NULL,
  FOREIGN KEY (location_id) REFERENCES locations(id),
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE SET NULL,
  FOREIGN KEY (inspector_id) REFERENCES officers(id)
);

CREATE INDEX IF NOT EXISTS idx_assign_cycle ON inspection_assignments(cycle_id, status);
CREATE INDEX IF NOT EXISTS idx_assign_inspector ON inspection_assignments(inspector_id, cycle_id);
CREATE INDEX IF NOT EXISTS idx_assign_location ON inspection_assignments(location_id);

-- Satu slot (1/2) bagi setiap lokasi dalam sesuatu kitaran tidak boleh dituntut dua kali.
CREATE UNIQUE INDEX IF NOT EXISTS ux_assign_slot ON inspection_assignments(cycle_id, location_id, slot)
  WHERE slot IS NOT NULL;

-- Snapshot pasangan timbal balik yang dikunci semasa kitaran bermula (rujukan §6.5).
CREATE TABLE IF NOT EXISTS inspection_cycle_snapshots (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_by_id TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (cycle_id) REFERENCES inspection_cycles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cycle_snapshot ON inspection_cycle_snapshots(cycle_id);

-- Jejak penugasan semula: apabila pegawai tamat lantikan/bertukar jabatan, pentadbir
-- mesti menugaskan semula secara eksplisit (tiada perubahan senyap).
CREATE TABLE IF NOT EXISTS inspection_reassignments (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL,
  cycle_id TEXT NOT NULL,
  from_officer_id TEXT,
  to_officer_id TEXT,
  reason TEXT NOT NULL,
  note TEXT,
  created_by_id TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (assignment_id) REFERENCES inspection_assignments(id) ON DELETE CASCADE,
  FOREIGN KEY (cycle_id) REFERENCES inspection_cycles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reassign_cycle ON inspection_reassignments(cycle_id);

-- --------------------------------------------------------------------
-- 9c. NOTIFIKASI LANTIKAN (peringatan luput 60 hari + lantikan tamat)
-- Ditulis oleh Cron Trigger (`scheduled`) dan/atau imbasan manual pentadbir.
-- UNIQUE(assignment_id, jenis) memastikan notifikasi tidak berulang.
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenure_notices (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL,
  officer_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  jenis TEXT NOT NULL,                       -- 'LUPUT_60_HARI' | 'TAMAT'
  tarikh_luput TEXT,
  mesej TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'warning',  -- 'info' | 'warning' | 'critical'
  status TEXT NOT NULL DEFAULT 'BARU',       -- 'BARU' | 'DIBACA'
  created_at TEXT DEFAULT (datetime('now')),
  read_at TEXT,
  FOREIGN KEY (assignment_id) REFERENCES role_assignments(id) ON DELETE CASCADE,
  FOREIGN KEY (officer_id) REFERENCES officers(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_notice_assignment ON tenure_notices(assignment_id, jenis);
CREATE INDEX IF NOT EXISTS idx_notice_status ON tenure_notices(status, created_at);

-- --------------------------------------------------------------------
-- 9d. PENJANAAN MOD PEMERIKSAAN (UNIT PAIRING & GROUP TARGETS)
-- Mod ditentukan per pasangan unit (bukan per kitaran). Parameter Q/τ/1.25/1.5
-- boleh dilaras setiap kitaran dan setiap pelarasan dicatat dalam audit.
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cycle_parameters (
  cycle_id TEXT PRIMARY KEY,
  quota_q REAL NOT NULL DEFAULT 120,
  tolerance_tau REAL NOT NULL DEFAULT 0.2,
  overload_factor REAL NOT NULL DEFAULT 1.25,
  split_factor REAL NOT NULL DEFAULT 1.5,
  odd_unit_policy TEXT NOT NULL DEFAULT 'SIMPANAN', -- 'SIMPANAN' | 'TIGA'
  plan_version INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (cycle_id) REFERENCES inspection_cycles(id) ON DELETE CASCADE
);

-- Snapshot kiraan aset/pemeriksa bagi setiap unit pada masa pelan dikunci
CREATE TABLE IF NOT EXISTS cycle_unit_stats (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  asset_count INTEGER NOT NULL DEFAULT 0,
  inspector_count INTEGER NOT NULL DEFAULT 0,
  group_count INTEGER NOT NULL DEFAULT 0,
  reserve_count INTEGER NOT NULL DEFAULT 0,
  plan_version INTEGER NOT NULL DEFAULT 0,
  computed_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (cycle_id) REFERENCES inspection_cycles(id) ON DELETE CASCADE,
  FOREIGN KEY (unit_id) REFERENCES departments(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_unit_stats ON cycle_unit_stats(cycle_id, unit_id, plan_version);

CREATE TABLE IF NOT EXISTS inspector_groups (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  label TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 2,
  plan_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (cycle_id) REFERENCES inspection_cycles(id) ON DELETE CASCADE,
  FOREIGN KEY (unit_id) REFERENCES departments(id)
);

CREATE INDEX IF NOT EXISTS idx_group_cycle ON inspector_groups(cycle_id, plan_version);

CREATE TABLE IF NOT EXISTS group_members (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  officer_id TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 1,
  is_reserve INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (group_id) REFERENCES inspector_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (officer_id) REFERENCES officers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_group_member_officer ON group_members(officer_id);

CREATE TABLE IF NOT EXISTS unit_pairings (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL,
  unit_a TEXT NOT NULL,
  unit_b TEXT,
  mode TEXT NOT NULL DEFAULT 'SEHALA',       -- 'TIMBAL_BALIK' | 'SEHALA'
  weight_ab REAL,
  weight_ba REAL,
  reason TEXT,
  plan_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (cycle_id) REFERENCES inspection_cycles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pairing_cycle ON unit_pairings(cycle_id, plan_version);

CREATE TABLE IF NOT EXISTS group_targets (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  target_unit_id TEXT,
  asset_count INTEGER NOT NULL DEFAULT 0,
  direction TEXT NOT NULL DEFAULT 'SEHALA',  -- 'TIMBAL_BALIK' | 'SEHALA'
  split_index INTEGER NOT NULL DEFAULT 0,
  schedule_id TEXT,
  plan_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (cycle_id) REFERENCES inspection_cycles(id) ON DELETE CASCADE,
  FOREIGN KEY (group_id) REFERENCES inspector_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_group_target_cycle ON group_targets(cycle_id, plan_version);
CREATE INDEX IF NOT EXISTS idx_group_target_group ON group_targets(group_id);



-- --------------------------------------------------------------------
-- 10. PANDANGAN BERGABUNG 3NF (DENORMALIZED SQL VIEWS FOR PERFORMANCE)
-- Memudahkan pertanyaan API tanpa perlu menulis JOIN yang berulang
-- Views are recreated on every migration so their columns stay in sync.
--
-- PENTING (kuota D1): `v_locations_full` sebelum ini menggunakan ~12 subkueri
-- berkorelasi bagi SETIAP baris lokasi (setiap satu men-scan role_assignments /
-- location_custodians / officers / assets). Dengan 81 ruang, satu panggilan
-- `GET /api/locations` membaca puluhan ribu baris. Versi ini mengagregat setiap
-- jadual SEKALI melalui CTE + `ROW_NUMBER()`, kemudian join — bilangan baris
-- dibaca hampir linear dengan saiz jadual, bukan darab bilangan ruang.
-- --------------------------------------------------------------------
DROP VIEW IF EXISTS v_locations_full;
CREATE VIEW v_locations_full AS
WITH
  -- Lantikan PENYELIA_LOKASI aktif terkini bagi setiap ruang (mengatasi penjaga ruang).
  lantikan_aktif AS (
    SELECT ra.scope_id AS location_id,
           ra.officer_id,
           ROW_NUMBER() OVER (
             PARTITION BY ra.scope_id ORDER BY ra.valid_from DESC, ra.id DESC
           ) AS ranking
      FROM role_assignments ra
     WHERE ra.scope_type = 'LOCATION'
       AND ra.role_id = 'PENYELIA_LOKASI'
       AND ra.status = 'AKTIF'
       AND ra.valid_from <= date('now')
       AND (ra.valid_to IS NULL OR ra.valid_to >= date('now'))
  ),
  penjaga_ruang AS (
    SELECT location_id, MIN(officer_id) AS officer_id
      FROM location_custodians
     GROUP BY location_id
  ),
  penjaga_berkesan AS (
    SELECT l.id AS location_id,
           COALESCE(la.officer_id, pr.officer_id) AS officer_id,
           -- Penjaga daripada lantikan: jawatan = peranan lantikan itu sendiri
           -- (bukan peranan lain pegawai yang lebih baharu).
           CASE WHEN la.officer_id IS NOT NULL THEN 1 ELSE 0 END AS dari_lantikan
      FROM locations l
      LEFT JOIN lantikan_aktif la ON la.location_id = l.id AND la.ranking = 1
      LEFT JOIN penjaga_ruang pr ON pr.location_id = l.id
  ),
  jawatan_terkini AS (
    SELECT officer_id,
           role_id,
           ROW_NUMBER() OVER (
             PARTITION BY officer_id ORDER BY valid_from DESC, role_id ASC
           ) AS ranking
      FROM role_assignments
     WHERE status = 'AKTIF'
       AND valid_from <= date('now')
       AND (valid_to IS NULL OR valid_to >= date('now'))
  ),
  aset_kira AS (
    SELECT location_id, COUNT(*) AS bilangan FROM assets GROUP BY location_id
  ),
  jadual_terakhir AS (
    SELECT location_id,
           id,
           ROW_NUMBER() OVER (
             PARTITION BY location_id ORDER BY tarikh_mula DESC, id DESC
           ) AS ranking
      FROM inspection_schedules
  ),
  kewpa7_terakhir AS (
    SELECT location_id,
           id,
           created_at,
           ROW_NUMBER() OVER (
             PARTITION BY location_id ORDER BY created_at DESC, id DESC
           ) AS ranking
      FROM kewpa7_documents
     WHERE location_id IS NOT NULL
  )
SELECT
  l.id,
  l.kod_ruang AS kodRuang,
  l.nama,
  l.department_id AS jabatan,
  d.nama AS namaJabatan,
  rc.nama AS kategoriRuang,
  -- Luar Bangunan (KAW): medan Bangunan sengaja kosong untuk paparan; pautan
  -- dalaman kekal melalui `buildingId` (BGN-KAW).
  CASE WHEN l.category_id = 'LUAR_BANGUNAN' THEN '' ELSE b.nama END AS bangunan,
  -- Pautan kanonik ruang → bangunan; klien mengelompokkan ruang ikut id ini,
  -- bukan nama paparan (nama boleh berubah / bertindih dengan kod bangunan lain).
  l.building_id AS buildingId,
  l.aras,
  -- Pin lokasi pada imej peta kampus (khususnya Luar Bangunan yang tiada pin bangunan).
  l.map_x AS mapX,
  l.map_y AS mapY,
  l.kumpulan_aras AS kumpulanAras,
  l.kumpulan_nama AS kumpulanNama,
  st.nama AS statusPemeriksaan,
  l.tarikh_terakhir_diperiksa AS tarikhTerakhirDiperiksa,
  COALESCE(ak.bilangan, 0) AS anggaranAset,
  COALESCE(o.nama, 'Belum Dilantik') AS penjaga,
  COALESCE(
    CASE WHEN pb.dari_lantikan = 1 THEN rl.nama ELSE rp.nama END,
    ''
  ) AS penjagaJawatan,
  COALESCE(o.emel, '') AS penjagaEmel,
  COALESCE(o.telefon, '') AS penjagaTel,
  jt.id AS jadualId,
  k7.id AS kewpa7TerkiniId,
  k7.created_at AS tarikhKemaskiniKewpa7
FROM locations l
JOIN departments d ON l.department_id = d.id
JOIN buildings b ON l.building_id = b.id
JOIN room_categories rc ON l.category_id = rc.id
JOIN inspection_statuses st ON l.status_id = st.id
LEFT JOIN penjaga_berkesan pb ON pb.location_id = l.id
LEFT JOIN officers o ON o.id = pb.officer_id
LEFT JOIN jawatan_terkini jp ON jp.officer_id = pb.officer_id AND jp.ranking = 1
LEFT JOIN roles rp ON rp.id = jp.role_id
LEFT JOIN roles rl ON rl.id = 'PENYELIA_LOKASI'
LEFT JOIN aset_kira ak ON ak.location_id = l.id
LEFT JOIN jadual_terakhir jt ON jt.location_id = l.id AND jt.ranking = 1
LEFT JOIN kewpa7_terakhir k7 ON k7.location_id = l.id AND k7.ranking = 1;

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

-- ====================================================================
-- SEED DATA 3NF: POLITEKNIK KUCHING SARAWAK
-- ====================================================================

-- 1. Departments
-- Benih jabatan: HANYA semasa pemasangan baharu (jadual kosong).
-- Selepas direktori diuruskan oleh pentadbir, migrasi tidak menambah semula baris yang dipadam.
CREATE TABLE IF NOT EXISTS _seed_departments (id TEXT PRIMARY KEY, nama TEXT NOT NULL, cp TEXT);
DELETE FROM _seed_departments;
INSERT INTO _seed_departments (id, nama, cp) VALUES
  -- Akademik
  ('JKA',   'Jabatan Kejuruteraan Awam', NULL),
  ('JKM',   'Jabatan Kejuruteraan Mekanikal', NULL),
  ('JKPK',  'Jabatan Kejuruteraan Petrokimia', NULL),
  ('JKE',   'Jabatan Kejuruteraan Elektrik', NULL),
  ('JTMK',  'Jabatan Teknologi Maklumat & Komunikasi', NULL),
  ('JP',    'Jabatan Perdagangan', NULL),
  ('JMSK',  'Jabatan Matematik, Sains & Komputer', NULL),
  ('JPA',   'Jabatan Pengajian Am', NULL),
  -- Unit sokongan
  ('JHEP',  'Jabatan Hal Ehwal Pelajar', NULL),
  ('JSKK',  'Jabatan Sukan Ko-Kurikulum dan Kebudayaan', NULL),
  ('UKP',   'Unit Khidmat Pengurusan', NULL),
  ('UKK',   'Unit Komunikasi Korporat', NULL),
  ('UJK',   'Unit Jaminan Kualiti', NULL),
  ('UPIK',  'Unit Penyelidikan, Inovasi Dan Komersialan', NULL),
  ('UPPSI', 'Unit Pengurusan Psikologi', NULL),
  ('ULPL',  'Unit Latihan dan Pendidikan Lanjutan', NULL),
  ('CISEC', 'Corporate, Industrial Services & Employability Centre', NULL),
  -- Unit pentadbiran / perkhidmatan
  ('UPLI',  'Unit Perhubungan dan Latihan Industri', NULL),
  ('UK',    'Unit Keusahawanan', NULL),
  ('UIDM',  'Unit Pembangunan Instruksional & Multimedia', NULL),
  ('UPEP',  'Unit Pemeriksaan', NULL),
  ('UP',    'Unit Perpustakaan', NULL),
  ('UPKK',  'Unit Pengurusan Kolej Kediaman', NULL),
  ('UPS',   'Unit Pembangunan dan Senggaraan', NULL),
  ('UICT',  'Unit Teknologi Maklumat & Komunikasi', NULL),
  ('CTGEO', 'Centre of Technology Geomatic', NULL),
  ('UPSK',  'Unit Pengurusan Keselamatan dan Kesihatan', NULL),
  ('UPA',   'Unit Pengurusan Aset', NULL);

CREATE TABLE IF NOT EXISTS _seed_guard (kosong INTEGER);
DELETE FROM _seed_guard;
INSERT INTO _seed_guard (kosong) SELECT CASE WHEN COUNT(*) = 0 THEN 1 ELSE 0 END FROM departments;

INSERT INTO departments (id, nama, cross_partner_id)
SELECT s.id, s.nama, s.cp FROM _seed_departments s, _seed_guard g WHERE g.kosong = 1;

DROP TABLE IF EXISTS _seed_guard;
DROP TABLE IF EXISTS _seed_departments;

-- --------------------------------------------------------------------
-- 1.1b UNIT SISTEM (bukan operasi) & TANDA OPERASI JABATAN
-- Akaun pentadbir sistem memerlukan jabatan (FK officers.department_id)
-- tetapi bukan unit operasi: tiada aset, tiada kumpulan pemeriksa, dan
-- dikecualikan daripada pasangan silang / penjanaan kitaran.
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS department_settings (
  department_id TEXT PRIMARY KEY,
  is_operational INTEGER NOT NULL DEFAULT 1,   -- 0 = unit sistem/pentadbiran
  keterangan TEXT,
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
);

INSERT INTO departments (id, nama, cross_partner_id)
SELECT 'SISTEM', 'Pentadbiran Sistem (Bukan Unit Operasi)', NULL
WHERE NOT EXISTS (SELECT 1 FROM departments WHERE id = 'SISTEM');

INSERT OR IGNORE INTO departments (id, nama) VALUES
  ('PENGARAH', 'Pejabat Pengarah'),
  ('TPA', 'Pejabat Timbalan Pengarah Akademik'),
  ('TPSA', 'Pejabat Timbalan Pengarah Sokongan Akademik');

INSERT INTO department_settings (department_id, is_operational, keterangan)
VALUES ('SISTEM', 0, 'Akaun pentadbir sistem; dikecualikan daripada pasangan silang dan penjanaan kitaran.')
ON CONFLICT(department_id) DO UPDATE SET
  is_operational = 0,
  keterangan = excluded.keterangan;

-- Pindahkan akaun pentadbir "tulen" (tiada peranan operasi) ke unit SISTEM.
UPDATE officers
SET department_id = 'SISTEM', updated_at = datetime('now')
WHERE department_id <> 'SISTEM'
  AND EXISTS (
    SELECT 1 FROM role_assignments ra
    WHERE ra.officer_id = officers.id AND ra.role_id = 'PENTADBIR_SISTEM' AND ra.status = 'AKTIF'
  )
  AND NOT EXISTS (
    SELECT 1 FROM role_assignments ro
    WHERE ro.officer_id = officers.id
      AND ro.role_id IN ('PEMERIKSA','PENYELIA_LOKASI','PENOLONG_PEGAWAI_ASET')
      AND ro.status = 'AKTIF'
  );

-- 2. Buildings
-- Tiada seed bangunan: bangunan dicipta daripada KEW.PA-7 (`ensureBuildingId`)
-- atau ditanda pentadbir di Peta Bangunan. Seed lama menyebabkan bangunan yang
-- dipadam dicipta semula pada setiap deploy.
-- Bangunan pseudo Luar Bangunan: nama paparan diselaraskan (id kekal BGN-KAW).
UPDATE buildings SET nama = 'Luar Bangunan' WHERE id = 'BGN-KAW';

-- 3. Room Categories
INSERT OR IGNORE INTO room_categories (id, nama) VALUES
('MAKMAL_KOMPUTER', 'Makmal Komputer'),
('BENGKEL_TEKNIKAL', 'Bengkel Teknikal'),
('BILIK_KULIAH', 'Bilik Kuliah'),
('BILIK_PELAYAN', 'Bilik Pelayan'),
('STOR_ARKIB', 'Stor & Arkib'),
('STUDIO', 'Studio'),
('PUSAT_SUMBER', 'Pusat Sumber'),
('PEJABAT', 'Pejabat Pentadbiran'),
('LUAR_BANGUNAN', 'Luar Bangunan');

-- 4. Inspection Statuses
INSERT OR IGNORE INTO inspection_statuses (id, nama, warna_kod) VALUES
('BELUM_MULA', 'Belum Mula', '#475569'),
('SEDANG', 'Sedang Dijalankan', '#d97706'),
('SELESAI', 'Selesai', '#059669'),
('TANGGUH', 'Tertangguh', '#dc2626');

-- 5. Asset Categories
INSERT OR IGNORE INTO asset_categories (id, nama) VALUES
('SEMUA', 'Semua (Harta Modal & Aset Bernilai Rendah)'),
('HARTA_MODAL', 'Harta Modal Sahaja'),
('ASET_RENDAH', 'Aset Alih Bernilai Rendah Sahaja');

-- 6. Takwim Perancangan Tahunan (Tetapan)
-- Perancangan setahun: banyak tarikh bagi satu sesi (mesyuarat Pra-JKPAK Bil. 1..n,
-- tempoh pemeriksaan, lain-lain). Tiada data contoh — pentadbir menambah sendiri.
CREATE TABLE IF NOT EXISTS annual_calendar (
  id TEXT PRIMARY KEY,
  tahun INTEGER NOT NULL,
  tarikh TEXT NOT NULL,                       -- YYYY-MM-DD
  tajuk TEXT NOT NULL,                        -- cth. 'Mesyuarat Pra-JKPAK Bil. 1'
  kategori TEXT NOT NULL DEFAULT 'LAIN',      -- MESYUARAT_PRA_JKPAK | PEMERIKSAAN | LAIN
  catatan TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE (tahun, tajuk, tarikh)
);

CREATE INDEX IF NOT EXISTS idx_annual_calendar_year ON annual_calendar(tahun, tarikh);

-- ====================================================================
-- NOTA: Skema ini hanya menyemai data rujukan sistem (jabatan, kategori ruang,
-- status pemeriksaan, kategori aset). Tiada data contoh dan tiada seed bangunan.
-- Bangunan, pegawai, lokasi, jadual pemeriksaan dan aset didaftarkan melalui UI/API.
-- ====================================================================

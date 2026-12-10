-- --------------------------------------------------------------------
-- DIREKTORI JABATAN & UNIT — Politeknik Kuching Sarawak
--
-- Senarai rasmi daripada carta organisasi (Akademik + Unit Sokongan).
-- `INSERT OR IGNORE` supaya baris yang sudah diuruskan pentadbir (nama, pasangan
-- silang, ketua jabatan) TIDAK ditimpa. Migrasi ini dijalankan sekali sahaja
-- (lihat guard dalam scripts/deploy.mjs); jabatan yang dipadam selepas itu
-- tidak akan ditambah semula.
--
-- Nota: id tanpa akronim dalam carta organisasi (UJK, UKEU, UPKESH) diterbitkan
-- daripada nama unit. Semua id sepadan dengan yang dipaparkan pada UI.
-- --------------------------------------------------------------------

INSERT OR IGNORE INTO departments (id, nama) VALUES
  -- Akademik
  ('JKA',   'Jabatan Kejuruteraan Awam'),
  ('JKM',   'Jabatan Kejuruteraan Mekanikal'),
  ('JKPK',  'Jabatan Kejuruteraan Petrokimia'),
  ('JKE',   'Jabatan Kejuruteraan Elektrik'),
  ('JTMK',  'Jabatan Teknologi Maklumat & Komunikasi'),
  ('JP',    'Jabatan Perdagangan'),
  ('JMSK',  'Jabatan Matematik, Sains & Komputer'),
  ('JPA',   'Jabatan Pengajian Am'),
  -- Unit sokongan
  ('JHEP',  'Jabatan Hal Ehwal Pelajar'),
  ('JSKK',  'Jabatan Sukan Ko-Kurikulum dan Kebudayaan'),
  ('UKP',   'Unit Khidmat Pengurusan'),
  ('UKK',   'Unit Komunikasi Korporat'),
  ('UJK',   'Unit Jaminan Kualiti'),
  ('UPIK',  'Unit Penyelidikan, Inovasi Dan Komersialan'),
  ('UPPSI', 'Unit Pengurusan Psikologi'),
  ('ULPL',  'Unit Latihan dan Pendidikan Lanjutan'),
  ('CISEC', 'Corporate, Industrial Services & Employability Centre'),
  -- Unit pentadbiran / perkhidmatan
  ('UPLI',  'Unit Perhubungan dan Latihan Industri'),
  ('UKEU',  'Unit Keusahawanan'),
  ('UIDM',  'Unit Pembangunan Instruksional & Multimedia'),
  ('UPEP',  'Unit Pemeriksaan'),
  ('UP',    'Unit Perpustakaan'),
  ('UPKK',  'Unit Pengurusan Kolej Kediaman'),
  ('UPS',   'Unit Pembangunan dan Senggaraan'),
  ('UICT',  'Unit Teknologi Maklumat & Komunikasi'),
  ('CTGEO', 'Centre of Technology Geomatic'),
  ('UPKESH','Unit Pengurusan Keselamatan dan Kesihatan'),
  ('UPA',   'Unit Pengurusan Aset');

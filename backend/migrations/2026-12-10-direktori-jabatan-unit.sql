-- --------------------------------------------------------------------
-- DIREKTORI JABATAN & UNIT — Politeknik Kuching Sarawak
--
-- Senarai rasmi daripada carta organisasi (Akademik + Unit Sokongan).
-- `INSERT OR IGNORE` supaya baris yang sudah diuruskan pentadbir (nama, pasangan
-- silang, ketua jabatan) TIDAK ditimpa. Migrasi ini dijalankan sekali sahaja
-- (lihat guard dalam scripts/deploy.mjs); jabatan yang dipadam selepas itu
-- tidak akan ditambah semula.
--
-- Nota: kod mengikut akronim carta organisasi; bagi unit tanpa akronim, `UJK` (Unit
-- Jaminan Kualiti) diterbitkan daripada nama, manakala `UK` (Unit Keusahawanan) dan
-- `UPSK` (Unit Pengurusan Keselamatan dan Kesihatan) ialah pilihan sekolah.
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
  ('UK',    'Unit Keusahawanan'),
  ('UIDM',  'Unit Pembangunan Instruksional & Multimedia'),
  ('UPEP',  'Unit Pemeriksaan'),
  ('UP',    'Unit Perpustakaan'),
  ('UPKK',  'Unit Pengurusan Kolej Kediaman'),
  ('UPS',   'Unit Pembangunan dan Senggaraan'),
  ('UICT',  'Unit Teknologi Maklumat & Komunikasi'),
  ('CTGEO', 'Centre of Technology Geomatic'),
  ('UPSK',  'Unit Pengurusan Keselamatan dan Kesihatan'),
  ('UPA',   'Unit Pengurusan Aset');

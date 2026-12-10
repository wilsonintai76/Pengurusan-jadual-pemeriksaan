-- --------------------------------------------------------------------
-- TUKAR KOD UNIT KEPADA SINGKATAN PILIHAN SEKOLAH
--
--   UKEU   -> UK    (Unit Keusahawanan)
--   UPKESH -> UPSK  (Unit Pengurusan Keselamatan dan Kesihatan)
--
-- Kod jabatan ialah kunci primer dan tidak boleh diubah melalui UI, jadi pertukaran
-- dibuat di sini: salin baris, pindahkan semua rujukan, kemudian padam kod lama.
-- `UJK` (Unit Jaminan Kualiti) dikekalkan.
-- --------------------------------------------------------------------

-- 1. UKEU -> UK
INSERT OR IGNORE INTO departments (id, nama, cross_partner_id, ketua_jabatan, penolong_pegawai_aset)
SELECT 'UK', nama, cross_partner_id, ketua_jabatan, penolong_pegawai_aset
  FROM departments WHERE id = 'UKEU';

UPDATE department_settings SET department_id = 'UK' WHERE department_id = 'UKEU';
UPDATE officers            SET department_id = 'UK' WHERE department_id = 'UKEU';
UPDATE locations           SET department_id = 'UK' WHERE department_id = 'UKEU';
UPDATE inspection_schedules SET department_id = 'UK' WHERE department_id = 'UKEU';
UPDATE pbac_audit_logs     SET department_id = 'UK' WHERE department_id = 'UKEU';
UPDATE role_assignments    SET scope_id = 'UK'
 WHERE scope_type = 'DEPARTMENT' AND scope_id = 'UKEU';
UPDATE departments         SET cross_partner_id = 'UK' WHERE cross_partner_id = 'UKEU';

DELETE FROM departments WHERE id = 'UKEU' AND EXISTS (SELECT 1 FROM departments WHERE id = 'UK');

-- 2. UPKESH -> UPSK
INSERT OR IGNORE INTO departments (id, nama, cross_partner_id, ketua_jabatan, penolong_pegawai_aset)
SELECT 'UPSK', nama, cross_partner_id, ketua_jabatan, penolong_pegawai_aset
  FROM departments WHERE id = 'UPKESH';

UPDATE department_settings SET department_id = 'UPSK' WHERE department_id = 'UPKESH';
UPDATE officers            SET department_id = 'UPSK' WHERE department_id = 'UPKESH';
UPDATE locations           SET department_id = 'UPSK' WHERE department_id = 'UPKESH';
UPDATE inspection_schedules SET department_id = 'UPSK' WHERE department_id = 'UPKESH';
UPDATE pbac_audit_logs     SET department_id = 'UPSK' WHERE department_id = 'UPKESH';
UPDATE role_assignments    SET scope_id = 'UPSK'
 WHERE scope_type = 'DEPARTMENT' AND scope_id = 'UPKESH';
UPDATE departments         SET cross_partner_id = 'UPSK' WHERE cross_partner_id = 'UPKESH';

DELETE FROM departments WHERE id = 'UPKESH' AND EXISTS (SELECT 1 FROM departments WHERE id = 'UPSK');

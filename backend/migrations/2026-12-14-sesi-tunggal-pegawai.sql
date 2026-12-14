-- Sesi tunggal + had melahu bagi setiap pegawai.
-- `current_session_id` = id sesi (JWT `sid`) yang sah; log masuk baharu menimpa nilai
-- ini supaya sesi pada peranti lama ditolak pada permintaan berikutnya.
-- `last_active_at` = aktiviti terakhir (UTC) untuk log keluar automatik apabila melahu.
ALTER TABLE officers ADD COLUMN current_session_id TEXT;
ALTER TABLE officers ADD COLUMN last_active_at TEXT;

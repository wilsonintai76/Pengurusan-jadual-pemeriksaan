-- --------------------------------------------------------------------
-- TOKEN SET SEMULA KATA LALUAN
--
-- Token asal dihantar melalui e-mel; hanya hash SHA-256 disimpan (sama seperti
-- kata laluan) supaya kebocoran D1 tidak membolehkan penyalahgunaan token.
-- Sekali guna (`used_at`), luput (`expires_at`), dan satu token aktif per pegawai.
-- --------------------------------------------------------------------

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

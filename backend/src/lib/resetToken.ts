import type { D1Database } from '@cloudflare/workers-types';

/**
 * Token set semula kata laluan — **hash SHA-256 sahaja** disimpan, sama seperti kata laluan.
 * Token asal hanya wujud dalam pautan e-mel; jika D1 bocor, token tidak boleh diguna.
 */

/** Tempoh sah lalai (minit) bagi pautan set semula. */
export const TOKEN_SAH_MINIT = 60;

export interface TokenRow {
  officer_id: string;
  expires_at: string;
  used_at: string | null;
}

function keHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Hash token (SHA-256 hex) — kunci carian dalam jadual. */
export async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  return keHex(await crypto.subtle.digest('SHA-256', data));
}

/** Token rawak 32 bait (base64url) untuk pautan e-mel. */
export function janaToken(): string {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  return btoa(String.fromCharCode(...buf))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Cipta token baharu untuk pegawai dan batalkan token lama yang belum digunakan.
 * Pulangkan token **asal** (untuk dimasukkan ke pautan) — bukan hash.
 */
export async function ciptaTokenSetSemula(
  db: D1Database,
  officerId: string,
  minitSah = TOKEN_SAH_MINIT
): Promise<{ token: string; luput: string }> {
  const token = janaToken();
  const hash = await hashToken(token);

  // Hanya satu token aktif bagi setiap pegawai.
  await db
    .prepare(`UPDATE password_reset_tokens SET used_at = datetime('now')
               WHERE officer_id = ? AND used_at IS NULL`)
    .bind(officerId)
    .run();

  await db
    .prepare(
      `INSERT INTO password_reset_tokens (token_hash, officer_id, expires_at)
       VALUES (?, ?, datetime('now', ?))`
    )
    .bind(hash, officerId, `+${minitSah} minutes`)
    .run();

  const row = await db
    .prepare('SELECT expires_at FROM password_reset_tokens WHERE token_hash = ?')
    .bind(hash)
    .first<{ expires_at: string }>();

  return { token, luput: row?.expires_at ?? '' };
}

/** Sahkan token: mesti wujud, belum digunakan dan belum luput. */
export async function sahkanTokenSetSemula(
  db: D1Database,
  token: string
): Promise<{ officerId: string } | null> {
  if (!token || token.length < 16) return null;
  const hash = await hashToken(token);

  const row = await db
    .prepare(
      `SELECT officer_id, expires_at, used_at FROM password_reset_tokens
        WHERE token_hash = ? AND used_at IS NULL AND expires_at >= datetime('now')
        LIMIT 1`
    )
    .bind(hash)
    .first<TokenRow>();

  return row ? { officerId: row.officer_id } : null;
}

/** Tandakan token sudah digunakan (sekali guna). */
export async function gunakanToken(db: D1Database, token: string): Promise<void> {
  const hash = await hashToken(token);
  await db
    .prepare(`UPDATE password_reset_tokens SET used_at = datetime('now')
               WHERE token_hash = ? AND used_at IS NULL`)
    .bind(hash)
    .run();
}

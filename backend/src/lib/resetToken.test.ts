import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  TOKEN_SAH_MINIT,
  ciptaTokenSetSemula,
  gunakanToken,
  hashToken,
  sahkanTokenSetSemula,
} from './resetToken';

/**
 * Ujian token set semula terhadap SQLite sebenar (skema `backend/schema.sql`).
 * Fokus: token disimpan sebagai hash, sekali guna, luput, dan hanya satu aktif
 * bagi setiap pegawai.
 */
const SKEMA = readFileSync('backend/schema.sql', 'utf8');

function d1Tiruan(db: DatabaseSync): D1Database {
  return {
    prepare(sql: string) {
      let params: unknown[] = [];
      const api = {
        bind(...args: unknown[]) {
          params = args;
          return api;
        },
        async first<T>() {
          return (db.prepare(sql).get(...(params as never[])) ?? null) as T | null;
        },
        async all<T>() {
          return { results: db.prepare(sql).all(...(params as never[])) as T[], success: true };
        },
        async run() {
          const hasil = db.prepare(sql).run(...(params as never[]));
          return { success: true, meta: { changes: hasil.changes } };
        },
      };
      return api;
    },
  } as unknown as D1Database;
}

function sediakan() {
  const db = new DatabaseSync(':memory:');
  db.exec(SKEMA);
  db.exec(`
    INSERT INTO officers (id, nama, emel, gred, department_id)
    VALUES ('PEG-1', 'Pegawai Ujian', 'pegawai@poliku.test', 'N29', 'UP');
  `);
  return d1Tiruan(db);
}

describe('token set semula kata laluan', () => {
  it('menyimpan hanya hash token', async () => {
    const d1 = sediakan();
    const { token } = await ciptaTokenSetSemula(d1, 'PEG-1');

    const simpan = await d1
      .prepare('SELECT token_hash FROM password_reset_tokens')
      .all<{ token_hash: string }>();
    expect(simpan.results).toHaveLength(1);
    expect(simpan.results[0].token_hash).toBe(await hashToken(token));
    expect(simpan.results[0].token_hash).not.toBe(token);
  });

  it('mengesahkan token baharu dan menolak selepas digunakan', async () => {
    const d1 = sediakan();
    const { token } = await ciptaTokenSetSemula(d1, 'PEG-1');

    expect(await sahkanTokenSetSemula(d1, token)).toEqual({ officerId: 'PEG-1' });

    await gunakanToken(d1, token);
    expect(await sahkanTokenSetSemula(d1, token)).toBeNull();
  });

  it('membatalkan token lama apabila token baharu diminta', async () => {
    const d1 = sediakan();
    const pertama = await ciptaTokenSetSemula(d1, 'PEG-1');
    const kedua = await ciptaTokenSetSemula(d1, 'PEG-1');

    expect(await sahkanTokenSetSemula(d1, pertama.token)).toBeNull();
    expect(await sahkanTokenSetSemula(d1, kedua.token)).toEqual({ officerId: 'PEG-1' });
  });

  it('menolak token luput dan token terlalu pendek', async () => {
    const d1 = sediakan();
    const { token } = await ciptaTokenSetSemula(d1, 'PEG-1');

    await d1
      .prepare(
        `UPDATE password_reset_tokens SET expires_at = datetime('now', '-1 minute')
          WHERE token_hash = ?`
      )
      .bind(await hashToken(token))
      .run();

    expect(await sahkanTokenSetSemula(d1, token)).toBeNull();
    expect(await sahkanTokenSetSemula(d1, 'pendek')).toBeNull();
  });

  it('menetapkan tempoh sah 60 minit secara lalai', async () => {
    const d1 = sediakan();
    const { luput } = await ciptaTokenSetSemula(d1, 'PEG-1');

    const baki = await d1
      .prepare(
        `SELECT CAST(ROUND((julianday(?) - julianday('now')) * 24 * 60) AS INTEGER) AS minit`
      )
      .bind(luput)
      .first<{ minit: number }>();

    expect(TOKEN_SAH_MINIT).toBe(60);
    expect(baki?.minit).toBeGreaterThanOrEqual(59);
    expect(baki?.minit).toBeLessThanOrEqual(60);
  });
});

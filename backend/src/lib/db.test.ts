import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { DB } from './db';
import { ensureBuildingId, ensureKawasanBuildingId } from './db';

/**
 * Ujian `ensureBuildingId` / `ensureKawasanBuildingId` terhadap SQLite sebenar
 * dengan skema `backend/schema.sql`.
 */
const SKEMA = readFileSync('backend/schema.sql', 'utf8');

function d1Tiruan(db: DatabaseSync): DB {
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
  } as unknown as DB;
}

function sediakan() {
  const db = new DatabaseSync(':memory:');
  db.exec(SKEMA);
  return { db, d1: d1Tiruan(db) };
}

describe('bangunan pseudo Luar Bangunan (KAW)', () => {
  it('mencipta bangunan pseudo bernama "Luar Bangunan"', async () => {
    const { db, d1 } = sediakan();
    expect(await ensureKawasanBuildingId(d1)).toBe('BGN-KAW');
    expect(
      db.prepare('SELECT nama, kod FROM buildings WHERE id = ?').get('BGN-KAW')
    ).toEqual({ nama: 'Luar Bangunan', kod: 'KAW' });
  });

  it('tidak memautkan ruang BGN ke bangunan pseudo hanya kerana nama sama', async () => {
    const { d1 } = sediakan();
    await ensureKawasanBuildingId(d1);
    expect(await ensureBuildingId(d1, 'Luar Bangunan')).not.toBe('BGN-KAW');
  });
});

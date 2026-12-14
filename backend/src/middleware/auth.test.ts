import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { Bindings } from '../types';
import { signToken } from '../lib/auth';
import { getAuthUser, requireAuth, type AppEnv } from './auth';

/** Ujian sesi tunggal + had melahu pada `requireAuth` dengan SQLite sebenar. */
const SKEMA = readFileSync('backend/schema.sql', 'utf8');
const SECRET = 'rahsia-ujian-yang-cukup-panjang-32';

const PEGAWAI = {
  id: 'PEG-SESI',
  nama: 'Pegawai Ujian Sesi',
  emel: 'sesi@poliku.test',
  dept: 'SISTEM',
};

function d1Tiruan(db: DatabaseSync) {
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
  };
}

function sediakan() {
  const db = new DatabaseSync(':memory:');
  db.exec(SKEMA);
  db.prepare(
    `INSERT INTO officers (id, nama, emel, gred, department_id, current_session_id, last_active_at)
     VALUES (?, ?, ?, 'N41', ?, 'SESI-1', datetime('now'))`
  ).run(PEGAWAI.id, PEGAWAI.nama, PEGAWAI.emel, PEGAWAI.dept);

  const aplikasi = new Hono<AppEnv>();
  aplikasi.get('/protected', requireAuth, (c) =>
    c.json({ success: true, sessionId: getAuthUser(c)?.sessionId })
  );

  const env = { DB: d1Tiruan(db), JWT_SECRET: SECRET } as unknown as Bindings;
  return { db, aplikasi, env };
}

async function tokenUntuk(sid?: string) {
  const { token } = await signToken(
    { id: PEGAWAI.id, emel: PEGAWAI.emel, ...(sid ? { sid } : {}) },
    SECRET
  );
  return token;
}

const panggil = (aplikasi: ReturnType<typeof sediakan>['aplikasi'], env: Bindings, token: string) =>
  aplikasi.request('/protected', { headers: { authorization: `Bearer ${token}` } }, env);

describe('requireAuth — sesi tunggal & had melahu', () => {
  it('menerima token yang sid-nya sepadan dengan sesi aktif', async () => {
    const { aplikasi, env } = sediakan();
    const respons = await panggil(aplikasi, env, await tokenUntuk('SESI-1'));
    expect(respons.status).toBe(200);
    expect((await respons.json()) as any).toMatchObject({ sessionId: 'SESI-1' });
  });

  it('menolak token lama apabila akaun log masuk pada peranti lain', async () => {
    const { aplikasi, db, env } = sediakan();
    const tokenLama = await tokenUntuk('SESI-1');
    db.prepare("UPDATE officers SET current_session_id = 'SESI-2' WHERE id = ?").run(PEGAWAI.id);

    const respons = await panggil(aplikasi, env, tokenLama);
    expect(respons.status).toBe(401);
    expect((await respons.json()) as any).toMatchObject({ code: 'SESSION_REVOKED' });
  });

  it('menolak token tanpa sid (sesi format lama)', async () => {
    const { aplikasi, env } = sediakan();
    const respons = await panggil(aplikasi, env, await tokenUntuk());
    expect(respons.status).toBe(401);
    expect((await respons.json()) as any).toMatchObject({ code: 'SESSION_EXPIRED' });
  });

  it('menamatkan sesi selepas 30 minit tanpa aktiviti', async () => {
    const { aplikasi, db, env } = sediakan();
    db.prepare(
      "UPDATE officers SET last_active_at = datetime('now', '-31 minutes') WHERE id = ?"
    ).run(PEGAWAI.id);

    const respons = await panggil(aplikasi, env, await tokenUntuk('SESI-1'));
    expect(respons.status).toBe(401);
    expect((await respons.json()) as any).toMatchObject({ code: 'SESSION_IDLE' });
    expect(
      db.prepare('SELECT current_session_id FROM officers WHERE id = ?').get(PEGAWAI.id)
    ).toEqual({ current_session_id: null });
  });

  it('mengemas kini last_active_at selepas aktiviti', async () => {
    const { aplikasi, db, env } = sediakan();
    db.prepare(
      "UPDATE officers SET last_active_at = datetime('now', '-2 minutes') WHERE id = ?"
    ).run(PEGAWAI.id);

    const respons = await panggil(aplikasi, env, await tokenUntuk('SESI-1'));
    expect(respons.status).toBe(200);

    const { last_active_at } = db
      .prepare('SELECT last_active_at FROM officers WHERE id = ?')
      .get(PEGAWAI.id) as { last_active_at: string };
    const umurMinit = (Date.now() - Date.parse(`${last_active_at.replace(' ', 'T')}Z`)) / 60000;
    expect(umurMinit).toBeLessThan(1);
  });
});

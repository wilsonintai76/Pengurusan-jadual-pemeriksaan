import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { Bindings } from '../types';
import { writeCredential } from '../lib/credentials';
import { requireAuth, type AppEnv } from '../middleware/auth';
import { authRoute } from './auth';

/** Ujian masuk/keluar sesi: satu sesi sahaja bagi setiap pegawai. */
const SKEMA = readFileSync('backend/schema.sql', 'utf8');
const SECRET = 'rahsia-ujian-sesi-yang-cukup-panjang-32';
const KATA_LALUAN = 'KataLaluan123!';
const PEGAWAI = {
  id: 'PEG-LOGIN',
  nama: 'Pegawai Ujian Login',
  emel: 'login@poliku.test',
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

async function sediakan() {
  const db = new DatabaseSync(':memory:');
  db.exec(SKEMA);
  db.prepare(
    `INSERT INTO officers (id, nama, emel, gred, department_id)
     VALUES (?, ?, ?, 'N41', ?)`
  ).run(PEGAWAI.id, PEGAWAI.nama, PEGAWAI.emel, PEGAWAI.dept);

  const env = {
    DB: d1Tiruan(db),
    JWT_SECRET: SECRET,
    AUTH_ITERATIONS: '10000',
  } as unknown as Bindings;
  await writeCredential(env, PEGAWAI.id, PEGAWAI.emel, KATA_LALUAN);

  const aplikasi = new Hono<AppEnv>();
  aplikasi.route('/api/auth', authRoute);
  aplikasi.get('/protected', requireAuth, (c) => c.json({ success: true }));

  return { db, env, aplikasi };
}

function sidDaripadaToken(token: string): string {
  const body = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  return String(body.sid ?? '');
}

async function login(aplikasi: ReturnType<typeof sediakan>['aplikasi'], env: Bindings) {
  const respons = await aplikasi.request(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: PEGAWAI.emel, password: KATA_LALUAN }),
    },
    env
  );
  return { status: respons.status, body: (await respons.json()) as any };
}

const akses = (
  aplikasi: ReturnType<typeof sediakan>['aplikasi'],
  env: Bindings,
  token: string
) => aplikasi.request('/protected', { headers: { authorization: `Bearer ${token}` } }, env);

describe('authRoute — sesi tunggal', () => {
  it('log masuk kedua menggantikan sesi pertama, dan log keluar membatalkan sesi', async () => {
    const { db, env, aplikasi } = await sediakan();

    const pertama = await login(aplikasi, env);
    expect(pertama.status, JSON.stringify(pertama.body)).toBe(200);
    const token1: string = pertama.body.data.token;
    const sid1 = sidDaripadaToken(token1);
    expect(sid1).not.toBe('');
    expect(
      db.prepare('SELECT current_session_id FROM officers WHERE id = ?').get(PEGAWAI.id)
    ).toEqual({ current_session_id: sid1 });
    expect((await akses(aplikasi, env, token1)).status).toBe(200);

    const kedua = await login(aplikasi, env);
    expect(kedua.status).toBe(200);
    const token2: string = kedua.body.data.token;
    const sid2 = sidDaripadaToken(token2);
    expect(sid2).not.toBe(sid1);

    const lama = await akses(aplikasi, env, token1);
    expect(lama.status).toBe(401);
    expect((await lama.json()) as any).toMatchObject({ code: 'SESSION_REVOKED' });
    expect((await akses(aplikasi, env, token2)).status).toBe(200);

    const keluar = await aplikasi.request(
      '/api/auth/logout',
      { method: 'POST', headers: { authorization: `Bearer ${token2}` } },
      env
    );
    expect(keluar.status).toBe(200);
    expect(
      db.prepare('SELECT current_session_id FROM officers WHERE id = ?').get(PEGAWAI.id)
    ).toEqual({ current_session_id: null });

    const selepasKeluar = await akses(aplikasi, env, token2);
    expect(selepasKeluar.status).toBe(401);
    expect((await selepasKeluar.json()) as any).toMatchObject({ code: 'SESSION_REVOKED' });
  });
});

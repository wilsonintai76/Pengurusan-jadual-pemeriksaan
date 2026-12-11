import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { Bindings } from '../types';
import { auditRoute } from './audit';

/**
 * Ujian `POST /api/audit-logs` terhadap skema sebenar `backend/schema.sql`.
 *
 * Regresi: lajur `officers.peranan` telah dibuang oleh migrasi
 * `2026-11-03-buang-officers-jawatan-peranan`, jadi label peranan mesti diterbitkan
 * daripada `role_assignments`. Sebelum pembetulan, setiap rekod audit gagal dengan
 * `D1_ERROR: no such column: peranan`.
 */
const SKEMA = readFileSync('backend/schema.sql', 'utf8');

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

const PENGGUNA = {
  id: 'PEG-AUDIT',
  nama: 'Pentadbir Audit',
  emel: 'audit@poliku.test',
  role: 'PENTADBIR_SISTEM',
  dept: 'SISTEM',
};

function sediakan() {
  const db = new DatabaseSync(':memory:');
  db.exec(SKEMA);
  db.exec(`
    INSERT INTO officers (id, nama, emel, gred, department_id)
    VALUES ('PEG-AUDIT', 'Pentadbir Audit', 'audit@poliku.test', 'N41', 'SISTEM');

    INSERT INTO role_assignments (id, officer_id, role_id, scope_type, scope_id, valid_from, status)
    VALUES ('RA-AUDIT', 'PEG-AUDIT', 'PENTADBIR_SISTEM', 'GLOBAL', NULL, date('now'), 'AKTIF');
  `);

  const aplikasi = new Hono<{ Bindings: Bindings; Variables: { auth: typeof PENGGUNA } }>();
  aplikasi.use('*', async (c, next) => {
    c.set('auth', PENGGUNA);
    await next();
  });
  aplikasi.route('/api/audit-logs', auditRoute);

  return { db, aplikasi, env: { DB: d1Tiruan(db) } as unknown as Bindings };
}

async function rekodAudit(
  aplikasi: ReturnType<typeof sediakan>['aplikasi'],
  env: Bindings,
  badan: Record<string, unknown>
) {
  const respons = await aplikasi.request(
    '/api/audit-logs',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(badan),
    },
    env
  );
  return { status: respons.status, body: (await respons.json()) as any };
}

describe('POST /api/audit-logs', () => {
  it('merekod entri walaupun `officers.peranan` tiada (label daripada lantikan)', async () => {
    const { db, aplikasi, env } = sediakan();

    const { status, body } = await rekodAudit(aplikasi, env, {
      action: 'KEMASKINI_LOKASI',
      resourceId: 'LOK-19',
    });

    expect(status, JSON.stringify(body)).toBe(201);
    expect(body.data.actedAsRole).toBe('Pentadbir Sistem');
    expect(db.prepare('SELECT COUNT(*) AS n FROM pbac_audit_logs').get()).toMatchObject({ n: 1 });
  });

  it('menyimpan id unik bagi dua entri berturut-turut', async () => {
    const { db, aplikasi, env } = sediakan();

    await rekodAudit(aplikasi, env, { action: 'A' });
    const kedua = await rekodAudit(aplikasi, env, { action: 'B' });

    expect(kedua.status, JSON.stringify(kedua.body)).toBe(201);
    expect(db.prepare('SELECT COUNT(*) AS n FROM pbac_audit_logs').get()).toMatchObject({ n: 2 });
  });

  it('menolak entri tanpa tindakan', async () => {
    const { aplikasi, env } = sediakan();
    const { status } = await rekodAudit(aplikasi, env, { resourceId: 'LOK-19' });
    expect(status).toBe(400);
  });
});

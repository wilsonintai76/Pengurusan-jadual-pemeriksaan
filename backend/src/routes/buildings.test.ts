import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { Bindings } from '../types';
import { buildingsRoute } from './buildings';

/** Ujian `POST /api/buildings/:id/rooms` terhadap SQLite sebenar (skema penuh). */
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

const PENTADBIR = {
  id: 'PEG-ADMIN',
  nama: 'Pentadbir Ujian',
  emel: 'admin@poliku.test',
  role: 'PENTADBIR_SISTEM',
  dept: 'SISTEM',
};

function sediakan() {
  const db = new DatabaseSync(':memory:');
  db.exec(SKEMA);
  db.exec(`
    INSERT INTO officers (id, nama, emel, gred, department_id) VALUES
      ('PEG-ADMIN', 'Pentadbir Ujian', 'admin@poliku.test', 'N41', 'SISTEM');

    INSERT INTO role_assignments (id, officer_id, role_id, scope_type, scope_id, valid_from, status)
    VALUES ('RA-ADMIN', 'PEG-ADMIN', 'PENTADBIR_SISTEM', 'GLOBAL', NULL, date('now'), 'AKTIF');

    INSERT INTO buildings (id, kod, nama) VALUES
      ('B-BSA1', 'BSA1', 'BSA1'),
      ('B-LAIN', 'BGN-LAIN', 'Bangunan Lain');

    INSERT INTO locations (id, kod_ruang, nama, department_id, building_id, aras, category_id, status_id)
    VALUES
      ('LOK-1', '130101 / BGN / BSA1 / 01 / B01', 'Bilik 1', 'UP', 'B-LAIN', 'Aras 1',
       (SELECT id FROM room_categories LIMIT 1), (SELECT id FROM inspection_statuses LIMIT 1)),
      ('LOK-2', '130101 / BGN / BSA1 / 01 / B02', 'Bilik 2', 'UP', 'B-LAIN', 'Aras 1',
       (SELECT id FROM room_categories LIMIT 1), (SELECT id FROM inspection_statuses LIMIT 1));
  `);

  const aplikasi = new Hono<{ Bindings: Bindings; Variables: { auth: typeof PENTADBIR } }>();
  aplikasi.use('*', async (c, next) => {
    c.set('auth', PENTADBIR);
    await next();
  });
  aplikasi.route('/api/buildings', buildingsRoute);

  return { db, aplikasi, env: { DB: d1Tiruan(db) } as unknown as Bindings };
}

describe('POST /api/buildings/:id/rooms — pautkan ruang', () => {
  it('hanya memautkan ruang yang dipilih dan mengemas kini kiraan', async () => {
    const { db, aplikasi, env } = sediakan();

    const respons = await aplikasi.request(
      '/api/buildings/B-BSA1/rooms',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ locationIds: ['LOK-1'] }),
      },
      env
    );
    const body = (await respons.json()) as any;
    expect(respons.status, JSON.stringify(body)).toBe(200);
    expect(body.data).toMatchObject({ moved: 1 });
    expect(body.data.building).toMatchObject({ id: 'B-BSA1', totalLokasi: 1 });

    expect(
      db.prepare('SELECT id, building_id FROM locations ORDER BY id').all()
    ).toEqual([
      { id: 'LOK-1', building_id: 'B-BSA1' },
      { id: 'LOK-2', building_id: 'B-LAIN' },
    ]);
  });
});

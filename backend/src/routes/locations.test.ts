import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { Bindings } from '../types';
import { locationsRoute } from './locations';

/**
 * Ujian laluan `PUT /api/locations/:id` terhadap SQLite sebenar.
 *
 * Skema diambil bulat-bulat daripada `backend/schema.sql` supaya SQL dalam laluan
 * (termasuk `v_locations_full`) diuji seperti dalam D1. Fokus: **penjaga berbilang**
 * tidak terpotong kepada satu apabila ruang dikemas kini.
 */
const SKEMA = readFileSync('backend/schema.sql', 'utf8');

/** Adapter minimum D1 di atas `node:sqlite` (prepare/bind/first/all/run). */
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

const PENTADBIR = { id: 'PEG-ADMIN', nama: 'Pentadbir Ujian', emel: 'admin@poliku.test', role: 'PENTADBIR_SISTEM', dept: 'SISTEM' };

function sediakan() {
  const db = new DatabaseSync(':memory:');
  db.exec(SKEMA);

  db.exec(`
    INSERT INTO officers (id, nama, emel, gred, department_id) VALUES
      ('PEG-ADMIN', 'Pentadbir Ujian', 'admin@poliku.test', 'N41', 'SISTEM'),
      ('PEG-1', 'DYG SHARFINAZ BINTI ABG HASSAN', 'sharfinaz@poliku.edu.my', 'N29', 'UP'),
      ('PEG-2', 'EDDY BIN INDI', 'eddy@poliku.edu.my', 'N19', 'UP');

    INSERT INTO role_assignments (id, officer_id, role_id, scope_type, scope_id, valid_from, status)
    VALUES ('RA-ADMIN', 'PEG-ADMIN', 'PENTADBIR_SISTEM', 'GLOBAL', NULL, date('now'), 'AKTIF');

    INSERT INTO buildings (id, kod, nama, kampus_zon) VALUES ('B-KAW', 'BGN-KAW', 'Luar Bangunan (KAW)', 'Zon Lain');
    INSERT INTO locations (id, kod_ruang, nama, department_id, building_id, aras, category_id, status_id)
    VALUES ('LOK-19', '130101 / KAW / 04', 'Ruang Legar Perpustakaan', 'UP', 'B-KAW', '',
            (SELECT id FROM room_categories LIMIT 1), (SELECT id FROM inspection_statuses LIMIT 1));
  `);

  const aplikasi = new Hono<{ Bindings: Bindings; Variables: { auth: typeof PENTADBIR } }>();
  aplikasi.use('*', async (c, next) => {
    c.set('auth', PENTADBIR);
    await next();
  });
  aplikasi.route('/api/locations', locationsRoute);

  return { db, aplikasi, env: { DB: d1Tiruan(db) } as unknown as Bindings };
}

const pegawai = (id: string, nama: string, emel: string) => ({ id, nama, jawatan: 'Penyelia Lokasi', emel, tel: '' });

async function hantarPenjaga(aplikasi: ReturnType<typeof sediakan>['aplikasi'], env: Bindings, senarai: unknown[]) {
  const respons = await aplikasi.request(
    '/api/locations/LOK-19',
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kodRuang: '130101 / KAW / 04',
        nama: 'Ruang Legar Perpustakaan',
        jabatan: 'UP',
        pegawaiBertanggungjawabList: senarai,
      }),
    },
    env
  );
  return { status: respons.status, body: (await respons.json()) as any };
}

describe('PUT /api/locations/:id — penjaga berbilang', () => {
  it('menyimpan SEMUA penjaga yang dihantar, bukan yang pertama sahaja', async () => {
    const { db, aplikasi, env } = sediakan();

    const { status, body } = await hantarPenjaga(aplikasi, env, [
      pegawai('PEG-1', 'DYG SHARFINAZ BINTI ABG HASSAN', 'sharfinaz@poliku.edu.my'),
      pegawai('PEG-2', 'EDDY BIN INDI', 'eddy@poliku.edu.my'),
    ]);

    expect(status, JSON.stringify(body)).toBe(200);
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM location_custodians WHERE location_id = ?').get('LOK-19')
    ).toMatchObject({ n: 2 });
    expect(
      db
        .prepare(
          `SELECT officer_id FROM role_assignments
            WHERE scope_type = 'LOCATION' AND scope_id = 'LOK-19' AND role_id = 'PENYELIA_LOKASI'
              AND status = 'AKTIF' ORDER BY officer_id`
        )
        .all()
    ).toEqual([{ officer_id: 'PEG-1' }, { officer_id: 'PEG-2' }]);
  });

  it('mengekalkan kedua-dua penjaga apabila kemaskini tidak mengubah senarai', async () => {
    const { db, aplikasi, env } = sediakan();
    const senarai = [
      pegawai('PEG-1', 'DYG SHARFINAZ BINTI ABG HASSAN', 'sharfinaz@poliku.edu.my'),
      pegawai('PEG-2', 'EDDY BIN INDI', 'eddy@poliku.edu.my'),
    ];
    await hantarPenjaga(aplikasi, env, senarai);
    // Kemaskini kedua (contoh: tukar nama ruang) dengan senarai penjaga yang sama.
    await hantarPenjaga(aplikasi, env, senarai);

    const { n } = db
      .prepare(`SELECT COUNT(*) AS n FROM role_assignments WHERE scope_id = 'LOK-19' AND status = 'AKTIF'`)
      .get() as { n: number };
    expect(n).toBe(2);
  });

  it('menamatkan lantikan penjaga yang dibuang (sejarah kekal)', async () => {
    const { db, aplikasi, env } = sediakan();
    await hantarPenjaga(aplikasi, env, [
      pegawai('PEG-1', 'DYG SHARFINAZ BINTI ABG HASSAN', 'sharfinaz@poliku.edu.my'),
      pegawai('PEG-2', 'EDDY BIN INDI', 'eddy@poliku.edu.my'),
    ]);
    await hantarPenjaga(aplikasi, env, [pegawai('PEG-1', 'DYG SHARFINAZ BINTI ABG HASSAN', 'sharfinaz@poliku.edu.my')]);

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM location_custodians WHERE location_id = ?').get('LOK-19')
    ).toMatchObject({ n: 1 });
    expect(
      db
        .prepare(
          `SELECT status FROM role_assignments
            WHERE scope_id = 'LOK-19' AND officer_id = 'PEG-2' ORDER BY status`
        )
        .all()
    ).toEqual([{ status: 'DITAMATKAN' }]);
  });

  it('mengosongkan penjaga apabila senarai kosong dihantar', async () => {
    const { db, aplikasi, env } = sediakan();
    await hantarPenjaga(aplikasi, env, [pegawai('PEG-1', 'DYG SHARFINAZ BINTI ABG HASSAN', 'sharfinaz@poliku.edu.my')]);
    await hantarPenjaga(aplikasi, env, []);

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM location_custodians WHERE location_id = ?').get('LOK-19')
    ).toMatchObject({ n: 0 });
    expect(
      db
        .prepare(`SELECT COUNT(*) AS n FROM role_assignments WHERE scope_id = 'LOK-19' AND status = 'AKTIF'`)
        .get()
    ).toMatchObject({ n: 0 });
  });
});

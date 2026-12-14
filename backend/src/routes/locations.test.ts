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

    INSERT INTO buildings (id, kod, nama) VALUES ('B-KAW', 'BGN-KAW', 'Luar Bangunan (KAW)');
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

  it('mengekalkan id penjaga yang tidak berubah (diff, bukan padam-tulis-semula)', async () => {
    const { db, aplikasi, env } = sediakan();
    const senarai = [
      pegawai('PEG-1', 'DYG SHARFINAZ BINTI ABG HASSAN', 'sharfinaz@poliku.edu.my'),
      pegawai('PEG-2', 'EDDY BIN INDI', 'eddy@poliku.edu.my'),
    ];
    await hantarPenjaga(aplikasi, env, senarai);
    const sebelum = db
      .prepare('SELECT id, officer_id, jenis_penjaga FROM location_custodians WHERE location_id = ? ORDER BY officer_id')
      .all('LOK-19');

    const { body } = await hantarPenjaga(aplikasi, env, senarai);
    expect(body.changes).toMatchObject({ ditambah: 0, dikemasKini: 0, dipadam: 0, sama: 2 });
    expect(
      db
        .prepare('SELECT id, officer_id, jenis_penjaga FROM location_custodians WHERE location_id = ? ORDER BY officer_id')
        .all('LOK-19')
    ).toEqual(sebelum);
  });

  it('mengemas kini jenis penjaga apabila kedudukan bertukar', async () => {
    const { db, aplikasi, env } = sediakan();
    const pegawai1 = pegawai('PEG-1', 'DYG SHARFINAZ BINTI ABG HASSAN', 'sharfinaz@poliku.edu.my');
    const pegawai2 = pegawai('PEG-2', 'EDDY BIN INDI', 'eddy@poliku.edu.my');

    await hantarPenjaga(aplikasi, env, [pegawai1, pegawai2]);
    const { body } = await hantarPenjaga(aplikasi, env, [pegawai2, pegawai1]);

    expect(body.changes).toMatchObject({ ditambah: 0, dipadam: 0 });
    expect(
      db
        .prepare(
          `SELECT officer_id, jenis_penjaga FROM location_custodians
            WHERE location_id = ? ORDER BY officer_id`
        )
        .all('LOK-19')
    ).toEqual([
      { officer_id: 'PEG-1', jenis_penjaga: 'Pembantu' },
      { officer_id: 'PEG-2', jenis_penjaga: 'Pegawai Bertanggungjawab Utama' },
    ]);
  });

  it('melantik pegawai yang memegang jawatan sebagai PMT (bukan PL)', async () => {
    const { db, aplikasi, env } = sediakan();
    db.prepare(
      `INSERT INTO role_assignments (id, officer_id, role_id, scope_type, scope_id, valid_from, status)
       VALUES ('RA-KJ-2', 'PEG-2', 'KETUA_JABATAN', 'DEPARTMENT', 'UP', date('now'), 'AKTIF')`
    ).run();

    const { status, body } = await hantarPenjaga(aplikasi, env, [
      pegawai('PEG-2', 'EDDY BIN INDI', 'eddy@poliku.edu.my'),
    ]);
    expect(status, JSON.stringify(body)).toBe(200);

    expect(
      db
        .prepare(
          `SELECT role_id FROM role_assignments
            WHERE scope_type = 'LOCATION' AND scope_id = 'LOK-19' AND officer_id = 'PEG-2'
              AND status = 'AKTIF' ORDER BY role_id`
        )
        .all()
    ).toEqual([{ role_id: 'PEMANTAU' }]);
    expect(
      db.prepare(`SELECT status FROM role_assignments WHERE id = 'RA-KJ-2'`).get()
    ).toEqual({ status: 'AKTIF' });
  });

  it('POST — KEW.PA-7 baharu melantik pegawai sebagai Penyelia Lokasi secara automatik', async () => {
    const { db, aplikasi, env } = sediakan();
    const kod = '130101 / BGN / JKM1 / 01 / B09';

    const respons = await aplikasi.request(
      '/api/locations',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kodRuang: kod,
          nama: 'Bengkel Ujian',
          jabatan: 'UP',
          bangunan: 'JKM1',
          aras: 'Aras 1',
          pegawaiBertanggungjawabList: [
            pegawai('PEG-2', 'EDDY BIN INDI', 'eddy@poliku.edu.my'),
          ],
        }),
      },
      env
    );
    const body = (await respons.json()) as any;
    expect(respons.status, JSON.stringify(body)).toBe(201);

    const lokasi = db
      .prepare('SELECT id FROM locations WHERE REPLACE(kod_ruang, \' \', \'\') = ?')
      .get(kod.replace(/ /g, '')) as { id: string } | undefined;
    expect(lokasi?.id).toBeTruthy();
    expect(
      db
        .prepare(
          `SELECT officer_id FROM role_assignments
            WHERE scope_type = 'LOCATION' AND scope_id = ? AND role_id = 'PENYELIA_LOKASI'
              AND status = 'AKTIF'`
        )
        .all(lokasi!.id)
    ).toEqual([{ officer_id: 'PEG-2' }]);
  });
});

describe('v_locations_full — Luar Bangunan (KAW)', () => {
  it('mengosongkan medan bangunan untuk paparan tetapi mengekalkan buildingId', () => {
    const { db } = sediakan();
    db.exec(`
      INSERT INTO locations (id, kod_ruang, nama, department_id, building_id, aras, category_id, status_id)
      VALUES ('LOK-KAW', '130101 / KAW / 05', 'Kawasan Letak Kereta', 'UP', 'B-KAW', '',
              'LUAR_BANGUNAN', (SELECT id FROM inspection_statuses LIMIT 1));
    `);
    expect(
      db
        .prepare('SELECT bangunan, buildingId FROM v_locations_full WHERE id = ?')
        .get('LOK-KAW')
    ).toEqual({ bangunan: '', buildingId: 'B-KAW' });
  });
});

describe('PUT /api/locations/:id/pin — pin lokasi pada peta', () => {
  async function hantarPin(
    aplikasi: ReturnType<typeof sediakan>['aplikasi'],
    env: Bindings,
    body: unknown
  ) {
    const respons = await aplikasi.request(
      '/api/locations/LOK-19/pin',
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      env
    );
    return { status: respons.status, body: (await respons.json()) as any };
  }

  it('menyimpan pin lokasi dan memulangkannya dalam GET', async () => {
    const { db, aplikasi, env } = sediakan();
    const hasil = await hantarPin(aplikasi, env, { mapX: 12.5, mapY: 88 });

    expect(hasil.status, JSON.stringify(hasil.body)).toBe(200);
    expect(hasil.body.data).toEqual({ id: 'LOK-19', mapX: 12.5, mapY: 88 });
    expect(
      db.prepare('SELECT map_x, map_y FROM locations WHERE id = ?').get('LOK-19')
    ).toEqual({ map_x: 12.5, map_y: 88 });

    const get = await aplikasi.request('/api/locations/LOK-19', {}, env);
    const getBody = (await get.json()) as any;
    expect(getBody.data).toMatchObject({ mapX: 12.5, mapY: 88 });
  });

  it('menolak koordinat di luar julat 0–100', async () => {
    const { aplikasi, env } = sediakan();
    const hasil = await hantarPin(aplikasi, env, { mapX: 120, mapY: -5 });
    expect(hasil.status).toBe(400);
  });
});

describe('PUT /api/locations/:id — kumpulan aras asrama', () => {
  it('mengira semula kumpulan bangunan+aras, termasuk ruang utiliti dalam blok asrama', async () => {
    const { db, aplikasi, env } = sediakan();
    db.exec(`
      INSERT INTO buildings (id, kod, nama) VALUES ('B-ALA', 'ALA', 'ALA');
      INSERT INTO locations (id, kod_ruang, nama, department_id, building_id, aras, category_id, status_id)
      VALUES
        ('LOK-20', '130101 / BGN / ALA / 01 / B01', 'Bilik 01', 'UP', 'B-ALA', 'Aras 1',
         (SELECT id FROM room_categories LIMIT 1), (SELECT id FROM inspection_statuses LIMIT 1)),
        ('LOK-21', '130101 / BGN / ALA / 01 / B02', 'Bilik 02', 'UP', 'B-ALA', 'Aras 1',
         (SELECT id FROM room_categories LIMIT 1), (SELECT id FROM inspection_statuses LIMIT 1));
    `);

    const respons = await aplikasi.request(
      '/api/locations/LOK-20',
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nama: 'Stor 01' }),
      },
      env
    );
    const body = (await respons.json()) as any;
    expect(respons.status, JSON.stringify(body)).toBe(200);

    expect(
      db
        .prepare('SELECT kumpulan_aras, kumpulan_nama FROM locations WHERE id = ?')
        .get('LOK-20')
    ).toEqual({
      kumpulan_aras: '130101/BGN/ALA/01',
      kumpulan_nama: 'ALA – Aras 1',
    });
  });
});

async function selarasAset(
  aplikasi: ReturnType<typeof sediakan>['aplikasi'],
  env: Bindings,
  assets: Array<Record<string, unknown>>
) {
  const respons = await aplikasi.request(
    '/api/locations/LOK-19/assets',
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ assets }),
    },
    env
  );
  return { status: respons.status, body: (await respons.json()) as any };
}

const aset = (noSiri: string, keterangan = 'Kerusi', statusFizikal = 'Baik') => ({
  noSiriPendaftaran: noSiri,
  keteranganAset: keterangan,
  statusFizikal,
  kategori: '',
});

describe('PUT /api/locations/:id/assets — selaras diff', () => {
  it('menolak label model dan hanya menyimpan No. Siri format KPT/PKS/H|I|R', async () => {
    const { db, aplikasi, env } = sediakan();

    const hasil = await selarasAset(aplikasi, env, [
      aset('KPT/PKS/H/07/1'),
      aset('TV/SONY/BRAVIA', 'Televisyen'),
    ]);

    expect(hasil.status, JSON.stringify(hasil.body)).toBe(200);
    expect(hasil.body.data).toMatchObject({ count: 1, ditolak: 1 });
    expect(hasil.body.data.contohDitolak).toEqual(['TV/SONY/BRAVIA']);
    expect(
      db
        .prepare('SELECT no_siri_pendaftaran FROM assets WHERE location_id = ?')
        .all('LOK-19')
    ).toEqual([{ no_siri_pendaftaran: 'KPT/PKS/H/07/1' }]);
  });

  it('tidak mengosongkan aset sedia ada jika semua No. Siri tidak sah', async () => {
    const { db, aplikasi, env } = sediakan();
    await selarasAset(aplikasi, env, [aset('KPT/PKS/H/07/1')]);

    const hasil = await selarasAset(aplikasi, env, [aset('TV/SONY/BRAVIA', 'Televisyen')]);
    expect(hasil.status).toBe(400);
    expect(hasil.body).toMatchObject({ code: 'NO_SIRI_SAH', data: { ditolak: 1 } });
    expect(
      db
        .prepare('SELECT no_siri_pendaftaran FROM assets WHERE location_id = ?')
        .all('LOK-19')
    ).toEqual([{ no_siri_pendaftaran: 'KPT/PKS/H/07/1' }]);
  });

  it('menambah aset baharu dan memadam yang tiada dalam KEW.PA-7', async () => {
    const { db, aplikasi, env } = sediakan();

    const pertama = await selarasAset(aplikasi, env, [aset('KPT/PKS/H/07/1'), aset('KPT/PKS/H/07/2')]);
    expect(pertama.status, JSON.stringify(pertama.body)).toBe(200);
    expect(pertama.body.data).toMatchObject({ count: 2, ditambah: 2, dipadam: 0 });

    const kedua = await selarasAset(aplikasi, env, [aset('KPT/PKS/H/07/1'), aset('KPT/PKS/H/07/3')]);
    expect(kedua.status, JSON.stringify(kedua.body)).toBe(200);
    expect(kedua.body.data).toMatchObject({ count: 2, ditambah: 1, dikemasKini: 0, sama: 1, dipadam: 1 });
    expect(
      db
        .prepare('SELECT no_siri_pendaftaran FROM assets WHERE location_id = ? ORDER BY no_siri_pendaftaran')
        .all('LOK-19')
    ).toEqual([{ no_siri_pendaftaran: 'KPT/PKS/H/07/1' }, { no_siri_pendaftaran: 'KPT/PKS/H/07/3' }]);
  });

  it('melangkau aset yang sama tanpa menulis semula baris', async () => {
    const { db, aplikasi, env } = sediakan();
    await selarasAset(aplikasi, env, [aset('KPT/PKS/H/07/1')]);
    const sedia = db
      .prepare('SELECT id, status_fizikal FROM assets WHERE location_id = ?')
      .get('LOK-19') as { id: string; status_fizikal: string };

    const hasil = await selarasAset(aplikasi, env, [aset('KPT/PKS/H/07/1')]);
    expect(hasil.body.data).toMatchObject({ ditambah: 0, dikemasKini: 0, sama: 1, dipadam: 0 });
    expect(
      db.prepare('SELECT id, status_fizikal FROM assets WHERE location_id = ?').get('LOK-19')
    ).toEqual(sedia);
  });

  it('mengemas kini aset yang berubah tanpa menukar id', async () => {
    const { db, aplikasi, env } = sediakan();
    await selarasAset(aplikasi, env, [aset('KPT/PKS/H/07/1', 'Kerusi Lama')]);
    const sebelum = db.prepare('SELECT id FROM assets WHERE location_id = ?').get('LOK-19') as {
      id: string;
    };

    const hasil = await selarasAset(aplikasi, env, [aset('KPT/PKS/H/07/1', 'Kerusi Baharu', 'Rosak')]);
    expect(hasil.body.data).toMatchObject({ ditambah: 0, dikemasKini: 1, sama: 0, dipadam: 0 });
    expect(
      db.prepare('SELECT id, keterangan, status_fizikal FROM assets WHERE location_id = ?').get('LOK-19')
    ).toEqual({ id: sebelum.id, keterangan: 'Kerusi Baharu', status_fizikal: 'Rosak' });
  });

  it('menganggap no. siri tidak sensitif huruf besar dan mengabaikan pendua', async () => {
    const { aplikasi, env } = sediakan();
    const hasil = await selarasAset(aplikasi, env, [aset('kpt/pks/h/07/1'), aset('KPT/PKS/H/07/1')]);
    expect(hasil.body.data).toMatchObject({ count: 1, ditambah: 1 });
  });
});

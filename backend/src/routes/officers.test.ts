import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { Bindings } from '../types';
import { officersRoute } from './officers';

/**
 * Ujian `GET /api/officers` di atas SQLite sebenar (skema penuh daripada `schema.sql`).
 *
 * Peranan tidak lagi dikira melalui subkueri berkorelasi dalam SQL — ia diterbitkan
 * daripada lantikan aktif. Ujian ini memastikan label peranan dan `lokasiDiselia` kekal
 * betul selepas pengurangan bacaan D1 itu.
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

function sediakan() {
  const db = new DatabaseSync(':memory:');
  db.exec(SKEMA);
  db.exec(`
    INSERT OR IGNORE INTO departments (id, nama) VALUES ('UP','Unit Perpustakaan');
    INSERT INTO buildings (id, kod, nama, kampus_zon) VALUES ('B-KAW','BGN-X-KAW','Luar Bangunan (KAW)','Zon Lain');
    INSERT INTO officers (id, nama, emel, gred, department_id) VALUES
      ('PEG-1','DYG SHARFINAZ BINTI ABG HASSAN','sharfinaz@poliku.edu.my','N29','UP'),
      ('PEG-2','EDDY BIN INDI','eddy@poliku.edu.my','N19','UP');
    INSERT INTO locations (id, kod_ruang, nama, department_id, building_id, aras, category_id, status_id)
    VALUES ('LOK-19','130101 / KAW / 04','Ruang Legar Perpustakaan','UP','B-KAW','',
            (SELECT id FROM room_categories LIMIT 1),(SELECT id FROM inspection_statuses LIMIT 1));
    INSERT INTO role_assignments (id, officer_id, role_id, scope_type, scope_id, valid_from, status)
    VALUES ('RA-1','PEG-1','PENYELIA_LOKASI','LOCATION','LOK-19', date('now'), 'AKTIF');
    INSERT INTO location_custodians (id, location_id, officer_id) VALUES ('LC-1','LOK-19','PEG-2');
  `);

  const aplikasi = new Hono<{ Bindings: Bindings }>();
  aplikasi.route('/api/officers', officersRoute);
  return { aplikasi, env: { DB: d1Tiruan(db) } as unknown as Bindings };
}

async function senaraiPegawai() {
  const { aplikasi, env } = sediakan();
  const respons = await aplikasi.request('/api/officers', {}, env);
  const body = (await respons.json()) as { data: any[] };
  return body.data;
}

describe('GET /api/officers', () => {
  it('menerbitkan label peranan daripada lantikan aktif (bukan subkueri SQL)', async () => {
    const pegawai = await senaraiPegawai();
    const sharfinaz = pegawai.find((satu) => satu.id === 'PEG-1');

    expect(sharfinaz?.role).toBe('Penyelia Lokasi (PL)');
    expect(sharfinaz?.roles).toHaveLength(1);
    expect(sharfinaz?.roles[0]).toMatchObject({ roleId: 'PENYELIA_LOKASI', scopeType: 'LOCATION', scopeId: 'LOK-19' });
  });

  it('menyertakan ruang diselia daripada lantikan DAN penjaga ruang', async () => {
    const pegawai = await senaraiPegawai();

    expect(pegawai.find((satu) => satu.id === 'PEG-1')?.lokasiDiselia).toEqual([
      expect.objectContaining({ id: 'LOK-19', kodRuang: '130101 / KAW / 04' }),
    ]);
    expect(pegawai.find((satu) => satu.id === 'PEG-2')?.lokasiDiselia).toEqual([
      expect.objectContaining({ id: 'LOK-19' }),
    ]);
  });

  it('pegawai tanpa lantikan aktif kekal tanpa peranan', async () => {
    const pegawai = await senaraiPegawai();
    const eddy = pegawai.find((satu) => satu.id === 'PEG-2');

    expect(eddy?.roles).toEqual([]);
    expect(eddy?.role).toBe('');
  });
});

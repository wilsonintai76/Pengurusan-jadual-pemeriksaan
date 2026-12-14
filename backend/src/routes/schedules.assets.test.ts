import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { Bindings } from '../types';
import { schedulesRoute } from './schedules';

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
    INSERT INTO buildings (id, kod, nama) VALUES ('B-ALA', 'ALA', 'ALA');

    INSERT INTO locations
      (id, kod_ruang, nama, department_id, building_id, aras, category_id, status_id,
       kumpulan_aras, kumpulan_nama)
    VALUES
      ('LOK-A1', '130101 / BGN / ALA / 01 / B01', 'Bilik 01', 'UP', 'B-ALA', 'Aras 1',
       (SELECT id FROM room_categories LIMIT 1), (SELECT id FROM inspection_statuses LIMIT 1),
       '130101/BGN/ALA/01', 'ALA – Aras 1'),
      ('LOK-A2', '130101 / BGN / ALA / 01 / B02', 'Bilik 02', 'UP', 'B-ALA', 'Aras 1',
       (SELECT id FROM room_categories LIMIT 1), (SELECT id FROM inspection_statuses LIMIT 1),
       '130101/BGN/ALA/01', 'ALA – Aras 1'),
      ('LOK-A3', '130101 / BGN / ALA / 02 / B01', 'Bilik 01', 'UP', 'B-ALA', 'Aras 2',
       (SELECT id FROM room_categories LIMIT 1), (SELECT id FROM inspection_statuses LIMIT 1),
       '130101/BGN/ALA/02', 'ALA – Aras 2');

    INSERT INTO assets (id, no_siri_pendaftaran, keterangan, kategori_id, location_id)
    VALUES
      ('ASET-1', 'SIRI-1', 'Katil', (SELECT id FROM asset_categories LIMIT 1), 'LOK-A1'),
      ('ASET-2', 'SIRI-2', 'Meja', (SELECT id FROM asset_categories LIMIT 1), 'LOK-A2'),
      ('ASET-3', 'SIRI-3', 'Kerusi', (SELECT id FROM asset_categories LIMIT 1), 'LOK-A3');

    INSERT INTO inspection_sessions (id, tahun, tarikh_mula, tarikh_tamat, tarikh_pra_jkpak)
    VALUES ('SESI-2026', 2026, '2026-01-01', '2026-12-31', '2026-10-15');

    INSERT INTO inspection_schedules
      (id, session_id, kod, location_id, department_id, asset_category_id, siri, aras, status_id)
    VALUES
      ('JAD-KUMPULAN', 'SESI-2026', 'JAD/UP/2026/01', 'LOK-A1', 'UP',
       (SELECT id FROM asset_categories LIMIT 1), 1, '130101/BGN/ALA/01', 'BELUM_MULA'),
      ('JAD-TUNGGAL', 'SESI-2026', 'JAD/UP/2026/02', 'LOK-A3', 'UP',
       (SELECT id FROM asset_categories LIMIT 1), 1, NULL, 'BELUM_MULA');
  `);

  const aplikasi = new Hono<{ Bindings: Bindings }>();
  aplikasi.route('/api/schedules', schedulesRoute);

  return { db, aplikasi, env: { DB: d1Tiruan(db) } as unknown as Bindings };
}

describe('GET /api/schedules/:id/assets', () => {
  it('menggabungkan aset semua bilik dalam kumpulan bangunan + aras', async () => {
    const { aplikasi, env } = sediakan();

    const respons = await aplikasi.request('/api/schedules/JAD-KUMPULAN/assets', {}, env);
    const body = (await respons.json()) as any;
    expect(respons.status, JSON.stringify(body)).toBe(200);
    expect(body.group).toMatchObject({ kunci: '130101/BGN/ALA/01', bilik: 2 });
    expect(body.total).toBe(2);
    expect(body.data.map((row: any) => row.noSiriPendaftaran)).toEqual(['SIRI-1', 'SIRI-2']);
    expect(body.data.map((row: any) => row.kodRuang)).toEqual([
      '130101 / BGN / ALA / 01 / B01',
      '130101 / BGN / ALA / 01 / B02',
    ]);
  });

  it('mengekalkan aset satu lokasi bagi jadual biasa', async () => {
    const { aplikasi, env } = sediakan();

    const respons = await aplikasi.request('/api/schedules/JAD-TUNGGAL/assets', {}, env);
    const body = (await respons.json()) as any;
    expect(respons.status, JSON.stringify(body)).toBe(200);
    expect(body.group).toBeNull();
    expect(body.total).toBe(1);
    expect(body.data[0]).toMatchObject({
      noSiriPendaftaran: 'SIRI-3',
      kodRuang: '130101 / BGN / ALA / 02 / B01',
    });
  });
});

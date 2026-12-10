import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { janaSql } from '../../../scripts/kewpa7-import.mjs';

/**
 * Ujian SQL import terhadap SQLite sebenar: skema diambil daripada `backend/schema.sql`
 * supaya lajur yang hilang/tersalah nama dalam SQL yang dijana akan gagal di sini.
 */
const SKEMA = readFileSync('backend/schema.sql', 'utf8');

function pangkalanData() {
  const db = new DatabaseSync(':memory:');
  // Hanya jadual yang terlibat — cukup untuk mengesahkan SQL import.
  db.exec(`
    CREATE TABLE departments (id TEXT PRIMARY KEY, nama TEXT);
    CREATE TABLE buildings (id TEXT PRIMARY KEY, kod TEXT, nama TEXT);
    CREATE TABLE room_categories (id TEXT PRIMARY KEY, nama TEXT);
    CREATE TABLE inspection_statuses (id TEXT PRIMARY KEY, nama TEXT);
    CREATE TABLE locations (
      id TEXT PRIMARY KEY,
      kod_ruang TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      department_id TEXT NOT NULL,
      building_id TEXT NOT NULL,
      aras TEXT NOT NULL,
      category_id TEXT NOT NULL,
      status_id TEXT NOT NULL DEFAULT 'BELUM_MULA'
    );
  `);
  // Jadual sebenar daripada skema projek (termasuk lajur audit baharu).
  const blok = SKEMA.match(/CREATE TABLE IF NOT EXISTS kewpa7_documents \([\s\S]*?\n\);/);
  if (!blok) throw new Error('Blok kewpa7_documents tidak ditemui dalam schema.sql');
  db.exec(blok[0]);
  db.exec('DROP TABLE IF EXISTS kewpa7_documents_dummy');
  return db;
}

const dokumen = (ubah = {}) => ({
  fail: 'borang/a.pdf',
  sha256: 'a'.repeat(64),
  saizBait: 1024,
  halaman: 1,
  parserVersion: '2.1.0',
  sumberTeks: 'pdf.js (tempatan)',
  status: 'yakin',
  lokasi: [
    {
      indeks: 1,
      kodLokasi: '130101 / BGN / ALA / 01 / B01',
      jenisLokasi: 'BGN',
      lokasi: 'Asrama Lelaki Blok A Aras 1 Bilik 01',
      bahagian: 'UNIT KAMSIS',
      status: 'yakin',
      jumlahAset: 2,
      isu: [],
      pegawaiBertanggungjawabList: [
        { id: 'OFF-1', nama: 'AWANG ZULHANNAN', jawatan: 'PENYELIA ASRAMA' },
      ],
      senaraiAset: [
        {
          bil: 1,
          noSiriPendaftaran: 'KPT/PKS/I/07/390',
          keteranganAset: "MEJA / MEJA MESYULAT 'PENDEK'",
          tarikhPenempatan: '25/02/2014',
          statusFizikal: 'Baik',
        },
        {
          bil: 2,
          noSiriPendaftaran: 'KPT/PKS/I/07/391',
          keteranganAset: 'ALMARI / ALMARI PAKAIAN',
          tarikhPenempatan: '26/02/2026',
          statusFizikal: 'Baik',
        },
      ],
    },
  ],
  isuFail: [],
  ...ubah,
});

describe('janaSql — SQL import KEW.PA-7', () => {
  it('menulis baris yang boleh dibaca semula dengan semua medan audit', () => {
    const db = pangkalanData();
    const { sql, kira } = janaSql([dokumen()]);
    sql.forEach((satu) => db.exec(satu));

    expect(kira).toMatchObject({ yakin: 1, semak: 0, kuarantin: 0, dilangkau: 0 });

    const baris = db.prepare('SELECT * FROM kewpa7_documents').all() as any[];
    expect(baris).toHaveLength(1);
    expect(baris[0]).toMatchObject({
      id: 'K7-CLI-aaaaaaaaaaaa-1',
      file_name: 'a.pdf',
      file_size: 1024,
      status: 'yakin',
      parser_version: '2.1.0',
      sumber_teks: 'pdf.js (tempatan)',
      file_sha256: 'a'.repeat(64),
      ai_model_used: 'cli-import',
      issues_json: '[]',
    });
    // JSON tersimpan mesti sah dan tidak rosak oleh petikan dalam keterangan aset.
    const data = JSON.parse(baris[0].extracted_json);
    expect(data.kodLokasi).toBe('130101 / BGN / ALA / 01 / B01');
    expect(data.senaraiAset[0].keteranganAset).toBe("MEJA / MEJA MESYULAT 'PENDEK'");
    expect(baris[0].imported_at).toBeTruthy();
  });

  it('idempotent: import dua kali tidak menduplikasi baris', () => {
    const db = pangkalanData();
    const dok = dokumen();
    janaSql([dok]).sql.forEach((satu) => db.exec(satu));
    // Kiraan kedua mengemas kini baris yang sama.
    db.exec("UPDATE kewpa7_documents SET status = 'kuarantin'");
    janaSql([dok]).sql.forEach((satu) => db.exec(satu));

    const { n } = db.prepare('SELECT COUNT(*) AS n FROM kewpa7_documents').get() as { n: number };
    expect(n).toBe(1);
    expect(db.prepare('SELECT status FROM kewpa7_documents').get()).toMatchObject({
      status: 'yakin',
    });
  });

  it('memautkan location_id apabila kod ruang sepadan (ruang kosong diabaikan)', () => {
    const db = pangkalanData();
    db.exec(`INSERT INTO locations (id, kod_ruang, nama, department_id, building_id, aras, category_id)
             VALUES ('LOK-1', '130101/BGN/ALA/01/B01', 'Asrama Bilik 01', 'JKM', 'B1', 'Aras 1', 'BILIK')`);

    const { sql } = janaSql([dokumen()]);
    // Satu lagi kod yang tiada padanan → NULL.
    const kedua = dokumen({ sha256: 'b'.repeat(64) });
    kedua.lokasi[0].kodLokasi = '130101 / KAW / 09';
    sql.push(...janaSql([kedua]).sql);
    sql.forEach((satu) => db.exec(satu));

    const baris = db.prepare('SELECT id, location_id FROM kewpa7_documents ORDER BY id').all() as any[];
    expect(baris).toEqual([
      { id: 'K7-CLI-aaaaaaaaaaaa-1', location_id: 'LOK-1' },
      { id: 'K7-CLI-bbbbbbbbbbbb-1', location_id: null },
    ]);
  });

  it('satu baris bagi setiap lokasi dalam PDF berbilang lokasi', () => {
    const db = pangkalanData();
    const dok = dokumen();
    dok.lokasi.push({ ...dok.lokasi[0], indeks: 2, kodLokasi: '130101 / BGN / ALA / 01 / B02' });

    const { sql, kira } = janaSql([dok]);
    sql.forEach((satu) => db.exec(satu));

    expect(kira.yakin).toBe(2);
    const id = db.prepare('SELECT id FROM kewpa7_documents ORDER BY id').all() as any[];
    expect(id.map((satu) => satu.id)).toEqual(['K7-CLI-aaaaaaaaaaaa-1', 'K7-CLI-aaaaaaaaaaaa-2']);
  });

  it('menyimpan dokumen dikuarantin walaupun tiada lokasi dihurai', () => {
    const db = pangkalanData();
    const dok = dokumen({ status: 'kuarantin', lokasi: [], isuFail: [{ kod: 'TIADA_LAPISAN_TEKS' }] });

    const { sql, kira } = janaSql([dok]);
    sql.forEach((satu) => db.exec(satu));

    expect(kira.kuarantin).toBe(1);
    const baris = db.prepare('SELECT status, issues_json FROM kewpa7_documents').get() as any;
    expect(baris.status).toBe('kuarantin');
    expect(baris.issues_json).toContain('TIADA_LAPISAN_TEKS');
  });

  it('menapis mengikut status dan melangkau dokumen tanpa sha256', () => {
    const { sql, kira } = janaSql(
      [
        dokumen(),
        dokumen({ sha256: 'c'.repeat(64), status: 'kuarantin', lokasi: [] }),
        dokumen({ sha256: '' }),
      ],
      { hanya: ['yakin'] }
    );

    expect(sql).toHaveLength(1);
    expect(kira.yakin).toBe(1);
    expect(kira.dilangkau).toBe(2);
  });
});

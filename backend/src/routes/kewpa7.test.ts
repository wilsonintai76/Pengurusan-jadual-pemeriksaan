import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { Bindings } from '../types';
import { kewpa7Route } from './kewpa7';

/**
 * Ujian laluan `POST /api/kewpa7/extract` tanpa rangka kerja Cloudflare:
 * R2/AI dimatikan dan D1 diganti stub supaya hanya pengekstrakan + semakan yang diuji.
 */
const aplikasi = new Hono<{ Bindings: Bindings }>();
aplikasi.route('/api/kewpa7', kewpa7Route);

const stubDb = {
  prepare: () => ({
    bind: () => ({
      run: async () => ({}),
      first: async () => null,
    }),
  }),
};

const env = { DB: stubDb, R2_BUCKET: undefined, AI: undefined } as unknown as Bindings;

async function hantar(laluan: string) {
  const data = new FormData();
  data.append('file', new File([readFileSync(laluan)], 'borang.pdf', { type: 'application/pdf' }));
  const respons = await aplikasi.request('/api/kewpa7/extract', { method: 'POST', body: data }, env);
  return { status: respons.status, body: (await respons.json()) as any };
}

describe('POST /api/kewpa7/extract — status semakan', () => {
  it('memulangkan status yakin bersama isu kosong untuk borang KAW', async () => {
    const { status, body } = await hantar('sample/pop_act_search_HI_Location_pa.pdf');

    expect(status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      status: 'yakin',
      issues: [],
    });
    expect(typeof body.parserVersion).toBe('string');
    expect(body.data.kodLokasi).toBe('130101 / KAW / 01');
    expect(body.data.senaraiAset).toHaveLength(8);
    expect(body.lokasiList).toBeUndefined();
  }, 60000);

  it('menyertakan status semakan bagi setiap lokasi dalam PDF berbilang lokasi', async () => {
    const { body } = await hantar('sample/kewpa7 asrama.pdf');

    expect(body.lokasiList).toHaveLength(2);
    expect(body.lokasiList.map((item: any) => item.data.kodLokasi)).toEqual([
      '130101 / BGN / ALA / 01 / B01',
      '130101 / BGN / ALA / 01 / B02',
    ]);
    for (const item of body.lokasiList) {
      expect(item.status).toBe('yakin');
      expect(item.issues).toEqual([]);
    }
  }, 60000);

  it('mengabaikan baris aset yang No. Siri bukan format KPT/PKS/H|I|R', async () => {
    const { status, body } = await hantar('sample/luar bangunan.pdf');

    expect(status).toBe(200);
    const semuaAset: any[] = (body.lokasiList ?? [body.data]).flatMap(
      (item: any) => item.data?.senaraiAset ?? []
    );
    expect(semuaAset.length).toBeGreaterThan(0);
    for (const aset of semuaAset) {
      expect(aset.noSiriPendaftaran).toMatch(/^KPT\/PKS\/[HIR]\//);
    }
    const jumlahDiabaikan = body.lokasiList
      ? body.lokasiList.reduce(
          (total: number, item: any) => total + (item.asetDiabaikan?.jumlah ?? 0),
          0
        )
      : (body.asetDiabaikan?.jumlah ?? 0);
    expect(jumlahDiabaikan).toBeGreaterThan(0);
  }, 60000);
});

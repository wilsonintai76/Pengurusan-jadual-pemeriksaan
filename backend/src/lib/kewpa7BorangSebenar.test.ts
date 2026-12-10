import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractText, getDocumentProxy } from 'unpdf';
import { semakKewpa7 } from './kewpa7Semakan';
import { parseKewpa7Multi, parseKewpa7Text } from './kewpa7Text';

/**
 * Ujian integrasi menggunakan dua borang KEW.PA-7 sebenar dalam `sample/`.
 * Laluan yang diuji sama seperti Worker & CLI: pdf.js (`unpdf`) → penghurai → semakan.
 */
async function hurai(laluan: string) {
  const buffer = readFileSync(laluan);
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: false });
  const halaman = (Array.isArray(text) ? text : [String(text ?? '')]).map((satu) => String(satu));
  const lokasi = halaman.length > 1 ? parseKewpa7Multi(halaman) : [];
  return lokasi.length ? lokasi : [parseKewpa7Text(halaman.join('\n'))].filter(Boolean);
}

describe('borang contoh sebenar → semakan', () => {
  it('borang Luar Bangunan (KAW) lulus tanpa isu', async () => {
    const [lokasi] = await hurai('sample/pop_act_search_HI_Location_pa.pdf');
    const semakan = semakKewpa7(lokasi, { hariIni: new Date('2026-12-10T00:00:00Z') });

    expect(lokasi.kodLokasi).toBe('130101 / KAW / 01');
    expect(lokasi.lokasi).toBe('Tempat Parking Kenderaan Rasmi');
    expect(lokasi.senaraiAset).toHaveLength(8);
    expect(semakan).toMatchObject({ status: 'yakin', jenisLokasi: 'KAW', jumlahAset: 8 });
    expect(semakan.isu).toEqual([]);
  }, 60000);

  it('borang Bangunan (BGN) dua halaman lulus tanpa isu', async () => {
    const semua = await hurai('sample/kewpa7 asrama.pdf');

    expect(semua.map((satu) => satu.kodLokasi)).toEqual([
      '130101 / BGN / ALA / 01 / B01',
      '130101 / BGN / ALA / 01 / B02',
    ]);
    for (const lokasi of semua) {
      const semakan = semakKewpa7(lokasi, { hariIni: new Date('2026-12-10T00:00:00Z') });
      expect(semakan).toMatchObject({ status: 'yakin', jenisLokasi: 'BGN', jumlahAset: 6 });
      expect(semakan.isu).toEqual([]);
    }
  }, 60000);
});

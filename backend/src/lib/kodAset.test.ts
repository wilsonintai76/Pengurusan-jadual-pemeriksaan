import { describe, expect, it } from 'vitest';
import { kodAsetSah, normalisasiKodAset } from './kodAset';

describe('kodAsetSah — No. Siri Pendaftaran aset', () => {
  it.each([
    'KPT/PKS/H/07/13',
    'KPT/PKS/I/13/38',
    'KPT/PKS/R/80/33',
    'kpt/pks/h/07/14',
    ' KPT / PKS / I / 02 / 44 ',
  ])('menerima %s', (kod) => {
    expect(kodAsetSah(kod)).toBe(true);
  });

  it.each([
    'TV/SONY/BRAVIA',
    'TYPE/YORK/24000',
    'MOUNTED/ACSON/AWM15GN',
    'OSCILLOSCOPE/GWINSTEK/GDS-2062',
    'INKJET/BROTHER/MFCJ5910DW',
    'KPT/PKS/A/01/02',
    'KPM/T1/020',
    '',
  ])('menolak %s', (kod) => {
    expect(kodAsetSah(kod)).toBe(false);
  });

  it('menormalkan ruang dan huruf kecil', () => {
    expect(normalisasiKodAset(' kpt / pks / h / 07 / 13 ')).toBe('KPT/PKS/H/07/13');
  });
});

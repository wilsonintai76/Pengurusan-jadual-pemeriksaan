import { describe, expect, it } from 'vitest';
import { jenisKodLokasi, kodLokasiSah, normalisasiKodLokasi } from './kodLokasi';

describe('normalisasiKodLokasi', () => {
  it('menormalkan kod bangunan (BGN) lima segmen', () => {
    expect(normalisasiKodLokasi('130101 / BGN / ALA / 01 / B01')).toBe(
      '130101 / BGN / ALA / 01 / B01'
    );
    expect(normalisasiKodLokasi('130101/BGN/JKM1/02/B10')).toBe(
      '130101 / BGN / JKM1 / 02 / B10'
    );
    expect(normalisasiKodLokasi('  130101  /  bgn  /  ALA / 01 / B01  ')).toBe(
      '130101 / BGN / ALA / 01 / B01'
    );
  });

  it('mengekalkan kod kawasan (KAW) tiga segmen — tiada blok/aras', () => {
    expect(normalisasiKodLokasi('130101 / KAW / 01')).toBe('130101 / KAW / 01');
    expect(normalisasiKodLokasi('130101/KAW/JSKK')).toBe('130101 / KAW / JSKK');
    expect(normalisasiKodLokasi('130101 / KAW / RUMAH PENGARAH')).toBe(
      '130101 / KAW / RUMAH PENGARAH'
    );
  });

  it('mengekalkan bilik yang mengandungi / dan kod berganda', () => {
    expect(normalisasiKodLokasi('130101 / BGN / D3/1 / 01 / PEJABAT UPS')).toBe(
      '130101 / BGN / D3/1 / 01 / PEJABAT UPS'
    );
    expect(
      normalisasiKodLokasi('130101 / BGN / BSA2 / 01 / 130101 / BGN / BSA2 / 01 / B12')
    ).toBe('130101 / BGN / BSA2 / 01 / 130101 / BGN / BSA2 / 01 / B12');
  });

  it('membuang medan lain yang tersambung selepas kod', () => {
    expect(normalisasiKodLokasi('130101 / KAW / 01 Bahagian: JKM')).toBe('130101 / KAW / 01');
    expect(
      normalisasiKodLokasi('130101 / BGN / ALA / 01 / B01 Tarikh: 01/01/2026')
    ).toBe('130101 / BGN / ALA / 01 / B01');
  });

  it('menolak kod tidak lengkap atau tidak dikenali', () => {
    expect(normalisasiKodLokasi('')).toBe('');
    expect(normalisasiKodLokasi('130101')).toBe('');
    expect(normalisasiKodLokasi('130101 / KAW')).toBe('');
    expect(normalisasiKodLokasi('130101 / BGN / ALA')).toBe('');
    expect(normalisasiKodLokasi('JKM/BGN')).toBe('');
    expect(normalisasiKodLokasi('BENGKEL MESIN')).toBe('');
  });
});

describe('jenisKodLokasi', () => {
  it('mengenal pasti bentuk kod', () => {
    expect(jenisKodLokasi('130101 / BGN / ALA / 01 / B01')).toBe('BGN');
    expect(jenisKodLokasi('130101 / KAW / 01')).toBe('KAW');
    expect(jenisKodLokasi('')).toBe('');
  });
});

describe('kodLokasiSah', () => {
  it('mengesahkan hanya kod KEW.PA-7 lengkap', () => {
    expect(kodLokasiSah('130101 / KAW / JSKK')).toBe(true);
    expect(kodLokasiSah('130101 / BGN / ALA / 01 / B01')).toBe(true);
    expect(kodLokasiSah('130101 / BGN')).toBe(false);
  });
});

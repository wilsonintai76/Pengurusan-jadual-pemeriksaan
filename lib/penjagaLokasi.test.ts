import { describe, expect, it } from 'vitest';
import { adaPenyeliaLokasi, kiraLiputanPenyelia, padanPenapisPenyelia } from './penjagaLokasi';

describe('adaPenyeliaLokasi', () => {
  it('menganggap teks sokongan pangkalan data sebagai tiada penyelia', () => {
    expect(adaPenyeliaLokasi('')).toBe(false);
    expect(adaPenyeliaLokasi(null)).toBe(false);
    expect(adaPenyeliaLokasi(undefined)).toBe(false);
    expect(adaPenyeliaLokasi('-')).toBe(false);
    expect(adaPenyeliaLokasi('Belum Dilantik')).toBe(false);
    expect(adaPenyeliaLokasi('  Belum Dilantik  ')).toBe(false);
  });

  it('mengiktiraf nama pegawai sebenar', () => {
    expect(adaPenyeliaLokasi('DYG SHARFINAZ BINTI ABG HASSAN')).toBe(true);
  });
});

describe('padanPenapisPenyelia', () => {
  it('membenarkan semua ruang apabila tiada penapis', () => {
    expect(padanPenapisPenyelia('Belum Dilantik', '')).toBe(true);
    expect(padanPenapisPenyelia('EDDY BIN INDI', '')).toBe(true);
  });

  it('menapis ruang yang tiada penyelia', () => {
    expect(padanPenapisPenyelia('Belum Dilantik', 'TIADA')).toBe(true);
    expect(padanPenapisPenyelia('EDDY BIN INDI', 'TIADA')).toBe(false);
  });

  it('menapis ruang yang sudah ada penyelia', () => {
    expect(padanPenapisPenyelia('EDDY BIN INDI', 'ADA')).toBe(true);
    expect(padanPenapisPenyelia('Belum Dilantik', 'ADA')).toBe(false);
  });
});

describe('kiraLiputanPenyelia', () => {
  it('mengira ruang tanpa penyelia termasuk teks "Belum Dilantik"', () => {
    expect(kiraLiputanPenyelia(['EDDY BIN INDI', 'Belum Dilantik', '', null, '-'])).toEqual({
      ada: 1,
      tiada: 4,
    });
  });
});

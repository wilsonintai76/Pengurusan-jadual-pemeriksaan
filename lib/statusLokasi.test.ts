import { describe, expect, it } from 'vitest';
import { STATUS_LOKASI, statusLokasi } from './statusLokasi';

describe('statusLokasi', () => {
  it('menandakan lokasi tanpa jadual sebagai Belum Daftar', () => {
    expect(statusLokasi({ statusPemeriksaan: 'Belum Mula' })).toBe('Belum Daftar');
    expect(statusLokasi({ jadualId: '', statusPemeriksaan: 'Selesai' })).toBe('Belum Daftar');
  });

  it('memetakan status tersimpan bagi lokasi berjadual', () => {
    expect(statusLokasi({ jadualId: 'JD-1', statusPemeriksaan: 'Belum Mula' })).toBe('Belum Mula');
    expect(statusLokasi({ jadualId: 'JD-1', statusPemeriksaan: 'Sedang Dijalankan' })).toBe(
      'Sedang Dijalankan'
    );
    expect(statusLokasi({ jadualId: 'JD-1', statusPemeriksaan: 'Selesai' })).toBe(
      'Selesai Pemeriksaan'
    );
  });

  it('menganggap status tidak dikenali sebagai Belum Mula', () => {
    expect(statusLokasi({ jadualId: 'JD-1', statusPemeriksaan: 'Tidak Diketahui' })).toBe(
      'Belum Mula'
    );
    expect(statusLokasi({ jadualId: 'JD-1' })).toBe('Belum Mula');
  });

  it('menyenaraikan empat keadaan mengikut urutan paparan', () => {
    expect([...STATUS_LOKASI]).toEqual([
      'Belum Daftar',
      'Belum Mula',
      'Sedang Dijalankan',
      'Selesai Pemeriksaan',
    ]);
  });
});

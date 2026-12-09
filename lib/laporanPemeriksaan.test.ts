import { describe, expect, it } from 'vitest';
import {
  binaLaporanPemeriksaan,
  kiraPeratus,
  terbitTahapPematuhan,
  validatePematuhanElemen,
} from './laporanPemeriksaan';
import type { InspectionSchedule, PematuhanElemen } from './types';

const jadual = (overrides: Partial<InspectionSchedule> = {}): InspectionSchedule => ({
  id: 'JAD-2026-001',
  kod: 'JAD/PKS/2026/01',
  jabatan: 'Jabatan Pengajian Am',
  lokasi: 'Bilik Mesyuarat Utama',
  kategori: 'Semua (Harta Modal & Aset Bernilai Rendah)',
  kuantiti: 120,
  tarikhMula: '2026-10-12',
  tarikhTamat: '2026-10-25',
  pemeriksa1: 'Ahmad bin Ali',
  pemeriksa1Gred: 'J41',
  pemeriksa2: 'Siti binti Osman',
  pemeriksa2Gred: 'N29',
  penjaga: 'Penyelia Lokasi',
  status: 'Selesai',
  tahun: 2026,
  ...overrides,
});

const elemen = (overrides: Partial<PematuhanElemen> = {}): PematuhanElemen => ({
  fizikal: { status: 'PATUH', catatan: 'Semua label lengkap.' },
  rekod: { status: 'PATUH', catatan: 'KEW.PA-7 dikemas kini.' },
  penyimpanan: { status: 'PATUH', catatan: 'Stor berkunci.' },
  ...overrides,
});

describe('kiraPeratus', () => {
  it('memulangkan 0% apabila daftar sifar', () => {
    expect(kiraPeratus(10, 0)).toBe('0%');
  });

  it('membundarkan kepada satu titik perpuluhan', () => {
    expect(kiraPeratus(2, 3)).toBe('66.7%');
  });
});

describe('terbitTahapPematuhan', () => {
  it('CEMERLANG apabila ketiga-tiga elemen patuh', () => {
    expect(terbitTahapPematuhan(elemen())).toBe('CEMERLANG');
  });

  it('BAIK apabila ada elemen sebahagian patuh', () => {
    expect(
      terbitTahapPematuhan(elemen({ rekod: { status: 'SEBAHAGIAN PATUH', catatan: '2 ruang.' } }))
    ).toBe('BAIK');
  });

  it('MEMUASKAN/KURANG MEMUASKAN mengikut bilangan elemen tidak patuh', () => {
    const satu = elemen({ fizikal: { status: 'TIDAK PATUH', catatan: 'Tiada label.' } });
    const dua = elemen({
      fizikal: { status: 'TIDAK PATUH', catatan: 'Tiada label.' },
      rekod: { status: 'TIDAK PATUH', catatan: 'Tiada daftar.' },
    });
    expect(terbitTahapPematuhan(satu)).toBe('MEMUASKAN');
    expect(terbitTahapPematuhan(dua)).toBe('KURANG MEMUASKAN');
  });
});

describe('validatePematuhanElemen', () => {
  it('mewajibkan catatan bagi elemen bukan PATUH', () => {
    const ralat = validatePematuhanElemen(
      elemen({ fizikal: { status: 'TIDAK PATUH', catatan: '' } })
    );
    expect(ralat).toHaveLength(1);
    expect(ralat[0]).toContain('Pemeriksaan Fizikal');
  });
});

describe('binaLaporanPemeriksaan', () => {
  it('menerbitkan maklumat jadual dan statistik tanpa input manual', () => {
    const laporan = binaLaporanPemeriksaan(
      jadual({
        laporanPraJkpak: {
          baik: 0,
          rosak: 0,
          usang: 0,
          hilang: 0,
          pecahan: { A: 100, B: 5, C: 10, D: 2, E: 3, F: 0 },
          cadangan: 'Baiki label aset.',
          pematuhanElemen: elemen(),
          tahapPematuhan: 'BAIK',
        },
        disahkanOleh: 'Ketua Jabatan',
        tarikhPengesahan: '2026-11-01',
      })
    );

    expect(laporan.institusi).toContain('POLITEKNIK');
    expect(laporan.tahun).toBe(2026);
    expect(laporan.pemeriksa[0]).toEqual({ nama: 'Ahmad bin Ali', gred: 'J41' });
    expect(laporan.pengesah).toEqual({ nama: 'Ketua Jabatan', tarikh: '01/11/2026' });
    expect(laporan.jumlahDiperiksa).toBe(120);
    expect(laporan.peratus).toBe('100.0%');
    expect(laporan.tahap).toBe('BAIK');
    expect(laporan.syor).toBe('Baiki label aset.');
    expect(laporan.lengkap).toBe(true);
  });

  it('menandakan laporan lama tanpa penemuan elemen sebagai tidak lengkap', () => {
    const laporan = binaLaporanPemeriksaan(
      jadual({ laporanPraJkpak: { baik: 10, rosak: 0, usang: 0, hilang: 0 } })
    );

    expect(laporan.lengkap).toBe(false);
    expect(laporan.elemen.map((item) => item.status)).toEqual(['PATUH', 'PATUH', 'PATUH']);
    expect(laporan.rumusan).toContain('Jabatan Pengajian Am');
    expect(laporan.rumusan).toContain('CEMERLANG');
  });
});

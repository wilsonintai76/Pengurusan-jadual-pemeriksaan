import { describe, expect, it } from 'vitest';
import {
  adaTertinggal,
  binaCsvGiliran,
  cariSeterusnyaGiliran,
  kiraGiliran,
  labelStatus,
  type StatusGiliran,
} from './giliranKewpa7';

const status = (nilai: Record<number, StatusGiliran>) => nilai;

describe('cariSeterusnyaGiliran', () => {
  it('melangkau lokasi yang gagal atau dilangkau dan terus ke yang menunggu', () => {
    expect(cariSeterusnyaGiliran(status({ 0: 'gagal' }), 0, 3)).toBe(1);
    expect(cariSeterusnyaGiliran(status({ 0: 'gagal', 1: 'dilangkau' }), 0, 3)).toBe(2);
  });

  it('memulangkan -1 apabila tiada lagi lokasi menunggu', () => {
    expect(cariSeterusnyaGiliran(status({ 0: 'gagal', 1: 'dilangkau' }), 1, 2)).toBe(-1);
    expect(cariSeterusnyaGiliran({}, 2, 3)).toBe(-1);
  });

  it('tidak kembali ke lokasi sebelumnya', () => {
    // Lokasi 1 dilangkau; selepas menyelesaikan lokasi 2 tiada lagi yang menunggu.
    expect(cariSeterusnyaGiliran(status({ 1: 'dilangkau', 2: 'berjaya' }), 2, 3)).toBe(-1);
  });
});

describe('kiraGiliran', () => {
  it('menganggap status yang tiada sebagai menunggu', () => {
    expect(kiraGiliran(status({ 0: 'berjaya' }), 3)).toEqual({
      berjaya: 1,
      gagal: 0,
      dilangkau: 0,
      menunggu: 2,
    });
  });

  it('mengira campuran status', () => {
    expect(
      kiraGiliran({ 0: 'berjaya', 1: 'gagal', 2: 'dilangkau', 3: 'menunggu' }, 4)
    ).toEqual({ berjaya: 1, gagal: 1, dilangkau: 1, menunggu: 1 });
  });
});

describe('adaTertinggal', () => {
  it('benar hanya jika ada lokasi gagal atau dilangkau', () => {
    expect(adaTertinggal({ 0: 'berjaya' }, 1)).toBe(false);
    expect(adaTertinggal({ 0: 'gagal' }, 1)).toBe(true);
    expect(adaTertinggal({ 0: 'dilangkau' }, 1)).toBe(true);
    expect(adaTertinggal({ 0: 'menunggu' }, 1)).toBe(false);
  });
});

describe('binaCsvGiliran', () => {
  const entri = [
    {
      data: {
        kodLokasi: '130101 / BGN / JKM1 / 01 / B01',
        lokasi: 'BENGKEL LOJI',
        bahagian: 'JKM',
        senaraiAset: [{}, {}, {}],
      },
    },
    { data: { kodLokasi: '130101 / BGN / JKM1 / 01 / B02', lokasi: 'BENGKEL "WELDING"', senaraiAset: [] } },
  ];

  it('hanya menyenaraikan lokasi yang belum berjaya, dengan sebab kegagalan', () => {
    const csv = binaCsvGiliran(entri, { 0: 'berjaya', 1: 'gagal' }, { 1: 'Ralat pelayan (500)' }, 'UPA');
    const baris = csv.split('\n');
    expect(baris[0]).toContain('"Kod Lokasi"');
    expect(baris).toHaveLength(2);
    expect(baris[1]).toContain('130101 / BGN / JKM1 / 01 / B02');
    expect(baris[1]).toContain('Ralat pelayan (500)');
    expect(baris[1]).not.toContain('BENGKEL LOJI');
  });

  it('mengisi jabatan lalai dan melindungi petikan dalam nama', () => {
    const csv = binaCsvGiliran(entri, { 0: 'dilangkau' }, {}, 'UPA');
    const baris = csv.split('\n');
    // Baris pertama menggunakan jabatan daripada data; baris kedua jatuh kepada jabatan lalai.
    expect(baris[1]).toContain('"JKM"');
    expect(baris[2]).toContain('"UPA"');
    expect(baris[2]).toContain('BENGKEL ""WELDING""');
  });

  it('memulangkan hanya pengepala apabila semua lokasi berjaya', () => {
    const csv = binaCsvGiliran(entri, { 0: 'berjaya', 1: 'berjaya' });
    expect(csv.split('\n')).toHaveLength(1);
  });
});

describe('labelStatus', () => {
  it('memberi label bacaan bagi setiap status', () => {
    expect(labelStatus('berjaya')).toBe('Tersimpan');
    expect(labelStatus('gagal')).toBe('Gagal');
    expect(labelStatus('dilangkau')).toBe('Dilangkau');
    expect(labelStatus('menunggu')).toBe('Belum diproses');
  });
});

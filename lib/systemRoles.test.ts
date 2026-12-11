import { describe, expect, it } from 'vitest';
import { bolehJadiPenjagaRuang } from './systemRoles';

describe('bolehJadiPenjagaRuang', () => {
  it('menerima Penyelia Lokasi dan Ketua Jabatan / Unit', () => {
    expect(bolehJadiPenjagaRuang({ role: 'Penyelia Lokasi (PL)' })).toBe(true);
    expect(bolehJadiPenjagaRuang({ role: 'Ketua Jabatan / Unit (KJ/KU)' })).toBe(true);
    expect(bolehJadiPenjagaRuang({ role: 'PENYELIA_LOKASI' })).toBe(true);
    expect(bolehJadiPenjagaRuang({ role: 'Pemantau / Penyelia Lokasi (Atas Nama)' })).toBe(true);
    expect(bolehJadiPenjagaRuang({ role: 'PEMANTAU' })).toBe(true);
  });

  it('menolak peranan yang bukan penjaga ruang', () => {
    expect(bolehJadiPenjagaRuang({ role: 'Penolong Pegawai Aset Jabatan/Unit (PPAJ/PPAU)' })).toBe(false);
    expect(bolehJadiPenjagaRuang({ role: 'Pegawai Pemeriksa (PP)' })).toBe(false);
    expect(bolehJadiPenjagaRuang({ role: 'Pentadbir Sistem' })).toBe(false);
    expect(bolehJadiPenjagaRuang({ role: 'Pelawat Pengurusan (Baca-Sahaja)' })).toBe(false);
    expect(bolehJadiPenjagaRuang({ role: '' })).toBe(false);
    expect(bolehJadiPenjagaRuang({})).toBe(false);
  });

  it('menerima pegawai yang memegang penjaga ruang sebagai peranan tambahan', () => {
    expect(
      bolehJadiPenjagaRuang({
        role: 'Penolong Pegawai Aset Jabatan/Unit (PPAJ/PPAU)',
        roles: [
          { roleId: 'PENOLONG_PEGAWAI_ASET', roleName: 'Penolong Pegawai Aset Jabatan/Unit (PPAJ/PPAU)' },
          { roleId: 'PENYELIA_LOKASI', roleName: 'Penyelia Lokasi (PL)' },
        ],
      })
    ).toBe(true);
  });

  it('menolak pegawai yang hanya memegang peranan lain dalam senarai penuh', () => {
    expect(
      bolehJadiPenjagaRuang({
        role: 'Pegawai Pemeriksa (PP)',
        roles: [
          { roleId: 'PEMERIKSA', roleName: 'Pegawai Pemeriksa (PP)' },
          { roleId: 'PENTADBIR_SISTEM', roleName: 'Pentadbir Sistem' },
        ],
      })
    ).toBe(false);
  });
});

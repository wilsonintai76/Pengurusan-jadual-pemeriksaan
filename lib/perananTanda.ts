import type { RoleScopeType } from './types';

/** Peranan yang boleh ditanda terus dalam dialog pegawai (skop mengikut polisi). */
export interface PilihanPeranan {
  id: string;
  label: string;
  ringkas: string;
  scope: RoleScopeType;
  nota: string;
}

export const PERANAN_BOLEH_DITANDA: PilihanPeranan[] = [
  { id: 'KETUA_JABATAN', label: 'Ketua Jabatan / Unit', ringkas: 'KJ/KU', scope: 'DEPARTMENT', nota: 'akses utama jabatan/unit' },
  { id: 'KETUA_PROGRAM', label: 'Ketua Program', ringkas: 'KP', scope: 'DEPARTMENT', nota: 'akses utama jabatan/unit' },
  { id: 'PEGAWAI_ASET', label: 'Pegawai Aset', ringkas: 'PA', scope: 'DEPARTMENT', nota: 'akses utama jabatan/unit' },
  { id: 'PENOLONG_PEGAWAI_ASET', label: 'Penolong Pegawai Aset', ringkas: 'PPAJ/PPAU', scope: 'DEPARTMENT', nota: 'daftar pegawai & lokasi jabatan' },
  { id: 'PENYELIA_LOKASI', label: 'Penyelia Lokasi', ringkas: 'PL', scope: 'LOCATION', nota: 'mengurus lokasi — boleh pilih berbilang' },
  { id: 'PEMANTAU', label: 'Pemantau / Penyelia Lokasi', ringkas: 'PMT', scope: 'LOCATION', nota: 'atas nama (PIC KEW.PA-7) — baca-sahaja' },
  { id: 'PEMERIKSA', label: 'Pegawai Pemeriksa', ringkas: 'PP', scope: 'GLOBAL', nota: 'wajib tarikh lantikan' },
];

/** Tarikh tamat lantikan pemeriksa lalai — 24 bulan (1PP AM 2.4). */
export function tamatLalaiPemeriksa(mula: string): string {
  const d = new Date(`${mula || new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 24);
  return d.toISOString().slice(0, 10);
}

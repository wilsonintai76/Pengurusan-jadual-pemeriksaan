import type { LocationInfo } from './types';

/**
 * Empat keadaan paparan "Status Pemeriksaan" bagi satu lokasi.
 *
 * Tiga daripadanya ialah status tersimpan (`inspection_statuses`: Belum Mula /
 * Sedang Dijalankan / Selesai), manakala **Belum Daftar** diterbitkan daripada
 * ketiadaan jadual pemeriksaan (`jadualId`) — lokasi yang tidak dijadualkan tidak
 * boleh "bermula", jadi ia dipaparkan berasingan dan tidak dikira dalam KPI peratus.
 */
export const STATUS_LOKASI = [
  'Belum Daftar',
  'Belum Mula',
  'Sedang Dijalankan',
  'Selesai Pemeriksaan',
] as const;

export type StatusLokasi = (typeof STATUS_LOKASI)[number];

/** Status tersimpan bagi lokasi yang sudah didaftarkan dalam jadual. */
export const STATUS_LOKASI_BERJADUAL: readonly StatusLokasi[] = [
  'Belum Mula',
  'Sedang Dijalankan',
  'Selesai Pemeriksaan',
];

export function statusLokasi(
  lokasi: Pick<LocationInfo, 'jadualId'> & { statusPemeriksaan?: string | null }
): StatusLokasi {
  if (!lokasi.jadualId) return 'Belum Daftar';
  if (lokasi.statusPemeriksaan === 'Selesai') return 'Selesai Pemeriksaan';
  if (lokasi.statusPemeriksaan === 'Sedang Dijalankan') return 'Sedang Dijalankan';
  return 'Belum Mula';
}

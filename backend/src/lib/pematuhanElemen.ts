/**
 * Penemuan tiga elemen pemeriksaan PP AM 2.4 yang disimpan bersama laporan KEW.PA-11.
 * Validasi dijalankan di Worker supaya laporan tidak boleh dihantar dengan PDF sahaja.
 */

export type StatusPematuhanElemen = 'PATUH' | 'SEBAHAGIAN PATUH' | 'TIDAK PATUH';

export interface PenemuanElemen {
  status: StatusPematuhanElemen;
  catatan: string;
}

export interface PematuhanElemen {
  fizikal: PenemuanElemen;
  rekod: PenemuanElemen;
  penyimpanan: PenemuanElemen;
}

export type TahapPematuhan = 'CEMERLANG' | 'BAIK' | 'MEMUASKAN' | 'KURANG MEMUASKAN';

export const STATUS_PEMATUHAN: StatusPematuhanElemen[] = [
  'PATUH',
  'SEBAHAGIAN PATUH',
  'TIDAK PATUH',
];

export const TAHAP_PEMATUHAN: TahapPematuhan[] = [
  'CEMERLANG',
  'BAIK',
  'MEMUASKAN',
  'KURANG MEMUASKAN',
];

export const ELEMEN_PEMERIKSAAN: Array<{ kunci: keyof PematuhanElemen; label: string }> = [
  { kunci: 'fizikal', label: 'Pemeriksaan Fizikal & Identiti' },
  { kunci: 'rekod', label: 'Kesempurnaan Rekod Daftar' },
  { kunci: 'penyimpanan', label: 'Penyimpanan & Keselamatan' },
];

const KUNCI_ELEMEN: Array<keyof PematuhanElemen> = ['fizikal', 'rekod', 'penyimpanan'];

function teks(nilai: unknown): string {
  return typeof nilai === 'string' ? nilai.trim() : '';
}

function statusSah(nilai: unknown): StatusPematuhanElemen | null {
  return STATUS_PEMATUHAN.includes(nilai as StatusPematuhanElemen)
    ? (nilai as StatusPematuhanElemen)
    : null;
}

/** Normalisasi input mentah kepada tiga elemen; `null` jika bentuk tidak sah. */
export function normalizePematuhanElemen(input: unknown): PematuhanElemen | null {
  if (!input || typeof input !== 'object') return null;
  const sumber = input as Record<string, unknown>;
  const hasil = {} as PematuhanElemen;

  for (const kunci of KUNCI_ELEMEN) {
    const elemen = sumber[kunci];
    if (!elemen || typeof elemen !== 'object') return null;
    const status = statusSah((elemen as Record<string, unknown>).status);
    if (!status) return null;
    hasil[kunci] = {
      status,
      catatan: teks((elemen as Record<string, unknown>).catatan),
    };
  }

  return hasil;
}

/** Ralat yang menghalang laporan dihantar (catatan wajib bagi elemen tidak patuh). */
export function validatePematuhanElemen(input: unknown): string[] {
  const elemen = normalizePematuhanElemen(input);
  if (!elemen) {
    return ['Penemuan elemen PP AM 2.4 tidak lengkap atau status tidak sah.'];
  }

  const ralat: string[] = [];
  for (const { kunci, label } of ELEMEN_PEMERIKSAAN) {
    const penemuan = elemen[kunci];
    if (penemuan.status !== 'PATUH' && !penemuan.catatan) {
      ralat.push(`Catatan penemuan bagi elemen "${label}" wajib diisi.`);
    }
  }

  return ralat;
}

export function terbitTahapPematuhan(elemen: PematuhanElemen): TahapPematuhan {
  const tidakPatuh = KUNCI_ELEMEN.filter((kunci) => elemen[kunci].status === 'TIDAK PATUH').length;
  const sebahagian = KUNCI_ELEMEN.filter(
    (kunci) => elemen[kunci].status === 'SEBAHAGIAN PATUH'
  ).length;

  if (tidakPatuh === 0 && sebahagian === 0) return 'CEMERLANG';
  if (tidakPatuh === 0) return 'BAIK';
  if (tidakPatuh === 1) return 'MEMUASKAN';
  return 'KURANG MEMUASKAN';
}

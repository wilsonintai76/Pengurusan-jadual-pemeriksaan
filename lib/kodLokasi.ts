export interface KodLokasiSegments {
  kodRuang: string;
  kategoriKod: string;
  bangunan: string;
  aras: string;
  bilik: string;
}

/** Kategori dalam kod lokasi KEW.PA-7: bangunan (BGN) atau luar bangunan (KAW). */
export type JenisKodLokasi = 'BGN' | 'KAW' | '';

export const KOD_BANGUNAN = 'BGN';
export const KOD_KAWASAN = 'KAW';

/** `130101 / KAW / 01` = kawasan; `130101 / BGN / JKM1 / 01 / B09` = bangunan. */
export function jenisKodLokasi(kod: string): JenisKodLokasi {
  const kategori = String(kod ?? '')
    .split('/')
    .map((part) => part.trim())[1]
    ?.toUpperCase();
  if (kategori === KOD_BANGUNAN) return 'BGN';
  if (kategori === KOD_KAWASAN) return 'KAW';
  return '';
}

/** `01` → `Aras 1`; `B`/`Bawah` → `Aras Bawah`; teks lain dikekalkan. */
export function formatAras(raw: string): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  if (/^\d+$/.test(value)) return `Aras ${Number(value)}`;
  if (/^b(awah)?$/i.test(value)) return 'Aras Bawah';
  return value;
}

/**
 * Pecahkan kod lokasi KEW.PA-7 kepada komponennya.
 * Bangunan: `130101 / BGN / JKM1 / 01 / B09`
 * → kodRuang `130101`, kategori `BGN`, bangunan `JKM1`, aras `Aras 1`, bilik `B09`.
 * Kawasan (tiada bangunan/aras): `130101 / KAW / 01`
 * → bangunan `''`, aras `''`, bilik `01`.
 */
export function parseKodLokasi(code: string): KodLokasiSegments {
  const parts = String(code ?? '')
    .split('/')
    .map((part) => part.trim());

  const kodRuang = parts[0] ?? '';
  const kategoriKod = parts[1] ?? '';

  // Kawasan terbuka: hanya tiga segmen — segmen ketiga ialah kod kawasan, bukan bangunan.
  if (kategoriKod.toUpperCase() === KOD_KAWASAN) {
    return { kodRuang, kategoriKod, bangunan: '', aras: '', bilik: parts[2] ?? '' };
  }

  return {
    kodRuang,
    kategoriKod,
    bangunan: parts[2] ?? '',
    aras: formatAras(parts[3] ?? ''),
    // Kod tidak standard (bilik mengandungi '/') — segmen selebihnya ialah nama bilik.
    bilik: parts.length > 5 ? parts.slice(4).filter(Boolean).join(' / ') : (parts[4] ?? ''),
  };
}

/** Kategori ruang dijajarkan daripada nama ruang kerana kod KEW.PA-7 tidak menamakannya. */
export function deriveKategoriRuang(nama: string, jenis?: JenisKodLokasi): string {
  if (jenis === 'KAW') return 'Luar Bangunan';
  const upper = String(nama ?? '').toUpperCase();
  if (upper.includes('BENGKEL')) return 'Bengkel Teknikal';
  if (upper.includes('MAKMAL') || upper.includes('LAB')) return 'Makmal Komputer';
  if (upper.includes('KULIAH')) return 'Bilik Kuliah';
  if (upper.includes('PELAYAN') || upper.includes('SERVER')) return 'Bilik Pelayan';
  if (upper.includes('STOR') || upper.includes('ARKIB')) return 'Stor & Arkib';
  if (upper.includes('STUDIO')) return 'Studio';
  if (upper.includes('SUMBER') || upper.includes('PERPUSTAKAAN')) return 'Pusat Sumber';
  return 'Pejabat Pentadbiran';
}

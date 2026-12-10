/**
 * Kod lokasi KEW.PA-7 mempunyai DUA bentuk:
 *   Bangunan : `130101 / BGN / ALA / 01 / B01`  → kod / BGN / blok / aras / bilik
 *   Kawasan  : `130101 / KAW / 01`              → kod / KAW / kod kawasan
 *
 * Pengekstrakan PDF/AI sering memulangkan kod yang terpotong, bercampur medan lain,
 * atau salah bentuk (KAW dianggap BGN). Modul ini menormalkan & mengesahkan kod
 * sebelum ia disimpan, supaya UI tidak menerima kod palsu.
 */

export type JenisKodLokasi = 'BGN' | 'KAW' | '';

export const KOD_BANGUNAN = 'BGN';
export const KOD_KAWASAN = 'KAW';

/** Label medan lain yang menandakan kod lokasi sudah tamat. */
const FIELD_BOUNDARY_RE =
  /\s+(?:bahagian|jabatan\s*\/?\s*unit|jabatan|unit|lokasi|bil|tarikh|nama|jawatan|no)\s*[:.|]/i;

/** Kod mesti bermula dengan kod negeri/daerah/cawangan 6 digit, diikuti BGN atau KAW. */
const KOD_PATTERN = /(\d{6})\s*\/\s*(BGN|KAW)\s*\/?\s*(.*)$/i;

function kemasRuang(value: string): string {
  return value
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** `130101 / KAW / 01` → `'KAW'`; kod tidak dikenali → `''`. */
export function jenisKodLokasi(kod: string | null | undefined): JenisKodLokasi {
  const kategori = kemasRuang(String(kod ?? ''))
    .split('/')
    .map((part) => part.trim())[1]
    ?.toUpperCase();
  if (kategori === KOD_BANGUNAN) return 'BGN';
  if (kategori === KOD_KAWASAN) return 'KAW';
  return '';
}

/**
 * Normalkan & sahkan kod lokasi yang diekstrak daripada KEW.PA-7.
 * Pulangkan kod berformat seragam, atau `''` apabila bentuknya tidak sah
 * (supaya pentadbir mengisi sendiri — bukan menyimpan kod yang diteka).
 */
export function normalisasiKodLokasi(raw: unknown): string {
  const text = kemasRuang(String(raw ?? ''))
    .split(FIELD_BOUNDARY_RE)[0]
    .replace(/[|]+/g, ' ')
    .trim();
  if (!text) return '';

  const match = text.match(KOD_PATTERN);
  if (!match) return '';

  const [, negeri, kategoriRaw, tailRaw] = match;
  const kategori = kategoriRaw.toUpperCase();
  // Kekalkan pengelompokan asal: `D3/1` ialah blok, bukan dua segmen.
  // Pemisah yang sudah bertindih ruang (` / `) dikekalkan; pemisah rapat hanya
  // dilebarkan apabila hasilnya tepat tiga segmen (blok/aras/bilik).
  let tail = kemasRuang(tailRaw).replace(/ ?\/ ?/g, (m) => (m.length > 1 ? ' / ' : '/'));
  tail = tail.replace(/^\/+|\/+$/g, '').trim();
  const segmen = tail ? tail.split('/').filter((part) => part.trim()) : [];
  if (!tail.includes(' / ') && segmen.length === 3) {
    tail = segmen.map((part) => part.trim()).join(' / ');
  }

  if (kategori === KOD_KAWASAN) {
    // Kawasan terbuka: satu segmen sahaja (boleh mengandungi ruang, cth. RUMAH PENGARAH).
    if (!segmen.length) return '';
    return `${negeri} / ${KOD_KAWASAN} / ${tail}`;
  }

  // Bangunan: blok / aras / bilik wajib ada. Nama bilik boleh mengandungi '/'
  // (cth. `D3/1 / 01 / PEJABAT UPS`) — segmen selebihnya dikekalkan sebagai bilik.
  if (segmen.length < 3) return '';
  return `${negeri} / ${KOD_BANGUNAN} / ${tail}`;
}

/** Semakan pantas: adakah nilai ini kod lokasi yang lengkap? */
export function kodLokasiSah(kod: string | null | undefined): boolean {
  return normalisasiKodLokasi(kod) !== '';
}

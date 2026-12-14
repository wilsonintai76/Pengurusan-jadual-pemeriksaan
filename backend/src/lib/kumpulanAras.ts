import type { DB } from './db';

export interface KumpulanAras {
  /** Kunci kumpulan tanpa jarak, cth. `130101/BGN/ALA/01`. */
  kunci: string;
  /** Nama paparan, cth. `ALA – Aras 1`. */
  nama: string;
}

const ASRAMA_RE = /\b(asrama|kamsis)\b/i;
/** Bilik kediaman bernombor: "Bilik 01", "BILIK 1A" — bukan "Bilik Kuliah"/"Bilik Rekreasi". */
const BILIK_NOMBOR_RE = /^bilik\s*[0-9]/i;

/**
 * Bilik asrama/kamsis dikumpulkan mengikut blok + aras. Kod lokasi KEW.PA-7 berformat
 * `130101 / BGN / ALA / 01 / B01` (bangunan / BGN / blok / aras / bilik): lima segmen,
 * dan kumpulan = empat segmen pertama.
 *
 * Bilik dikira kediaman jika namanya mengandungi "asrama"/"kamsis" **atau** bernombor
 * ("Bilik 01") — data KEW.PA-7 asrama lazimnya hanya menamakan bilik tanpa perkataan
 * "asrama". Apabila `bangunanKediaman` benar (bangunan itu mempunyai bilik sedemikian),
 * semua ruang dalam bangunan (termasuk stor/bilik pam) dikumpulkan ikut aras supaya
 * tiada ruang tertinggal apabila pemilihan ruang individu dinyahdayakan.
 */
export function kumpulanArasDaripadaKod(
  kodRuang: string,
  nama: string,
  namaBangunan?: string | null,
  aras?: string | null,
  bangunanKediaman = false
): KumpulanAras | null {
  const namaRuang = String(nama ?? '').trim();
  if (
    !bangunanKediaman &&
    !ASRAMA_RE.test(namaRuang) &&
    !BILIK_NOMBOR_RE.test(namaRuang)
  ) {
    return null;
  }

  const parts = String(kodRuang ?? '')
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length !== 5) return null;

  const kunci = parts.slice(0, 4).join('/').toUpperCase();
  const labelNama = namaRuang
    .replace(/\s+/g, ' ')
    .replace(/\s*\bbilik\b\s*\S*\s*$/i, '')
    .trim();
  const arasLabel = String(aras ?? '').trim();
  const labelBangunan = String(namaBangunan ?? '').trim();
  const namaKumpulan = labelBangunan
    ? `${labelBangunan}${arasLabel ? ` – ${arasLabel}` : ''}`
    : labelNama || kunci;

  return { kunci, nama: namaKumpulan };
}

/**
 * Bangunan kediaman = mempunyai sekurang-kurangnya satu bilik bernombor atau
 * bernama asrama/kamsis. Digunakan supaya ruang utiliti dalam blok asrama turut
 * dikumpulkan mengikut aras, bukan dijadualkan bersendirian.
 */
export async function bangunanKediaman(db: DB, buildingId: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM locations
        WHERE building_id = ?
          AND (
            LOWER(TRIM(nama)) LIKE '%asrama%'
            OR LOWER(TRIM(nama)) LIKE '%kamsis%'
            OR (
              LOWER(TRIM(nama)) LIKE 'bilik %'
              AND SUBSTR(LTRIM(SUBSTR(LOWER(TRIM(nama)), 6)), 1, 1) BETWEEN '0' AND '9'
            )
          )`
    )
    .bind(buildingId)
    .first<{ n: number }>();
  return Number(row?.n ?? 0) > 0;
}

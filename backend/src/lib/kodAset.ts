/**
 * Peraturan No. Siri Pendaftaran aset POLIKU.
 *
 * Aset mesti berdaftar dengan awalan `KPT/PKS/H`, `KPT/PKS/I` atau `KPT/PKS/R`
 * (cth. `KPT/PKS/H/07/13`). Label model/jenis seperti `TV/SONY/BRAVIA` atau
 * `TYPE/YORK/24000`, dan kod berawalan lain seperti `KPM/...`, BUKAN nombor
 * pendaftaran aset POLIKU dan tidak boleh disimpan.
 */
export const KOD_ASET_RE = /^KPT\/PKS\/(?:H|I|R)\/[A-Z0-9][A-Z0-9./-]*$/i;

/** Buang ruang (termasuk sekitar `/`) dan huruf kecil. */
export function normalisasiKodAset(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function kodAsetSah(value: unknown): boolean {
  const kod = normalisasiKodAset(value);
  return kod.length > 0 && KOD_ASET_RE.test(kod);
}

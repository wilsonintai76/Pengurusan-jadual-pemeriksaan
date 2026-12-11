/**
 * Liputan Penyelia Lokasi bagi direktori ruang.
 *
 * `v_locations_full` mengisi ruang tanpa penjaga dengan teks `'Belum Dilantik'`
 * (bukan NULL), jadi semakan `penjaga !== ''` sahaja tersilap mengira ruang itu
 * sebagai sudah ada penyelia. Peraturan ini selaras dengan pemetaan Worker dalam
 * `backend/src/routes/locations.ts`.
 */

export const LABEL_BELUM_DILANTIK = 'Belum Dilantik';

/** Penapis tiga keadaan: semua ruang, yang sudah ada penyelia, atau yang tiada. */
export type PenapisPenyelia = '' | 'ADA' | 'TIADA';

/** Benar jika ruang mempunyai Pegawai Penjaga / Penyelia Lokasi yang sah. */
export function adaPenyeliaLokasi(penjaga?: string | null): boolean {
  const nama = (penjaga ?? '').trim();
  return nama !== '' && nama !== '-' && nama !== LABEL_BELUM_DILANTIK;
}

/** Padankan satu ruang dengan penapis penyelia yang dipilih. */
export function padanPenapisPenyelia(
  penjaga: string | null | undefined,
  penapis: PenapisPenyelia
): boolean {
  if (!penapis) return true;
  return penapis === 'ADA' ? adaPenyeliaLokasi(penjaga) : !adaPenyeliaLokasi(penjaga);
}

/** Kiraan ruang yang sudah / belum mempunyai penyelia. */
export function kiraLiputanPenyelia(penjaga: Array<string | null | undefined>): {
  ada: number;
  tiada: number;
} {
  const ada = penjaga.filter((nama) => adaPenyeliaLokasi(nama)).length;
  return { ada, tiada: penjaga.length - ada };
}

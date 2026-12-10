/**
 * Kesan ralat kuota Cloudflare D1 (had percuma: 5 juta baris dibaca/hari, 100 ribu ditulis/hari).
 *
 * Tanpa pengesanan ini, kehabisan kuota muncul sebagai `500` dengan teks SQLite mentah —
 * pentadbir menyangka aplikasi rosak, sedangkan data selamat dan kuota diset semula pada
 * tengah malam UTC (08:00 waktu Malaysia).
 */
export const KOD_KUOTA_D1 = 'D1_QUOTA';

export const MESEJ_KUOTA_D1 =
  'Kuota harian Cloudflare D1 telah habis (had pelan percuma). Data anda selamat — bacaan diset ' +
  'semula pada 08:00 pagi (tengah malam UTC), atau naik taraf pelan Workers Paid untuk had yang ' +
  'jauh lebih tinggi.';

/** Adakah mesej ralat ini disebabkan had kuota D1? */
export function isKuotaD1(mesej: unknown): boolean {
  const teks = String(mesej ?? '');
  if (!/D1_ERROR|exceeded D1/i.test(teks)) return false;
  return /(free tier|row read limit|row write limit|exceeded)/i.test(teks);
}

/**
 * Mesej + status untuk respons API.
 * `kuota: true` → 503 (perkhidmatan tidak tersedia sementara), bukan 500 (rosak).
 */
export function responsRalatD1(mesej: string, ralat: unknown): { status: 503 | 500; body: Record<string, unknown> } {
  if (isKuotaD1((ralat as Error)?.message ?? ralat)) {
    return {
      status: 503,
      body: { success: false, code: KOD_KUOTA_D1, message: MESEJ_KUOTA_D1 },
    };
  }
  return { status: 500, body: { success: false, message: mesej } };
}

/**
 * Middleware: tukar respons 5xx JSON yang membawa ralat kuota D1 kepada 503 yang jelas.
 * Diletakkan sekali dalam `index.ts` supaya setiap laluan (yang menangkap ralat sendiri
 * dan memulangkan 500) mendapat mesej yang sama.
 */
export const kuotaD1Middleware = async (
  c: { res: Response; json: (body: unknown, status: number) => Response },
  next: () => Promise<void>
): Promise<void> => {
  await next();
  if (c.res.status < 500) return;
  if (!(c.res.headers.get('content-type') ?? '').includes('application/json')) return;
  const teks = await c.res.clone().text();
  if (!isKuotaD1(teks)) return;
  c.res = c.json({ success: false, code: KOD_KUOTA_D1, message: MESEJ_KUOTA_D1 }, 503);
};

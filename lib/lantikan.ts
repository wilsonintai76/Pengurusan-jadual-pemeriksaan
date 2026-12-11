import type { RoleAssignment } from './types';

/** Ambang amaran lantikan bakal tamat (hari). */
export const HARI_AMARAN_LUPUT = 60;

/** Jumlah hari sebelum lantikan tamat (null = kekal / tiada tarikh). */
export function hariKeTamat(validTo?: string | null): number | null {
  if (!validTo) return null;
  const tamat = new Date(`${validTo}T23:59:59`).getTime();
  if (Number.isNaN(tamat)) return null;
  return Math.ceil((tamat - Date.now()) / 86_400_000);
}

/** Benar jika ada lantikan yang akan tamat dalam tempoh amaran. */
export function lantikanHampirLuput(user: { roles?: Array<Pick<RoleAssignment, 'validTo'>> }): boolean {
  return (user.roles ?? []).some((r) => {
    const hari = hariKeTamat(r.validTo);
    return hari !== null && hari >= 0 && hari <= HARI_AMARAN_LUPUT;
  });
}

/**
 * Gerbang PBAC: menentukan sama ada satu permintaan API memerlukan sesi pegawai.
 * Fungsi tulen supaya senarai laluan awam boleh diuji tanpa Workers runtime.
 */

// Laluan awam yang menulis data tetapi tidak memerlukan token (log masuk / daftar /
// pemulihan kata laluan — pengguna belum mempunyai sesi semasa memulakannya).
export const PUBLIC_MUTATION_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/activate',
  '/api/auth/register',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
]);

// GET yang membawa data pegawai/lokasi/jadual memerlukan sesi; rujukan awam
// (jabatan, peranan, kalendar, tetapan landing) kekal terbuka.
export const PROTECTED_READ_PREFIXES = [
  '/api/officers',
  '/api/role-assignments',
  '/api/locations',
  '/api/schedules',
  '/api/cycles',
  '/api/kewpa7',
  '/api/asset-health',
];

export function perluSesi(method: string, path: string): boolean {
  const kaedah = method.toUpperCase();
  if (kaedah === 'OPTIONS') return false;
  if (kaedah === 'GET' || kaedah === 'HEAD') {
    return PROTECTED_READ_PREFIXES.some((p) => path === p || path.startsWith(p + '/'));
  }
  return !PUBLIC_MUTATION_PATHS.has(path);
}

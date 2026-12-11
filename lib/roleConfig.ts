/** Konfigurasi warna lencana mengikut id peranan (lihat lib/systemRoles.ts). */
export const ROLE_CONFIG: Record<
  string,
  { bg: string; text: string; border: string; badge: string; iconBg: string }
> = {
  KETUA_JABATAN: {
    bg: 'bg-purple-50',
    text: 'text-purple-900',
    border: 'border-purple-200',
    badge: 'bg-purple-100 text-purple-900 border-purple-300',
    iconBg: 'bg-purple-700 text-white',
  },
  KETUA_PROGRAM: {
    bg: 'bg-blue-50',
    text: 'text-blue-900',
    border: 'border-blue-200',
    badge: 'bg-blue-100 text-blue-900 border-blue-300',
    iconBg: 'bg-blue-700 text-white',
  },
  PEGAWAI_ASET: {
    bg: 'bg-indigo-50',
    text: 'text-indigo-900',
    border: 'border-indigo-200',
    badge: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    iconBg: 'bg-indigo-700 text-white',
  },
  PENOLONG_PEGAWAI_ASET: {
    bg: 'bg-amber-50',
    text: 'text-amber-900',
    border: 'border-amber-200',
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
    iconBg: 'bg-amber-600 text-white',
  },
  PENYELIA_LOKASI: {
    bg: 'bg-cyan-50',
    text: 'text-cyan-900',
    border: 'border-cyan-200',
    badge: 'bg-cyan-100 text-cyan-900 border-cyan-300',
    iconBg: 'bg-cyan-700 text-white',
  },
  PEMERIKSA: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-900',
    border: 'border-emerald-200',
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    iconBg: 'bg-emerald-700 text-white',
  },
  PENTADBIR_SISTEM: {
    bg: 'bg-rose-50',
    text: 'text-rose-900',
    border: 'border-rose-200',
    badge: 'bg-rose-100 text-rose-900 border-rose-300',
    iconBg: 'bg-rose-700 text-white',
  },
};

export const DEFAULT_ROLE_CONFIG = {
  bg: 'bg-slate-50',
  text: 'text-slate-900',
  border: 'border-slate-200',
  badge: 'bg-slate-100 text-slate-800 border-slate-300',
  iconBg: 'bg-slate-700 text-white',
};

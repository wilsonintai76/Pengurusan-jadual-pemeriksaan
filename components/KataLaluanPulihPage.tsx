import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
} from 'lucide-react';
import {
  AuthApiError,
  MIN_PASSWORD_LENGTH,
  mintaSetSemulaKataLaluan,
  tetapkanKataLaluanBaharu,
} from '@/lib/authClient';

interface BekasProps {
  children: React.ReactNode;
  ikon: React.ReactNode;
  tajuk: string;
  keterangan: string;
}

function KadPemulihan({ children, ikon, tajuk, keterangan }: BekasProps) {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 antialiased">
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(148,163,184,0.07)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.07)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="relative w-full max-w-md rounded-3xl border border-white/15 bg-white p-6 text-slate-900 shadow-2xl shadow-slate-950/60 sm:p-7">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-amber-400">
              {ikon}
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900">{tajuk}</h1>
              <p className="mt-0.5 text-xs text-slate-500">{keterangan}</p>
            </div>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function keLogMasuk() {
  window.location.assign('/');
}

interface HalamanProps {
  onKembali?: () => void;
}

export function LupaKataLaluanPage({ onKembali }: HalamanProps) {
  const [emel, setEmel] = useState('');
  const [ralat, setRalat] = useState('');
  const [berjaya, setBerjaya] = useState('');
  const [menghantar, setMenghantar] = useState(false);

  const kembali = onKembali ?? keLogMasuk;

  const hantar = async (event: React.FormEvent) => {
    event.preventDefault();
    if (menghantar) return;

    setRalat('');
    setBerjaya('');

    if (!emel.trim() || !emel.includes('@')) {
      setRalat('Sila masukkan e-mel rasmi anda.');
      return;
    }

    setMenghantar(true);
    try {
      setBerjaya(await mintaSetSemulaKataLaluan(emel.trim()));
    } catch (e) {
      if (e instanceof AuthApiError && e.code === 'EMAIL_NOT_CONFIGURED') {
        setRalat(
          'E-mel automatik belum diaktifkan. Sila hubungi Pentadbir Sistem untuk set semula kata laluan.'
        );
      } else {
        setRalat((e as Error).message || 'Permintaan gagal. Sila cuba lagi.');
      }
    } finally {
      setMenghantar(false);
    }
  };

  return (
    <KadPemulihan
      ikon={<KeyRound className="h-5 w-5" />}
      tajuk="Lupa Kata Laluan"
      keterangan="Masukkan e-mel rasmi anda. Pautan set semula sah selama 60 minit dan hanya boleh digunakan sekali."
    >
      <form onSubmit={hantar} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="emel" className="mb-1.5 block text-xs font-semibold text-slate-700">
            E-mel Rasmi <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="emel"
              name="emel"
              type="email"
              autoComplete="email"
              required
              value={emel}
              onChange={(event) => {
                setEmel(event.target.value);
                setRalat('');
              }}
              placeholder="nama.pegawai@poliku.edu.my"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
        </div>

        {ralat && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{ralat}</span>
          </div>
        )}

        {berjaya && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{berjaya}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={menghantar}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {menghantar ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Menghantar…</span>
            </>
          ) : (
            <>
              <span>Hantar Pautan</span>
              <ArrowRight className="h-4 w-4 text-amber-400" />
            </>
          )}
        </button>

        <button
          type="button"
          onClick={kembali}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke log masuk</span>
        </button>
      </form>
    </KadPemulihan>
  );
}

interface TetapSemulaProps extends HalamanProps {
  token: string;
}

export function TetapSemulaKataLaluanPage({ token, onKembali }: TetapSemulaProps) {
  const [kataLaluan, setKataLaluan] = useState('');
  const [sahkan, setSahkan] = useState('');
  const [ralat, setRalat] = useState('');
  const [berjaya, setBerjaya] = useState('');
  const [menyimpan, setMenyimpan] = useState(false);

  const kembali = onKembali ?? keLogMasuk;

  const simpan = async (event: React.FormEvent) => {
    event.preventDefault();
    if (menyimpan) return;

    setRalat('');
    setBerjaya('');

    if (!token) {
      setRalat('Pautan set semula tidak sah. Sila minta pautan baharu.');
      return;
    }
    if (kataLaluan.length < MIN_PASSWORD_LENGTH) {
      setRalat(`Kata laluan baharu mestilah sekurang-kurangnya ${MIN_PASSWORD_LENGTH} aksara.`);
      return;
    }
    if (kataLaluan !== sahkan) {
      setRalat('Kata laluan dan pengesahan tidak sepadan.');
      return;
    }

    setMenyimpan(true);
    try {
      setBerjaya(await tetapkanKataLaluanBaharu(token, kataLaluan));
      setKataLaluan('');
      setSahkan('');
    } catch (e) {
      setRalat((e as Error).message || 'Set semula gagal. Sila minta pautan baharu.');
    } finally {
      setMenyimpan(false);
    }
  };

  return (
    <KadPemulihan
      ikon={<Lock className="h-5 w-5" />}
      tajuk="Tetap Semula Kata Laluan"
      keterangan={`Pilih kata laluan baharu (minimum ${MIN_PASSWORD_LENGTH} aksara).`}
    >
      <form onSubmit={simpan} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="kata-laluan" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Kata Laluan Baharu <span className="text-rose-500">*</span>
          </label>
          <input
            id="kata-laluan"
            name="new-password"
            type="password"
            autoComplete="new-password"
            required
            value={kataLaluan}
            onChange={(event) => {
              setKataLaluan(event.target.value);
              setRalat('');
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>

        <div>
          <label htmlFor="sahkan" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Ulang Kata Laluan <span className="text-rose-500">*</span>
          </label>
          <input
            id="sahkan"
            name="confirm-password"
            type="password"
            autoComplete="new-password"
            required
            value={sahkan}
            onChange={(event) => {
              setSahkan(event.target.value);
              setRalat('');
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>

        {ralat && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{ralat}</span>
          </div>
        )}

        {berjaya && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{berjaya}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={menyimpan}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {menyimpan ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Menyimpan…</span>
            </>
          ) : (
            <span>Simpan Kata Laluan</span>
          )}
        </button>

        <button
          type="button"
          onClick={kembali}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke log masuk</span>
        </button>
      </form>
    </KadPemulihan>
  );
}

import { Trash2 } from 'lucide-react';
import type { UserSession } from '@/lib/types';

interface HapusPegawaiDialogProps {
  pegawai: UserSession;
  onBatal: () => void;
  onSahkan: () => void;
}

/** Pengesahan padam rekod pegawai daripada direktori. */
export default function HapusPegawaiDialog({
  pegawai,
  onBatal,
  onSahkan,
}: HapusPegawaiDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center font-bold mx-auto">
          <Trash2 className="w-6 h-6" />
        </div>

        <div className="text-center space-y-2">
          <h3 className="font-extrabold text-slate-900 text-base">
            Padam Pegawai dari Direktori?
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Adakah anda pasti untuk memadam rekod bagi pegawai:
          </p>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-left font-mono text-xs">
            <div className="font-bold text-slate-900">{pegawai.name}</div>
            <div className="text-slate-500">{pegawai.email}</div>
            <div className="text-rose-600 text-[11px] font-semibold mt-1">Peranan: {pegawai.role}</div>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onBatal}
            className="w-full py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onSahkan}
            className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm"
          >
            <Trash2 className="w-4 h-4" />
            <span>Sahkan Padam</span>
          </button>
        </div>
      </div>
    </div>
  );
}

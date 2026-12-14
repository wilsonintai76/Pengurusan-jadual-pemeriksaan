import { AlertCircle, UserCheck } from 'lucide-react';
import type { IssuedCredentials } from '@/lib/dataApi';

interface Kewpa7CredentialsDialogProps {
  officers: Array<{ nama: string; credentials: IssuedCredentials | null }>;
  onClose: () => void;
}

/** Dialog kredensial pegawai baharu — dipaparkan sekali sahaja. */
export default function Kewpa7CredentialsDialog({
  officers,
  onClose,
}: Kewpa7CredentialsDialogProps) {
  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="bg-emerald-600 text-white p-4 flex items-center gap-2">
          <UserCheck className="w-5 h-5" />
          <div>
            <h3 className="font-bold text-sm">Pegawai berjaya didaftarkan</h3>
            <p className="text-[11px] text-emerald-100">
              KEW.PA-7 disimpan dan pegawai dilantik sebagai Penyelia Lokasi bagi lokasi ini.
            </p>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Kata laluan sementara dipaparkan <strong>sekali sahaja</strong>. Serahkan kepada pegawai;
              mereka wajib menukarnya semasa log masuk pertama.
            </span>
          </div>

          {officers.map((item, index) => (
            <div key={index} className="border border-slate-200 rounded-xl p-3 space-y-1.5">
              <div className="font-bold text-sm text-slate-900">{item.nama}</div>
              {item.credentials ? (
                <>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-slate-500">Nama pengguna</span>
                    <span className="font-bold text-slate-900 select-all">{item.credentials.username}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-slate-500">Kata laluan sementara</span>
                    <span className="font-bold text-emerald-700 select-all">
                      {item.credentials.temporaryPassword}
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-[11px] text-slate-600">
                  Didaftarkan dalam direktori. Akaun log masuk akan dijana oleh{' '}
                  <strong>Pentadbir Sistem</strong> melalui Direktori Pegawai.
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}

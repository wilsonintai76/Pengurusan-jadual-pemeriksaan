import type { FormEvent, ReactNode } from 'react';
import { AlertTriangle, Copy, Plus, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { DepartmentInfo, SystemRole } from '@/lib/types';
import type { IssuedCredentials } from '@/lib/dataApi';

export interface PegawaiFormData {
  name: string;
  email: string;
  dept: string;
  role: SystemRole | '';
  grade: string;
  phone: string;
  ext: string;
  status: 'Aktif' | 'Cuti' | 'Tidak Aktif';
}

interface DaftarPegawaiDialogProps {
  formData: PegawaiFormData;
  departments: DepartmentInfo[];
  formError: string;
  notaSedia: string;
  pegawaiDidaftar: string;
  issued: IssuedCredentials | null;
  issuedFor: string;
  isSaving: boolean;
  rolePanel: ReactNode;
  adaPerananDitanda: boolean;
  onFormChange: (patch: Partial<PegawaiFormData>) => void;
  onSubmit: (e: FormEvent) => void;
  onCopy: (value: string) => void;
  onTutup: () => void;
  onSelesaiSelepasDaftar: () => void;
  onDaftarLain: () => void;
}

/** Dialog pendaftaran pegawai baharu + penjanaan kredensial. */
export default function DaftarPegawaiDialog({
  formData,
  departments,
  formError,
  notaSedia,
  pegawaiDidaftar,
  issued,
  issuedFor,
  isSaving,
  rolePanel,
  adaPerananDitanda,
  onFormChange,
  onSubmit,
  onCopy,
  onTutup,
  onSelesaiSelepasDaftar,
  onDaftarLain,
}: DaftarPegawaiDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center font-bold text-sm">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                Daftar Pegawai & Jana Kredensial
              </h3>
              <p className="text-xs text-slate-500">
                Kata laluan sementara dijana automatik oleh Worker — dipaparkan sekali sahaja
              </p>
            </div>
          </div>

          <button
            onClick={onTutup}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {notaSedia && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>{notaSedia}</span>
          </div>
        )}

        {pegawaiDidaftar && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-start gap-2">
            <UserCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>
              <strong>{pegawaiDidaftar}</strong> telah didaftarkan
              {adaPerananDitanda ? ' bersama peranan yang ditanda' : ''}. Data borang dikekalkan di
              bawah untuk rujukan — tekan <strong>Daftar Pegawai Lain</strong> untuk borang kosong.
            </span>
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nama Penuh & Gelaran Jawatan *
              </label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => onFormChange({ name: e.target.value })}
                placeholder="Contoh: Ts. Mohd Fadzli Bin Ramli (DH44)"
                className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Emel Rasmi POLIKU (pilihan)
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => onFormChange({ email: e.target.value })}
                  placeholder="kosongkan untuk jana automatik"
                  className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-slate-900 font-mono"
                />
                <p className="text-[10px] text-slate-500 mt-1 font-mono">
                  Jika kosong, nama pengguna dijana daripada nama penuh (cth: mohd.fadzli).
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Jabatan / Unit *
                </label>
                <select
                  value={formData.dept}
                  onChange={(e) => onFormChange({ dept: e.target.value })}
                  className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-slate-900 font-mono font-medium"
                >
                  <option value="">— Pilih Jabatan —</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.id} - {d.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  No. Tel Bimbit
                </label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => onFormChange({ phone: e.target.value })}
                  placeholder="cth. 012-3456789"
                  className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-slate-900 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Status Pegawai
                </label>
                <select
                  value={formData.status}
                  onChange={(e) =>
                    onFormChange({ status: e.target.value as PegawaiFormData['status'] })
                  }
                  className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-slate-900"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Cuti">Cuti</option>
                  <option value="Tidak Aktif">Tidak Aktif</option>
                </select>
              </div>
            </div>
          </div>

          {issued && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-emerald-800">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <p className="text-xs font-bold">
                  Kredensial dijana — serahkan kepada pegawai (tidak boleh dilihat semula)
                </p>
              </div>
              {issuedFor && (
                <p className="text-[11px] font-semibold text-emerald-900">{issuedFor}</p>
              )}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-emerald-200 px-3 py-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Nama Pengguna
                    </p>
                    <p className="font-mono text-xs font-bold text-slate-900">{issued.username}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCopy(issued.username)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                    title="Salin nama pengguna"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-emerald-200 px-3 py-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Kata Laluan Sementara
                    </p>
                    <p className="font-mono text-xs font-bold text-slate-900">
                      {issued.temporaryPassword}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCopy(issued.temporaryPassword)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                    title="Salin kata laluan"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-[10px] leading-relaxed text-emerald-800">
                Pegawai <strong>wajib</strong> menukar kata laluan sementara ini semasa log masuk pertama (semua tindakan lain disekat sehingga ditukar).
              </p>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              Peranan &amp; Lantikan (pilihan)
            </p>
            {rolePanel}
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            {pegawaiDidaftar || notaSedia ? (
              <>
                <button
                  type="button"
                  onClick={onSelesaiSelepasDaftar}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
                >
                  Selesai
                </button>
                <button
                  type="button"
                  onClick={onDaftarLain}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4 text-amber-400" />
                  <span>Daftar Pegawai Lain</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onTutup}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
                >
                  {issued ? 'Selesai' : 'Batal'}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <Plus className="w-4 h-4 text-amber-400" />
                  <span>{isSaving ? 'Menjana kredensial…' : 'Daftar & Jana Kredensial'}</span>
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

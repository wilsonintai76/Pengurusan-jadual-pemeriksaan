import type { FormEvent, ReactNode } from 'react';
import { AlertTriangle, Edit3, X } from 'lucide-react';
import type { DepartmentInfo, UserSession } from '@/lib/types';
import type { PegawaiFormData } from './DaftarPegawaiDialog';

export type TabDialogPegawai = 'maklumat' | 'peranan';

interface KemaskiniPegawaiDialogProps {
  pegawai: UserSession;
  formData: PegawaiFormData;
  departments: DepartmentInfo[];
  formError: string;
  tabDialog: TabDialogPegawai;
  rolePanel: ReactNode;
  onTabChange: (tab: TabDialogPegawai) => void;
  onFormChange: (patch: Partial<PegawaiFormData>) => void;
  onSubmit: (e: FormEvent) => void;
  onTutup: () => void;
}

/** Dialog kemaskini maklumat pegawai + peranan/lantikan. */
export default function KemaskiniPegawaiDialog({
  pegawai,
  formData,
  departments,
  formError,
  tabDialog,
  rolePanel,
  onTabChange,
  onFormChange,
  onSubmit,
  onTutup,
}: KemaskiniPegawaiDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                Kemaskini Maklumat Pegawai
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                {pegawai.email}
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

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="flex rounded-xl bg-slate-100 p-1 text-xs">
            {([
              { id: 'maklumat', label: 'Maklumat' },
              { id: 'peranan', label: 'Peranan & Lantikan' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex-1 rounded-lg px-3 py-1.5 font-bold transition ${
                  tabDialog === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {tabDialog === 'peranan' && rolePanel}

          <div className={`space-y-3 ${tabDialog === 'peranan' ? 'hidden' : ''}`}>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nama Penuh & Gelaran Jawatan *
              </label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => onFormChange({ name: e.target.value })}
                className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Emel Rasmi POLIKU (ID Kekal)
                </label>
                <input
                  type="email"
                  disabled
                  value={formData.email}
                  className="w-full p-2.5 text-xs bg-slate-100 border border-slate-200 rounded-xl text-slate-500 font-mono cursor-not-allowed"
                />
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

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onTutup}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
            >
              <Edit3 className="w-4 h-4" />
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

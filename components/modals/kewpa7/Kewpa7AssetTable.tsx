import { Layers, Plus, Trash2 } from 'lucide-react';
import type { Kewpa7AssetItem } from '@/lib/types';

interface Kewpa7AssetTableProps {
  assets: Kewpa7AssetItem[];
  onAdd: () => void;
  onUpdate: (index: number, field: keyof Kewpa7AssetItem, value: string) => void;
  onDelete: (index: number) => void;
}

/** Jadual aset KEW.PA-7 yang boleh disunting. */
export default function Kewpa7AssetTable({
  assets,
  onAdd,
  onUpdate,
  onDelete,
}: Kewpa7AssetTableProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
          <Layers className="w-4 h-4 text-amber-600" />
          <span>Senarai Aset KEW.PA-7 ({assets.length} Item)</span>
        </h4>

        <button
          type="button"
          onClick={onAdd}
          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-[11px] transition flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5 text-amber-400" />
          <span>Tambah Baris Aset</span>
        </button>
      </div>

      <div className="border border-slate-200 rounded-none shadow-2xs overflow-hidden">
        <div className="overflow-x-auto max-h-[320px]">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white font-mono uppercase tracking-wider text-[11px] sticky top-0 z-10">
                <th className="py-2.5 px-3 w-10 text-center border-b border-slate-800">Bil</th>
                <th className="py-2.5 px-3 min-w-[160px] border-b border-slate-800">No. Siri Pendaftaran</th>
                <th className="py-2.5 px-3 min-w-[280px] border-b border-slate-800">Keterangan Aset</th>
                <th className="py-2.5 px-3 min-w-[110px] border-b border-slate-800">Status Fizikal</th>
                <th className="py-2.5 px-2 w-12 text-center border-b border-slate-800">Padam</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {assets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Tiada aset diekstrak. Sila klik &ldquo;Tambah Baris Aset&rdquo;.
                  </td>
                </tr>
              ) : (
                assets.map((item, idx) => (
                  <tr key={item.id || idx} className="hover:bg-slate-50 transition">
                    <td className="py-2 px-3 text-center text-slate-400 font-mono text-xs">
                      {idx + 1}
                    </td>

                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={item.noSiriPendaftaran}
                        onChange={(e) => onUpdate(idx, 'noSiriPendaftaran', e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-200 rounded font-mono font-bold text-slate-900 focus:border-amber-500 focus:outline-none bg-slate-50/50"
                      />
                    </td>

                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={item.keteranganAset}
                        onChange={(e) => onUpdate(idx, 'keteranganAset', e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-200 rounded text-slate-800 focus:border-amber-500 focus:outline-none"
                      />
                    </td>

                    <td className="py-2 px-3">
                      <select
                        value={item.statusFizikal || 'Baik'}
                        onChange={(e) => onUpdate(idx, 'statusFizikal', e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-200 rounded font-semibold focus:border-amber-500 focus:outline-none"
                      >
                        <option value="Baik">Baik</option>
                        <option value="Rosak">Rosak</option>
                        <option value="Usang">Usang</option>
                        <option value="Hilang">Hilang</option>
                      </select>
                    </td>

                    <td className="py-2 px-2 text-center">
                      <button
                        type="button"
                        onClick={() => onDelete(idx)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        title="Padam baris"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

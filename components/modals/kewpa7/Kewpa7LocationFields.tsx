import type { ReactNode } from 'react';
import { AlertCircle, Building } from 'lucide-react';
import type { DepartmentInfo } from '@/lib/types';

interface Kewpa7LocationFieldsProps {
  departments: DepartmentInfo[];
  selectedDeptCode: string;
  onDeptChange: (kod: string) => void;
  bahagian: string;
  lokasi: string;
  kodLokasi: string;
  onFieldChange: (field: 'bahagian' | 'lokasi' | 'kodLokasi', value: string) => void;
  children?: ReactNode;
}

/** Medan maklumat lokasi, kod lokasi dan jabatan pemilik. */
export default function Kewpa7LocationFields({
  departments,
  selectedDeptCode,
  onDeptChange,
  bahagian,
  lokasi,
  kodLokasi,
  onFieldChange,
  children,
}: Kewpa7LocationFieldsProps) {
  return (
    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
          <Building className="w-4 h-4 text-slate-700" />
          <span>Maklumat Lokasi, Kod Lokasi & Jabatan Pemilik</span>
        </h4>
        <span className="text-[10px] text-slate-500 font-mono">1PP AM 2.4 &bull; KEW.PA-7</span>
      </div>

      <div className="bg-amber-50/70 border border-amber-200/80 p-2.5 rounded-lg text-[11px] text-amber-900 flex items-start gap-2">
        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <span>
          <strong>Padanan Carta Organisasi:</strong> Teks Bahagian/Jabatan dalam borang fizikal KEW.PA-7 mungkin sedikit berbeza (cth: <em>JABATAN KEJURUTERAN MEKANIKAL</em> vs <em>JKM</em>). Pilih Kod Jabatan Rasmi di bawah untuk memastikan integriti matriks pemeriksaan.
        </span>
      </div>

      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex h-full flex-col">
          <label className="mb-1 flex min-h-[2.25rem] items-end text-[11px] font-semibold leading-snug text-slate-700">
            Jabatan Carta Organisasi *
          </label>
          <select
            value={selectedDeptCode}
            onChange={(e) => onDeptChange(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 focus:border-amber-500 focus:outline-none font-bold text-slate-900"
          >
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.id} - {dept.name}
              </option>
            ))}
            {!departments.length && <option value="">Memuatkan…</option>}
          </select>
        </div>

        <div className="flex h-full flex-col">
          <label className="mb-1 flex min-h-[2.25rem] items-end text-[11px] font-semibold leading-snug text-slate-700">
            Bahagian (Jabatan / Unit) KEW.PA-7
          </label>
          <input
            type="text"
            value={bahagian}
            onChange={(e) => onFieldChange('bahagian', e.target.value)}
            placeholder="cth: JABATAN KEJURUTERAAN MEKANIKAL"
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 focus:border-amber-500 focus:outline-none font-medium"
          />
        </div>

        <div className="flex h-full flex-col">
          <label className="mb-1 flex min-h-[2.25rem] items-end text-[11px] font-semibold leading-snug text-slate-700">
            Lokasi *
          </label>
          <input
            type="text"
            value={lokasi}
            onChange={(e) => onFieldChange('lokasi', e.target.value)}
            placeholder="cth: BENGKEL AUTOMOTIF"
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 focus:border-amber-500 focus:outline-none font-bold text-slate-900"
          />
        </div>

        <div className="flex h-full flex-col">
          <label className="mb-1 flex min-h-[2.25rem] items-end text-[11px] font-semibold leading-snug text-slate-700">
            Kod Lokasi KEW.PA-7 *
          </label>
          <input
            type="text"
            value={kodLokasi}
            onChange={(e) => onFieldChange('kodLokasi', e.target.value)}
            placeholder="130101 / BGN / JKM1 / 01 / B09"
            className="h-9 w-full rounded-lg border border-slate-300 bg-amber-50/50 px-3 focus:border-amber-500 focus:outline-none font-mono font-bold text-amber-900"
          />
        </div>
      </div>

      {children}
    </div>
  );
}

import type { Dispatch, FormEvent, SetStateAction } from 'react';
import type { CycleMode, DepartmentInfo } from '@/lib/types';

export interface KitaranFormState {
  kod: string;
  mode: CycleMode;
  tarikhMula: string;
  tarikhTamat: string;
  departmentId: string;
}

interface KitaranCreateFormProps {
  form: KitaranFormState;
  setForm: Dispatch<SetStateAction<KitaranFormState>>;
  departments: DepartmentInfo[];
  isWorking: boolean;
  onSubmit: (event: FormEvent) => void;
}

/** Borang penciptaan kitaran pemeriksaan baharu. */
export default function KitaranCreateForm({
  form,
  setForm,
  departments,
  isWorking,
  onSubmit,
}: KitaranCreateFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5"
    >
      <div className="lg:col-span-2">
        <label className="mb-1 block text-[11px] font-semibold text-slate-700">Kod Kitaran</label>
        <input
          value={form.kod}
          onChange={(event) => setForm({ ...form, kod: event.target.value })}
          placeholder="cth. KIT/2026/01 (auto jika kosong)"
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
        />
      </div>
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-slate-700">Mod</label>
        <select
          value={form.mode}
          onChange={(event) => setForm({ ...form, mode: event.target.value as CycleMode })}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
        >
          <option value="TIMBAL_BALIK">Timbal Balik</option>
          <option value="SEHALA">Sehala</option>
        </select>
      </div>
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-slate-700">Tarikh Mula</label>
        <input
          type="date"
          value={form.tarikhMula}
          onChange={(event) => setForm({ ...form, tarikhMula: event.target.value })}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
        />
      </div>
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-slate-700">Tarikh Tamat</label>
        <input
          type="date"
          value={form.tarikhTamat}
          onChange={(event) => setForm({ ...form, tarikhTamat: event.target.value })}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
        />
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
          Tapisan Jabatan semasa jana (pilihan)
        </label>
        <select
          value={form.departmentId}
          onChange={(event) => setForm({ ...form, departmentId: event.target.value })}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
        >
          <option value="">Semua jabatan</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.id} — {department.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-end">
        <button
          type="submit"
          disabled={isWorking}
          className="w-full rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
        >
          {isWorking ? 'Mencipta…' : 'Cipta Kitaran'}
        </button>
      </div>
    </form>
  );
}

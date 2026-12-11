import type { FormEvent } from 'react';
import { Loader2, Users, X } from 'lucide-react';
import type { CycleAssignment, EligibleInspector } from '@/lib/types';

interface KitaranReassignDialogProps {
  assignment: CycleAssignment;
  candidates: EligibleInspector[];
  reassignOfficer: string;
  reassignReason: string;
  onOfficerChange: (officerId: string) => void;
  onReasonChange: (reason: string) => void;
  isWorking: boolean;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
}

/** Dialog penugasan semula slot pemeriksa. */
export default function KitaranReassignDialog({
  assignment,
  candidates,
  reassignOfficer,
  reassignReason,
  onOfficerChange,
  onReasonChange,
  isWorking,
  onSubmit,
  onClose,
}: KitaranReassignDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Tugas Semula Slot</h3>
            <p className="text-[11px] text-slate-500">
              {assignment.kodRuang} • Slot P{assignment.slot}
              {assignment.inspectorName && ` • kini ${assignment.inspectorName}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Pegawai Layak ({candidates.length})
            </label>
            <select
              value={reassignOfficer}
              onChange={(event) => onOfficerChange(event.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="">— Pilih Pegawai —</option>
              {candidates.map((candidate) => (
                <option key={candidate.officerId} value={candidate.officerId}>
                  {candidate.nama} ({candidate.dept})
                </option>
              ))}
            </select>
            {candidates.length === 0 && (
              <p className="mt-1 text-[11px] font-medium text-rose-600">
                Tiada pegawai layak bagi jadual ini (semak lantikan pemeriksa &amp; konflik).
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Sebab Penugasan Semula</label>
            <input
              value={reassignReason}
              onChange={(event) => onReasonChange(event.target.value)}
              placeholder="cth. lantikan pemeriksa tamat pada 2026-10-01"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <p className="flex items-start gap-1.5 rounded-xl bg-slate-50 px-2.5 py-2 text-[10px] leading-relaxed text-slate-500">
            <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Penugasan semula direkod dalam jejak audit PBAC (`cycle:reassign`) bersama sebabnya.
          </p>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isWorking || candidates.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isWorking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan Penugasan
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

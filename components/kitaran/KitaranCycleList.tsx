import type { InspectionCycle } from '@/lib/types';

const statusStyles: Record<string, string> = {
  DRAF: 'bg-slate-100 text-slate-700 border-slate-200',
  AKTIF: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  SELESAI: 'bg-rose-50 text-rose-700 border-rose-200',
};

interface KitaranCycleListProps {
  cycles: InspectionCycle[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** Senarai kitaran pemeriksaan di lajur kiri. */
export default function KitaranCycleList({
  cycles,
  selectedId,
  onSelect,
}: KitaranCycleListProps) {
  return (
    <div className="space-y-2 lg:col-span-4">
      {cycles.map((cycle) => (
        <button
          key={cycle.id}
          type="button"
          onClick={() => onSelect(cycle.id)}
          className={`w-full rounded-2xl border px-4 py-3 text-left transition ${
            selectedId === cycle.id
              ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
              : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold">{cycle.kod}</span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                selectedId === cycle.id ? 'border-white/30 bg-white/10 text-white' : statusStyles[cycle.status]
              }`}
            >
              {cycle.status}
            </span>
          </div>
          <p className={`mt-1 text-[11px] ${selectedId === cycle.id ? 'text-slate-300' : 'text-slate-500'}`}>
            {cycle.tarikhMula} → {cycle.tarikhTamat}
          </p>
          <div className={`mt-2 flex items-center gap-3 text-[10px] font-semibold ${
            selectedId === cycle.id ? 'text-slate-300' : 'text-slate-500'
          }`}>
            <span>{cycle.mode === 'TIMBAL_BALIK' ? 'Timbal Balik' : 'Sehala'}</span>
            <span>•</span>
            <span>{cycle.claimedSlots ?? 0}/{cycle.totalLocations ?? 0} slot</span>
            {(cycle.flaggedCount ?? 0) > 0 && (
              <>
                <span>•</span>
                <span className="text-amber-500">{cycle.flaggedCount} flag</span>
              </>
            )}
          </div>
        </button>
      ))}
    </div>
  );
}

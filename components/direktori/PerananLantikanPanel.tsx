import type { LocationInfo, RoleAssignment } from '@/lib/types';
import { PERANAN_BOLEH_DITANDA, tamatLalaiPemeriksa } from '@/lib/perananTanda';
import PemilihLokasiBerbilang from './PemilihLokasiBerbilang';

interface PerananLantikanPanelProps {
  perananTanda: Record<string, boolean>;
  lantikanSedia: RoleAssignment[];
  ppMula: string;
  ppTamat: string;
  onPpMulaChange: (tarikh: string) => void;
  onPpTamatChange: (tarikh: string) => void;
  lokasiUntukPeranan: LocationInfo[];
  lokasiPeranan: Record<string, string[]>;
  onTukarLokasi: (roleId: string, senarai: string[]) => void;
  ralatPeranan: string;
  onToggle: (roleId: string) => void;
}

/**
 * Panel penandaan peranan (checkbox) — dikongsi oleh dialog daftar & kemaskini.
 * Skop ditetapkan automatik mengikut polisi; Pemeriksa perlu tarikh, PL perlu lokasi.
 */
export default function PerananLantikanPanel({
  perananTanda,
  lantikanSedia,
  ppMula,
  ppTamat,
  onPpMulaChange,
  onPpTamatChange,
  lokasiUntukPeranan,
  lokasiPeranan,
  onTukarLokasi,
  ralatPeranan,
  onToggle,
}: PerananLantikanPanelProps) {
  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-relaxed text-slate-500">
        Tanda peranan yang dipegang pegawai ini. Skop ditetapkan automatik:{' '}
        <strong>KJ/KU, KP, PA, PPAJ/PPAU</strong> → jabatan pegawai; <strong>PL</strong> → lokasi yang
        dipilih; <strong>PP</strong> → global (rakan silang), dengan tarikh lantikan.
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {PERANAN_BOLEH_DITANDA.map((opsi) => {
          const ditanda = Boolean(perananTanda[opsi.id]);
          const sedia = lantikanSedia.find((item) => item.roleId === opsi.id);
          return (
            <label
              key={opsi.id}
              className={`flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 transition ${
                ditanda ? 'border-slate-900 bg-slate-50' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={ditanda}
                onChange={() => onToggle(opsi.id)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <span className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-900">
                  {opsi.ringkas} · {opsi.label}
                </span>
                <span className="block text-[10px] text-slate-500">{opsi.nota}</span>
                {ditanda && sedia && (
                  <span className="mt-0.5 block font-mono text-[9px] text-slate-500">
                    {sedia.scopeType}
                    {sedia.scopeId ? ` ${sedia.scopeId}` : ' (global)'} ·{' '}
                    {sedia.validTo ? `tamat ${sedia.validTo}` : 'kekal'}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>

      {perananTanda.PEMERIKSA && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[10px] font-bold text-emerald-900">
              Tarikh Lantikan Pemeriksa *
            </label>
            <input
              type="date"
              value={ppMula}
              onChange={(e) => {
                onPpMulaChange(e.target.value);
                if (!ppTamat) onPpTamatChange(tamatLalaiPemeriksa(e.target.value));
              }}
              className="w-full rounded-lg border border-emerald-200 px-2 py-1.5 font-mono text-[11px] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold text-emerald-900">
              Tarikh Tamat (lalai 24 bulan)
            </label>
            <input
              type="date"
              value={ppTamat}
              onChange={(e) => onPpTamatChange(e.target.value)}
              className="w-full rounded-lg border border-emerald-200 px-2 py-1.5 font-mono text-[11px] focus:outline-none"
            />
          </div>
        </div>
      )}

      {PERANAN_BOLEH_DITANDA.filter(
        (opsi) => opsi.scope === 'LOCATION' && perananTanda[opsi.id]
      ).map((opsi) => (
        <PemilihLokasiBerbilang
          key={opsi.id}
          label={`${opsi.ringkas} · Lokasi Dipertanggungjawabkan *`}
          keterangan={
            opsi.id === 'PEMANTAU'
              ? 'Nama dicetak sebagai PIC pada KEW.PA-7; akses baca-sahaja (tiada kemaskini aset).'
              : 'Pegawai ini boleh mengurus lokasi yang dipilih. Boleh pilih berbilang lokasi.'
          }
          lokasi={lokasiUntukPeranan}
          dipilih={lokasiPeranan[opsi.id] ?? []}
          onTukar={(senarai) => onTukarLokasi(opsi.id, senarai)}
        />
      ))}

      {ralatPeranan && <p className="text-[11px] font-semibold text-rose-600">{ralatPeranan}</p>}
    </div>
  );
}

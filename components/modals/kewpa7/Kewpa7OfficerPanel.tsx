import { AlertTriangle, Plus, Trash2, UserCheck, Users } from 'lucide-react';
import type { PegawaiBertanggungjawab, UserSession } from '@/lib/types';
import { perananPenjagaRuang } from '@/lib/systemRoles';
import type { Kewpa7OfficerGroup } from './types';

interface Kewpa7OfficerPanelProps {
  officers: PegawaiBertanggungjawab[];
  groups: Kewpa7OfficerGroup[];
  penyedia: PegawaiBertanggungjawab[];
  pendingNewCount: number;
  canIssueAccounts: boolean;
  semuaPegawai: UserSession[];
  pegawaiBaharu: UserSession[];
  adaLantikanPLatauPMT: (pegawai: UserSession) => boolean;
  onAdd: () => void;
  onUpdate: (index: number, field: keyof PegawaiBertanggungjawab, value: string) => void;
  onSelect: (index: number, officerId: string) => void;
  onDelete: (index: number) => void;
}

/** Senarai Pegawai Bertanggungjawab (pengesah) yang boleh disunting. */
export default function Kewpa7OfficerPanel({
  officers,
  groups,
  penyedia,
  pendingNewCount,
  canIssueAccounts,
  semuaPegawai,
  pegawaiBaharu,
  adaLantikanPLatauPMT,
  onAdd,
  onUpdate,
  onSelect,
  onDelete,
}: Kewpa7OfficerPanelProps) {
  return (
    <div className="pt-3 border-t border-slate-200 space-y-2">
      <div className="flex items-center justify-between">
        <label className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
          <Users className="w-4 h-4 text-amber-600" />
          <span>Senarai Pegawai Bertanggungjawab (Pengesah KEW.PA-7)</span>
        </label>

        <button
          type="button"
          onClick={onAdd}
          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-[11px] transition flex items-center gap-1"
        >
          <Plus className="w-3 h-3 text-amber-400" />
          <span>Tambah Pegawai Bertanggungjawab</span>
        </button>
      </div>

      <p className="text-[11px] text-slate-500">
        Mengikut standard borang: <strong>(a) Disediakan oleh</strong> ialah{' '}
        <strong>KJ/KU</strong> (penyedia) dan <strong>(b) Disahkan oleh</strong> ialah{' '}
        <strong>Penyelia Lokasi</strong> (penjaga lokasi). Sistem hanya menyimpan blok{' '}
        <strong>(b)</strong> sebagai Pegawai Bertanggungjawab — penyedia dipaparkan sebagai
        rujukan, jadi tiada nama perlu dipadam. Nama yang tiada dalam{' '}
        <strong>Direktori Pegawai</strong> akan didaftarkan automatik.
      </p>

      {penyedia.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
          <span className="font-bold">(a) Disediakan oleh (KJ/KU):</span>{' '}
          {penyedia
            .map((officer) => `${officer.nama}${officer.jawatan ? ` — ${officer.jawatan}` : ''}`)
            .join('; ')}
          <span className="mt-0.5 block text-[10px] text-slate-500">
            Tidak disimpan sebagai penjaga lokasi dan tidak memerlukan tindakan.
          </span>
        </div>
      )}

      <div className="space-y-2 pt-1">
        {officers.map((officer, idx) => {
          const matched = semuaPegawai.find((item) => item.name === officer.nama);
          const isNew = Boolean(officer.id?.startsWith('NEW:'));
          const baruDalamSesi = pegawaiBaharu.some((item) => item.name === officer.nama);
          const akanDilantikPmt = Boolean(
            matched && !baruDalamSesi && !adaLantikanPLatauPMT(matched)
          );
          const selectValue = matched
            ? matched.id || matched.email
            : isNew
              ? officer.id!
              : officer.nama
                ? '__MANUAL__'
                : '';

          return (
            <div key={officer.id || idx} className="space-y-1">
              <div className="flex items-center gap-2 p-2 rounded-lg border bg-white border-slate-200">
                <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>

                <select
                  value={selectValue}
                  onChange={(e) => onSelect(idx, e.target.value)}
                  className="flex-1 px-2.5 py-1 text-xs border border-slate-200 rounded focus:border-amber-500 focus:outline-none font-semibold text-slate-800 bg-white"
                >
                  <option value="">— Pilih Pegawai (boleh kosong) —</option>
                  {groups.map((group) => (
                    <optgroup key={group.id} label={group.label}>
                      {group.people.map((person) => {
                        const alreadyUsed = officers.some(
                          (item, itemIdx) => itemIdx !== idx && item.nama === person.name
                        );
                        const peranan = perananPenjagaRuang(person);
                        const baharu = pegawaiBaharu.some(
                          (item) =>
                            item.name.trim().toLowerCase() === person.name.trim().toLowerCase()
                        );
                        const labelPeranan = adaLantikanPLatauPMT(person)
                          ? peranan ?? person.role
                          : baharu
                            ? 'akan dilantik PL'
                            : 'akan dilantik PMT';
                        return (
                          <option
                            key={person.id || person.email}
                            value={person.id || person.email}
                            disabled={alreadyUsed}
                          >
                            {person.name}
                            {labelPeranan ? ` — ${labelPeranan}` : ''}
                            {alreadyUsed ? ' (sudah dipilih)' : ''}
                          </option>
                        );
                      })}
                    </optgroup>
                  ))}
                  {isNew && (
                    <optgroup label="Baharu daripada KEW.PA-7">
                      <option value={officer.id}>
                        {officer.nama} — akan didaftarkan &amp; dilantik PL
                      </option>
                    </optgroup>
                  )}
                  {officer.nama && !matched && !isNew && (
                    <option value="__MANUAL__">{officer.nama} (luar direktori)</option>
                  )}
                </select>

                <input
                  type="text"
                  value={officer.jawatan || ''}
                  onChange={(e) => onUpdate(idx, 'jawatan', e.target.value)}
                  placeholder="Jawatan (cth: PPPT / Pegawai Bengkel)"
                  className="w-48 px-2.5 py-1 text-xs border border-slate-200 rounded focus:border-amber-500 focus:outline-none font-mono text-slate-600"
                />

                <button
                  type="button"
                  onClick={() => onDelete(idx)}
                  className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                  title="Padam pegawai ini"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {akanDilantikPmt && matched && (
                <p className="flex items-start gap-1.5 pl-1 text-[10px] font-semibold text-amber-700">
                  <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                  <span>
                    {matched.name} memegang {matched.role || 'jawatan'} — akan dilantik sebagai{' '}
                    <strong>Pemantau (PMT)</strong> bagi lokasi ini apabila disimpan
                    (baca-sahaja, tiada kemaskini aset).
                  </span>
                </p>
              )}
            </div>
          );
        })}

        {pendingNewCount > 0 && (
          <div className="flex items-start gap-2 p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
            <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <strong>{pendingNewCount} pegawai baharu</strong> dikesan dalam KEW.PA-7 tetapi
              tiada dalam Direktori Pegawai. Mereka akan <strong>didaftarkan automatik</strong> ke
              direktori dan dilantik sebagai <strong>Penyelia Lokasi (PL)</strong> bagi lokasi ini
              apabila anda menyimpan
              {canIssueAccounts
                ? ' (nama pengguna & kata laluan sementara dijana).'
                : '. Akaun log masuk akan dijana oleh Pentadbir Sistem.'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

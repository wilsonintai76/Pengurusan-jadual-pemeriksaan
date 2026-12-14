import { useMemo, useState } from 'react';
import type { LocationInfo } from '@/lib/types';

interface PemilihLokasiBerbilangProps {
  label: string;
  keterangan: string;
  lokasi: LocationInfo[];
  dipilih: string[];
  onTukar: (senarai: string[]) => void;
}

/**
 * Pemilih lokasi berbilang bagi peranan ber-skop LOCATION.
 *
 * Penyelia Lokasi boleh menyelia beratus lokasi (cth. kolej kediaman), jadi satu
 * dropdown tidak memadai: senarai ini menyimpan semua pilihan sedia ada dan hanya
 * menukar lokasi yang ditanda pengguna.
 */
export default function PemilihLokasiBerbilang({
  label,
  keterangan,
  lokasi,
  dipilih,
  onTukar,
}: PemilihLokasiBerbilangProps) {
  const [carian, setCarian] = useState('');
  const dipapar = useMemo(() => {
    const terpilih = new Set(dipilih);
    const q = carian.trim().toLowerCase();
    const asas = q
      ? lokasi.filter((l) => `${l.kodRuang} ${l.nama} ${l.jabatan}`.toLowerCase().includes(q))
      : lokasi;
    const diutamakan = [...asas].sort(
      (a, b) => Number(terpilih.has(b.id)) - Number(terpilih.has(a.id))
    );
    return diutamakan.slice(0, 40);
  }, [carian, lokasi, dipilih]);
  const terpilih = new Set(dipilih);

  return (
    <div className="rounded-xl border border-cyan-200 bg-cyan-50/60 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-[10px] font-bold text-cyan-900">{label}</label>
        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-cyan-800 border border-cyan-200">
          {dipilih.length} lokasi
        </span>
      </div>
      <p className="text-[10px] text-cyan-800">{keterangan}</p>
      <input
        type="text"
        value={carian}
        onChange={(e) => setCarian(e.target.value)}
        placeholder="Cari kod lokasi / nama / jabatan…"
        className="w-full rounded-lg border border-cyan-200 px-2 py-1.5 text-[11px] focus:outline-none"
      />
      <div className="max-h-40 overflow-y-auto rounded-lg border border-cyan-200 bg-white divide-y divide-slate-100">
        {dipapar.length === 0 && (
          <p className="px-2 py-2 text-[10px] font-semibold text-rose-600">
            Tiada lokasi sepadan — daftar lokasi di Direktori Lokasi dahulu.
          </p>
        )}
        {dipapar.map((l) => (
          <label
            key={l.id}
            className="flex cursor-pointer items-start gap-2 px-2 py-1.5 text-[11px] hover:bg-cyan-50"
          >
            <input
              type="checkbox"
              checked={terpilih.has(l.id)}
              onChange={() =>
                onTukar(
                  terpilih.has(l.id) ? dipilih.filter((id) => id !== l.id) : [...dipilih, l.id]
                )
              }
              className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <span className="min-w-0">
              <span className="block font-mono text-[10px] text-slate-500">{l.kodRuang}</span>
              <span className="block truncate text-slate-800">{l.nama}</span>
            </span>
          </label>
        ))}
      </div>
      {carian.trim() === '' && lokasi.length > dipapar.length && (
        <p className="text-[10px] text-slate-500">
          Memaparkan {dipapar.length} daripada {lokasi.length} lokasi — taip untuk mencari.
        </p>
      )}
    </div>
  );
}

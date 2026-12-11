import { AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import type { RingkasanPerubahanKewpa7 } from '@/lib/types';
import type { StatusGiliran } from '@/lib/giliranKewpa7';
import type { Kewpa7QueueItem } from './types';

interface Kewpa7QueuePanelProps {
  queue: Kewpa7QueueItem[];
  queueIndex: number;
  statusSemasa: (index: number) => StatusGiliran;
  ralatGiliran: Record<number, string>;
  ringkasanGiliran: Record<number, RingkasanPerubahanKewpa7>;
  kiraanGiliran: { berjaya: number; gagal: number; dilangkau: number; menunggu: number };
  onOpen: (index: number) => void;
  onDownloadFailures: () => void;
}

/** Status setiap lokasi dalam PDF berbilang lokasi. */
export default function Kewpa7QueuePanel({
  queue,
  queueIndex,
  statusSemasa,
  ralatGiliran,
  ringkasanGiliran,
  kiraanGiliran,
  onOpen,
  onDownloadFailures,
}: Kewpa7QueuePanelProps) {
  if (queue.length <= 1) return null;

  return (
    <>
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 border-b border-slate-200">
          <span className="font-bold text-slate-800">
            Status pendaftaran lokasi ({kiraanGiliran.berjaya}/{queue.length} tersimpan)
          </span>
          {kiraanGiliran.gagal > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
              <AlertTriangle className="w-3 h-3" />
              {kiraanGiliran.gagal} lokasi gagal di daftar
            </span>
          )}
          {kiraanGiliran.berjaya < queue.length && (
            <button
              type="button"
              onClick={onDownloadFailures}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100"
              title="Senarai lokasi yang belum didaftar — untuk semakan KEW.PA-7 & muat naik berasingan"
            >
              <Download className="w-3 h-3" />
              Senarai belum selesai (CSV)
            </button>
          )}
        </div>
        <ul className="divide-y divide-slate-100 max-h-40 overflow-y-auto">
          {queue.map((item, index) => {
            const status = statusSemasa(index);
            const kod = item.data?.kodLokasi || '(kod tidak dikesan)';
            const nama = item.data?.lokasi || '';
            const ralat = ralatGiliran[index];
            const bolehKembali = index !== queueIndex && status !== 'menunggu';
            return (
              <li key={`giliran-${index}`}>
                <div
                  className={`flex items-start gap-2 px-3 py-1.5 ${
                    index === queueIndex ? 'bg-amber-50/70 font-semibold' : ''
                  } ${bolehKembali ? 'hover:bg-slate-50' : ''}`}
                >
                  <span className="font-mono text-[10px] text-slate-400 w-4 shrink-0 pt-0.5">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-[11px] text-slate-800">{kod}</span>
                    {nama && <span className="block truncate text-[10px] text-slate-500">{nama}</span>}
                    {(status === 'gagal' || status === 'dilangkau') && (
                      <span className="block text-[10px] text-slate-500">
                        {item.data?.bahagian ? `${item.data.bahagian} • ` : ''}
                        {(item.data?.senaraiAset ?? []).length} aset
                      </span>
                    )}
                    {ralat && (
                      <span className="mt-0.5 block text-[10px] text-rose-700">Sebab: {ralat}</span>
                    )}
                    {status === 'berjaya' && ringkasanGiliran[index] && (
                      <span className="mt-0.5 block text-[10px] text-slate-500">
                        {ringkasanGiliran[index].mesej}
                      </span>
                    )}
                  </span>
                  {status === 'berjaya' ? (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" /> Tersimpan
                    </span>
                  ) : status === 'gagal' ? (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800 border border-rose-300">
                      <AlertTriangle className="w-3 h-3" /> Gagal
                    </span>
                  ) : status === 'dilangkau' ? (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 border border-amber-300">
                      Dilangkau
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {index === queueIndex ? 'Sedang diproses' : 'Menunggu'}
                    </span>
                  )}
                  {bolehKembali && (
                    <button
                      type="button"
                      onClick={() => onOpen(index)}
                      className="shrink-0 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                      title="Kembali ke lokasi ini untuk dicuba semula"
                    >
                      Buka
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {kiraanGiliran.menunggu === 0 && kiraanGiliran.gagal + kiraanGiliran.dilangkau > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 space-y-1">
          <p className="font-bold">
            Semua lokasi telah diproses — {kiraanGiliran.berjaya}/{queue.length} tersimpan.
          </p>
          <p className="text-[11px]">
            {kiraanGiliran.gagal + kiraanGiliran.dilangkau} lokasi masih gagal atau dilangkau. Tekan{' '}
            <strong>Buka</strong> pada senarai di atas untuk kembali dan cuba semula, atau tutup untuk
            memuat naik semula KEW.PA-7 bagi lokasi tersebut kemudian.
          </p>
        </div>
      )}
    </>
  );
}

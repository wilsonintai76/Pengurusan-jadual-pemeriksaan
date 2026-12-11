import { AlertTriangle, Edit3, FileText, RefreshCw, Sparkles, Upload, X } from 'lucide-react';

interface Kewpa7UploadStepProps {
  dragActive: boolean;
  onDragActive: (aktif: boolean) => void;
  onProcessFile: (fail: File) => void;
  failGagal: string;
  failNama: string | null;
  onRetryFail: () => void;
  onDiscardFail: () => void;
  onManualMode: () => void;
}

/** Langkah 1: pilih kaedah pendaftaran (muat naik KEW.PA-7 atau manual). */
export default function Kewpa7UploadStep({
  dragActive,
  onDragActive,
  onProcessFile,
  failGagal,
  failNama,
  onRetryFail,
  onDiscardFail,
  onManualMode,
}: Kewpa7UploadStepProps) {
  return (
    <div className="space-y-5">
      <div className="bg-slate-900 text-white p-4 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h4 className="font-bold text-sm text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Pilih Kaedah Pendaftaran Lokasi Baru</span>
          </h4>
          <p className="text-xs text-slate-300 mt-0.5">
            Gunakan Auto-Ekstrak AI dari Borang KEW.PA-7 (pdf/imej) atau masukkan butiran lokasi secara manual.
          </p>
        </div>

        <button
          type="button"
          onClick={onManualMode}
          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-semibold text-xs transition shrink-0 flex items-center gap-1.5"
        >
          <Edit3 className="w-3.5 h-3.5 text-amber-400" />
          <span>Pendaftaran Manual (Tanpa PDF)</span>
        </button>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          onDragActive(true);
        }}
        onDragLeave={() => onDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          onDragActive(false);
          if (e.dataTransfer.files?.[0]) onProcessFile(e.dataTransfer.files[0]);
        }}
        className={`border-2 border-dashed rounded-2xl p-8 sm:p-10 text-center transition flex flex-col items-center justify-center gap-3 ${
          dragActive
            ? 'border-amber-400 bg-amber-50/50'
            : 'border-slate-300 bg-slate-50 hover:bg-slate-100/80'
        }`}
      >
        <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center shadow-xs">
          <Upload className="w-8 h-8 text-amber-700" />
        </div>

        <div className="space-y-1">
          <h4 className="font-bold text-slate-900 text-sm sm:text-base">
            Pilih atau Hentakkan Fail Borang KEW.PA-7 (PDF / Gambar)
          </h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Sistem akan mengekstrak Bahagian, Lokasi, Kod Lokasi, Senarai Pegawai Bertanggungjawab, dan Senarai Aset secara automatik.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 mt-2">
          <label className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer shadow-xs transition flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-400" />
            <span>Muat Naik Fail KEW.PA-7 PDF</span>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) onProcessFile(e.target.files[0]);
              }}
            />
          </label>

          <button
            type="button"
            onClick={onManualMode}
            className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs border border-slate-300 transition flex items-center gap-2"
          >
            <Edit3 className="w-4 h-4 text-slate-600" />
            <span>Daftar Manual Sahaja</span>
          </button>
        </div>
      </div>

      {failGagal && failNama && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2">
          <div className="flex items-start gap-2 text-[11px] font-semibold text-rose-800">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <div>
              <p>Muat naik terakhir gagal: {failGagal}</p>
              <p className="mt-1 font-normal text-rose-700">
                Fail <span className="font-mono">{failNama}</span> masih disimpan dalam borang ini —
                anda boleh cuba hantar semula tanpa memilih fail lagi.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRetryFail}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Cuba Lagi</span>
            </button>
            <button
              type="button"
              onClick={onDiscardFail}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
            >
              <X className="w-3.5 h-3.5" />
              <span>Buang fail</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

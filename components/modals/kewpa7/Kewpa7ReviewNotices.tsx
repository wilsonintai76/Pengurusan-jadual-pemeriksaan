import { AlertCircle, AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import type { Kewpa7Isu, Kewpa7StatusSemakan } from '@/lib/types';

interface Kewpa7ReviewNoticesProps {
  semakan: { status: Kewpa7StatusSemakan; isu: Kewpa7Isu[] } | null;
  semakanDisahkan: boolean;
  onSemakanDisahkan: (disahkan: boolean) => void;
  matchedLocation: { id: string; kodRuang: string; nama: string; jabatan?: string } | null;
  extractDiagnostic: { missing: string[]; preview: string } | null;
  asetDiabaikan?: { jumlah: number; contoh: string[] } | null;
}

/** Makluman semakan kualiti, lokasi sedia ada dan diagnostik pengekstrakan. */
export default function Kewpa7ReviewNotices({
  semakan,
  semakanDisahkan,
  onSemakanDisahkan,
  matchedLocation,
  extractDiagnostic,
  asetDiabaikan,
}: Kewpa7ReviewNoticesProps) {
  return (
    <>
      {asetDiabaikan && asetDiabaikan.jumlah > 0 && (
        <div className="bg-slate-100 border border-slate-300 p-3 rounded-xl text-[11px] text-slate-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <span>
            <strong>{asetDiabaikan.jumlah} baris aset diabaikan</strong> kerana No. Siri Pendaftaran
            bukan format POLIKU <code>KPT/PKS/H|I|R</code> (mungkin label model/jenama)
            {asetDiabaikan.contoh.length > 0 ? (
              <>
                : <span className="font-mono">{asetDiabaikan.contoh.join(', ')}</span>
              </>
            ) : null}
            . Hanya aset berdaftar <code>KPT/PKS/H|I|R</code> disimpan.
          </span>
        </div>
      )}

      {semakan && semakan.status !== 'yakin' && (
        <div
          className={`p-3.5 rounded-xl text-xs space-y-2 border ${
            semakan.status === 'kuarantin'
              ? 'bg-rose-50 border-rose-300 text-rose-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2">
            {semakan.status === 'kuarantin' ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-bold">
                {semakan.status === 'kuarantin'
                  ? 'Pengekstrakan tidak boleh dipercayai — semak sebelum simpan'
                  : `Semakan automatik: ${semakan.isu.length} perkara perlu disemak`}
              </div>
              <div className="text-[11px]">
                {semakan.status === 'kuarantin'
                  ? 'Kod lokasi atau senarai aset tidak lengkap. Betulkan medan di bawah; data tidak akan disimpan sehingga anda mengesahkannya.'
                  : 'Data boleh disimpan, tetapi semak medan berikut supaya maklumat KEW.PA-7 tepat.'}
              </div>
            </div>
          </div>

          <ul className="space-y-1 pl-6 list-disc text-[11px]">
            {semakan.isu.slice(0, 8).map((isu, indeks) => (
              <li key={`${isu.kod}-${indeks}`}>
                <span className="font-mono text-[10px] opacity-70">{isu.medan}</span> — {isu.mesej}
              </li>
            ))}
            {semakan.isu.length > 8 && (
              <li className="list-none font-semibold">
                …dan {semakan.isu.length - 8} perkara lagi (lihat laporan pengekstrakan).
              </li>
            )}
          </ul>

          {semakan.status === 'kuarantin' && (
            <label className="flex items-start gap-2 bg-white/70 border border-rose-200 rounded-lg p-2 cursor-pointer">
              <input
                type="checkbox"
                checked={semakanDisahkan}
                onChange={(event) => onSemakanDisahkan(event.target.checked)}
                className="mt-0.5 accent-rose-600"
              />
              <span className="text-[11px]">
                Saya telah menyemak medan di atas dan mahu simpan data ini juga.
              </span>
            </label>
          )}
        </div>
      )}

      {matchedLocation && (
        <div className="bg-sky-50 border border-sky-300 p-3.5 rounded-xl text-sky-950 text-xs space-y-1">
          <div className="flex items-start gap-2">
            <RefreshCw className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            <span>
              <strong>Lokasi ini sudah wujud:</strong> {matchedLocation.nama} ({matchedLocation.kodRuang}).
              Menyimpan akan <strong>menyelaraskan</strong> data lokasi ini dengan KEW.PA-7 baharu:
              aset yang sama dikekalkan, aset baharu ditambah, aset yang berubah dikemas kini dan
              aset yang tiada dalam borang dipadam — ringkasan perubahan dipaparkan selepas simpan.
              Penyelia lokasi turut diselaraskan (nama yang sama tidak didaftar semula).
            </span>
          </div>
        </div>
      )}

      {extractDiagnostic && (
        <div className="bg-rose-50 border border-rose-200 p-3 rounded-xl text-[11px] text-rose-900 space-y-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>
              Medan tidak dapat dihurai: <strong>{extractDiagnostic.missing.join(', ')}</strong>.
              Sila isi secara manual. Jika berulang, hantar teks di bawah kepada pentadbir sistem
              untuk penambahbaikan pengekstrak.
            </span>
          </div>
          <details className="bg-white rounded-lg border border-rose-200">
            <summary className="px-2 py-1 cursor-pointer font-semibold text-rose-800">
              Teks PDF dikesan ({extractDiagnostic.preview.length} aksara)
            </summary>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words px-2 py-1 font-mono text-[10px] text-slate-700">
              {extractDiagnostic.preview}
            </pre>
          </details>
        </div>
      )}
    </>
  );
}

import { AlertCircle, Building, Check, CheckCircle2, Clock, Copy, Edit3, ExternalLink, FileSpreadsheet, MapPin, Trash2, UserCheck } from 'lucide-react';
import type { LocationInfo } from '@/lib/types';
import { adaPenyeliaLokasi } from '@/lib/penjagaLokasi';
import { statusLokasi } from '@/lib/statusLokasi';
import { formatTarikhMY } from '@/lib/tarikh';

interface DirektoriLokasiTableProps {
  locations: LocationInfo[];
  totalAset: number;
  copiedCode: string | null;
  downloadingCsvId: string | null;
  isAdmin: boolean;
  onCopyCode: (kod: string) => void;
  onViewOnMap: (loc: LocationInfo) => void;
  onDownloadCsv: (loc: LocationInfo) => void;
  onNavigateToSchedule?: (jadualId?: string) => void;
  onEditLocation: (loc: LocationInfo) => void;
  canEditLocation: (loc: LocationInfo) => boolean;
  onDeleteLocation: (id: string) => void;
}

/** Jadual utama Direktori Lokasi (paparan senarai). */
export default function DirektoriLokasiTable({
  locations,
  totalAset,
  copiedCode,
  downloadingCsvId,
  isAdmin,
  onCopyCode,
  onViewOnMap,
  onDownloadCsv,
  onNavigateToSchedule,
  onEditLocation,
  canEditLocation,
  onDeleteLocation,
}: DirektoriLokasiTableProps) {
  return (
    <div className="w-full bg-white rounded-none border border-slate-200 shadow-2xs overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white font-mono uppercase tracking-wider text-[11px]">
              <th className="py-3 px-3 w-12 text-center border-b border-slate-800">#</th>
              <th className="py-3 px-3 min-w-[130px] border-b border-slate-800">Kod Lokasi</th>
              <th className="py-3 px-4 min-w-[240px] border-b border-slate-800">Nama Lokasi & Bangunan</th>
              <th className="py-3 px-3 min-w-[100px] border-b border-slate-800">Jabatan</th>
              <th className="py-3 px-4 min-w-[220px] border-b border-slate-800">Penyelia Lokasi</th>
              <th className="py-3 px-3 min-w-[100px] text-center border-b border-slate-800">Bil. Aset</th>
              <th className="py-3 px-3 min-w-[150px] border-b border-slate-800">Status Pemeriksaan</th>
              <th className="py-3 px-4 min-w-[150px] text-center border-b border-slate-800">Tindakan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {locations.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400">
                  <MapPin className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                  <p className="font-semibold text-slate-600 text-sm">Tiada lokasi dijumpai.</p>
                  <p className="text-xs text-slate-400 mt-0.5">Sila semak semula kata kunci atau ubah penapis di atas.</p>
                </td>
              </tr>
            ) : (
              locations.map((loc, idx) => {
                return (
                  <tr 
                    key={loc.id} 
                    className={`hover:bg-slate-50/80 transition group ${
                      idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                    }`}
                  >
                    {/* 1. Index */}
                    <td className="py-3.5 px-3 text-center text-slate-400 font-mono text-xs">
                      {idx + 1}
                    </td>

                    {/* 2. Kod Lokasi KEW.PA-7 with quick copy */}
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-900 bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded text-[11px] leading-snug transition">
                          {loc.kodRuang}
                        </span>
                        <button
                          onClick={() => onCopyCode(loc.kodRuang)}
                          title="Salin Kod Lokasi"
                          className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition opacity-0 group-hover:opacity-100"
                        >
                          {copiedCode === loc.kodRuang ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>

                    {/* 3. Name & Building — klik untuk lihat lokasi pada peta */}
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => onViewOnMap(loc)}
                        title="Lihat lokasi pada peta"
                        className="group text-left cursor-pointer"
                      >
                        <div className="font-bold text-slate-900 text-xs sm:text-sm flex items-center gap-1.5 group-hover:text-amber-700 group-hover:underline">
                          <span>{loc.nama}</span>
                          <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                          {loc.bangunan ? (
                            <>
                              <Building className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="group-hover:text-slate-700">{loc.bangunan}</span>
                            </>
                          ) : null}
                          {loc.aras ? (
                            <>
                              <span className="text-slate-300">&bull;</span>
                              <span className="font-medium text-slate-600">{loc.aras}</span>
                            </>
                          ) : null}
                        </div>
                      </button>
                    </td>

                    {/* 4. Department */}
                    <td className="py-3.5 px-3">
                      <span className="font-mono font-bold text-xs bg-slate-900 text-amber-300 px-2 py-0.5 rounded">
                        {loc.jabatan}
                      </span>
                    </td>

                    {/* 5. Pegawai Bertanggungjawab */}
                    <td className="py-3.5 px-4">
                      {loc.pegawaiBertanggungjawabList && loc.pegawaiBertanggungjawabList.length > 0 ? (
                        <div className="space-y-1.5">
                          {loc.pegawaiBertanggungjawabList.map((off, oidx) => (
                            <div key={oidx} className="leading-tight">
                              <div className="flex items-center gap-1.5 text-xs text-slate-900 font-semibold">
                                <UserCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span>{off.nama}</span>
                              </div>
                              {off.tel && (
                                <div className="ml-[18px] text-[10px] text-slate-500 font-mono">
                                  {off.tel}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : !adaPenyeliaLokasi(loc.penjaga) ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-800 bg-rose-50 px-2.5 py-1 rounded-md border border-rose-200">
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>Belum Dilantik</span>
                        </span>
                      ) : (
                        <div>
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5 text-xs">
                            <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{loc.penjaga}</span>
                          </div>
                          {loc.penjagaTel && (
                            <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                              {loc.penjagaTel}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    {/* 7. Assets Count + muat turun KEW.PA-7 (ikon sahaja) */}
                    <td className="py-3.5 px-3 text-center">
                      <span className="font-mono font-extrabold text-sm text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                        {loc.anggaranAset}
                      </span>
                      <span className="flex items-center justify-center gap-1 text-[10px] text-slate-400 mt-0.5">
                        <span>unit aset</span>
                        <button
                          onClick={() => void onDownloadCsv(loc)}
                          disabled={downloadingCsvId === loc.id}
                          title="Muat turun senarai aset & no. siri pendaftaran KEW.PA-7 (CSV) untuk Daftar Pemeriksaan"
                          className="p-1 rounded-md text-teal-700 hover:bg-teal-50 transition border border-transparent hover:border-teal-200 disabled:opacity-50"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600" />
                        </button>
                      </span>
                    </td>

                    {/* 8. Inspection Status — Belum Daftar / Belum Mula / Sedang Dijalankan / Selesai Pemeriksaan */}
                    <td className="py-3.5 px-3">
                      {statusLokasi(loc) === 'Selesai Pemeriksaan' ? (
                        <div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Selesai Pemeriksaan</span>
                          </span>
                          {loc.tarikhTerakhirDiperiksa && (
                            <span className="block text-[10px] text-slate-400 font-mono mt-0.5">
                              {formatTarikhMY(loc.tarikhTerakhirDiperiksa)}
                            </span>
                          )}
                        </div>
                      ) : statusLokasi(loc) === 'Sedang Dijalankan' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200">
                          <Clock className="w-3.5 h-3.5 text-amber-600" />
                          <span>Sedang Dijalankan</span>
                        </span>
                      ) : statusLokasi(loc) === 'Belum Mula' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
                          <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
                          <span>Belum Mula</span>
                        </span>
                      ) : (
                        <span
                          title="Belum didaftarkan dalam mana-mana jadual pemeriksaan"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-md border border-dashed border-rose-300"
                        >
                          <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                          <span>Belum Daftar</span>
                        </span>
                      )}
                    </td>

                    {/* 9. Action Buttons */}
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {loc.jadualId && onNavigateToSchedule && (
                          <button
                            onClick={() => onNavigateToSchedule(loc.jadualId)}
                            title="Buka Rekod Jadual Pemeriksaan"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 transition border border-transparent hover:border-sky-200"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </button>
                        )}

                        {canEditLocation(loc) && (
                          <button
                            onClick={() => onEditLocation(loc)}
                            title="Kemaskini Maklumat Lokasi"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 transition border border-transparent hover:border-amber-200"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}

                        {isAdmin && (
                          <button
                            onClick={() => {
                              if (confirm(`Adakah anda pasti ingin memadam rekod lokasi "${loc.nama}" (${loc.kodRuang})?`)) {
                               onDeleteLocation(loc.id);
                              }
                            }}
                            title="Padam Rekod Lokasi"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition border border-transparent hover:border-rose-200"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Footer info bar */}
      <div className="bg-slate-50 p-3.5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2 font-mono">
        <span>Pematuhan 1PP AM 2.4 Para 24 &bull; Borang KEW.PA-7 Wajib Dipamerkan di Pintu Masuk Setiap Lokasi</span>
        <span>Jumlah Aset Berdaftar: <strong className="text-slate-800">{totalAset} Unit</strong></span>
      </div>
    </div>
  );
}

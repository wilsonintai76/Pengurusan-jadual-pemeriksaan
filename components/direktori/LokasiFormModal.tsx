import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { AlertCircle, Building, CheckCircle2, FileText, Layers, MapPin, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import type { BuildingInfo, DepartmentInfo, LocationInfo, PegawaiBertanggungjawab, UserSession } from '@/lib/types';
import { deriveKategoriRuang, jenisKodLokasi, parseKodLokasi } from '@/lib/kodLokasi';

interface LokasiFormModalProps {
  editingLocation: LocationInfo | null;
  formData: Partial<LocationInfo>;
  setFormData: Dispatch<SetStateAction<Partial<LocationInfo>>>;
  departments: DepartmentInfo[];
  officers: UserSession[];
  registeredBuildings: BuildingInfo[];
  jenisLokasi: 'BGN' | 'KAW';
  setJenisLokasi: (jenis: 'BGN' | 'KAW') => void;
  extractSuccessMsg: string | null;
  extractDiagnostic: { missing: string[]; preview: string } | null;
  isExtractingKewpa7: boolean;
  extractProgress: number;
  onProcessKewpa7File: (file: File) => void;
  onUseSampleKewpa7Pdf: () => void;
  onTambahPenjaga: () => void;
  onBuangPenjaga: (index: number) => void;
  onTetapkanPenjaga: (index: number, officerId: string) => void;
  idPegawaiTerpilih: (pegawai: PegawaiBertanggungjawab) => string;
  onSubmit: (e: FormEvent) => void;
  onClose: () => void;
}

/** Modal tambah/kemaskini lokasi + muat naik KEW.PA-7. */
export default function LokasiFormModal({
  editingLocation,
  formData,
  setFormData,
  departments,
  officers,
  registeredBuildings,
  jenisLokasi,
  setJenisLokasi,
  extractSuccessMsg,
  extractDiagnostic,
  isExtractingKewpa7,
  extractProgress,
  onProcessKewpa7File,
  onUseSampleKewpa7Pdf,
  onTambahPenjaga,
  onBuangPenjaga,
  onTetapkanPenjaga,
  idPegawaiTerpilih,
  onSubmit,
  onClose,
}: LokasiFormModalProps) {
  return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">

          <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center font-bold">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base">
                  {editingLocation ? 'Kemaskini Maklumat Lokasi' : 'Daftar Lokasi Baru'}
                </h3>
                <p className="text-[11px] text-slate-300">Pendaftaran Makmal, Bengkel atau Lokasi Aset POLIKU</p>
              </div>
            </div>

            <button
              onClick={() => onClose()}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={onSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto text-xs">

            {/* Integrated KEW.PA-7 Upload & Auto-Extract Component */}
            <div className="bg-slate-900 text-white p-4 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span className="font-bold text-xs">Muat Naik Borang KEW.PA-7 (Auto-Extract AI)</span>
                </div>
                <span className="text-[10px] bg-amber-400 text-slate-950 px-1.5 py-0.2 rounded font-bold font-mono">
                  1PP AM 2.4
                </span>
              </div>

              {extractSuccessMsg && (
                <div className="p-2.5 rounded-lg bg-emerald-950/80 border border-emerald-600/60 text-emerald-200 text-[11px] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{extractSuccessMsg}</span>
                </div>
              )}

              {extractDiagnostic && (
                <div className="p-2.5 rounded-lg bg-rose-950/70 border border-rose-600/60 text-rose-200 text-[11px] space-y-1.5">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>
                      Medan tidak dapat dihurai: <strong>{extractDiagnostic.missing.join(', ')}</strong>.
                      Sila isi secara manual.
                    </span>
                  </div>
                  <details className="bg-slate-950/60 rounded border border-rose-700/50">
                    <summary className="px-2 py-1 cursor-pointer font-semibold text-rose-200">
                      Teks PDF dikesan
                    </summary>
                    <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words px-2 py-1 font-mono text-[10px] text-slate-300">
                      {extractDiagnostic.preview}
                    </pre>
                  </details>
                </div>
              )}

              {isExtractingKewpa7 ? (
                <div className="py-4 text-center space-y-2">
                  <RefreshCw className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
                  <p className="text-xs text-slate-300 font-mono">
                    Mengekstrak data KEW.PA-7 ({extractProgress}%)...
                  </p>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <label className="flex-1 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs cursor-pointer transition flex items-center justify-center gap-2">
                    <FileText className="w-4 h-4 text-amber-400" />
                    <span>Pilih Fail PDF KEW.PA-7</span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.[0]) onProcessKewpa7File(e.target.files[0]);
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={onUseSampleKewpa7Pdf}
                    className="px-3 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 text-white font-bold text-xs transition flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>Uji Fail Contoh</span>
                  </button>
                </div>
              )}
              <p className="text-[10px] text-slate-400 leading-tight">
                Memuat naik fail KEW.PA-7 akan mengisi nama lokasi, kod lokasi, pegawai bertanggungjawab, dan jumlah aset secara automatik ke dalam ruangan input di bawah.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jenis Lokasi *</label>
                <select
                  value={jenisLokasi}
                  onChange={(e) => {
                    const jenis = e.target.value as 'BGN' | 'KAW';
                    setJenisLokasi(jenis);
                    setFormData((prev) => ({
                      ...prev,
                      // Tukar jenis = tukar kategori dalam kod lokasi.
                      kodRuang: prev.kodRuang
                        ? prev.kodRuang.replace(/\/\s*(BGN|KAW)\s*\//i, ` / ${jenis} / `)
                        : prev.kodRuang,
                      bangunan: jenis === 'KAW' ? '' : prev.bangunan,
                      aras: jenis === 'KAW' ? '' : prev.aras,
                      kategoriRuang:
                        jenis === 'KAW'
                          ? 'Luar Bangunan'
                          : deriveKategoriRuang(prev.nama || '') as LocationInfo['kategoriRuang'],
                    }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none bg-white font-medium"
                >
                  <option value="BGN">Bangunan (BGN) — ada blok &amp; aras</option>
                  <option value="KAW">Luar Bangunan (KAW) — tiada blok &amp; aras</option>
                </select>
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  KEW.PA-7: <code>130101 / BGN / JKM1 / 01 / B09</code> atau{' '}
                  <code>130101 / KAW / 01</code>
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kod Lokasi KEW.PA-7 *</label>
                <input
                  type="text"
                  required
                  value={formData.kodRuang || ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const segments = parseKodLokasi(raw);
                    const jenisChat = jenisKodLokasi(raw);
                    if (jenisChat) setJenisLokasi(jenisChat);
                    setFormData((prev) =>
                      raw.includes('/')
                        ? {
                            ...prev,
                            kodRuang: raw,
                            bangunan: segments.bangunan || (jenisChat === 'KAW' ? '' : prev.bangunan),
                            aras: segments.aras || (jenisChat === 'KAW' ? '' : prev.aras),
                            ...(jenisChat === 'KAW' ? { kategoriRuang: 'Luar Bangunan' as const } : {}),
                          }
                        : { ...prev, kodRuang: raw }
                    );
                  }}
                  placeholder="130101 / BGN / JKM1 / 01 / B09"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:border-amber-500 focus:outline-none"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  {jenisLokasi === 'KAW'
                    ? 'Segmen: kod lokasi / KAW / kod tempat — setiap kod KAW (cth. 01, 04) ialah satu lokasi.'
                    : 'Segmen: kod lokasi / kategori / bangunan / aras / bilik. Bangunan & Aras diisi automatik.'}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jabatan Pemilik *</label>
                <select
                  value={formData.jabatan || 'JTMK'}
                  onChange={(e) => {
                    const newDept = e.target.value;
                    setFormData((prev) => ({ ...prev, jabatan: newDept }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none font-medium"
                >
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.id} - {dept.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Lokasi / Makmal *</label>
              <input
                type="text"
                required
                value={formData.nama || ''}
                onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                placeholder="cth: Makmal Kecerdasan Buatan & Pengkomputeran Awan"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none"
              />
            </div>

            {jenisLokasi === 'KAW' ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-900">
                <strong>Luar Bangunan (KAW)</strong> — tiada Bangunan/Blok dan tiada Aras. Medan
                Bangunan dibiarkan kosong; setiap kod KAW ialah satu lokasi dan dipaparkan terus
                dalam Peta Visual Interaktif di bawah kumpulan <code>Luar Bangunan</code>.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bangunan / Blok *</label>
                  <input
                    type="text"
                    required
                    list="senarai-bangunan-kampus"
                    value={formData.bangunan || ''}
                    onChange={(e) => setFormData({ ...formData, bangunan: e.target.value })}
                    placeholder="cth: JKM1"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:border-amber-500 focus:outline-none"
                  />
                  <datalist id="senarai-bangunan-kampus">
                    {registeredBuildings.map((building) => (
                      <option key={building.id} value={building.nama} />
                    ))}
                  </datalist>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Pilih bangunan berdaftar (ditanda pada Peta Bangunan) atau taip nama baharu.
                  </span>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Aras / Tingkat *</label>
                  <input
                    type="text"
                    required
                    value={formData.aras || ''}
                    onChange={(e) => setFormData({ ...formData, aras: e.target.value })}
                    placeholder="cth: Aras 1"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Bangunan &amp; aras diambil daripada kod lokasi KEW.PA-7.
                  </span>
                </div>
              </div>
            )}
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h4 className="font-bold text-slate-800">
                  Maklumat Pegawai Penjaga Lokasi
                  <span className="ml-2 font-mono text-[10px] font-bold text-slate-500">
                    {(formData.pegawaiBertanggungjawabList ?? []).length} penjaga
                  </span>
                </h4>
                <button
                  type="button"
                  onClick={onTambahPenjaga}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Penjaga</span>
                </button>
              </div>

              {(formData.pegawaiBertanggungjawabList ?? []).length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-[11px] italic text-slate-500">
                  Belum Dilantik — pilih pegawai daripada Direktori Pegawai. Lokasi tanpa penjaga
                  dipaparkan sebagai <strong>Belum Dilantik</strong> dalam direktori.
                </p>
              ) : (
                <div className="space-y-3">
                  {(formData.pegawaiBertanggungjawabList ?? []).map((pegawai, index) => {
                    const terpilih = idPegawaiTerpilih(pegawai);
                    return (
                      <div
                        key={`${pegawai.id || pegawai.nama || 'penjaga'}-${index}`}
                        className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            {index === 0 ? 'Penjaga Utama (KEW.PA-7)' : `Penjaga Tambahan ${index}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => onBuangPenjaga(index)}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 hover:text-rose-700"
                            title="Buang penjaga ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Buang</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              Pegawai Penjaga
                            </label>
                            <select
                              value={terpilih}
                              onChange={(e) => onTetapkanPenjaga(index, e.target.value)}
                              className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none bg-white font-medium"
                            >
                              <option value="">— Pilih pegawai —</option>
                              {officers.map((officer) => {
                                const sudahDipilih = (formData.pegawaiBertanggungjawabList ?? []).some(
                                  (lain, lainIndex) =>
                                    lainIndex !== index &&
                                    (lain.id === officer.id || lain.nama === officer.name)
                                );
                                return (
                                  <option
                                    key={officer.id || officer.email}
                                    value={officer.id || ''}
                                    disabled={sudahDipilih && officer.id !== terpilih}
                                  >
                                    {officer.name}
                                    {officer.role ? ` — ${officer.role}` : ''}
                                    {sudahDipilih && officer.id !== terpilih ? ' (sudah dipilih)' : ''}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Jawatan</label>
                            <input
                              type="text"
                              readOnly
                              value={pegawai.jawatan || ''}
                              placeholder="Diisi automatik daripada direktori"
                              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-100 text-slate-600 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              Emel Rasmi Pegawai
                            </label>
                            <input
                              type="text"
                              readOnly
                              value={pegawai.emel || ''}
                              placeholder="Diisi automatik daripada direktori"
                              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-100 text-slate-600 font-mono focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">No. Telefon</label>
                            <input
                              type="text"
                              readOnly
                              value={pegawai.tel || ''}
                              placeholder="Diisi automatik daripada direktori"
                              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-100 text-slate-600 font-mono focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <span className="text-[10px] text-slate-400 mt-2 block">
                Diambil daripada Direktori Pegawai (jabatan &amp; peranan diselaraskan di sana).
                Setiap penjaga disimpan sebagai lantikan <strong>Penyelia Lokasi</strong> bagi lokasi ini.
              </span>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                <Layers className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Bilangan aset:</strong> {editingLocation?.anggaranAset ?? 0} unit — diambil terus
                  daripada senarai aset KEW.PA-7. <strong>Status pemeriksaan</strong> ditetapkan oleh jadual
                  pemeriksaan, bukan di sini.
                </span>
              </div>
            </div>

            {/* Lokasi dipaparkan melalui bangunan pada imej peta kampus — tiada GPS diperlukan. */}
            <div className="pt-3 border-t border-slate-200">
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-[11px] text-sky-900">
                <Building className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <span>
                  Lokasi dipaparkan melalui <strong>bangunan pada imej peta kampus</strong>{' '}
                  (Direktori Lokasi → Peta Bangunan). Tiada GPS atau peta luar diperlukan;
                  koordinat sedia ada dikekalkan untuk rekod KEW.PA-7.
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => onClose()}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold transition shadow-xs"
              >
                {editingLocation ? 'Simpan Perubahan' : 'Daftar Lokasi'}
              </button>
            </div>

          </form>
        </div>
      </div>

  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, Save, RotateCcw, Download, Upload, ShieldCheck, Calendar, Building2, Database, AlertTriangle, CheckCircle2, Lock, Clock, Image as ImageIcon, Loader2, Trash2 } from 'lucide-react';
import { SystemSettings, UserSession, RoleAssignment, SessionYear } from '@/lib/types';
import { dataApi, storageFileUrl } from '@/lib/dataApi';
import { deriveManageScope } from '@/lib/manageScope';
import { MINIMUM_PEGAWAI_PEMERIKSA, SASARAN_LIPUTAN_PERATUS } from '@/lib/pekeliling';
import AnnualCalendarEditor from '@/components/AnnualCalendarEditor';

/** Nilai pilihan khas dalam dropdown tahun sesi. */
const SESI_BAHARU = '__baharu__';

const formatTarikhSesi = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

interface TetapanSectionProps {
  settings: SystemSettings;
  onSaveSettings: (newSettings: SystemSettings) => void | Promise<void>;
  onReloadData: () => void;
  onExportFullBackupJSON: () => void;
  onImportBackupJSON: (file: File) => void;
  currentUser: UserSession | null;
  myAssignments?: RoleAssignment[];
}

export default function TetapanSection({
  settings,
  onSaveSettings,
  onReloadData,
  onExportFullBackupJSON,
  onImportBackupJSON,
  currentUser,
  myAssignments = [],
}: TetapanSectionProps) {
  const [formData, setFormData] = useState<SystemSettings>({
    ...settings,
    sasaranLiputanPeratus: SASARAN_LIPUTAN_PERATUS,
    minimumPegawaiPemeriksa: MINIMUM_PEGAWAI_PEMERIKSA,
  });
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [formError, setFormError] = useState('');
  const [uploadingMap, setUploadingMap] = useState(false);
  const [mapError, setMapError] = useState('');
  const [mapUploadedNama, setMapUploadedNama] = useState<string | null>(null);
  /** Sesi tahunan dalam D1 — pilihan tahun aktif dan rujukan sejarah. */
  const [sesiSenarai, setSesiSenarai] = useState<SessionYear[]>([]);
  const [sesiLoading, setSesiLoading] = useState(false);
  /** `true` apabila pentadbir sedang mencipta sesi tahun baharu. */
  const [sesiBaru, setSesiBaru] = useState(false);

  // Nilai mandatori pekeliling sentiasa dikunci, walaupun rekod lama dalam KV menyimpang.
  const tetapanPiawai = useMemo<SystemSettings>(
    () => ({
      ...settings,
      sasaranLiputanPeratus: SASARAN_LIPUTAN_PERATUS,
      minimumPegawaiPemeriksa: MINIMUM_PEGAWAI_PEMERIKSA,
    }),
    [settings]
  );

  // Segerakkan borang apabila tetapan dimuat semula daripada Worker (contoh: tukar tahun sesi
  // di tempat lain atau muat semula selepas simpan), supaya tarikh yang disimpan sentiasa terpapar.
  useEffect(() => {
    setFormData(tetapanPiawai);
  }, [tetapanPiawai]);

  /** Ada perubahan yang belum dihantar ke Worker? */
  const kotor = useMemo(
    () => JSON.stringify(formData) !== JSON.stringify(tetapanPiawai),
    [formData, tetapanPiawai]
  );

  // Amaran sebelum menutup tab dengan perubahan yang belum disimpan.
  useEffect(() => {
    if (!kotor) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [kotor]);

  // Takwim dikawal selia oleh lantikan PENTADBIR_SISTEM (selaras `requireRole` pada Worker).
  const isAdmin =
    deriveManageScope(myAssignments).isAdmin || Boolean(currentUser?.role?.includes('Pentadbir'));

  /** Takwim hanya menerima tahun 4 digit; semasa menaip tahun baharu, kekalkan takwim sesi semasa. */
  const tahunTakwim = /^\d{4}$/.test(formData.sesiTahun) ? formData.sesiTahun : settings.sesiTahun;

  const loadSessions = useCallback(async () => {
    setSesiLoading(true);
    try {
      setSesiSenarai(await dataApi.settings.listSessions());
    } catch {
      setSesiSenarai([]);
    } finally {
      setSesiLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  /** Pilih sesi sedia ada (untuk rujukan/aktif) atau buka mod cipta sesi baharu. */
  const handlePilihSesi = (nilai: string) => {
    setFormError('');

    if (nilai === SESI_BAHARU) {
      const cadanganTahun = String(new Date().getFullYear() + 1);
      setSesiBaru(true);
      setFormData((f) => ({
        ...f,
        sesiTahun: cadanganTahun,
        tarikhMulaSesi: `${cadanganTahun}-01-01`,
        tarikhTamatSesi: `${cadanganTahun}-12-31`,
        tarikhPraJkpak: '',
      }));
      return;
    }

    const sesi = sesiSenarai.find((item) => String(item.tahun) === nilai);
    if (!sesi) return;

    setSesiBaru(false);
    setFormData((f) => ({
      ...f,
      sesiTahun: String(sesi.tahun),
      tarikhMulaSesi: sesi.tarikhMula,
      tarikhTamatSesi: sesi.tarikhTamat,
      tarikhPraJkpak: sesi.tarikhPraJkpak,
    }));
  };

  /** Kemas kini tahun sesi baharu dan isi tarikh lalai 1 Jan – 31 Dis. */
  const handleTahunSesiBaru = (value: string) => {
    const tahun = value.replace(/\D/g, '').slice(0, 4);
    setFormData((f) => ({
      ...f,
      sesiTahun: tahun,
      ...(/^\d{4}$/.test(tahun)
        ? { tarikhMulaSesi: `${tahun}-01-01`, tarikhTamatSesi: `${tahun}-12-31` }
        : {}),
    }));
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();

    const tahunSesi = formData.sesiTahun.trim();
    if (!/^\d{4}$/.test(tahunSesi)) {
      setFormError('Tahun sesi mesti 4 digit (cth. 2026).');
      return;
    }

    if (sesiBaru && sesiSenarai.some((item) => String(item.tahun) === tahunSesi)) {
      setFormError(
        `Sesi ${tahunSesi} sudah wujud. Pilih tahun itu daripada senarai untuk mengaktifkannya.`
      );
      return;
    }

    if (formData.tarikhMulaSesi && formData.tarikhTamatSesi && formData.tarikhMulaSesi > formData.tarikhTamatSesi) {
      setFormError('Tarikh tamat sesi mesti selepas tarikh mula sesi.');
      return;
    }

    setFormError('');
    setSesiBaru(false);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);

    const simpan = onSaveSettings({
      ...formData,
      sesiTahun: tahunSesi,
      sasaranLiputanPeratus: SASARAN_LIPUTAN_PERATUS,
      minimumPegawaiPemeriksa: MINIMUM_PEGAWAI_PEMERIKSA,
    });
    void Promise.resolve(simpan).then(loadSessions);
  };

  /** Jadikan sesi sejarah sebagai sesi aktif (simpan terus tanpa menunggu butang Simpan). */
  const handleAktifkanSesi = (sesi: SessionYear) => {
    if (
      !confirm(
        `Aktifkan sesi ${sesi.tahun}? Sesi aktif sekarang (${settings.sesiTahun}) akan ditanda sebagai sejarah.`
      )
    ) {
      return;
    }

    const next: SystemSettings = {
      ...formData,
      sesiTahun: String(sesi.tahun),
      tarikhMulaSesi: sesi.tarikhMula || `${sesi.tahun}-01-01`,
      tarikhTamatSesi: sesi.tarikhTamat || `${sesi.tahun}-12-31`,
      tarikhPraJkpak: sesi.tarikhPraJkpak,
      sasaranLiputanPeratus: SASARAN_LIPUTAN_PERATUS,
      minimumPegawaiPemeriksa: MINIMUM_PEGAWAI_PEMERIKSA,
    };

    setFormData(next);
    setSesiBaru(false);
    setFormError('');
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);

    const simpan = onSaveSettings(next);
    void Promise.resolve(simpan).then(loadSessions);
  };

  const handleReset = () => {
    setFormData(tetapanPiawai);
    setSesiBaru(false);
    setFormError('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (confirm(`Adakah anda pasti ingin memulihkan pangkalan data daripada fail "${file.name}"? Data sedia ada akan digantikan.`)) {
        onImportBackupJSON(file);
      }
    }
  };

  // Muat naik imej peta kampus: pentadbir menanda pin/kotak bangunan pada imej ini
  // dalam Direktori Lokasi → Peta Bangunan.
  const handleCampusMapUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setMapError('');
    setUploadingMap(true);
    try {
      const dimensions = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
          resolve({ width: image.naturalWidth, height: image.naturalHeight });
          URL.revokeObjectURL(url);
        };
        image.onerror = () => {
          reject(new Error('Imej peta tidak dapat dibaca.'));
          URL.revokeObjectURL(url);
        };
        image.src = url;
      });

      await dataApi.settings.uploadCampusMap(file, dimensions.width, dimensions.height);
      onReloadData();
      setMapUploadedNama(file.name);
    } catch (error: any) {
      setMapError(error?.message ?? 'Gagal memuat naik imej peta kampus.');
    } finally {
      setUploadingMap(false);
    }
  };

  const handleCampusMapRemove = async () => {
    if (!confirm('Buang imej peta kampus? Pin/kotak bangunan pada imej itu tidak lagi dipaparkan.')) return;
    setMapError('');
    setUploadingMap(true);
    try {
      await dataApi.settings.removeCampusMap();
      setMapUploadedNama(null);
      onReloadData();
    } catch (error: any) {
      setMapError(error?.message ?? 'Gagal membuang imej peta kampus.');
    } finally {
      setUploadingMap(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      
      {/* Top Banner */}
      <div className="bg-slate-900 text-white p-6 sm:p-7 rounded-2xl border border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-amber-400 text-slate-950 mb-3">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-950" />
            <span>Konfigurasi Parameter Tadbir Urus & Pekeliling</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Tetapan Sistem Pengurusan Aset
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
            Pusat konfigurasi takwim pemeriksaan sesi, parameter pematuhan 1PP Tatacara Pengurusan Aset Alih Kerajaan (AM 2.4), togol dasar keselamatan PBAC, maklumat institusi POLIKU, serta utiliti sandaran data.
          </p>
        </div>

        {saveSuccess && (
          <div className="bg-emerald-950/80 border border-emerald-500 text-emerald-200 px-4 py-2 rounded-xl text-xs flex items-center gap-2 animate-fade-in shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Tetapan berjaya disimpan!</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* Section 1: Takwim & Sesi Pemeriksaan */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-800 flex items-center justify-center font-bold">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="flex-1">
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                1. Konfigurasi Sesi & Takwim Pemeriksaan
              </h3>
              <p className="text-xs text-slate-500">
                Memilih sesi tahun aktif atau mencipta sesi baharu; sesi tahun terdahulu kekal sebagai
                rujukan takwim.
              </p>
            </div>
            {kotor ? (
              <button
                type="submit"
                className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
                title="Simpan tarikh sesi & takwim ke Cloudflare KV"
              >
                <Save className="w-3.5 h-3.5 text-slate-950" />
                <span>Simpan</span>
              </button>
            ) : (
              <span className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">
                <CheckCircle2 className="w-3 h-3" />
                Tersimpan
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tahun Sesi Aktif</label>
              <select
                value={sesiBaru ? SESI_BAHARU : formData.sesiTahun}
                onChange={(e) => handlePilihSesi(e.target.value)}
                disabled={sesiLoading}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono bg-white focus:border-amber-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
              >
                {!formData.sesiTahun && <option value="">— Pilih tahun —</option>}
                {formData.sesiTahun &&
                  !sesiSenarai.some((sesi) => String(sesi.tahun) === formData.sesiTahun) && (
                    <option value={formData.sesiTahun}>
                      {formData.sesiTahun}
                      {formData.sesiTahun === settings.sesiTahun
                        ? ' — Aktif'
                        : ' — belum didaftarkan'}
                    </option>
                  )}
                {sesiSenarai.map((sesi) => (
                  <option key={sesi.id} value={String(sesi.tahun)}>
                    {sesi.tahun} — {sesi.aktif ? 'Aktif' : 'Sejarah'}
                  </option>
                ))}
                <option value={SESI_BAHARU}>＋ Cipta sesi tahun baharu…</option>
              </select>

              {sesiBaru ? (
                <>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formData.sesiTahun}
                    onChange={(e) => handleTahunSesiBaru(e.target.value)}
                    placeholder="cth: 2027"
                    className="mt-2 w-full px-3 py-2 border border-amber-400 rounded-xl font-mono focus:border-amber-500 focus:outline-none"
                  />
                  <span className="text-[10px] text-amber-700 mt-0.5 block">
                    Sesi baharu didaftarkan apabila tetapan disimpan.
                  </span>
                </>
              ) : (
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Pilih tahun untuk rujuk sesi terdahulu; simpan untuk jadikan aktif.
                </span>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tarikh Mula Sesi</label>
              <input
                type="date"
                value={formData.tarikhMulaSesi}
                onChange={(e) => setFormData({ ...formData, tarikhMulaSesi: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tarikh Tamat Sesi</label>
              <input
                type="date"
                value={formData.tarikhTamatSesi}
                onChange={(e) => setFormData({ ...formData, tarikhTamatSesi: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Ambang Amaran Luput (Hari)</label>
              <input
                type="number"
                min="1"
                max="30"
                value={formData.ambangAmaranHari}
                onChange={(e) => setFormData({ ...formData, ambangAmaranHari: parseInt(e.target.value) || 7 })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:border-amber-500 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">Peringatan cip kuning/merah</span>
            </div>
          </div>

          {sesiSenarai.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between bg-slate-50 px-3 py-2 border-b border-slate-200">
                <span className="text-[11px] font-bold text-slate-700">Sejarah Sesi Tahunan</span>
                <span className="text-[10px] text-slate-500">{sesiSenarai.length} sesi dalam D1</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {sesiSenarai.map((sesi) => (
                  <li
                    key={sesi.id}
                    className="flex flex-wrap items-center gap-2 px-3 py-2 text-[11px]"
                  >
                    <span className="w-12 font-mono font-bold text-slate-900">{sesi.tahun}</span>
                    <span className="text-slate-600">
                      {formatTarikhSesi(sesi.tarikhMula)} – {formatTarikhSesi(sesi.tarikhTamat)}
                    </span>
                    <span
                      className={`ml-auto inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${
                        sesi.aktif
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {sesi.aktif ? 'Aktif' : 'Sejarah'}
                    </span>
                    {!sesi.aktif && (
                      <button
                        type="button"
                        onClick={() => handleAktifkanSesi(sesi)}
                        className="rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-white transition"
                      >
                        Aktifkan
                      </button>
                    )}
                    {!sesi.aktif && !sesiBaru && String(sesi.tahun) === formData.sesiTahun && (
                      <span className="text-[10px] font-semibold text-amber-700">Dipilih</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {formError && (
            <p className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
              <AlertTriangle className="w-3.5 h-3.5" />
              {formError}
            </p>
          )}

          <AnnualCalendarEditor
            tahun={tahunTakwim}
            isAdmin={Boolean(isAdmin)}
            currentRole={currentUser?.role}
            defaultPraJkpak={formData.tarikhPraJkpak}
          />
        </div>

        {/* Section 2: Pematuhan 1PP AM 2.4 & Polisi Keselamatan PBAC */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-800 flex items-center justify-center font-bold">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                2. Parameter Pematuhan 1PP AM 2.4 & Polisi Integriti PBAC
              </h3>
              <p className="text-xs text-slate-500">
                Penguatkuasaan undang-undang tatacara aset alih dan sekatan konflik kepentingan.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-1">
              <span className="font-semibold text-slate-800 block">Sasaran Liputan Pemeriksaan</span>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="font-mono text-2xl font-extrabold text-slate-900">
                  {SASARAN_LIPUTAN_PERATUS}
                  <span className="text-base font-bold">%</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-rose-700">
                  <Lock className="w-2.5 h-2.5" />
                  Mandatori Pekeliling
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Pekeliling 1PP AM 2.4 Bab C menetapkan kewajipan pemeriksaan fizikal ke atas 100% aset alih kerajaan setiap tahun — nilai tetap, tidak boleh diubah.
              </p>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-1">
              <span className="font-semibold text-slate-800 block">Bilangan Minimum Pegawai Pemeriksa</span>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="font-mono text-2xl font-extrabold text-slate-900">
                  {MINIMUM_PEGAWAI_PEMERIKSA}
                </span>
                <span className="text-[11px] font-bold text-slate-600">orang pegawai / lokasi</span>
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-rose-700">
                  <Lock className="w-2.5 h-2.5" />
                  Mandatori Pekeliling
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Setiap lokasi wajib diperiksa dan ditandatangani oleh sekurang-kurangnya dua (2) orang pegawai bertauliah — dikuatkuasakan melalui dua slot pemeriksa pada setiap jadual.
              </p>
            </div>
          </div>

          {/* Policy Toggles */}
          <div className="space-y-3 pt-2 text-xs">
            <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
              <input
                type="checkbox"
                checked={formData.enforceCrossInspection}
                onChange={(e) => setFormData({ ...formData, enforceCrossInspection: e.target.checked })}
                className="mt-0.5 rounded text-amber-500 focus:ring-amber-400 w-4 h-4"
              />
              <div>
                <strong className="text-slate-900 block">
                  Kuatkuasakan Gandingan Silang Timbal Balik (⇄ 1PP AM 2.4)
                </strong>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Menghalang tuntutan pemeriksaan melainkan pegawai berasal daripada jabatan rakan silang yang ditetapkan dalam matriks.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
              <input
                type="checkbox"
                checked={formData.enforceCustodianGuard}
                onChange={(e) => setFormData({ ...formData, enforceCustodianGuard: e.target.checked })}
                className="mt-0.5 rounded text-amber-500 focus:ring-amber-400 w-4 h-4"
              />
              <div>
                <strong className="text-slate-900 block">
                  Kuatkuasakan Sekatan Penjaga Lokasi (Anti-Conflict of Interest Guard)
                </strong>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Pegawai Penjaga Lokasi dihalang keras daripada memeriksa bilik atau makmal di bawah jagaan sendiri.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
              <input
                type="checkbox"
                checked={formData.enforceMaintenanceJustification}
                onChange={(e) => setFormData({ ...formData, enforceMaintenanceJustification: e.target.checked })}
                className="mt-0.5 rounded text-amber-500 focus:ring-amber-400 w-4 h-4"
              />
              <div>
                <strong className="text-slate-900 block">
                  Mandatori Pesanan Kerajaan (LO) bagi Dapatan Aset Rosak
                </strong>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Laporan KEW.PA-11 tidak boleh dihantar jika aset rosak tidak disertakan nombor aduan dan rujukan LO pembaikan.
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Section 3: Maklumat Institusi & Profil UAP */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-800 flex items-center justify-center font-bold">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                3. Profil Institusi & Unit Pengurusan Aset (UAP)
              </h3>
              <p className="text-xs text-slate-500">
                Maklumat kepala surat borang rasmi dan pengenalan pusat pentadbiran.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Institusi Kerajaan</label>
              <input
                type="text"
                value={formData.namaInstitusi}
                onChange={(e) => setFormData({ ...formData, namaInstitusi: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Kod Agensi / Premis</label>
              <input
                type="text"
                value={formData.kodInstitusi}
                onChange={(e) => setFormData({ ...formData, kodInstitusi: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Unit Pengurusan Aset Bertanggungjawab</label>
              <input
                type="text"
                value={formData.namaUnitAset}
                onChange={(e) => setFormData({ ...formData, namaUnitAset: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Pegawai Aset Utama (UAP)</label>
              <input
                type="text"
                value={formData.pegawaiAsetUtama}
                onChange={(e) => setFormData({ ...formData, pegawaiAsetUtama: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Ketua Unit Pengurusan Aset (UPA)
              </label>
              <input
                type="text"
                value={formData.ketuaUnitAset}
                onChange={(e) => setFormData({ ...formData, ketuaUnitAset: e.target.value })}
                placeholder="cth: Mohd Saiful Fadli Bin Maidin"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Pegawai tertinggi yang mengetuai Unit Pengurusan Aset (berbeza daripada Pegawai Aset Utama).
              </span>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Emel Rasmi Unit Aset</label>
              <input
                type="email"
                value={formData.emelUnitAset}
                onChange={(e) => setFormData({ ...formData, emelUnitAset: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">No. Telefon Rasmi / Sambungan</label>
              <input
                type="text"
                value={formData.telefonUnitAset}
                onChange={(e) => setFormData({ ...formData, telefonUnitAset: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Save button bar */}
        <div className="flex items-center justify-between p-4 bg-slate-900 text-white rounded-2xl shadow-sm">
          <div className="text-xs text-slate-300">
            Perubahan akan disimpan serta-merta ke dalam pangkalan data sesi {tahunTakwim}.
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition flex items-center gap-2 shadow-xs cursor-pointer"
          >
            <Save className="w-4 h-4 text-slate-950" />
            <span>Simpan Semua Tetapan</span>
          </button>
        </div>

      </form>

      {/* Section 4: Peta Kampus */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center font-bold">
            <ImageIcon className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-sm sm:text-base">
              4. Peta Kampus & Penandaan Bangunan
            </h3>
            <p className="text-xs text-slate-500">
              Muat naik tangkapan peta satelit kampus (PNG/JPG/WEBP). Pentadbir kemudian menanda
              pin atau kotak setiap bangunan/blok pada imej ini dalam{' '}
              <strong>Direktori Lokasi &rarr; Peta Bangunan</strong>.
            </p>
          </div>
        </div>

        {mapError && (
          <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {mapError}
          </p>
        )}

        {settings.petaKampusKey ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 overflow-hidden">
              <img
                src={storageFileUrl(settings.petaKampusKey) ?? ''}
                alt="Peta kampus POLIKU"
                className="w-full max-h-72 object-contain rounded-lg"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-mono text-slate-500">
                {settings.petaKampusNama || 'peta-kampus'}
                {settings.petaKampusLebar && settings.petaKampusTinggi
                  ? ` • ${settings.petaKampusLebar} × ${settings.petaKampusTinggi} px`
                  : ''}
              </span>
              {isAdmin && (
                <div className="flex items-center gap-2">
                  <label className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer flex items-center gap-1.5">
                    {uploadingMap ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>Ganti Imej</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={uploadingMap}
                      onChange={handleCampusMapUpload}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleCampusMapRemove}
                    disabled={uploadingMap}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Buang</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <label
            className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-xl p-6 text-center transition ${
              isAdmin
                ? 'border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/40 cursor-pointer'
                : 'border-slate-200 bg-slate-50 cursor-not-allowed'
            }`}
          >
            {uploadingMap ? (
              <Loader2 className="w-7 h-7 text-emerald-600 animate-spin" />
            ) : (
              <Upload className="w-7 h-7 text-slate-400" />
            )}
            <span className="text-xs font-bold text-slate-700">
              {isAdmin ? 'Muat naik imej peta kampus' : 'Imej peta kampus belum dimuat naik'}
            </span>
            <span className="text-[11px] text-slate-500">
              PNG, JPG atau WEBP • maksimum 12 MB. Tangkapan skrin Google Maps/Earth sesuai digunakan.
            </span>
            {isAdmin && (
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploadingMap}
                onChange={handleCampusMapUpload}
              />
            )}
          </label>
        )}

        {mapUploadedNama && (
          <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            Imej <strong>{mapUploadedNama}</strong> berjaya dimuat naik. Seterusnya tandakan
            bangunan dalam Direktori Lokasi &rarr; Peta Bangunan.
          </p>
        )}

        {!isAdmin && (
          <p className="text-[11px] text-slate-500">
            Hanya Pentadbir Sistem boleh mengganti atau membuang imej peta kampus.
          </p>
        )}
      </div>

      {/* Section 5: Pengurusan Data & Sandaran */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-800 flex items-center justify-center font-bold">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-sm sm:text-base">
              5. Pengurusan Sandaran & Pangkalan Data (Cloudflare D1 & Local)
            </h3>
            <p className="text-xs text-slate-500">
              Eksport sandaran lengkap, import semula data, atau tetapkan semula kepada set data contoh piawai POLIKU.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          
          {/* Export JSON */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 font-bold text-slate-900 mb-1">
                <Download className="w-4 h-4 text-amber-600" />
                <span>Eksport Sandaran JSON</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Muat turun fail JSON yang mengandungi semua jadual pemeriksaan, maklumat pegawai, direktori lokasi, dan log audit PBAC.
              </p>
            </div>
            <button
              onClick={onExportFullBackupJSON}
              className="mt-4 w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition flex items-center justify-center gap-2"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Muat Turun JSON</span>
            </button>
          </div>

          {/* Import JSON */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 font-bold text-slate-900 mb-1">
                <Upload className="w-4 h-4 text-sky-600" />
                <span>Pulihkan dari JSON</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Pilih fail sandaran JSON yang telah dimuat turun sebelum ini untuk menggantikan pangkalan data semasa.
              </p>
            </div>
            <label className="mt-4 w-full py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-semibold text-xs transition flex items-center justify-center gap-2 cursor-pointer text-center">
              <Upload className="w-3.5 h-3.5 text-sky-600" />
              <span>Pilih Fail JSON</span>
              <input
                type="file"
                accept=".json"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          {/* Reset to Default */}
          <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/40 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 font-bold text-rose-900 mb-1">
                <RotateCcw className="w-4 h-4 text-rose-600" />
                <span>Muat Semula Data D1</span>
              </div>
              <p className="text-[11px] text-rose-700">
                Muat semula semua rekod jadual pemeriksaan, lokasi dan direktori pegawai terus daripada pangkalan data Cloudflare D1.
              </p>
            </div>
            <button
              onClick={() => setShowResetConfirm(true)}
              className="mt-4 w-full py-2 px-3 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold text-xs transition flex items-center justify-center gap-2"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Muat Semula Data</span>
            </button>
          </div>

        </div>

      </div>

      {/* Bar perubahan belum disimpan — kekal kelihatan walaupun pengguna menatal jauh ke atas */}
      {kotor && (
        <div className="fixed z-40 left-3 right-3 bottom-20 lg:left-auto lg:right-6 lg:bottom-6 flex items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-slate-900 px-3 py-2 shadow-xl">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
            <Clock className="w-3.5 h-3.5" />
            Perubahan belum disimpan
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-slate-800"
          >
            Set Semula
          </button>
          <button
            type="button"
            onClick={() => handleSubmit()}
            className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-amber-300"
          >
            <Save className="w-3.5 h-3.5" />
            Simpan
          </button>
        </div>
      )}

      {/* Confirmation Modal for Reset */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="font-bold text-slate-900 text-base">
                Sahkan Muat Semula Data?
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Tindakan ini akan memuat semula semua rekod terkini daripada Cloudflare D1. Perubahan yang belum disimpan akan hilang.
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => setShowResetConfirm(false)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold transition"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  onReloadData();
                  setShowResetConfirm(false);
                }}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition shadow-xs"
              >
                Ya, Muat Semula Sekarang
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

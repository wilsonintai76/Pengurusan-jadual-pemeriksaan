import { Building2, Copy, KeyRound, ShieldCheck, X } from 'lucide-react';
import type { UserSession } from '@/lib/types';
import type { AccessPermission, IssuedCredentials, OfficerAccess } from '@/lib/dataApi';
import { roleIdOf, isRole } from '@/lib/systemRoles';
import { HARI_AMARAN_LUPUT, lantikanHampirLuput } from '@/lib/lantikan';

interface ButiranPegawaiDialogProps {
  pegawai: UserSession;
  akses: OfficerAccess | null;
  aksesLoading: boolean;
  aksesError: string;
  issued: IssuedCredentials | null;
  issuedFor: string;
  formError: string;
  isSaving: boolean;
  canManage: boolean;
  bolehSetUtama: boolean;
  bolehResetKataLaluan: boolean;
  onSetPrimary: (pegawai: UserSession, roleId: string) => void;
  onResetKataLaluan: (pegawai: UserSession) => void;
  onCopy: (value: string) => void;
  onTutup: () => void;
}

/** Kad profil pegawai: peranan, lokasi diselia dan capaian berkesan (PBAC). */
export default function ButiranPegawaiDialog({
  pegawai,
  akses,
  aksesLoading,
  aksesError,
  issued,
  issuedFor,
  formError,
  isSaving,
  canManage,
  bolehSetUtama,
  bolehResetKataLaluan,
  onSetPrimary,
  onResetKataLaluan,
  onCopy,
  onTutup,
}: ButiranPegawaiDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider font-mono">
            Kad Profil Pegawai
          </span>
          <button
            onClick={onTutup}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-900 text-amber-400 font-bold font-mono text-xl flex items-center justify-center shrink-0 shadow-md">
            {pegawai.name.charAt(0).toUpperCase()}
          </div>
          <div className="space-y-1 min-w-0">
            <h3 className="font-extrabold text-slate-900 text-base leading-snug">
              {pegawai.name}
            </h3>
            <p className="text-xs text-slate-500 font-mono">
              {pegawai.email}
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[10px] font-bold">
                {pegawai.dept}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-mono text-[10px] font-semibold border border-slate-200">
                {pegawai.phone || 'Tiada no. tel'}
              </span>
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                (pegawai.status || 'Aktif') === 'Aktif' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}>
                {pegawai.status || 'Aktif'}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 text-xs">
          {lantikanHampirLuput(pegawai) && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[10px] font-bold text-amber-800">
              Lantikan bakal tamat dalam tempoh {HARI_AMARAN_LUPUT} hari — perbaharui melalui tab
              Peranan &amp; Lantikan sebelum tarikh luput.
            </div>
          )}
          <div className="flex items-center justify-between pb-2 border-b border-slate-200/80">
            <span className="text-slate-500">Peranan Utama:</span>
            <span className="font-bold text-slate-900 font-mono">
              {pegawai.role}
            </span>
          </div>

          {(pegawai.roles ?? []).length > 0 && (
            <div className="pb-2 border-b border-slate-200/80 space-y-1.5">
              <span className="text-slate-500 block">Semua Peranan Aktif:</span>
              <div className="space-y-1">
                {(pegawai.roles ?? []).map((r, index) => (
                  <div
                    key={`${r.roleId}-${r.scopeId ?? 'g'}-${index}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-2 py-1"
                  >
                    <span className="font-semibold text-slate-800">{r.roleName}</span>
                    <span className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                      <span
                        className={`rounded px-1 py-0.2 font-bold ${
                          r.validTo
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {r.validTo ? 'BERTEMPOH' : 'KEKAL'}
                      </span>
                      <span className="text-slate-500">
                        {r.scopeType === 'GLOBAL'
                          ? 'GLOBAL'
                          : `${r.scopeType} ${r.scopeId ?? ''}`}
                      </span>
                      <span className={r.validTo ? 'text-amber-700' : 'text-slate-400'}>
                        {r.validTo ? `tamat ${r.validTo}` : 'kekal'}
                      </span>
                    </span>
                    {canManage &&
                      bolehSetUtama &&
                      r.roleId !== roleIdOf(pegawai.role) && (
                        <button
                          type="button"
                          onClick={() => onSetPrimary(pegawai, r.roleId)}
                          disabled={isSaving}
                          className="shrink-0 rounded-md border border-slate-300 px-1.5 py-0.5 text-[9px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                          title="Jadikan jawatan utama"
                        >
                          Utama
                        </button>
                      )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {(pegawai.lokasiDiselia ?? []).length > 0 && (
            <div className="space-y-1.5 pb-2 border-b border-slate-200/80">
              <div className="flex items-center gap-1.5 text-cyan-800 font-medium">
                <Building2 className="w-3.5 h-3.5 text-cyan-600" />
                <span>Lokasi Diselia ({pegawai.lokasiDiselia?.length}):</span>
              </div>
              <ul className="space-y-1 pl-5 list-disc">
                {(pegawai.lokasiDiselia ?? []).map((lokasi) => (
                  <li key={lokasi.id} className="text-cyan-950 text-[11px]">
                    <span className="font-bold">{lokasi.nama}</span>
                    <span className="block font-mono text-[10px] text-cyan-700/80">
                      {lokasi.kodRuang}
                      {lokasi.bangunan ? ` · ${lokasi.bangunan}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-slate-500">No. Tel Bimbit:</span>
            <span className="font-mono text-slate-800">{pegawai.phone || '—'}</span>
          </div>
        </div>

        {/* Capaian Berkesan (PBAC) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Capaian Berkesan (PBAC)</span>
            </div>
            {akses?.skop && (
              <span className="text-[9px] font-mono font-bold rounded bg-slate-900 text-white px-1.5 py-0.5">
                {akses.skop.global
                  ? 'SELURUH SISTEM'
                  : `${akses.skop.jabatan.length} jabatan · ${akses.skop.lokasi.length} lokasi`}
              </span>
            )}
          </div>

          {aksesLoading && (
            <p className="text-[11px] text-slate-400">Membaca capaian daripada Worker…</p>
          )}
          {aksesError && (
            <p className="text-[11px] font-semibold text-rose-600">{aksesError}</p>
          )}

          {akses && (
            <>
              {akses.bakalLuput > 0 && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">
                  {akses.bakalLuput} lantikan bakal tamat dalam {HARI_AMARAN_LUPUT} hari —
                  perbaharui melalui tab Peranan &amp; Lantikan.
                </p>
              )}
              <div className="flex flex-wrap gap-1">
                {akses.skop.jabatan.map((jabatan) => (
                  <span
                    key={`skop-jab-${jabatan}`}
                    className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold font-mono text-amber-800"
                  >
                    JABATAN {jabatan}
                  </span>
                ))}
                {akses.skop.lokasi.map((lokasi) => (
                  <span
                    key={`skop-lok-${lokasi}`}
                    className="rounded-md border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 text-[9px] font-bold font-mono text-cyan-800"
                  >
                    {lokasi}
                  </span>
                ))}
              </div>
              <div className="space-y-1.5">
                {Object.entries(
                  akses.kebenaran.reduce<Record<string, AccessPermission[]>>((acc, item) => {
                    acc[item.modul] = [...(acc[item.modul] ?? []), item];
                    return acc;
                  }, {})
                ).map(([modul, senarai]) => (
                  <div key={modul} className="flex items-start gap-2">
                    <span className="w-[74px] shrink-0 text-[9px] font-extrabold uppercase tracking-wider text-slate-400 pt-0.5">
                      {modul}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {senarai.map((item) => (
                        <span
                          key={item.kunci}
                          title={
                            item.melalui.length
                              ? `Diberi oleh: ${item.melalui.join(', ')}`
                              : 'Kebenaran asas semua pengguna log masuk'
                          }
                          className={`rounded-md border px-1.5 py-0.5 text-[9px] font-semibold ${
                            item.melalui.length
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                          }`}
                        >
                          {item.label}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[9px] text-slate-400">
                Kebenaran hijau diberi oleh lantikan; kelabu ialah kebenaran asas semua
                pengguna log masuk.
              </p>
            </>
          )}
        </div>

        {/* PBAC Policy Notice */}
        <div className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-200 text-xs text-indigo-900 space-y-1">
          <div className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            <span>Ketetapan PBAC & 1PP AM 2.4:</span>
          </div>
          <p className="text-[11px] leading-relaxed text-indigo-800">
            {(() => {
              const activeRoles = pegawai.roles ?? [];
              const hasInspector = activeRoles.some((r) => r.roleId === 'PEMERIKSA');
              const supervisedRooms = activeRoles.filter(
                (r) => r.roleId === 'PENYELIA_LOKASI' && r.scopeType === 'LOCATION'
              ).length;
              const parts: string[] = [];

              if (hasInspector) {
                parts.push(
                  'Dilantik Pegawai Pemeriksa — boleh menjalankan pemeriksaan fizikal 100% dan mengesahkan KEW.PA-11.'
                );
              }
              if (isRole(pegawai.role, 'PENOLONG_PEGAWAI_ASET') || isRole(pegawai.role, 'PEGAWAI_ASET')) {
                parts.push(
                  'Pegawai aset jabatan — disekat daripada memeriksa aset jabatan sendiri (pemisahan tugas).'
                );
              }
              if (supervisedRooms > 0) {
                parts.push(
                  `Penyelia ${supervisedRooms} lokasi — disekat daripada memeriksa lokasi tersebut.`
                );
              }
              if (isRole(pegawai.role, 'KETUA_JABATAN') || isRole(pegawai.role, 'KETUA_PROGRAM')) {
                parts.push('Berkuasa mengesahkan laporan dan kertas perakuan JKPAK.');
              }
              if (isRole(pegawai.role, 'PENTADBIR_SISTEM')) {
                parts.push('Capaian penuh pentadbiran sistem dan kawalan dasar PBAC.');
              }
              if (!parts.length) {
                parts.push(
                  'Tiada konflik kepentingan. Boleh dilantik sebagai pemeriksa melalui menu Peranan & Lantikan.'
                );
              }

              return parts.join(' ');
            })()}
          </p>
        </div>

        {issued && issuedFor.startsWith(pegawai.name) && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 space-y-2">
            <p className="text-[11px] font-bold text-emerald-800">
              Kata laluan sementara baharu (tunjuk sekali sahaja)
            </p>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-emerald-200 px-3 py-1.5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Nama Pengguna
                </p>
                <p className="font-mono text-xs font-bold text-slate-900">{issued.username}</p>
              </div>
              <button
                type="button"
                onClick={() => onCopy(issued.username)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                title="Salin nama pengguna"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-emerald-200 px-3 py-1.5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Kata Laluan Sementara
                </p>
                <p className="font-mono text-xs font-bold text-slate-900">
                  {issued.temporaryPassword}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onCopy(issued.temporaryPassword)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                title="Salin kata laluan"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {formError && (
          <p className="text-[11px] font-semibold text-rose-700">{formError}</p>
        )}

        <div className="pt-2 flex items-center justify-between gap-3">
          {bolehResetKataLaluan && (
            <button
              onClick={() => onResetKataLaluan(pegawai)}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-xs disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4 text-amber-400" />
              <span>{isSaving ? 'Menjana…' : 'Jana Kata Laluan'}</span>
            </button>
          )}

          <button
            onClick={onTutup}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition ml-auto"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

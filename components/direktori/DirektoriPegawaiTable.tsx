import { BadgeCheck, Building2, Edit3, Eye, Trash2, Users } from 'lucide-react';
import type { UserSession } from '@/lib/types';
import { roleIdOf, roleShort } from '@/lib/systemRoles';
import { HARI_AMARAN_LUPUT, hariKeTamat } from '@/lib/lantikan';
import { ROLE_CONFIG, DEFAULT_ROLE_CONFIG } from '@/lib/roleConfig';

interface DirektoriPegawaiTableProps {
  users: UserSession[];
  filteredUsers: UserSession[];
  currentUser: UserSession | null;
  canManage: boolean;
  bolehKemaskiniPegawai: (dept: string) => boolean;
  onView: (user: UserSession) => void;
  onEdit: (user: UserSession) => void;
  onDelete: (user: UserSession) => void;
}

/** Jadual utama Direktori Pegawai. */
export default function DirektoriPegawaiTable({
  users,
  filteredUsers,
  currentUser,
  canManage,
  bolehKemaskiniPegawai,
  onView,
  onEdit,
  onDelete,
}: DirektoriPegawaiTableProps) {
  return (
    <div className="bg-white rounded-none border border-slate-200 shadow-2xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs divide-y divide-slate-200">
          <thead className="bg-slate-900 text-white font-mono text-[11px] uppercase tracking-wider">
            <tr>
              <th className="py-3.5 px-3 text-center w-12 text-slate-300 border-b border-slate-800">#</th>
              <th className="py-3.5 px-4 min-w-[210px] text-slate-100 border-b border-slate-800">Maklumat Pegawai & Emel</th>
              <th className="py-3.5 px-4 min-w-[210px] text-slate-100 border-b border-slate-800">Peranan</th>
              <th className="py-3.5 px-3 min-w-[120px] text-slate-100 border-b border-slate-800">Jabatan</th>
              <th className="py-3.5 px-4 min-w-[190px] text-slate-100 border-b border-slate-800">Skop Tugas / Bilik / Program</th>
              <th className="py-3.5 px-3 text-center min-w-[85px] text-slate-100 border-b border-slate-800">Status</th>
              <th className="py-3.5 px-4 text-center min-w-[150px] text-slate-100 border-b border-slate-800">Tindakan CRUD</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 text-slate-700">
            {filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-400 space-y-2">
                  <Users className="w-8 h-8 mx-auto text-slate-300" />
                  <p className="font-semibold text-slate-600">Tiada rekod pegawai dijumpai</p>
                  <p className="text-[11px] text-slate-400">Sila ubah kata kunci carian atau tetapan penapis anda.</p>
                </td>
              </tr>
            ) : (
              filteredUsers.map((user, idx) => {
                const isCurrentActive = currentUser?.email === user.email;
                const roleConfig = ROLE_CONFIG[roleIdOf(user.role) ?? ''] ?? DEFAULT_ROLE_CONFIG;

                return (
                  <tr
                    key={user.email}
                    className={`hover:bg-slate-50/80 transition ${
                      isCurrentActive ? 'bg-amber-50/60 font-medium' : ''
                    }`}
                  >
                    <td className="py-3.5 px-3.5 text-center font-mono text-slate-400 text-[11px]">
                      {idx + 1}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold font-mono text-xs shrink-0 shadow-2xs ${
                          isCurrentActive
                            ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-500'
                            : 'bg-slate-800 text-slate-100'
                        }`}>
                          {user.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <strong className="text-slate-900 font-bold text-xs truncate max-w-[200px]">
                              {user.name}
                            </strong>
                            {isCurrentActive && (
                              <span className="text-[9px] font-bold bg-amber-400 text-slate-950 px-1.5 py-0.2 rounded font-mono">
                                SEDANG AKTIF
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500 block font-mono truncate max-w-[200px]">
                            {user.email}
                          </span>
                          <span className="text-[11px] text-slate-600 block font-mono font-semibold">
                            {user.phone || '—'}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border font-mono ${roleConfig.badge}`}>
                        <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>{roleShort(user.role)}</span>
                      </span>
                      {(user.roles ?? []).filter((r) => r.roleId !== roleIdOf(user.role)).length > 0 && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {(user.roles ?? [])
                            .filter((r) => r.roleId !== roleIdOf(user.role))
                            .map((r, index) => (
                              <span
                                key={`${r.roleId}-${r.scopeId ?? 'g'}-${index}`}
                                title={`${r.roleName} · ${r.scopeType}${
                                  r.scopeId ? ` ${r.scopeId}` : ''
                                }${r.validTo ? ` · tamat ${r.validTo}` : ' · kekal'}`}
                                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                                  r.kategori === 'LANTIKAN'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-slate-200 bg-slate-50 text-slate-600'
                                }`}
                              >
                                + {roleShort(r.roleId)}
                                {(() => {
                                  const hari = hariKeTamat(r.validTo);
                                  return hari !== null && hari >= 0 && hari <= HARI_AMARAN_LUPUT
                                    ? ` ⏳${hari}h`
                                    : '';
                                })()}
                              </span>
                            ))}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[10px] font-bold">
                        {user.dept}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      {(user.lokasiDiselia ?? []).length > 0 ? (
                        <div className="space-y-1">
                          {(user.lokasiDiselia ?? []).slice(0, 2).map((lokasi) => (
                            <div
                              key={lokasi.id}
                              className="flex items-start gap-1.5 text-cyan-800 font-medium text-[11px]"
                              title={`${lokasi.kodRuang} · ${lokasi.nama}`}
                            >
                              <Building2 className="w-3.5 h-3.5 text-cyan-600 shrink-0 mt-0.5" />
                              <span className="min-w-0">
                                <span className="block truncate max-w-[170px]">{lokasi.nama}</span>
                                <span className="block font-mono text-[9px] text-cyan-600/80 truncate max-w-[170px]">
                                  {lokasi.kodRuang}
                                </span>
                              </span>
                            </div>
                          ))}
                          {(user.lokasiDiselia ?? []).length > 2 && (
                            <span className="inline-block font-mono text-[9px] font-bold text-slate-500">
                              +{(user.lokasiDiselia ?? []).length - 2} lokasi lagi
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 italic text-[11px]">
                          Pemeriksaan Silang &amp; Am
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                        (user.status || 'Aktif') === 'Aktif'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : (user.status === 'Cuti')
                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${
                          (user.status || 'Aktif') === 'Aktif' ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}></span>
                        <span>{user.status || 'Aktif'}</span>
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => onView(user)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
                          title="Lihat Profil Lengkap"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {bolehKemaskiniPegawai(user.dept) && (
                          <button
                            onClick={() => onEdit(user)}
                            className="p-1.5 rounded-lg text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition"
                            title="Kemaskini Maklumat Pegawai"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}

                        {canManage && (
                          <button
                            onClick={() => onDelete(user)}
                            disabled={isCurrentActive}
                            className={`p-1.5 rounded-lg transition ${
                              isCurrentActive
                                ? 'text-slate-300 cursor-not-allowed'
                                : 'text-rose-500 hover:text-rose-700 hover:bg-rose-50'
                            }`}
                            title={isCurrentActive ? 'Tidak boleh memadam akaun aktif' : 'Padam Pegawai'}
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

      <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2">
        <span className="font-mono text-[11px]">
          Direktori disegerak dengan pangkalan data Cloudflare D1 &bull; 1PP AM 2.4
        </span>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>Aktif: {users.filter((u) => (u.status || 'Aktif') === 'Aktif').length}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500"></span>
            <span>Cuti: {users.filter((u) => u.status === 'Cuti').length}</span>
          </span>
          <span className="font-bold text-slate-800">
            Jumlah: {users.length} Pegawai
          </span>
        </div>
      </div>
    </div>
  );
}

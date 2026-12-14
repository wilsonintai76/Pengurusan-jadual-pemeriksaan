import React, { useEffect, useState, useMemo } from 'react';
import { Users, Search, Plus, X, FileSpreadsheet, ArrowUpDown } from 'lucide-react';
import { useDepartments } from '@/lib/useReferenceData';
import { UserSession, SystemRole, DepartmentInfo, LocationInfo, RoleAssignment } from '@/lib/types';
import type { IssuedCredentials, OfficerAccess, NewOfficerInput } from '@/lib/dataApi';
import { ApiError, dataApi } from '@/lib/dataApi';
import { JAWATAN_ROLES, ROLE_LABELS, ROLE_LABELS_JAWATAN, normalizeRole, roleShort, BELUM_DILANTIK } from '@/lib/systemRoles';
import { rancangPenamatanLantikan } from '@/lib/perananLokasi';
import { ROLE_CONFIG, DEFAULT_ROLE_CONFIG } from '@/lib/roleConfig';
import { PERANAN_BOLEH_DITANDA, tamatLalaiPemeriksa } from '@/lib/perananTanda';
import { HARI_AMARAN_LUPUT, lantikanHampirLuput } from '@/lib/lantikan';
import PerananLantikanPanel from './direktori/PerananLantikanPanel';
import HapusPegawaiDialog from './direktori/HapusPegawaiDialog';
import DaftarPegawaiDialog, { type PegawaiFormData } from './direktori/DaftarPegawaiDialog';
import KemaskiniPegawaiDialog from './direktori/KemaskiniPegawaiDialog';
import ButiranPegawaiDialog from './direktori/ButiranPegawaiDialog';
import DirektoriPegawaiTable from './direktori/DirektoriPegawaiTable';

const hariIni = () => new Date().toISOString().slice(0, 10);

/** Tamatkan lantikan; `ALREADY_ENDED` (409) dianggap berjaya supaya simpan boleh diulang. */
const tamatkanLantikan = async (id: string) => {
  try {
    await dataApi.roleAssignments.end(id);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'ALREADY_ENDED') throw error;
  }
};

/** Semua peranan aktif pegawai — tiada pemisahan jawatan/lantikan lagi. */
const lantikanPegawai = (user: UserSession) => user.roles ?? [];

const adaLantikan = (user: UserSession, roleId: string) =>
  (user.roles ?? []).some((r) => r.roleId === roleId);

/**
 * Lokasi yang diselia pegawai — diterbitkan daripada lantikan PENYELIA_LOKASI dan penjaga
 * lokasi KEW.PA-7, iaitu sumber yang sama dengan Direktori Lokasi. Tiada medan teks bebas.
 */
const ringkasLokasiDiselia = (user: UserSession): string =>
  (user.lokasiDiselia ?? []).map((lokasi) => `${lokasi.kodRuang} ${lokasi.nama}`).join('; ');

interface DirektoriSectionProps {
  currentUser?: UserSession | null;
  users?: UserSession[];
  /** Pendaftaran hanya untuk pentadbir: Worker menjana nama pengguna & kata laluan. */
  /**
   * `credentials` null bermaksud pegawai itu sudah ada dalam direktori —
   * kredensial sedia ada dikekalkan (tiada akaun pendua dicipta).
   */
  onCreateOfficer?: (
    input: NewOfficerInput
  ) => Promise<{ officer: UserSession; credentials: IssuedCredentials | null; existing?: boolean }>;
  onResetCredentials?: (user: UserSession) => Promise<IssuedCredentials>;
  /** Tetapkan jawatan utama (memerlukan lantikan aktif bagi peranan itu). */
  onSetPrimaryRole?: (user: UserSession, roleId: string) => Promise<void>;
  onUpdateUser?: (user: UserSession) => void;
  onDeleteUser?: (userEmail: string) => void;
  canManage?: boolean;
  /**
   * Jabatan yang boleh didaftar/dikemas kini oleh PPAJ/PPAU (skop lantikan sendiri).
   * Pentadbir Sistem tidak memerlukan senarai ini.
   */
  jabatanDiurus?: string[];
  /** Senarai jabatan & lokasi untuk pengurusan lantikan (sub-tab). */
  departments?: DepartmentInfo[];
  locations?: LocationInfo[];
  /** Dipanggil selepas lantikan berubah supaya App memuat semula data. */
  onRolesChanged?: () => void;
}

export default function DirektoriSection({
  currentUser,
  users = [],
  onCreateOfficer,
  onResetCredentials,
  onSetPrimaryRole,
  onUpdateUser,
  onDeleteUser,
  canManage = false,
  jabatanDiurus = [],
  departments: departmentsProp,
  locations = [],
  onRolesChanged,
}: DirektoriSectionProps) {
  /** PPAJ/PPAU boleh urus pegawai jabatan sendiri (daftar/kemaskini sahaja). */
  const bolehDaftarPegawai = canManage || jabatanDiurus.length > 0;
  const bolehKemaskiniPegawai = (dept?: string) =>
    canManage || (Boolean(dept) && jabatanDiurus.includes(String(dept)));

  const [issued, setIssued] = useState<IssuedCredentials | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [issuedFor, setIssuedFor] = useState<string>('');
  const referenceDepartments = useDepartments();
  const departments = departmentsProp ?? referenceDepartments;
  const [activeSubTab] = useState<'crudTable' | 'roles'>('crudTable');
  
  // Search and filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('SEMUA');
  const [deptFilter, setDeptFilter] = useState('SEMUA');
  const [statusFilter, setStatusFilter] = useState('SEMUA');
  // Penapis berasaskan PBAC: lantikan aktif, skop & tempoh sah
  const [capaianFilter, setCapaianFilter] = useState<
    'SEMUA' | 'PENTADBIR' | 'PEMERIKSA' | 'PENYELIA' | 'TANPA_PERANAN' | 'AKAN_LUPUT'
  >('SEMUA');
  const [sortBy, setSortBy] = useState<'name' | 'dept' | 'role' | 'grade'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Modal states
  const [showAddModal, setShowAddModal] = useState(false);
  /** Nama pegawai yang baru didaftarkan melalui modal ini (kekalkan borang untuk rujukan). */
  const [pegawaiDidaftar, setPegawaiDidaftar] = useState('');
  const [notaSedia, setNotaSedia] = useState('');
  const [editingUser, setEditingUser] = useState<UserSession | null>(null);
  const [viewingUser, setViewingUser] = useState<UserSession | null>(null);
  const [deletingUser, setDeletingUser] = useState<UserSession | null>(null);

  // Tab dalam dialog pegawai: Maklumat | Peranan (tick)
  const [tabDialog, setTabDialog] = useState<'maklumat' | 'peranan'>('maklumat');

  // Penandaan peranan terus dalam dialog (tulis ke role_assignments)
  const [lantikanSedia, setLantikanSedia] = useState<RoleAssignment[]>([]);
  const [perananTanda, setPerananTanda] = useState<Record<string, boolean>>({});
  const [ppMula, setPpMula] = useState(hariIni());
  const [ppTamat, setPpTamat] = useState('');
  /**
   * Lokasi bagi peranan ber-skop LOCATION (PENYELIA_LOKASI, PEMANTAU) — satu pegawai
   * boleh memegang berbilang lokasi (cth. penyelia kolej kediaman: 300+ lokasi).
   */
  const [lokasiPeranan, setLokasiPeranan] = useState<Record<string, string[]>>({});
  const [ralatPeranan, setRalatPeranan] = useState('');

  // Capaian berkesan (PBAC) bagi pegawai yang sedang dilihat
  const [akses, setAkses] = useState<OfficerAccess | null>(null);
  const [aksesLoading, setAksesLoading] = useState(false);
  const [aksesError, setAksesError] = useState('');

  useEffect(() => {
    if (!viewingUser) {
      setAkses(null);
      setAksesError('');
      return;
    }

    let dibatalkan = false;
    const identifier = viewingUser.id || viewingUser.email;
    setAkses(null);
    setAksesError('');
    setAksesLoading(true);

    dataApi.officers
      .access(identifier)
      .then((hasil) => {
        if (!dibatalkan) setAkses(hasil);
      })
      .catch((error: unknown) => {
        if (!dibatalkan) setAksesError((error as Error).message || 'Capaian gagal dibaca.');
      })
      .finally(() => {
        if (!dibatalkan) setAksesLoading(false);
      });

    return () => {
      dibatalkan = true;
    };
  }, [viewingUser]);

  // Form state for Add/Edit
  const [formData, setFormData] = useState<PegawaiFormData>({
    name: '',
    email: '',
    dept: '',
    role: '' as SystemRole | '',
    grade: '',
    phone: '',
    ext: '',
    status: 'Aktif' as 'Aktif' | 'Cuti' | 'Tidak Aktif',
  });

  const [formError, setFormError] = useState('');

  /** Lokasi untuk pemilih peranan — jabatan pegawai diutamakan, seluruh direktori kekal boleh dicari. */
  const lokasiUntukPeranan = useMemo(() => {
    const senarai = locations ?? [];
    const dept = formData.dept;
    return [...senarai].sort((a, b) => Number(b.jabatan === dept) - Number(a.jabatan === dept));
  }, [locations, formData.dept]);

  const copyToClipboard = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // penyemak imbas menyekat clipboard — nilai masih kelihatan pada skrin
    }
  };

  const resetPerananTanda = () => {
    setLantikanSedia([]);
    setPerananTanda({});
    setPpMula(hariIni());
    setPpTamat('');
    setLokasiPeranan({});
    setRalatPeranan('');
  };

  /** Baca lantikan aktif pegawai dan tandakan kotak yang berkaitan. */
  const muatLantikan = async (user: UserSession) => {
    const identifier = user.id || user.email;
    try {
      const senarai = await dataApi.roleAssignments.list({ officerId: identifier });
      const aktif = senarai.filter((item) => item.status === 'AKTIF');
      setLantikanSedia(aktif);

      const tanda: Record<string, boolean> = {};
      aktif.forEach((item) => {
        tanda[item.roleId] = true;
      });
      setPerananTanda(tanda);

      const pp = aktif.find((item) => item.roleId === 'PEMERIKSA');
      setPpMula(pp?.validFrom ?? hariIni());
      setPpTamat(pp?.validTo ?? '');

      const petaLokasi: Record<string, string[]> = {};
      aktif.forEach((item) => {
        if (item.scopeType !== 'LOCATION' || !item.scopeId) return;
        petaLokasi[item.roleId] = [...(petaLokasi[item.roleId] ?? []), item.scopeId];
      });
      setLokasiPeranan(petaLokasi);
    } catch {
      // Senarai lantikan gagal dibaca — borang maklumat masih boleh disimpan.
    }
  };

  const togglePeranan = (roleId: string) => {
    setRalatPeranan('');
    setPerananTanda((prev) => {
      const baharu = { ...prev, [roleId]: !prev[roleId] };
      if (roleId === 'PEMERIKSA' && baharu[roleId] && !ppTamat) {
        setPpTamat(tamatLalaiPemeriksa(ppMula));
      }
      return baharu;
    });
  };

  /**
   * Selaraskan `role_assignments` dengan kotak yang ditanda:
   * tamatkan yang tidak ditanda / berubah, cipta yang baharu.
   */
  const simpanPeranan = async (
    officerId: string,
    jabatan: string,
    jabatanLama?: string
  ): Promise<boolean> => {
    if (perananTanda.PEMERIKSA && !ppMula) {
      setRalatPeranan('Sila tetapkan tarikh lantikan Pegawai Pemeriksa.');
      return false;
    }
    const perananLokasi = PERANAN_BOLEH_DITANDA.filter(
      (opsi) => opsi.scope === 'LOCATION' && perananTanda[opsi.id]
    );
    const lokasiTiada = perananLokasi.find((opsi) => (lokasiPeranan[opsi.id] ?? []).length === 0);
    if (lokasiTiada) {
      setRalatPeranan(`Sila pilih sekurang-kurangnya satu lokasi bagi ${lokasiTiada.ringkas}.`);
      return false;
    }

    // Pertukaran jabatan menjadikan skop lama tidak sah — lantikan berjabatan mesti dicipta semula.
    const jabatanBerubah = Boolean(jabatanLama && jabatanLama !== jabatan);
    const berubah = (sedia: RoleAssignment, roleId: string) => {
      const opsi = PERANAN_BOLEH_DITANDA.find((item) => item.id === roleId);
      if (jabatanBerubah && opsi?.scope === 'DEPARTMENT') return true;
      if (roleId === 'PEMERIKSA') return sedia.validFrom !== ppMula || (sedia.validTo ?? '') !== ppTamat;
      return false;
    };

    const skopPeranan = (roleId: string) =>
      PERANAN_BOLEH_DITANDA.find((opsi) => opsi.id === roleId)?.scope;
    const rancangan = rancangPenamatanLantikan(
      lantikanSedia.map((item) => ({
        id: item.id,
        roleId: item.roleId,
        scopeId: item.scopeId ?? null,
      })),
      perananTanda,
      Object.fromEntries(
        perananLokasi.map((opsi) => [
          opsi.id,
          perananTanda[opsi.id] ? lokasiPeranan[opsi.id] ?? [] : [],
        ])
      ),
      {
        skop: skopPeranan,
        berubah: (item) => {
          const sedia = lantikanSedia.find((a) => a.id === item.id);
          return sedia ? berubah(sedia, item.roleId) : false;
        },
      }
    );
    for (const lantikanId of rancangan.tamat) {
      await tamatkanLantikan(lantikanId);
    }
    for (const tambah of rancangan.tambah) {
      await dataApi.roleAssignments.create({
        officerId,
        role: tambah.roleId,
        scopeType: 'LOCATION',
        scopeId: tambah.scopeId,
        notes: 'Ditetapkan melalui Direktori Pegawai',
      });
    }

    for (const opsi of PERANAN_BOLEH_DITANDA) {
      if (!perananTanda[opsi.id] || opsi.scope === 'LOCATION') continue;

      const sedia = lantikanSedia.find((item) => item.roleId === opsi.id);
      if (sedia && !berubah(sedia, opsi.id)) continue;

      await dataApi.roleAssignments.create({
        officerId,
        role: opsi.id,
        scopeType: opsi.scope,
        scopeId: opsi.scope === 'DEPARTMENT' ? jabatan : undefined,
        validFrom: opsi.id === 'PEMERIKSA' ? ppMula : undefined,
        validTo: opsi.id === 'PEMERIKSA' ? ppTamat || undefined : undefined,
        notes: 'Ditetapkan melalui Direktori Pegawai',
      });
    }

    return true;
  };

  // Open add modal
  const handleOpenAddModal = () => {
    setIssued(null);
    setIssuedFor('');
    setPegawaiDidaftar('');
    setNotaSedia('');
    resetPerananTanda();
    setTabDialog('maklumat');
    setFormData({
      name: '',
      email: '',
      dept: departments[0]?.id ?? '',
      role: '',
      grade: '',
      phone: '',
      ext: '',
      status: 'Aktif',
    });
    setFormError('');
    setShowAddModal(true);
  };

  // Open edit modal
  const handleOpenEditModal = (user: UserSession) => {
    setEditingUser(user);
    setTabDialog('maklumat');
    resetPerananTanda();
    void muatLantikan(user);
    setFormData({
      name: user.name,
      email: user.email,
      dept: user.dept,
      role: (ROLE_LABELS_JAWATAN.includes(user.role as SystemRole) ? user.role : '') as SystemRole | '',
      grade: user.grade || '',
      phone: user.phone || '',
      ext: user.ext || '',
      status: (user.status || 'Aktif') as 'Aktif' | 'Cuti' | 'Tidak Aktif',
    });
    setFormError('');
  };

  // Submit Add — Worker menjana nama pengguna & kata laluan sementara
  const handleSaveNewUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!formData.name.trim()) {
      setFormError('Sila masukkan nama penuh pegawai.');
      return;
    }
    if (!formData.dept) {
      setFormError('Sila pilih jabatan / unit.');
      return;
    }
    if (!onCreateOfficer) {
      setFormError('Pendaftaran pegawai hanya boleh dibuat oleh Pentadbir Sistem.');
      return;
    }

    const email = formData.email.trim().toLowerCase();
    if (email && !email.includes('@')) {
      setFormError('Sila masukkan emel rasmi yang sah atau biarkan kosong.');
      return;
    }

    setFormError('');
    setNotaSedia('');
    setPegawaiDidaftar('');
    setIsSaving(true);
    try {
      const { officer, credentials, existing } = await onCreateOfficer({
        nama: formData.name.trim(),
        dept: formData.dept,
        role: formData.role || undefined,
        gred: formData.grade.trim() || undefined,
        telefon: formData.phone.trim() || undefined,
        sambungan: formData.ext.trim() || undefined,
        emel: email || undefined,
      });

      // Tanda peranan yang dipilih — untuk pegawai baharu DAN sedia ada (cth. tambah
      // KJ/KU pada pegawai yang sudah ada). Dalam aliran tambah, `lantikanSedia` kosong,
      // jadi hanya peranan yang ditanda dicipta (tiada lantikan sedia ada ditamatkan).
      const adaTanda = PERANAN_BOLEH_DITANDA.some((opsi) => perananTanda[opsi.id]);
      if (adaTanda) {
        try {
          await simpanPeranan(officer.id || officer.email, formData.dept);
          // Lantikan baharu (cth. KJ/KU) mengubah Ketua Jabatan dalam Direktori Jabatan.
          onRolesChanged?.();
        } catch (error) {
          setRalatPeranan((error as Error).message || 'Peranan gagal ditetapkan.');
        }
      }

      if (credentials) {
        setIssued(credentials);
        setIssuedFor(`${officer.name} (${officer.dept})`);
      }

      // Kekalkan data borang: pengguna boleh menyemak apa yang telah didaftarkan.
      // Borang dikosongkan hanya apabila "Daftar Pegawai Lain" ditekan.
      if (existing) {
        setNotaSedia(
          `${officer.name} sudah ada dalam direktori — rekod sedia ada digunakan (tiada akaun pendua dicipta).`
        );
      } else {
        setPegawaiDidaftar(`${officer.name} (${officer.dept})`);
      }
    } catch (error) {
      setFormError((error as Error).message || 'Pendaftaran pegawai gagal.');
    } finally {
      setIsSaving(false);
    }
  };

  // Jana semula kata laluan sementara
  const handleResetCredentials = async (user: UserSession) => {
    if (!onResetCredentials || isSaving) return;
    setFormError('');
    setIsSaving(true);
    try {
      const credentials = await onResetCredentials(user);
      setIssued(credentials);
      setIssuedFor(`${user.name} (${user.dept})`);
    } catch (error) {
      setFormError((error as Error).message || 'Gagal menjana kata laluan.');
    } finally {
      setIsSaving(false);
    }
  };
  // Tetapkan jawatan utama
  const handleSetPrimary = async (user: UserSession, roleId: string) => {
    if (!onSetPrimaryRole || isSaving) return;
    setFormError('');
    setIsSaving(true);
    try {
      await onSetPrimaryRole(user, roleId);
      setViewingUser(null);
    } catch (error) {
      setFormError((error as Error).message || 'Gagal menetapkan jawatan utama.');
    } finally {
      setIsSaving(false);
    }
  };

  // Submit Edit
  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!formData.name.trim()) {
      setFormError('Sila masukkan nama penuh pegawai.');
      return;
    }
    if (perananTanda.PEMERIKSA && !ppMula) {
      setRalatPeranan('Sila tetapkan tarikh lantikan Pegawai Pemeriksa.');
      setTabDialog('peranan');
      return;
    }
    const lokasiTiada = PERANAN_BOLEH_DITANDA.filter(
      (opsi) => opsi.scope === 'LOCATION' && perananTanda[opsi.id]
    ).find((opsi) => (lokasiPeranan[opsi.id] ?? []).length === 0);
    if (lokasiTiada) {
      setRalatPeranan(`Sila pilih sekurang-kurangnya satu lokasi bagi ${lokasiTiada.ringkas}.`);
      setTabDialog('peranan');
      return;
    }

    const updated: UserSession = {
      ...editingUser,
      name: formData.name.trim(),
      dept: formData.dept,
      // Peranan diuruskan melalui tick (role_assignments) — label paparan tidak diubah di sini.
      role: editingUser.role,
      grade: formData.grade.trim(),
      phone: formData.phone.trim() || undefined,
      ext: formData.ext.trim() || undefined,
      status: formData.status,
    };

    if (onUpdateUser) {
      onUpdateUser(updated);
    }

    try {
      await simpanPeranan(editingUser.id || editingUser.email, formData.dept, editingUser.dept);
      onRolesChanged?.();
    } catch (error) {
      setRalatPeranan((error as Error).message || 'Peranan gagal dikemas kini.');
      setTabDialog('peranan');
      return;
    }

    setEditingUser(null);
  };

  // Confirm Delete
  const handleConfirmDelete = () => {
    if (!deletingUser) return;
    if (onDeleteUser) {
      onDeleteUser(deletingUser.email);
    }
    setDeletingUser(null);
  };

  // Export to CSV
  const handleExportCSV = () => {
    let csv = 'Bil,Nama Pegawai,Emel,Jabatan,Peranan Utama,Peranan & Skop,Tarikh Luput Terdekat,Gred,Telefon,Sambungan,Skop Tugas/Bilik,Status\n';
    filteredUsers.forEach((u, i) => {
      const scope = ringkasLokasiDiselia(u) || '-';
      const lantikan =
        lantikanPegawai(u)
          .map(
            (r) =>
              `${roleShort(r.roleId)}${
                r.scopeType === 'GLOBAL' ? '' : ` (${r.scopeType}${r.scopeId ? ` ${r.scopeId}` : ''})`
              }`
          )
          .join('; ') || '-';
      const luput =
        lantikanPegawai(u)
          .map((r) => r.validTo)
          .filter((d): d is string => Boolean(d))
          .sort()[0] ?? 'kekal';
      csv += `${i + 1},"${u.name}","${u.email}","${u.dept}","${u.role}","${lantikan}","${luput}","${u.grade || ''}","${u.phone || ''}","${u.ext || ''}","${scope}","${u.status || 'Aktif'}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Direktori_Pegawai_POLIKU_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Kiraan lantikan & pegawai berbilang peranan
  const appointedInspectors = useMemo(
    () =>
      users.filter((user) => (user.roles ?? []).some((r) => r.roleId === 'PEMERIKSA')).length,
    [users]
  );

  const multiRoleCount = useMemo(
    () => users.filter((user) => (user.roles ?? []).length > 1).length,
    [users]
  );

  /** Kiraan pegawai mengikut jenis lantikan aktif (asas penapis PBAC). */
  const capaianCounts = useMemo(
    () => ({
      pentadbir: users.filter((u) => adaLantikan(u, 'PENTADBIR_SISTEM')).length,
      pemeriksa: users.filter((u) => adaLantikan(u, 'PEMERIKSA')).length,
      penyelia: users.filter((u) => adaLantikan(u, 'PENYELIA_LOKASI')).length,
      tanpaPeranan: users.filter((u) => lantikanPegawai(u).length === 0).length,
      akanLuput: users.filter((u) => lantikanHampirLuput(u)).length,
    }),
    [users]
  );

  // Count by roles
  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = ROLE_LABELS.reduce<Record<string, number>>(
      (acc, label) => ({ ...acc, [label]: 0 }),
      {}
    );
    users.forEach((u) => {
      const label = normalizeRole(u.role);
      counts[label] = (counts[label] ?? 0) + 1;
    });
    return counts;
  }, [users]);

  // Filtered & sorted users
  const filteredUsers = users
    .filter((u) => {
      const matchesQuery = 
        u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.dept.toLowerCase().includes(searchQuery.toLowerCase()) ||
        ringkasLokasiDiselia(u).toLowerCase().includes(searchQuery.toLowerCase()) ||
        (u.ext && u.ext.includes(searchQuery));

      const matchesRole = roleFilter === 'SEMUA' || normalizeRole(u.role) === roleFilter;
      const matchesDept = deptFilter === 'SEMUA' || u.dept === deptFilter;
      const matchesStatus = statusFilter === 'SEMUA' || (u.status || 'Aktif') === statusFilter;
      const matchesCapaian =
        capaianFilter === 'SEMUA'
          ? true
          : capaianFilter === 'PENTADBIR'
            ? adaLantikan(u, 'PENTADBIR_SISTEM')
            : capaianFilter === 'PEMERIKSA'
              ? adaLantikan(u, 'PEMERIKSA')
              : capaianFilter === 'PENYELIA'
                ? adaLantikan(u, 'PENYELIA_LOKASI')
                : capaianFilter === 'TANPA_PERANAN'
                  ? lantikanPegawai(u).length === 0
                  : lantikanHampirLuput(u);

      return matchesQuery && matchesRole && matchesDept && matchesStatus && matchesCapaian;
    })
    .slice()
    .sort((a, b) => {
      let comparison = 0;
      if (sortBy === 'name') {
        comparison = a.name.localeCompare(b.name);
      } else if (sortBy === 'dept') {
        comparison = a.dept.localeCompare(b.dept);
      } else if (sortBy === 'role') {
        comparison = a.role.localeCompare(b.role);
      } else if (sortBy === 'grade') {
        comparison = (a.grade || '').localeCompare(b.grade || '');
      }
      return sortOrder === 'asc' ? comparison : -comparison;
    });

  const activeFiltersCount = 
    (roleFilter !== 'SEMUA' ? 1 : 0) + 
    (deptFilter !== 'SEMUA' ? 1 : 0) + 
    (statusFilter !== 'SEMUA' ? 1 : 0) + 
    (capaianFilter !== 'SEMUA' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  /**
   * Panel penandaan peranan (checkbox) — dikongsi oleh dialog daftar & kemaskini.
   * Skop ditetapkan automatik mengikut polisi; Pemeriksa perlu tarikh, PL perlu lokasi.
   */
  const renderPerananTanda = () => (
    <PerananLantikanPanel
      perananTanda={perananTanda}
      lantikanSedia={lantikanSedia}
      ppMula={ppMula}
      ppTamat={ppTamat}
      onPpMulaChange={setPpMula}
      onPpTamatChange={setPpTamat}
      lokasiUntukPeranan={lokasiUntukPeranan}
      lokasiPeranan={lokasiPeranan}
      onTukarLokasi={(roleId, senarai) =>
        setLokasiPeranan((prev) => ({ ...prev, [roleId]: senarai }))
      }
      ralatPeranan={ralatPeranan}
      onToggle={togglePeranan}
    />
  );

  return (
    <div className="space-y-6">
      
      {/* 1. Header & Quick Actions */}
      <div className="bg-white rounded-xl p-5 sm:p-6 border border-slate-200 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
              <Users className="w-3.5 h-3.5 text-indigo-600" />
              <span>Pengurusan Pengguna Berpusat (CRUD Direktori)</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Direktori Pegawai POLIKU
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                {users.length} pegawai
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                {appointedInspectors} dilantik PP
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                {multiRoleCount} berbilang peranan
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 max-w-3xl leading-relaxed">
              Pusat pendaftaran, kemaskini maklumat pegawai, dan pemetaan peranan tadbir urus aset alih kerajaan berpandukan tatacara 1PP AM 2.4. Akaun pegawai hanya didaftarkan oleh Pentadbir Sistem; nama pengguna dan kata laluan sementara dijana automatik oleh Worker.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={handleExportCSV}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition flex items-center gap-2 shadow-2xs"
              title="Muat Turun Direktori dalam Format Fail CSV"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Eksport CSV</span>
            </button>

            {bolehDaftarPegawai && (
              <button
                onClick={handleOpenAddModal}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition flex items-center gap-2 shadow-xs"
                title="Akaun pegawai didaftarkan oleh Pentadbir Sistem atau PPAJ/PPAU (jabatan sendiri) — kredensial dijana automatik"
              >
                <Plus className="w-4 h-4 text-amber-400" />
                <span>Daftar Pegawai Baru</span>
              </button>
            )}
          </div>
        </div>

        {/* 2. KPI Peranan (bilangan pegawai yang memegang setiap peranan) */}
        <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {JAWATAN_ROLES.map((jawatan) => {
            const count = roleCounts[jawatan.label] || 0;
            const cfg = ROLE_CONFIG[jawatan.id] ?? DEFAULT_ROLE_CONFIG;
            const isSelected = roleFilter === jawatan.label;

            return (
              <button
                key={jawatan.id}
                onClick={() => setRoleFilter(isSelected ? 'SEMUA' : jawatan.label)}
                className={`p-2.5 rounded-2xl border text-left transition flex flex-col justify-between gap-1.5 ${
                  isSelected ? 'ring-2 ring-slate-900 shadow-xs' : 'hover:border-slate-300'
                } ${cfg.bg} ${cfg.border}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-tight text-slate-600 font-mono truncate">
                    {jawatan.short}
                  </span>
                  <span className={`text-xs font-mono font-extrabold px-1.5 py-0.2 rounded-md ${cfg.badge}`}>
                    {count}
                  </span>
                </div>
                <span className="text-[11px] font-bold text-slate-900 leading-tight">
                  {jawatan.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Jadual Direktori — peranan ditanda terus dalam borang pegawai */}
      <div className="flex border-b border-slate-200">
        <button
          className="px-5 py-3 text-xs sm:text-sm border-b-2 border-slate-900 text-slate-950 font-extrabold transition flex items-center gap-2"
        >
          <Users className="w-4 h-4" />
          <span>Jadual Direktori Pegawai (CRUD)</span>
          <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-800 font-mono">
            {filteredUsers.length}
          </span>
        </button>
      </div>

      {activeSubTab === 'crudTable' && (
        <div className="space-y-4">
          
          {/* Filter & Search Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              
              {/* Search input */}
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, emel, no. tel bimbit, atau bilik jagaan..."
                  className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-900 transition"
                />
                {searchQuery && (
                  <button 
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Role filter */}
              <div className="md:col-span-3">
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-900 font-medium text-slate-700"
                >
                  <option value="SEMUA">Semua Peranan</option>
                  {ROLE_LABELS_JAWATAN.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                  <option value={BELUM_DILANTIK}>{BELUM_DILANTIK}</option>
                </select>
              </div>

              {/* Department filter */}
              <div className="md:col-span-2">
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-900 font-medium text-slate-700 font-mono"
                >
                  <option value="SEMUA">Semua Jabatan</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.id}</option>
                  ))}
                </select>
              </div>

              {/* Status filter */}
              <div className="md:col-span-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-900 font-medium text-slate-700"
                >
                  <option value="SEMUA">Semua Status</option>
                  <option value="Aktif">Aktif</option>
                  <option value="Cuti">Cuti</option>
                  <option value="Tidak Aktif">Tidak Aktif</option>
                </select>
              </div>

            </div>

            {/* Penapis Capaian PBAC — lantikan, skop & tempoh sah */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                Capaian PBAC
              </span>
              {([
                { id: 'SEMUA', label: 'Semua', count: users.length, tone: 'slate' },
                { id: 'PENTADBIR', label: 'Pentadbir Sistem', count: capaianCounts.pentadbir, tone: 'rose' },
                { id: 'PEMERIKSA', label: 'Pegawai Pemeriksa', count: capaianCounts.pemeriksa, tone: 'emerald' },
                { id: 'PENYELIA', label: 'Penyelia Lokasi', count: capaianCounts.penyelia, tone: 'cyan' },
                { id: 'TANPA_PERANAN', label: 'Tiada peranan', count: capaianCounts.tanpaPeranan, tone: 'slate' },
                { id: 'AKAN_LUPUT', label: `Luput ≤ ${HARI_AMARAN_LUPUT} hari`, count: capaianCounts.akanLuput, tone: 'amber' },
              ] as const).map((chip) => {
                const active = capaianFilter === chip.id;
                const tones: Record<string, string> = {
                  slate: 'border-slate-200 bg-slate-50 text-slate-700',
                  rose: 'border-rose-200 bg-rose-50 text-rose-700',
                  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
                  cyan: 'border-cyan-200 bg-cyan-50 text-cyan-700',
                  amber: 'border-amber-200 bg-amber-50 text-amber-800',
                };
                return (
                  <button
                    key={chip.id}
                    onClick={() => setCapaianFilter(active ? 'SEMUA' : chip.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
                        : `${tones[chip.tone]} hover:border-slate-400`
                    }`}
                    title={`Tapis ${chip.label.toLowerCase()} (${chip.count} pegawai)`}
                  >
                    <span>{chip.label}</span>
                    <span
                      className={`rounded px-1 font-mono ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                      }`}
                    >
                      {chip.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active filters indicators & Sort controls */}
            <div className="flex flex-wrap items-center justify-between text-xs pt-2 border-t border-slate-100 gap-2">
              <div className="flex items-center gap-2 text-slate-500">
                <span>Memaparkan <strong className="text-slate-900 font-mono">{filteredUsers.length}</strong> daripada <strong className="text-slate-900 font-mono">{users.length}</strong> pegawai</span>
                {activeFiltersCount > 0 && (
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setRoleFilter('SEMUA');
                      setDeptFilter('SEMUA');
                      setStatusFilter('SEMUA');
                      setCapaianFilter('SEMUA');
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:text-rose-700 underline font-mono ml-2"
                  >
                    Set Semula ({activeFiltersCount} penapis)
                  </button>
                )}
              </div>

              {/* Sort By controls */}
              <div className="flex items-center gap-2 text-slate-600">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-[11px] font-medium">Susun:</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="py-1 px-2 text-xs bg-slate-100 border border-slate-200 rounded-lg text-slate-800 font-medium"
                >
                  <option value="name">Nama Pegawai</option>
                  <option value="dept">Jabatan</option>
                  <option value="role">Peranan Utama</option>
                  <option value="grade">Gred</option>
                </select>
                <button
                  onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
                  className="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[11px]"
                  title="Tukar tertib susunan"
                >
                  {sortOrder === 'asc' ? 'A → Z' : 'Z → A'}
                </button>
              </div>
            </div>
          </div>

          <DirektoriPegawaiTable
            users={users}
            filteredUsers={filteredUsers}
            currentUser={currentUser ?? null}
            canManage={canManage}
            bolehKemaskiniPegawai={bolehKemaskiniPegawai}
            onView={setViewingUser}
            onEdit={handleOpenEditModal}
            onDelete={setDeletingUser}
          />
        </div>
      )}

      {showAddModal && (
        <DaftarPegawaiDialog
          formData={formData}
          departments={departments}
          formError={formError}
          notaSedia={notaSedia}
          pegawaiDidaftar={pegawaiDidaftar}
          issued={issued}
          issuedFor={issuedFor}
          isSaving={isSaving}
          rolePanel={renderPerananTanda()}
          adaPerananDitanda={PERANAN_BOLEH_DITANDA.some((opsi) => perananTanda[opsi.id])}
          onFormChange={(patch) => setFormData((semasa) => ({ ...semasa, ...patch }))}
          onSubmit={handleSaveNewUser}
          onCopy={copyToClipboard}
          onTutup={() => {
            setShowAddModal(false);
            setIssued(null);
            setIssuedFor('');
            setPegawaiDidaftar('');
            resetPerananTanda();
          }}
          onSelesaiSelepasDaftar={() => {
            setShowAddModal(false);
            setIssued(null);
            setIssuedFor('');
            setPegawaiDidaftar('');
            setNotaSedia('');
            resetPerananTanda();
          }}
          onDaftarLain={() => {
            setIssued(null);
            setIssuedFor('');
            setPegawaiDidaftar('');
            setNotaSedia('');
            setFormError('');
            resetPerananTanda();
            setFormData({
              name: '',
              email: '',
              dept: departments[0]?.id ?? '',
              role: '',
              grade: '',
              phone: '',
              ext: '',
              status: 'Aktif',
            });
          }}
        />
      )}

      {editingUser && (
        <KemaskiniPegawaiDialog
          pegawai={editingUser}
          formData={formData}
          departments={departments}
          formError={formError}
          tabDialog={tabDialog}
          rolePanel={renderPerananTanda()}
          onTabChange={setTabDialog}
          onFormChange={(patch) => setFormData((semasa) => ({ ...semasa, ...patch }))}
          onSubmit={handleSaveEditUser}
          onTutup={() => setEditingUser(null)}
        />
      )}

      {viewingUser && (
        <ButiranPegawaiDialog
          pegawai={viewingUser}
          akses={akses}
          aksesLoading={aksesLoading}
          aksesError={aksesError}
          issued={issued}
          issuedFor={issuedFor}
          formError={formError}
          isSaving={isSaving}
          canManage={canManage}
          bolehSetUtama={Boolean(onSetPrimaryRole)}
          bolehResetKataLaluan={Boolean(canManage && onResetCredentials)}
          onSetPrimary={handleSetPrimary}
          onResetKataLaluan={handleResetCredentials}
          onCopy={copyToClipboard}
          onTutup={() => {
            setViewingUser(null);
            setIssued(null);
            setIssuedFor('');
          }}
        />
      )}

      {deletingUser && (
        <HapusPegawaiDialog
          pegawai={deletingUser}
          onBatal={() => setDeletingUser(null)}
          onSahkan={handleConfirmDelete}
        />
      )}

    </div>
  );
}

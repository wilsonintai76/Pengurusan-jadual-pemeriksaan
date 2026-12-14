import { useState, useEffect, useMemo } from 'react';
import SidebarNav from '@/components/SidebarNav';
import MobileBottomNav from '@/components/MobileBottomNav';
import TopHeader from '@/components/TopHeader';
import HomeSection from '@/components/HomeSection';
import EjasSection from '@/components/EjasSection';
import PraJkpakSection from '@/components/PraJkpakSection';
import PekelilingSection from '@/components/PekelilingSection';
import DirektoriSection from '@/components/DirektoriSection';
import DirektoriLokasiSection from '@/components/DirektoriLokasiSection';
import DirektoriJabatanSection from '@/components/DirektoriJabatanSection';
import TetapanSection from '@/components/TetapanSection';
import AuditLogSection from '@/components/AuditLogSection';
import KitaranSection from '@/components/KitaranSection';
import PrintArea from '@/components/PrintArea';
import PrintPreviewModal from '@/components/modals/PrintPreviewModal';

import LandingPage from '@/components/LandingPage';
import ScheduleModal from '@/components/modals/ScheduleModal';
import ClaimLocationModal from '@/components/modals/ClaimLocationModal';
import Kewpa11Modal from '@/components/modals/Kewpa11Modal';
import Kewpa7UploadModal from '@/components/modals/Kewpa7UploadModal';
import CrossInspectionModal from '@/components/modals/CrossInspectionModal';
import PbacMatrixModal from '@/components/modals/PbacMatrixModal';
import UserProfileModal from '@/components/modals/UserProfileModal';

import {
  InspectionSchedule,
  UserSession,
  PbacAuditLog,
  LocationInfo,
  SystemSettings,
  Kewpa7Record,
  AppointmentSummary,
  RoleAssignment,
  RingkasanPerubahanKewpa7,
} from '@/lib/types';
import { dataApi, type AssetPayload } from '@/lib/dataApi';
import { invalidateDepartments, loadDepartments } from '@/lib/useReferenceData';
import { ShieldCheck } from 'lucide-react';
import { NEW_VERSION_EVENT } from '@/lib/versionWatcher';
import { simpanRekodKewpa7 } from '@/lib/simpanKewpa7';
import { binaCsvJadualPemeriksaan, binaCsvPraJkpak, muatTurunCsv } from '@/lib/eksportApp';
import { eksportSandaranJson, pulihkanSandaran } from '@/lib/backupApp';
import { useScheduleActions } from '@/hooks/useScheduleActions';
import { useProfileActions } from '@/hooks/useProfileActions';
import { useAppData } from '@/hooks/useAppData';
import {
  DENYUT_SESI_MS,
  SESI_MELAHU_MS,
  UNAUTHORIZED_EVENT,
  denyutSesi,
  fetchAuthMeta,
  getAuthToken,
  tamatkanSesi,
} from '@/lib/authClient';
import ForcePasswordModal from '@/components/modals/ForcePasswordModal';
import ToastNotification from '@/components/ToastNotification';

/** Tab yang dibenarkan untuk PELAWAT (pengurusan tertinggi, baca-sahaja). */
const TAB_PELAWAT = ['home', 'praJkpak', 'pekeliling', 'lokasi', 'jabatan', 'direktori'];

/** Pemantau (PIC "atas nama"): papan pemuka Utama + Laporan Pemeriksaan (JKPAK). */
const TAB_PEMANTAU = ['home', 'praJkpak'];

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const {
    users,
    setUsers,
    schedules,
    setSchedules,
    auditLogs,
    setAuditLogs,
    locations,
    setLocations,
    settings,
    setSettings,
    departments,
    setDepartments,
    isLoadingData,
    setIsLoadingData,
    publicStats,
    assetHealth,
    reloadFromD1,
    reloadAuditLogs,
  } = useAppData();

  const [locationDeptFilter, setLocationDeptFilter] = useState<string>('');
  const [showLanding, setShowLanding] = useState<boolean>(() => {
    try {
      return !sessionStorage.getItem('ejas_auth_user');
    } catch {
      return true;
    }
  });
  const [showKewpa7Modal, setShowKewpa7Modal] = useState<boolean>(false);
  const [appointment, setAppointment] = useState<AppointmentSummary | null>(null);
  const [myAssignments, setMyAssignments] = useState<RoleAssignment[]>([]);

  // Toast notifications
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);


  /**
   * Butang **Segerak**: muat semula semua rujukan D1 (jabatan, pegawai, lokasi, jadual,
   * tetapan) supaya perubahan dibuat pentadbir lain — cth. jabatan/unit baharu — terus
   * kelihatan tanpa memuat semula halaman.
   */
  const handleSegerak = async () => {
    invalidateDepartments();
    try {
      await reloadFromD1();
      if (isSystemAdmin) await reloadAuditLogs();
      showToast('Data Cloudflare D1 disegerakkan — paparan dikemas kini.', 'success');
    } catch (error) {
      showToast(`Gagal menyegerakkan data: ${(error as Error).message}`, 'error');
    }
  };

  useEffect(() => {
    let savedUser: UserSession | null = null;
    try {
      const raw = sessionStorage.getItem('ejas_auth_user');
      savedUser = raw ? (JSON.parse(raw) as UserSession) : null;
    } catch {
      savedUser = null;
    }

    setCurrentUser(savedUser);
    setShowLanding(!savedUser);

    if (savedUser) {
      fetchAuthMeta().then((meta) => {
        setAppointment(meta?.appointment ?? null);
        setMyAssignments(meta?.assignments ?? []);
        if (meta?.mustChangePassword) setMustChangePassword(true);
      });
    }

    let active = true;
    (async () => {
      try {
        await reloadFromD1();
      } catch (error) {
        console.error('Gagal memuatkan data daripada Cloudflare D1:', error);
        if (active) {
          setToast({
            message: `Gagal memuatkan data daripada Cloudflare D1: ${(error as Error).message}`,
            type: 'error',
          });
        }
      } finally {
        if (active) setIsLoadingData(false);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Token ditolak oleh Worker (tamat / sesi diambil alih / melahu): tutup sesi.
  useEffect(() => {
    const handleUnauthorized = (event: Event) => {
      const detail = (event as CustomEvent<{ code?: string; message?: string }>).detail;
      // Batalkan juga sesi Worker (jika masih sah) supaya token tidak boleh diguna semula.
      tamatkanSesi();
      try {
        sessionStorage.removeItem('ejas_auth_user');
      } catch {
        // abaikan ralat storan setempat
      }
      setCurrentUser(null);
      setShowUserProfileModal(false);
      setShowLanding(true);

      const message =
        detail?.code === 'SESSION_REVOKED'
          ? 'Akaun anda log masuk pada peranti lain. Sesi di peranti ini telah ditamatkan — sila log masuk semula jika perlu.'
          : detail?.code === 'SESSION_IDLE'
            ? 'Sesi tamat kerana tiada aktiviti selama 30 minit. Sila log masuk semula.'
            : 'Sesi tidak sah atau telah tamat. Sila log masuk semula.';
      setToast({ message, type: 'info' });
      setTimeout(() => setToast(null), 5000);
    };

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  // Log keluar automatik selepas 30 minit tanpa aktiviti + denyut sesi semasa aktif.
  const loggedIn = currentUser !== null;
  useEffect(() => {
    if (!loggedIn) return;

    let lastActivity = Date.now();
    let lastPing = Date.now();
    let timer = 0;

    const expire = () => {
      window.dispatchEvent(
        new CustomEvent(UNAUTHORIZED_EVENT, {
          detail: {
            code: 'SESSION_IDLE',
            message: 'Sesi tamat kerana tiada aktiviti selama 30 minit.',
          },
        })
      );
    };

    const jadual = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        // Semak jam sebenar: pemasa pelayar digantung pada tab tersembunyi/peranti tidur.
        if (Date.now() - lastActivity >= SESI_MELAHU_MS) expire();
        else jadual();
      }, SESI_MELAHU_MS);
    };

    const ping = () => {
      const now = Date.now();
      if (now - lastPing < DENYUT_SESI_MS) return;
      lastPing = now;
      void denyutSesi();
    };

    const reset = () => {
      const now = Date.now();
      ping();
      // Throttle: `mousemove`/`scroll` boleh berlaku ratusan kali sesaat.
      if (now - lastActivity < 5000) return;
      lastActivity = now;
      jadual();
    };

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastActivity >= SESI_MELAHU_MS) {
        expire();
        return;
      }
      jadual();
      ping();
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    jadual();

    // Semak sesi secara berkala: peranti lama tahu dengan segera apabila sesi
    // diambil alih peranti lain (walaupun tiada interaksi).
    const semak = window.setInterval(() => {
      if (document.visibilityState === 'visible') void denyutSesi();
    }, DENYUT_SESI_MS);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(semak);
      events.forEach((e) => window.removeEventListener(e, reset));
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loggedIn]);

  const [activeTab, setActiveTab] = useState<
    | 'home'
    | 'ejas'
    | 'praJkpak'
    | 'pekeliling'
    | 'direktori'
    | 'kitaran'
    | 'audit'
    | 'lokasi'
    | 'jabatan'
    | 'tetapan'
  >('home');

  useEffect(() => {
    // Selaraskan senarai jabatan setiap kali Direktori Jabatan dibuka: jabatan/unit baharu
    // yang didaftarkan pentadbir lain (atau melalui skrip/migrasi) terus kelihatan.
    if (activeTab !== 'jabatan' || !currentUser) return;
    let active = true;
    invalidateDepartments();
    loadDepartments()
      .then((list) => {
        if (active) setDepartments(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [activeTab, currentUser, setDepartments]);

  const [showScheduleModal, setShowScheduleModal] = useState<boolean>(false);
  const [editingSchedule, setEditingSchedule] = useState<InspectionSchedule | null>(null);
  const [showClaimModal, setShowClaimModal] = useState<boolean>(false);
  const [showKewpaModal, setShowKewpaModal] = useState<boolean>(false);
  const [activeKewpaSchedule, setActiveKewpaSchedule] = useState<InspectionSchedule | null>(null);
  const [showCrossModal, setShowCrossModal] = useState<boolean>(false);
  const [showPbacModal, setShowPbacModal] = useState<boolean>(false);
  const [showUserProfileModal, setShowUserProfileModal] = useState<boolean>(false);

  const isSystemAdmin = useMemo(() => {
    // Label peranan sebagai jaring keselamatan sekiranya senarai lantikan belum dimuatkan.
    if (String(currentUser?.role ?? '').includes('Pentadbir')) return true;

    const today = new Date().toISOString().slice(0, 10);
    return myAssignments.some(
      (assignment) =>
        assignment.roleId === 'PENTADBIR_SISTEM' &&
        assignment.status === 'AKTIF' &&
        assignment.validFrom <= today &&
        (!assignment.validTo || assignment.validTo >= today)
    );
  }, [myAssignments, currentUser?.role]);

  // Jejak audit dimuat hanya apabila pengguna ialah Pentadbir Sistem.
  useEffect(() => {
    if (isSystemAdmin && currentUser) {
      void reloadAuditLogs();
    } else {
      setAuditLogs([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSystemAdmin, currentUser?.email]);

  /** Jabatan yang boleh didaftar/dikemas kini pegawai oleh PPAJ/PPAU (skop sendiri). */
  const jabatanDiurusPegawai = useMemo(() => {
    if (isSystemAdmin) return [];
    const today = new Date().toISOString().slice(0, 10);
    const aktif = (assignment: RoleAssignment) =>
      assignment.status === 'AKTIF' &&
      (!assignment.validFrom || assignment.validFrom <= today) &&
      (!assignment.validTo || assignment.validTo >= today);

    return Array.from(
      new Set(
        myAssignments
          .filter((assignment) => assignment.roleId === 'PENOLONG_PEGAWAI_ASET' && aktif(assignment))
          .filter((assignment) => assignment.scopeType === 'DEPARTMENT' && assignment.scopeId)
          .map((assignment) => assignment.scopeId as string)
      )
    );
  }, [isSystemAdmin, myAssignments]);

  /**
   * PELAWAT (pengurusan tertinggi) — baca-sahaja: dashboard & Laporan Pemeriksaan (JKPAK) sahaja.
   */
  const isPelawat = useMemo(() => {
    if (String(currentUser?.role ?? '').includes('Pelawat')) return true;
    const today = new Date().toISOString().slice(0, 10);
    return myAssignments.some(
      (assignment) =>
        assignment.roleId === 'PELAWAT' &&
        assignment.status === 'AKTIF' &&
        assignment.validFrom <= today &&
        (!assignment.validTo || assignment.validTo >= today)
    );
  }, [myAssignments, currentUser?.role]);

  useEffect(() => {
    if (isPelawat && !TAB_PELAWAT.includes(activeTab)) {
      setActiveTab('home');
    }
  }, [isPelawat, activeTab]);

  /**
   * PEMANTAU (Pengarah / TPA / TPSA yang dinamakan PIC "atas nama") — hanya papan pemuka
   * **Utama**: nama mereka dicetak pada KEW.PA-7 tetapi tiada tugas operasi dalam sistem.
   * Pegawai yang juga memegang peranan pengurusan (PL / KJ/KU / PPAJ) tidak disekat.
   */
  const isPemantau = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const aktif = (assignment: RoleAssignment) =>
      assignment.status === 'AKTIF' &&
      assignment.validFrom <= today &&
      (!assignment.validTo || assignment.validTo >= today);
    const memantau =
      String(currentUser?.role ?? '').includes('Pemantau') ||
      myAssignments.some((assignment) => assignment.roleId === 'PEMANTAU' && aktif(assignment));
    if (!memantau) return false;
    const mengurus = ['PENYELIA_LOKASI', 'KETUA_JABATAN', 'PENOLONG_PEGAWAI_ASET', 'PENTADBIR_SISTEM'];
    return !myAssignments.some(
      (assignment) => mengurus.includes(assignment.roleId) && aktif(assignment)
    );
  }, [myAssignments, currentUser?.role]);

  useEffect(() => {
    if (isPemantau && !TAB_PEMANTAU.includes(activeTab)) {
      setActiveTab('home');
    }
  }, [isPemantau, activeTab]);

  /**
   * Laporan KEW.PA-11 hanya boleh diisi oleh Pegawai Pemeriksa yang ditugaskan
   * (atau Pentadbir Sistem); pengguna lain hanya boleh melihat (baca-sahaja).
   */
  const canEditKewpa11 = (schedule: InspectionSchedule) => {
    if (isSystemAdmin) return true;
    const emel = String(currentUser?.email ?? '').toLowerCase();
    if (!emel) return false;
    return [schedule.pemeriksa1Email, schedule.pemeriksa2Email]
      .filter(Boolean)
      .some((email) => String(email).toLowerCase() === emel);
  };

  // Print state
  const [printPreview, setPrintPreview] = useState<
    'kewpa10' | 'praJkpak' | 'laporanPemeriksaan' | null
  >(null);
  const [printScheduleId, setPrintScheduleId] = useState<string | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  // Versi baharu dikesan → sesi akan ditamatkan dan halaman dimuat semula oleh `lib/versionWatcher`.
  useEffect(() => {
    const onNewVersion = (event: Event) => {
      const build = (event as CustomEvent<{ build?: number }>).detail?.build;
      showToast(
        `Versi baharu${build ? ` (build ${build})` : ''} dikesan. Anda akan dilog keluar dan halaman dimuat semula…`,
        'info'
      );
    };

    window.addEventListener(NEW_VERSION_EVENT, onNewVersion);
    return () => window.removeEventListener(NEW_VERSION_EVENT, onNewVersion);
  }, []);

  // Save audit logs when changed
  const addAuditLog = (newLog: Omit<PbacAuditLog, 'id' | 'timestamp'>) => {
    dataApi.audit
      .create(newLog)
      .then((log) => setAuditLogs((prev) => [log, ...prev]))
      .catch((error: Error) => console.error('Gagal merekod jejak audit ke D1:', error));
  };

  // Auth handlers
  // Tindakan yang memerlukan identiti: buka semula halaman log masuk (kad log masuk di hero).
  const requireLogin = () => {
    setShowLanding(true);
  };

  const {
    handleSaveUserProfile,
    handleAuthSuccess,
    handleLogout,
    handleUpdateUser,
    handleDeleteUser,
  } = useProfileActions({
    currentUser,
    users,
    setCurrentUser,
    setUsers,
    setShowLanding,
    setMustChangePassword,
    setShowUserProfileModal,
    setAppointment,
    setMyAssignments,
    reloadFromD1,
    showToast,
  });

  // Location Directory CRUD handlers
  const handleAddLocation = (newLoc: LocationInfo, assets?: AssetPayload[]) => {
    dataApi.locations
      .create(newLoc)
      .then(async (saved) => {
        // `assets` diberikan (termasuk senarai kosong) bermaksud KEW.PA-7 baharu menggantikan aset lama.
        if (assets) await dataApi.locations.replaceAssets(saved.id, assets);
        setLocations((prev) => [saved, ...prev]);
        showToast(`Lokasi "${saved.nama}" (${saved.kodRuang}) berjaya disimpan.`, 'success');
        // Penjaga lokasi menjana lantikan PENYELIA_LOKASI — segarkan direktori pegawai.
        await reloadFromD1();
      })
      .catch((error: Error) => showToast(`Gagal mendaftar lokasi: ${error.message}`, 'error'));
  };

  const handleUpdateLocation = (updatedLoc: LocationInfo, assets?: AssetPayload[]) => {
    dataApi.locations
      .update(updatedLoc)
      .then(async (saved) => {
        // `assets` diberikan (termasuk senarai kosong) bermaksud KEW.PA-7 baharu menggantikan aset lama.
        if (assets) await dataApi.locations.replaceAssets(saved.id, assets);
        setLocations((prev) => prev.map((loc) => (loc.id === saved.id ? saved : loc)));
        showToast(`Maklumat lokasi "${saved.nama}" telah dikemaskini.`, 'success');
        await reloadFromD1();
      })
      .catch((error: Error) => showToast(`Gagal mengemaskini lokasi: ${error.message}`, 'error'));
  };

  const handleDeleteLocation = (id: string) => {
    const target = locations.find((l) => l.id === id);

    dataApi.locations
      .remove(id)
      .then(() => {
        setLocations((prev) => prev.filter((l) => l.id !== id));
        showToast(`Lokasi "${target?.nama || id}" telah dipadam.`, 'info');
        // Lantikan skop lokasi ditamatkan — segarkan direktori pegawai.
        return reloadFromD1();
      })
      .catch((error: Error) => showToast(`Gagal memadam lokasi: ${error.message}`, 'error'));
  };

  // KEW.PA-7 Extraction & Edge D1 Save Handler
  /**
   * Simpan KEW.PA-7 ke D1. Ralat **ditolak** kepada pemanggil (modal) supaya borang tidak
   * ditutup dan data semakan kekal untuk dicuba semula. Memulangkan ringkasan perubahan
   * aset + penyelia — asas keputusan **cetak semula KEW.PA-7**.
   */
  const handleSaveKewpa7Record = (
    record: Kewpa7Record,
    createdLocation?: LocationInfo
  ): Promise<RingkasanPerubahanKewpa7> =>
    simpanRekodKewpa7({
      record,
      createdLocation,
      currentUser,
      setLocations,
      reloadFromD1,
      addAuditLog,
      showToast,
    });

  // Settings Handlers
  const handleSaveSettings = (newSettings: SystemSettings) => {
    setSettings(newSettings);

    return dataApi.settings
      .save(newSettings)
      .then((saved) => {
        setSettings({ ...newSettings, ...saved });
        showToast('Semua tetapan sistem dan pekeliling telah disimpan ke Cloudflare KV.', 'success');
      })
      .catch((error: Error) => showToast(`Gagal menyimpan tetapan: ${error.message}`, 'error'));
  };

  const handleReloadFromD1 = async () => {
    try {
      await reloadFromD1();
      showToast('Data terkini berjaya dimuat semula daripada Cloudflare D1.', 'success');
    } catch (error) {
      showToast(`Gagal memuat semula data: ${(error as Error).message}`, 'error');
    }
  };

  const handleExportFullBackupJSON = () => {
    eksportSandaranJson({ settings, schedules, users, locations, auditLogs, departments });
    showToast('Fail sandaran JSON berjaya dimuat turun.', 'success');
  };

  const handleImportBackupJSON = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const imported = await pulihkanSandaran(JSON.parse((e.target?.result as string) || '{}'));
        await reloadFromD1();
        showToast(`Sandaran berjaya dipulihkan ke Cloudflare D1 (${imported} rekod diimport).`, 'success');
      } catch (err) {
        showToast(`Ralat semasa memulihkan sandaran: ${(err as Error).message}`, 'error');
      }
    };
    reader.readAsText(file);
  };

  const { handleSaveSchedule, handleDeleteSchedule, handleClaimSlot, handleSubmitKewpa11 } =
    useScheduleActions({
      schedules,
      setSchedules,
      editingSchedule,
      setShowScheduleModal,
      setEditingSchedule,
      currentUser,
      addAuditLog,
      showToast,
      setShowKewpaModal,
      setActiveKewpaSchedule,
    });

  // Print Triggers
  const handlePrintKewpa10 = () => {
    setPrintPreview('kewpa10');
  };

  const handlePrintWorkingPaper = () => {
    setPrintPreview('praJkpak');
  };

  const handlePrintLaporan = (schedule: InspectionSchedule) => {
    setPrintScheduleId(schedule.id);
    setPrintPreview('laporanPemeriksaan');
  };

  // CSV Exports
  const handleExportSchedulesCSV = () => {
    muatTurunCsv(
      `Jadual_Aset_POLIKU_${new Date().toISOString().slice(0, 10)}.csv`,
      binaCsvJadualPemeriksaan(schedules)
    );
    showToast('Fail CSV Jadual Pemeriksaan berjaya dimuat turun.', 'success');
  };

  const handleExportPraJkpakCSV = () => {
    muatTurunCsv(
      `Kompilasi_Pra_JKPAK_POLIKU_${new Date().toISOString().slice(0, 10)}.csv`,
      binaCsvPraJkpak(schedules)
    );
    showToast('Fail CSV Laporan Pemeriksaan (JKPAK) berjaya dimuat turun.', 'success');
  };

  const praJkpakCount = schedules.filter((s) => s.status === 'Selesai' && s.laporanPraJkpak).length;

  const toastNode = toast && (
    <ToastNotification toast={toast} onClose={() => setToast(null)} />
  );

  // Landing page gate: unauthenticated visitors get the public hero + sign-in form
  // Landing page gate: tiada akses tanpa log masuk (data aset adalah terhad).
  if (showLanding || (!currentUser && !getAuthToken())) {
    return (
      <>
        {toastNode}
        <LandingPage
          officers={users}
          departments={departments}
          locations={locations}
          schedules={schedules}
          settings={settings}
          isLoadingData={isLoadingData}
          publicStats={publicStats}
          onLogin={handleAuthSuccess}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex font-sans antialiased">
      {toastNode}

      {/* 1. Desktop UI: Left Sidebar Nav (hidden on mobile, sticky on lg+) */}
      <SidebarNav
        currentUser={currentUser}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onLogout={handleLogout}
        isAdmin={isSystemAdmin}
        allowedTabs={isPelawat ? TAB_PELAWAT : isPemantau ? TAB_PEMANTAU : undefined}
        tahunSesi={settings.sesiTahun}
        onSync={handleSegerak}
        praJkpakCount={praJkpakCount}
        onOpenLogin={() => requireLogin()}
        onOpenUserProfile={() => {
          if (!currentUser) {
            requireLogin();
          } else {
            setShowUserProfileModal(true);
          }
        }}
      />

      {/* Main Viewport Container */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">

        {/* Top Header: Breadcrumbs on desktop, compact POLIKU top bar on mobile */}
        <TopHeader
          currentUser={currentUser}
          activeTab={activeTab}
          tahunSesi={settings.sesiTahun}
          onSync={handleSegerak}
          onOpenClaimModal={() => {
            if (!currentUser) {
              showToast('Sila log masuk sebagai Pegawai Pemeriksa atau Penyelaras Aset.', 'info');
              requireLogin();
              return;
            }
            setShowClaimModal(true);
          }}
          onOpenAddSchedule={() => {
            if (!currentUser) {
              showToast('Sila log masuk sebagai Penyelaras Aset Jabatan atau Pentadbir Sistem.', 'info');
              requireLogin();
              return;
            }
            setEditingSchedule(null);
            setShowScheduleModal(true);
          }}
          onOpenLogin={() => requireLogin()}
          onOpenUserProfile={() => {
            if (!currentUser) {
              requireLogin();
            } else {
              setShowUserProfileModal(true);
            }
          }}
        />

        {/* Main Content Area: pb-24 on mobile so it clears the bottom menu cleanly, maximized desktop width */}
        <main className="flex-1 w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 pb-24 lg:pb-10 no-print space-y-6">
          {isLoadingData && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-semibold text-sky-800">
              Memuatkan data terkini daripada Cloudflare D1…
            </div>
          )}
          {activeTab === 'home' && (
            <HomeSection
              schedules={schedules}
              onOpenEjas={() => {
                if (isPelawat) {
                  showToast('Akses baca-sahaja: jadual pemeriksaan disembunyikan untuk peranan Pelawat.', 'info');
                  return;
                }
                setActiveTab('ejas');
              }}
              onOpenPraJkpak={() => setActiveTab('praJkpak')}
              onOpenClaim={() => {
                if (isPelawat) {
                  showToast('Akses baca-sahaja: penuntutan slot tidak dibenarkan.', 'info');
                  return;
                }
                if (!currentUser) {
                  showToast('Sila log masuk sebagai Pegawai Pemeriksa atau Penyelaras Aset.', 'info');
                  requireLogin();
                  return;
                }
                setShowClaimModal(true);
              }}
              onOpenPekeliling={() => setActiveTab('pekeliling')}
              tahunSesi={settings.sesiTahun}
              tarikhMulaSesi={settings.tarikhMulaSesi}
              tarikhTamatSesi={settings.tarikhTamatSesi}
              ringkasanAset={assetHealth}
            />
          )}

          {activeTab === 'ejas' && (
            <EjasSection
              schedules={schedules}
              currentUser={currentUser}
              onOpenAddSchedule={() => {
                if (!currentUser) {
                  showToast('Sila log masuk sebagai Penyelaras Aset Jabatan atau Pentadbir Sistem.', 'info');
                  requireLogin();
                  return;
                }
                setEditingSchedule(null);
                setShowScheduleModal(true);
              }}
              onOpenEditSchedule={(schedule) => {
                if (!currentUser) {
                  showToast('Sila log masuk terlebih dahulu untuk mengemaskini jadual.', 'info');
                  requireLogin();
                  return;
                }
                setEditingSchedule(schedule);
                setShowScheduleModal(true);
              }}
              onDeleteSchedule={handleDeleteSchedule}
              onOpenClaimModal={() => {
                if (!currentUser) {
                  showToast('Sila log masuk sebagai Pegawai Pemeriksa atau Penyelaras Aset.', 'info');
                  requireLogin();
                  return;
                }
                setShowClaimModal(true);
              }}
              onOpenKewpa11Modal={(schedule) => {
                if (!currentUser) {
                  showToast('Sila log masuk sebagai Pegawai Pemeriksa untuk mengisikan perakuan KEW.PA-11.', 'info');
                  requireLogin();
                  return;
                }
                setActiveKewpaSchedule(schedule);
                setShowKewpaModal(true);
              }}
              onOpenCrossModal={() => setShowCrossModal(true)}
              onOpenPbacModal={() => setShowPbacModal(true)}
              onExportCSV={handleExportSchedulesCSV}
              onPrintKewpa10={handlePrintKewpa10}
              onPrintLaporan={handlePrintLaporan}
              onShowToast={showToast}
            />
          )}

          {activeTab === 'lokasi' && (
            <DirektoriLokasiSection
              locations={locations}
              currentUser={currentUser}
              myAssignments={myAssignments}
              onAddLocation={handleAddLocation}
              onUpdateLocation={handleUpdateLocation}
              onDeleteLocation={handleDeleteLocation}
              onNavigateToSchedule={() => {
                setActiveTab('ejas');
              }}
              onOpenKewpa7Modal={() => setShowKewpa7Modal(true)}
              onShowToast={showToast}
              initialDeptFilter={locationDeptFilter}
              onRefresh={reloadFromD1}
            />
          )}

          {activeTab === 'jabatan' && (
            <DirektoriJabatanSection
              departments={departments}
              schedules={schedules}
              canManage={isSystemAdmin}
              onShowToast={showToast}
              onRefresh={reloadFromD1}
              onSelectDepartmentForLocations={(deptId) => {
                setLocationDeptFilter(deptId);
                setActiveTab('lokasi');
              }}
              onOpenEjas={() => setActiveTab('ejas')}
            />
          )}

          {activeTab === 'praJkpak' && (
            <PraJkpakSection
              schedules={schedules}
              onExportCSV={handleExportPraJkpakCSV}
              onPrintWorkingPaper={handlePrintWorkingPaper}
            />
          )}

          {activeTab === 'pekeliling' && <PekelilingSection />}

          {activeTab === 'direktori' && (
            <DirektoriSection
              currentUser={currentUser}
              users={users}
              canManage={isSystemAdmin}
              jabatanDiurus={jabatanDiurusPegawai}
              onCreateOfficer={async (input) => {
                const result = await dataApi.officers.createAccount(input);
                setUsers((prev) =>
                  result.existing ? prev : [result.officer, ...prev]
                );
                showToast(
                  result.credentials
                    ? `Pegawai ${result.officer.name} didaftarkan. Nama pengguna: ${result.credentials.username}`
                    : `${result.officer.name} sudah ada dalam direktori — rekod sedia ada digunakan (tiada pendua).`,
                  result.credentials ? 'success' : 'info'
                );
                // Lantikan jawatan (cth. KJ/KU) mengubah Ketua Jabatan dalam Direktori Jabatan —
                // muat semula supaya perubahan kelihatan serta-merta tanpa refresh manual.
                await reloadFromD1().catch(() => undefined);
                return result;
              }}
              onResetCredentials={async (user) => {
                const credentials = await dataApi.officers.resetCredentials(user.id || user.email);
                showToast(`Kata laluan sementara baharu dijana untuk ${user.name}.`, 'success');
                return credentials;
              }}
              onSetPrimaryRole={async (user, roleId) => {
                const saved = await dataApi.officers.setPrimaryRole(user.id || user.email, roleId);
                setUsers((prev) =>
                  prev.map((item) =>
                    item.email === saved.email ? { ...item, ...saved, roles: item.roles } : item
                  )
                );
                showToast(`Jawatan utama ${saved.name} ditetapkan kepada ${saved.role}.`, 'success');
              }}
              onUpdateUser={handleUpdateUser}
              onDeleteUser={handleDeleteUser}
              departments={departments}
              locations={locations}
              onRolesChanged={() => {
                // Lantikan mengubah penjaga lokasi (skop LOCATION) — segarkan lokasi + pegawai sekali.
                reloadFromD1().catch(() => undefined);
              }}
            />
          )}

          {activeTab === 'kitaran' && isSystemAdmin && (
            <KitaranSection
              officers={users}
              departments={departments}
              myAssignments={myAssignments}
              canManage={isSystemAdmin}
              onShowToast={showToast}
            />
          )}

          {activeTab === 'kitaran' && !isSystemAdmin && (
            <div className="bg-white rounded-2xl border border-rose-200 shadow-2xs p-8 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6 text-rose-600" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Akses Ditolak</h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Menu <strong>Kitaran Pemeriksaan</strong> hanya boleh diakses oleh pegawai dengan lantikan{' '}
                <span className="font-mono">PENTADBIR_SISTEM</span>.
              </p>
              <button
                onClick={() => setActiveTab('home')}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                Kembali ke Utama
              </button>
            </div>
          )}

          {activeTab === 'audit' && isSystemAdmin && <AuditLogSection logs={auditLogs} />}

          {activeTab === 'audit' && !isSystemAdmin && (
            <div className="bg-white rounded-2xl border border-rose-200 shadow-2xs p-8 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6 text-rose-600" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Akses Ditolak</h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Menu <strong>Jejak Audit PBAC</strong> hanya boleh diakses oleh pegawai dengan lantikan{' '}
                <span className="font-mono">PENTADBIR_SISTEM</span>.
              </p>
              <button
                onClick={() => setActiveTab('home')}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                Kembali ke Utama
              </button>
            </div>
          )}

          {activeTab === 'tetapan' && isSystemAdmin && (
            <TetapanSection
              settings={settings}
              onSaveSettings={handleSaveSettings}
              onReloadData={handleReloadFromD1}
              onExportFullBackupJSON={handleExportFullBackupJSON}
              onImportBackupJSON={handleImportBackupJSON}
              currentUser={currentUser}
              myAssignments={myAssignments}
            />
          )}

          {activeTab === 'tetapan' && !isSystemAdmin && (
            <div className="bg-white rounded-2xl border border-rose-200 shadow-2xs p-8 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6 text-rose-600" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Akses Ditolak</h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Menu <strong>Tetapan Sistem</strong> hanya boleh diakses oleh pegawai dengan lantikan{' '}
                <span className="font-mono">PENTADBIR_SISTEM</span>. Hubungi Pentadbir Sistem untuk
                sebarang perubahan konfigurasi.
              </p>
              <button
                onClick={() => setActiveTab('home')}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                Kembali ke Utama
              </button>
            </div>
          )}
        </main>

        {/* Official Government Footer */}
        <footer className="bg-white border-t border-slate-200 py-5 mt-auto no-print">
          <div className="max-w-7xl mx-auto px-4 text-center text-xs text-slate-500 flex flex-col sm:flex-row justify-between items-center gap-3">
            <div className="text-left">
              <strong className="text-slate-800">Portal Pengurusan Aset Alih & Jadual Pemeriksaan</strong> &bull; Politeknik Kuching Sarawak
              <p className="text-[11px] text-slate-400 mt-0.5">
                Kementerian Pendidikan Tinggi Malaysia &bull; Pematuhan 1PP Tatacara Pengurusan Aset Alih Kerajaan (AM 2.4)
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium">
              <button onClick={() => setShowPbacModal(true)} className="hover:text-purple-700 transition">
                Polisi PBAC
              </button>
              <button onClick={() => setActiveTab('pekeliling')} className="hover:text-sky-700 transition">
                Pekeliling TPA
              </button>
              <button onClick={() => setActiveTab('home')} className="hover:text-slate-900 transition">
                Laman Utama
              </button>
              <span
                className="font-mono text-[11px] text-slate-400 border border-slate-200 rounded-full px-2 py-0.5"
                title={`Dibina pada ${__BUILD_TIME__}`}
              >
                {__APP_VERSION__}
              </span>
            </div>
          </div>
        </footer>

      </div>

      {/* 2. Mobile UI: Fixed Bottom Menu (visible on mobile < lg, hidden on lg+) */}
      <MobileBottomNav
        currentUser={currentUser}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onLogout={handleLogout}
        isAdmin={isSystemAdmin}
        allowedTabs={isPelawat ? TAB_PELAWAT : isPemantau ? TAB_PEMANTAU : undefined}
        onSync={handleSegerak}
        praJkpakCount={praJkpakCount}
        onOpenClaimModal={() => {
          if (!currentUser) {
            showToast('Sila log masuk sebagai Pegawai Pemeriksa atau Penyelaras Aset.', 'info');
            requireLogin();
            return;
          }
          setShowClaimModal(true);
        }}
        onOpenLogin={() => requireLogin()}
        onOpenUserProfile={() => {
          if (!currentUser) {
            requireLogin();
          } else {
            setShowUserProfileModal(true);
          }
        }}
      />

      {/* Modals */}

      {mustChangePassword && currentUser && (
        <ForcePasswordModal
          user={currentUser}
          onDone={() => {
            setMustChangePassword(false);
            handleAuthSuccess({
              token: '',
              expiresAt: '',
              user: currentUser,
              mustChangePassword: false,
            });
          }}
          onLogout={handleLogout}
        />
      )}

      {showUserProfileModal && currentUser && (
        <UserProfileModal
          user={currentUser}
          schedules={schedules}
          onClose={() => setShowUserProfileModal(false)}
          onSaveUser={handleSaveUserProfile}
          onLogout={handleLogout}
          onOpenKewpa11={(schedule) => {
            setActiveKewpaSchedule(schedule);
            setShowKewpaModal(true);
          }}
          showToast={showToast}
        />
      )}

      {showScheduleModal && (
        <ScheduleModal
          schedule={editingSchedule}
          schedules={schedules}
          defaultDept={currentUser?.dept || 'JTMK'}
          tahunSesi={settings.sesiTahun}
          canChooseDept={isSystemAdmin}
          onClose={() => {
            setShowScheduleModal(false);
            setEditingSchedule(null);
          }}
          onSave={handleSaveSchedule}
        />
      )}

      {showClaimModal && (
        <ClaimLocationModal
          schedules={schedules}
          currentUser={currentUser}
          appointment={appointment}
          onClose={() => setShowClaimModal(false)}
          onClaimSlot={(scheduleId, slot) => {
            handleClaimSlot(scheduleId, slot);
            setShowClaimModal(false);
          }}
        />
      )}

      {showKewpaModal && activeKewpaSchedule && (
        <Kewpa11Modal
          schedule={activeKewpaSchedule}
          readOnly={!canEditKewpa11(activeKewpaSchedule)}
          namaInstitusi={settings.namaInstitusi}
          onClose={() => {
            setShowKewpaModal(false);
            setActiveKewpaSchedule(null);
          }}
          onSubmit={handleSubmitKewpa11}
        />
      )}

      {showKewpa7Modal && (
        <Kewpa7UploadModal
          isOpen={showKewpa7Modal}
          onClose={() => setShowKewpa7Modal(false)}
          currentUser={currentUser}
          onSaveKewpa7Record={handleSaveKewpa7Record}
        />
      )}

      {showCrossModal && <CrossInspectionModal onClose={() => setShowCrossModal(false)} />}

      {showPbacModal && <PbacMatrixModal onClose={() => setShowPbacModal(false)} />}

      {/* Print View Container */}
      {printPreview && (
        <PrintPreviewModal
          title={
            printPreview === 'kewpa10'
              ? 'Pratonton KEW.PA-10 — Jadual Pemeriksaan Aset Alih Tahunan'
              : printPreview === 'laporanPemeriksaan'
                ? 'Pratonton Laporan Pemeriksaan Aset Alih (PP AM 2.4)'
                : 'Pratonton Kertas Pembentangan Pra-JKPAK'
          }
          subtitle="Semak dokumen, kemudian tekan Cetak."
          onClose={() => {
            setPrintPreview(null);
            setPrintScheduleId(null);
          }}
        >
          <PrintArea
            mode={printPreview}
            schedules={
              printPreview === 'laporanPemeriksaan'
                ? schedules.filter((s) => s.id === printScheduleId)
                : schedules
            }
            tahun={settings.sesiTahun}
            namaInstitusi={settings.namaInstitusi}
          />
        </PrintPreviewModal>
      )}

    </div>
  );
}

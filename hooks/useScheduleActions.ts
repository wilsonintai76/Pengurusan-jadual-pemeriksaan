import type { Dispatch, SetStateAction } from 'react';
import { dataApi, ApiError } from '@/lib/dataApi';
import type { InspectionSchedule, LaporanPraJkpak, PbacAuditLog, UserSession } from '@/lib/types';

interface UseScheduleActionsDeps {
  schedules: InspectionSchedule[];
  setSchedules: Dispatch<SetStateAction<InspectionSchedule[]>>;
  editingSchedule: InspectionSchedule | null;
  setShowScheduleModal: (show: boolean) => void;
  setEditingSchedule: (schedule: InspectionSchedule | null) => void;
  currentUser: UserSession | null;
  addAuditLog: (log: Omit<PbacAuditLog, 'id' | 'timestamp'>) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  setShowKewpaModal: (show: boolean) => void;
  setActiveKewpaSchedule: (schedule: InspectionSchedule | null) => void;
}

/** Pengendali CRUD jadual pemeriksaan, tuntutan slot dan penyerahan KEW.PA-11. */
export function useScheduleActions({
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
}: UseScheduleActionsDeps) {
  const handleSaveSchedule = (scheduleData: Partial<InspectionSchedule>) => {
    if (editingSchedule) {
      dataApi.schedules
        .update(editingSchedule.id, scheduleData)
        .then((saved) => {
          setSchedules((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
          showToast(`Jadual ${saved.kod || saved.lokasi} berjaya dikemaskini.`, 'success');
        })
        .catch((error: Error) => showToast(`Gagal mengemaskini jadual: ${error.message}`, 'error'));
    } else {
      if (scheduleData.kumpulanAras && scheduleData.kumpulanAras.length > 0) {
        dataApi.schedules
          .createKumpulan(scheduleData)
          .then((saved) => {
            setSchedules((prev) => [...saved, ...prev]);
            showToast(`${saved.length} jadual aras berjaya didaftarkan.`, 'success');
          })
          .catch((error: Error) => showToast(`Gagal mendaftar jadual aras: ${error.message}`, 'error'));
      } else {
        dataApi.schedules
          .create(scheduleData)
          .then((saved) => {
            setSchedules((prev) => [saved, ...prev]);
            showToast(`Jadual bagi ${saved.lokasi} berjaya didaftarkan.`, 'success');
          })
          .catch((error: Error) => showToast(`Gagal mendaftar jadual: ${error.message}`, 'error'));
      }
    }

    setShowScheduleModal(false);
    setEditingSchedule(null);
  };

  const handleDeleteSchedule = (id: string) => {
    const item = schedules.find((s) => s.id === id);
    if (!item) return;

    if (window.confirm(`Adakah anda pasti untuk memadam jadual pemeriksaan bagi ${item.lokasi}?`)) {
      dataApi.schedules
        .remove(id)
        .then(() => {
          setSchedules((prev) => prev.filter((s) => s.id !== id));
          showToast(`Jadual bagi ${item.lokasi} telah dipadam.`, 'info');
        })
        .catch((error: Error) => showToast(`Gagal memadam jadual: ${error.message}`, 'error'));
    }
  };

  // Claim Location Slot (PBAC disahkan oleh Worker: lantikan + konflik + silang)
  const handleClaimSlot = (scheduleId: string, slot: 1 | 2) => {
    const target = schedules.find((s) => s.id === scheduleId);
    if (!target || !currentUser) return;

    dataApi.schedules
      .claim(scheduleId, slot)
      .then((saved) => {
        setSchedules((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
        showToast(`Slot Pemeriksa ${slot} bagi ${target.lokasi} berjaya dituntut.`, 'success');
      })
      .catch((error: Error) => {
        const payload =
          error instanceof ApiError ? (error.data as { reasons?: string[] } | undefined) : undefined;
        showToast(payload?.reasons?.[0] ?? error.message, 'error');
      });
  };

  // Submit KEW.PA-11 & Pra-JKPAK findings
  const handleSubmitKewpa11 = (
    scheduleId: string,
    report: LaporanPraJkpak,
    kewpa11DocKey: string
  ) => {
    dataApi.schedules
      .update(scheduleId, {
        status: 'Selesai',
        kewpa11DocKey,
        laporanPraJkpak: report,
      })
      .then((saved) => {
        setSchedules((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
        showToast(
          `KEW.PA-11 bagi ${saved.lokasi} disimpan ke Cloudflare R2 — status jadual: ${saved.status}.`,
          'success'
        );
      })
      .catch((error: Error) => showToast(`Gagal menyimpan laporan KEW.PA-11: ${error.message}`, 'error'));

    if (report.rosak > 0) {
      addAuditLog({
        userEmail: currentUser?.email || 'pemeriksa@poliku.edu.my',
        action: 'report:kewpa11_submit',
        resourceId: scheduleId,
        decision: 'PERMIT',
        policyId: 'POL_LO_COMPLIANCE_ENFORCED',
        notes: `Pengesahan aset rosak (${report.rosak} unit) lengkap dengan No. Aduan (${report.noLaporanKerosakan}) dan LO (${report.noPesananKerajaan}).`,
      });
    }

    if (report.usang > 0) {
      addAuditLog({
        userEmail: currentUser?.email || 'pemeriksa@poliku.edu.my',
        action: 'report:kewpa11_submit',
        resourceId: scheduleId,
        decision: 'PERMIT',
        policyId: 'POL_IDLE_JUSTIFICATION_REQUIRED',
        notes: `Justifikasi ${report.usang} unit aset usang didokumenkan mengikut sebab piawai pekeliling untuk syor pelupusan.`,
      });
    }

    setShowKewpaModal(false);
    setActiveKewpaSchedule(null);
    showToast('Laporan KEW.PA-11 & dapatan Pra-JKPAK berjaya disahkan selesai!', 'success');
  };

  return { handleSaveSchedule, handleDeleteSchedule, handleClaimSlot, handleSubmitKewpa11 };
}

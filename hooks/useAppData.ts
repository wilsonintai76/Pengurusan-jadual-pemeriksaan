import { useState } from 'react';
import { dataApi, EMPTY_SETTINGS } from '@/lib/dataApi';
import { getAuthToken } from '@/lib/authClient';
import type {
  AssetHealth,
  DepartmentInfo,
  InspectionSchedule,
  LocationInfo,
  PbacAuditLog,
  PublicStats,
  SystemSettings,
  UserSession,
} from '@/lib/types';

/** State data D1 + pemuat semula untuk `App`. */
export function useAppData() {
  const [users, setUsers] = useState<UserSession[]>([]);
  const [schedules, setSchedules] = useState<InspectionSchedule[]>([]);
  const [auditLogs, setAuditLogs] = useState<PbacAuditLog[]>([]);
  const [locations, setLocations] = useState<LocationInfo[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(EMPTY_SETTINGS);
  const [departments, setDepartments] = useState<DepartmentInfo[]>([]);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);
  const [publicStats, setPublicStats] = useState<PublicStats | null>(null);
  const [assetHealth, setAssetHealth] = useState<AssetHealth | null>(null);

  const reloadFromD1 = async () => {
    // Tanpa sesi, API menolak data pegawai/lokasi/jadual: muat rujukan awam sahaja.
    if (!getAuthToken()) {
      const [departmentList, settingsData, stats] = await Promise.all([
        dataApi.departments.list(),
        dataApi.settings.get(),
        dataApi.publicStats().catch(() => null),
      ]);
      setDepartments(departmentList.filter((department) => department.isOperational !== 0));
      setSettings(settingsData);
      setPublicStats(stats);
      return;
    }

    setPublicStats(null);
    // Muatan utama tidak boleh bergantung pada audit (khusus pentadbir): satu kegagalan
    // tidak boleh menjatuhkan seluruh data.
    const [departmentList, officerList, locationList, scheduleList, settingsData, assetSummary] =
      await Promise.all([
        dataApi.departments.list(),
        dataApi.officers.list(),
        dataApi.locations.list(),
        dataApi.schedules.list(),
        dataApi.settings.get(),
        dataApi.assetHealth().catch(() => null),
      ]);

    setDepartments(departmentList.filter((department) => department.isOperational !== 0));
    setUsers(officerList);
    setLocations(locationList);
    setSchedules(scheduleList);
    setSettings(settingsData);
    setAssetHealth(assetSummary);
  };

  /** Jejak audit hanya untuk Pentadbir Sistem (API menolak peranan lain dengan 403). */
  const reloadAuditLogs = async () => {
    try {
      setAuditLogs(await dataApi.audit.list());
    } catch {
      setAuditLogs([]);
    }
  };

  return {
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
    setPublicStats,
    assetHealth,
    setAssetHealth,
    reloadFromD1,
    reloadAuditLogs,
  };
}

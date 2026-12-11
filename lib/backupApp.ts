import { dataApi } from './dataApi';
import type {
  DepartmentInfo,
  InspectionSchedule,
  LocationInfo,
  PbacAuditLog,
  SystemSettings,
  UserSession,
} from './types';

interface DataSandaran {
  settings: SystemSettings;
  schedules: InspectionSchedule[];
  users: UserSession[];
  locations: LocationInfo[];
  auditLogs: PbacAuditLog[];
  departments: DepartmentInfo[];
}

/** Muat turun sandaran penuh JSON daripada data semasa. */
export function eksportSandaranJson(data: DataSandaran): void {
  const backupData = {
    version: '1.0.0',
    exportDate: new Date().toISOString(),
    institution: data.settings.namaInstitusi,
    schedules: data.schedules,
    users: data.users,
    locations: data.locations,
    auditLogs: data.auditLogs,
    settings: data.settings,
    departments: data.departments,
  };

  const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `POLIKU_Asset_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Pulihkan sandaran JSON ke D1; memulangkan bilangan rekod diimport. */
export async function pulihkanSandaran(parsed: any): Promise<number> {
  let imported = 0;

  for (const location of parsed.locations ?? []) {
    await dataApi.locations.create(location);
    imported += 1;
  }

  for (const officer of parsed.users ?? []) {
    await dataApi.officers.save(officer);
    imported += 1;
  }

  for (const schedule of parsed.schedules ?? []) {
    await dataApi.schedules.create(schedule);
    imported += 1;
  }

  if (parsed.settings) {
    await dataApi.settings.save(parsed.settings);
  }

  return imported;
}

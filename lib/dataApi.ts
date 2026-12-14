import { API_BASE_URL } from './apiConfig';
import { UNAUTHORIZED_EVENT, authHeaders } from './authClient';
import { BELUM_DILANTIK, normalizeRole } from './systemRoles';
import type {
  AssetHealth,
  PerubahanPenjaga,
  BuildingInfo,
  CycleAssignment,
  CycleDetail,
  CycleMode,
  CycleParams,
  CyclePlan,
  DepartmentInfo,
  EligibleInspector,
  InspectionCycle,
  InspectionSchedule,
  LocationInfo,
  LockPlanResult,
  PbacAuditLog,
  PublicStats,
  RoleAssignment,
  RoleAssignmentInput,
  RoleDefinition,
  SessionYear,
  SystemSettings,
  TenureNotice,
  UserSession,
  OfficerRoleSummary,
  OfficerLokasiDiselia,
} from './types';

/** Kredensial yang dijana Worker semasa pendaftaran / set semula. */
export interface IssuedCredentials {
  username: string;
  temporaryPassword: string;
}

/** Satu kebenaran dalam katalog PBAC. */
export interface AccessPermission {
  kunci: string;
  label: string;
  modul: string;
  /** Peranan pemberi kuasa (kosong = kebenaran asas semua pengguna log masuk). */
  melalui: string[];
}

/** Keputusan `GET /api/officers/:id/access`. */
export interface OfficerAccess {
  officer: {
    id: string;
    nama: string;
    emel: string;
    jawatan: string;
    dept: string;
    status: string;
  };
  peranan: Array<{
    roleId: string;
    roleName: string;
    kategori: string;
    scopeType: string;
    scopeId: string | null;
    validFrom: string;
    validTo: string | null;
  }>;
  skop: { global: boolean; jabatan: string[]; lokasi: string[] };
  kebenaran: AccessPermission[];
  bakalLuput: number;
}

/** Aset KEW.PA-7 dihantar ke `PUT /api/locations/:id/assets` (menggantikan senarai lama). */
export interface AssetPayload {
  noSiriPendaftaran: string;
  keteranganAset: string;
  tarikhPenempatan?: string;
  statusFizikal?: string;
  kategori?: string;
}

/** Input pendaftaran pegawai oleh pentadbir (kata laluan dijana automatik). */
export interface NewOfficerInput {
  nama: string;
  dept: string;
  /** Kosong = daftar sebagai staf tanpa jawatan; peranan diberi kemudian. */
  role?: string;
  gred?: string;
  telefon?: string;
  sambungan?: string;
  emel?: string;
}

export interface CalendarItem {
  id: string;
  tahun: number;
  tarikh: string;
  tajuk: string;
  kategori: 'MESYUARAT_PRA_JKPAK' | 'MESYUARAT_JKPAK' | 'PEMERIKSAAN' | 'LAIN' | string;
  catatan: string | null;
}

export interface CalendarInput {
  tahun: number;
  tarikh: string;
  tajuk: string;
  kategori?: string;
  catatan?: string | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly data?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function apiFetchEnvelope<T>(
  path: string,
  init?: RequestInit
): Promise<{ data: T; credentials?: IssuedCredentials; existing?: boolean; changes?: PerubahanPenjaga }> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...authHeaders(),
      ...(init?.headers ?? {}),
    },
  });

  const payload: any = await response.json().catch(() => null);

  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(UNAUTHORIZED_EVENT, {
        detail: { code: payload?.code, message: payload?.message },
      })
    );
  }

  if (!response.ok || payload?.success === false) {
    throw new ApiError(
      payload?.message || `Ralat pelayan (${response.status})`,
      response.status,
      payload?.code,
      payload
    );
  }

  return {
    data: payload?.data as T,
    credentials: payload?.credentials,
    existing: payload?.existing,
    changes: payload?.changes,
  };
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...authHeaders(),
      ...(init?.headers ?? {}),
    },
  });

  const payload: any = await response.json().catch(() => null);

  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(UNAUTHORIZED_EVENT, {
        detail: { code: payload?.code, message: payload?.message },
      })
    );
  }

  if (!response.ok || payload?.success === false) {
    throw new ApiError(
      payload?.message || `Ralat pelayan (${response.status})`,
      response.status,
      payload?.code,
      payload
    );
  }

  return (payload?.data ?? payload) as T;
}

interface OfficerRow {
  id: string;
  nama: string;
  emel: string;
  jawatan: string | null;
  gred: string | null;
  telefon: string | null;
  sambungan: string | null;
  dept: string;
  role: string | null;
  status: string | null;
  roles?: OfficerRoleSummary[];
  lokasiDiselia?: OfficerLokasiDiselia[];
}

function toUserSession(row: OfficerRow): UserSession {
  return {
    id: row.id,
    email: row.emel,
    name: row.nama,
    dept: row.dept,
    role: row.role ? (normalizeRole(row.role) || row.role) : BELUM_DILANTIK,
    grade: row.gred ?? undefined,
    phone: row.telefon ?? undefined,
    ext: row.sambungan ?? undefined,
    status: (row.status as UserSession['status']) ?? 'Aktif',
    roles: row.roles ?? [],
    lokasiDiselia: row.lokasiDiselia ?? [],
  };
}

function toOfficerPayload(user: UserSession) {
  return {
    nama: user.name,
    emel: user.email,
    dept: user.dept,
    // "Belum Dilantik" bukan jawatan — hantar kosong supaya Worker menyimpan peranan kosong.
    role: user.role === BELUM_DILANTIK ? '' : user.role,
    gred: user.grade,
    telefon: user.phone,
    sambungan: user.ext,
    status: user.status,
  };
}

export const dataApi = {
  departments: {
    list: () => apiFetch<DepartmentInfo[]>('/api/departments'),
    usage: (id: string) =>
      apiFetch<{
        pegawai: number;
        lokasi: number;
        aset: number;
        jadual: number;
        statistikKitaran: number;
        rekodAudit: number;
        canDelete: boolean;
      }>(`/api/departments/${encodeURIComponent(id)}/usage`),
    create: (payload: {
      id: string;
      nama: string;
      crossPartnerId?: string;
      ketuaJabatan?: string;
      penolongPegawaiAset?: string;
    }) =>
      apiFetch<DepartmentInfo>('/api/departments', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (
      id: string,
      payload: {
        nama?: string;
        crossPartnerId?: string;
        ketuaJabatan?: string;
        penolongPegawaiAset?: string;
      }
    ) =>
      apiFetch<DepartmentInfo>(`/api/departments/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) =>
      apiFetch<null>(`/api/departments/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },

  roles: {
    list: () => apiFetch<RoleDefinition[]>('/api/roles'),
  },

  /** Takwim perancangan tahunan (Tetapan). */
  calendar: {
    list: (tahun?: number) =>
      apiFetch<CalendarItem[]>(`/api/calendar${tahun ? `?tahun=${tahun}` : ''}`),
    create: (input: CalendarInput) =>
      apiFetch<CalendarItem>('/api/calendar', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    update: (id: string, input: Partial<CalendarInput>) =>
      apiFetch<CalendarItem>(`/api/calendar/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    remove: (id: string) =>
      apiFetch<null>(`/api/calendar/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },

  roleAssignments: {
    list: (params: { officerId?: string; email?: string; roleId?: string; status?: string } = {}) => {
      const query = new URLSearchParams(
        Object.entries(params).filter(([, value]) => Boolean(value)) as [string, string][]
      ).toString();
      return apiFetch<RoleAssignment[]>(`/api/role-assignments${query ? `?${query}` : ''}`);
    },
    create: (payload: RoleAssignmentInput) =>
      apiFetch<RoleAssignment>('/api/role-assignments', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    end: (id: string, validTo?: string) =>
      apiFetch<RoleAssignment>(`/api/role-assignments/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ action: 'end', validTo }),
      }),
    renew: (id: string, body: { validFrom?: string; validTo?: string; notes?: string } = {}) =>
      apiFetch<RoleAssignment>(`/api/role-assignments/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ action: 'renew', ...body }),
      }),
  },

  officers: {
    list: async (dept?: string): Promise<UserSession[]> => {
      const query = dept && dept !== 'SEMUA' ? `?dept=${encodeURIComponent(dept)}` : '';
      const rows = await apiFetch<OfficerRow[]>(`/api/officers${query}`);
      return rows.map(toUserSession);
    },    create: async (user: UserSession): Promise<UserSession> => {
      const row = await apiFetch<OfficerRow>('/api/officers', {
        method: 'POST',
        body: JSON.stringify(toOfficerPayload(user)),
      });
      return toUserSession(row);
    },
    /**
     * Daftar pegawai + jana nama pengguna & kata laluan sementara (Pentadbir Sistem).
     * `credentials` bernilai null apabila pegawai sudah ada dalam direktori (tiada pendua).
     */
    createAccount: async (
      input: NewOfficerInput
    ): Promise<{ officer: UserSession; credentials: IssuedCredentials | null; existing: boolean }> => {
      const { data, credentials, existing } = await apiFetchEnvelope<OfficerRow>('/api/officers', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return { officer: toUserSession(data), credentials: credentials ?? null, existing: Boolean(existing) };
    },
    /** Daftar pegawai ke direktori sahaja (tanpa akaun log masuk) — PPAJ/PPAU & KJ/KU. */
    createDirectoryOfficer: async (
      input: Pick<NewOfficerInput, 'nama' | 'dept' | 'role'>
    ): Promise<UserSession> => {
      const row = await apiFetch<OfficerRow>('/api/officers/directory', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return toUserSession(row);
    },
    /** Capaian berkesan (PBAC): peranan × skop × tempoh → senarai kebenaran. */
    access: async (identifier: string): Promise<OfficerAccess> =>
      apiFetch<OfficerAccess>(`/api/officers/${encodeURIComponent(identifier)}/access`),
    /** Jana semula kata laluan sementara bagi pegawai sedia ada (Pentadbir Sistem). */
    resetCredentials: async (identifier: string): Promise<IssuedCredentials> => {      const { credentials } = await apiFetchEnvelope<unknown>(
        `/api/officers/${encodeURIComponent(identifier)}/credentials`,
        { method: 'POST' }
      );
      if (!credentials) {
        throw new ApiError('Worker tidak memulangkan kredensial pegawai.', 500, 'NO_CREDENTIALS');
      }
      return credentials;
    },
    /** Tetapkan jawatan utama pegawai (label `officers.peranan`). */
    setPrimaryRole: async (identifier: string, roleId: string): Promise<UserSession> => {
      const row = await apiFetch<OfficerRow>(
        `/api/officers/${encodeURIComponent(identifier)}/primary-role`,
        { method: 'PUT', body: JSON.stringify({ roleId }) }
      );
      return toUserSession(row);
    },
    update: async (user: UserSession): Promise<UserSession> => {
      const identifier = encodeURIComponent(user.id || user.email);
      const row = await apiFetch<OfficerRow>(`/api/officers/${identifier}`, {
        method: 'PUT',
        body: JSON.stringify(toOfficerPayload(user)),
      });
      return toUserSession(row);
    },
    remove: (identifier: string) =>
      apiFetch<null>(`/api/officers/${encodeURIComponent(identifier)}`, { method: 'DELETE' }),
    /** Creates the officer when missing, otherwise updates the existing record. */
    save: async (user: UserSession): Promise<UserSession> => {
      if (user.id) {
        try {
          return await dataApi.officers.update(user);
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 404) throw error;
        }
      }

      try {
        return await dataApi.officers.create(user);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          return dataApi.officers.update(user);
        }
        throw error;
      }
    },
  },

  buildings: {
    list: () => apiFetch<BuildingInfo[]>('/api/buildings'),
    create: (building: {
      kod?: string;
      nama: string;
      mapX?: number;
      mapY?: number;
      mapW?: number;
      mapH?: number;
    }) =>
      apiFetch<BuildingInfo>('/api/buildings', {
        method: 'POST',
        body: JSON.stringify(building),
      }),
    update: (
      id: string,
      changes: Partial<{
        kod: string;
        nama: string;
        mapX: number | null;
        mapY: number | null;
        mapW: number | null;
        mapH: number | null;
      }>
    ) =>
      apiFetch<BuildingInfo>(`/api/buildings/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(changes),
      }),
    remove: (id: string) =>
      apiFetch<null>(`/api/buildings/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    /** Pautkan semula ruang (yang terpaut pada bangunan lain/pendua) kepada bangunan ini. */
    assignRooms: (id: string, locationIds: string[]) =>
      apiFetch<{ moved: number; building: BuildingInfo }>(
        `/api/buildings/${encodeURIComponent(id)}/rooms`,
        {
          method: 'POST',
          body: JSON.stringify({ locationIds }),
        }
      ),
  },

  locations: {
    list: () => apiFetch<LocationInfo[]>('/api/locations'),
    create: (location: LocationInfo) =>
      apiFetch<LocationInfo>('/api/locations', {
        method: 'POST',
        body: JSON.stringify(location),
      }),
    /**
     * Sama seperti `create`, tetapi turut memulangkan kiraan perubahan penjaga
     * (`changes`) — digunakan untuk menentukan sama ada KEW.PA-7 perlu dicetak semula.
     */
    createWithChanges: async (
      location: LocationInfo
    ): Promise<{ location: LocationInfo; penjaga: PerubahanPenjaga | null }> => {
      const { data, changes } = await apiFetchEnvelope<LocationInfo>('/api/locations', {
        method: 'POST',
        body: JSON.stringify(location),
      });
      return { location: data, penjaga: changes ?? null };
    },
    update: (location: LocationInfo) =>
      apiFetch<LocationInfo>(`/api/locations/${encodeURIComponent(location.id)}`, {
        method: 'PUT',
        body: JSON.stringify(location),
      }),
    remove: (id: string) =>
      apiFetch<null>(`/api/locations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    /** Tanda pin lokasi pada imej peta kampus (%, 0–100) — untuk Luar Bangunan. */
    setPin: (id: string, mapX: number, mapY: number) =>
      apiFetch<{ id: string; mapX: number; mapY: number }>(
        `/api/locations/${encodeURIComponent(id)}/pin`,
        { method: 'PUT', body: JSON.stringify({ mapX, mapY }) }
      ),
    /** Senarai aset KEW.PA-7 bagi satu ruang (untuk CSV Daftar Pemeriksaan). */
    assets: (id: string) =>
      apiFetchEnvelope<Array<{ noSiriPendaftaran: string; keterangan: string; statusFizikal: string }>>(
        `/api/locations/${encodeURIComponent(id)}/assets`
      ),
    /**
     * Selaraskan senarai aset KEW.PA-7 bagi sesuatu lokasi (diff):
     * aset sama dilangkau, baharu ditambah, berubah dikemas kini, tiada dalam
     * KEW.PA-7 dipadam.
     */
    replaceAssets: (id: string, assets: AssetPayload[]) =>
      apiFetch<{
        count: number;
        ditambah: number;
        dikemasKini: number;
        sama: number;
        dipadam: number;
        /** Baris yang diabaikan kerana No. Siri bukan format KPT/PKS/H|I|R. */
        ditolak: number;
        contohDitolak?: string[];
      }>(`/api/locations/${encodeURIComponent(id)}/assets`, {
        method: 'PUT',
        body: JSON.stringify({ assets }),
      }),
  },

  kewpa7: {
    documents: () => apiFetch<Array<Record<string, unknown>>>('/api/kewpa7/documents'),
    /** Pautkan dokumen KEW.PA-7 (r2Key) kepada lokasi untuk sejarah versi. */
    linkDocument: (r2Key: string, locationId: string) =>
      apiFetch<{ linked: number }>('/api/kewpa7/documents/link', {
        method: 'PUT',
        body: JSON.stringify({ r2Key, locationId }),
      }),
  },

  schedules: {
    list: async () => {
      const rows = await apiFetch<InspectionSchedule[]>('/api/schedules');
      return rows;
    },
    /** Aset bagi jadual — jadual kumpulan aras menggabungkan semua bilik. */
    assets: (id: string) =>
      apiFetch<
        Array<{
          noSiriPendaftaran: string;
          keterangan: string;
          statusFizikal: string;
          kodRuang: string;
          namaLokasi: string;
        }>
      >(`/api/schedules/${encodeURIComponent(id)}/assets`),
    create: async (schedule: Partial<InspectionSchedule>) => {
      const row = await apiFetch<InspectionSchedule>('/api/schedules', {
        method: 'POST',
        body: JSON.stringify(schedule),
      });
      return row;
    },
    /** Asrama/kamsis: satu jadual bagi setiap kumpulan blok + aras. */
    createKumpulan: async (schedule: Partial<InspectionSchedule>) => {
      const rows = await apiFetch<InspectionSchedule[]>('/api/schedules', {
        method: 'POST',
        body: JSON.stringify(schedule),
      });
      return rows;
    },
    update: async (id: string, schedule: Partial<InspectionSchedule>) => {
      const row = await apiFetch<InspectionSchedule>(
        `/api/schedules/${encodeURIComponent(id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(schedule),
        }
      );
      return row;
    },
    /** Tuntut slot pemeriksa — disahkan oleh PBAC pada pelayan (lantikan + konflik). */
    claim: async (id: string, slot: 1 | 2) => {
      const row = await apiFetch<InspectionSchedule>(
        `/api/schedules/${encodeURIComponent(id)}/claim`,
        {
          method: 'POST',
          body: JSON.stringify({ slot }),
        }
      );
      return row;
    },
    remove: (id: string) =>
      apiFetch<null>(`/api/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },

  cycles: {
    list: () => apiFetch<InspectionCycle[]>('/api/cycles'),
    get: (id: string) => apiFetch<CycleDetail>(`/api/cycles/${encodeURIComponent(id)}`),
    create: (payload: {
      tarikhMula: string;
      tarikhTamat: string;
      mode?: CycleMode;
      kod?: string;
    }) =>
      apiFetch<InspectionCycle>('/api/cycles', { method: 'POST', body: JSON.stringify(payload) }),
    generate: (id: string, departmentId?: string | null) =>
      apiFetch<{ created: number; schedules: number; skipped: number }>(
        `/api/cycles/${encodeURIComponent(id)}/generate`,
        { method: 'POST', body: JSON.stringify({ departmentId: departmentId ?? null }) }
      ),
    start: (id: string) =>
      apiFetch<{ snapshotId: string; pairs: number; assignments: number }>(
        `/api/cycles/${encodeURIComponent(id)}/start`,
        { method: 'POST', body: JSON.stringify({}) }
      ),
    close: (id: string) =>
      apiFetch<InspectionCycle>(`/api/cycles/${encodeURIComponent(id)}/close`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    remove: (id: string) =>
      apiFetch<null>(`/api/cycles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    eligible: (id: string, scheduleId: string) =>
      apiFetch<EligibleInspector[]>(
        `/api/cycles/${encodeURIComponent(id)}/eligible?scheduleId=${encodeURIComponent(scheduleId)}`
      ),
    reassign: (
      id: string,
      payload: { assignmentId: string; officerId: string; reason: string; note?: string }
    ) =>
      apiFetch<CycleAssignment>(`/api/cycles/${encodeURIComponent(id)}/reassign`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    getParams: (id: string) =>
      apiFetch<CycleParams>(`/api/cycles/${encodeURIComponent(id)}/params`),
    saveParams: (
      id: string,
      payload: Partial<Pick<CycleParams, 'quota' | 'tolerance' | 'overload' | 'split' | 'oddPolicy'>>
    ) =>
      apiFetch<CycleParams>(`/api/cycles/${encodeURIComponent(id)}/params`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    plan: (id: string) => apiFetch<CyclePlan>(`/api/cycles/${encodeURIComponent(id)}/plan`),
    lock: (id: string) =>
      apiFetch<LockPlanResult>(`/api/cycles/${encodeURIComponent(id)}/lock`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
  },

  notices: {
    list: (params: { scope?: 'all' | 'mine'; status?: string } = {}) => {
      const query = new URLSearchParams(
        Object.entries(params).filter(([, value]) => Boolean(value)) as [string, string][]
      ).toString();
      return apiFetch<TenureNotice[]>(`/api/notices${query ? `?${query}` : ''}`);
    },
    scan: () =>
      apiFetch<{ created: number; scanned: number }>('/api/notices/scan', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    markRead: (id: string) =>
      apiFetch<null>(`/api/notices/${encodeURIComponent(id)}/read`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
  },

  audit: {
    list: () => apiFetch<PbacAuditLog[]>('/api/audit-logs'),
    create: (log: Omit<PbacAuditLog, 'id' | 'timestamp'>) =>
      apiFetch<PbacAuditLog>('/api/audit-logs', {
        method: 'POST',
        body: JSON.stringify(log),
      }),
  },

  storage: {
    /** Muat naik fail ke Cloudflare R2; pulangkan kunci objek (cth. `kewpa11/…`). */
    upload: async (file: File, category = 'kewpa11') => {
      const form = new FormData();
      form.append('file', file);
      form.append('category', category);

      const response = await fetch(`${API_BASE_URL}/api/storage/upload`, {
        method: 'POST',
        headers: { ...authHeaders() },
        body: form,
      });
      const payload: any = await response.json().catch(() => null);
      if (!response.ok || payload?.success === false) {
        throw new ApiError(
          payload?.message || `Muat naik fail gagal (${response.status}).`,
          response.status,
          payload?.code
        );
      }
      return (payload?.data ?? payload) as {
        key: string;
        fileName: string;
        size: number;
        contentType: string;
        url: string;
      };
    },
    /** Pautan fail R2 (melalui Worker, bukan Google Drive). */
    fileUrl: (key: string) => `${API_BASE_URL}/api/storage/file/${encodeURIComponent(key)}`,
  },

  publicStats: async (): Promise<PublicStats> =>
    await apiFetch<PublicStats>('/api/public/stats'),
  assetHealth: async (): Promise<AssetHealth> =>
    await apiFetch<AssetHealth>('/api/asset-health'),

  settings: {
    get: async (): Promise<SystemSettings> => {
      const data = await apiFetch<Partial<SystemSettings>>('/api/settings');
      return {
        sesiTahun: data.sesiTahun ?? '',
        tarikhMulaSesi: data.tarikhMulaSesi ?? '',
        tarikhTamatSesi: data.tarikhTamatSesi ?? '',
        tarikhPraJkpak: data.tarikhPraJkpak ?? '',
        ambangAmaranHari: Number(data.ambangAmaranHari) || 0,
        sasaranLiputanPeratus: Number(data.sasaranLiputanPeratus) || 0,
        minimumPegawaiPemeriksa: Number(data.minimumPegawaiPemeriksa) || 0,
        enforceCrossInspection: Boolean(data.enforceCrossInspection),
        enforceCustodianGuard: Boolean(data.enforceCustodianGuard),
        enforceMaintenanceJustification: Boolean(data.enforceMaintenanceJustification),
        namaInstitusi: data.namaInstitusi ?? '',
        kodInstitusi: data.kodInstitusi ?? '',
        namaUnitAset: data.namaUnitAset ?? '',
        pegawaiAsetUtama: data.pegawaiAsetUtama ?? '',
        ketuaUnitAset: data.ketuaUnitAset ?? '',
        emelUnitAset: data.emelUnitAset ?? '',
        telefonUnitAset: data.telefonUnitAset ?? '',
        petaKampusKey: data.petaKampusKey,
        petaKampusNama: data.petaKampusNama,
        petaKampusLebar: data.petaKampusLebar,
        petaKampusTinggi: data.petaKampusTinggi,
      };
    },
    save: (settings: SystemSettings) =>
      apiFetch<SystemSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      }),
    /** Senarai sesi tahunan dalam D1 — pilihan tahun aktif & rujukan sejarah. */
    listSessions: () => apiFetch<SessionYear[]>('/api/settings/sessions'),
    /** Muat naik imej peta kampus ke R2 (Pentadbir Sistem) — pentadbir menanda bangunan di atasnya. */
    uploadCampusMap: async (file: File, lebar: number, tinggi: number): Promise<SystemSettings> => {
      const body = new FormData();
      body.append('file', file);
      body.append('lebar', String(lebar));
      body.append('tinggi', String(tinggi));

      const response = await fetch(`${API_BASE_URL}/api/settings/campus-map`, {
        method: 'POST',
        headers: { ...authHeaders() },
        body,
      });
      const payload: any = await response.json().catch(() => null);
      if (response.status === 401 && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(UNAUTHORIZED_EVENT, {
            detail: { code: payload?.code, message: payload?.message },
          })
        );
      }
      if (!response.ok || payload?.success === false) {
        throw new ApiError(
          payload?.message || `Ralat memuat naik peta (${response.status})`,
          response.status,
          payload?.code,
          payload
        );
      }
      return payload?.data as SystemSettings;
    },
    removeCampusMap: () =>
      apiFetch<SystemSettings>('/api/settings/campus-map', { method: 'DELETE' }),
  },
};

/** URL fail R2 melalui Worker (imej peta kampus dan dokumen lain). */
export function storageFileUrl(key?: string | null): string | null {
  if (!key) return null;
  return `${API_BASE_URL}/api/storage/file/${encodeURIComponent(key)}`;
}

export const EMPTY_SETTINGS: SystemSettings = {
  sesiTahun: '',
  tarikhMulaSesi: '',
  tarikhTamatSesi: '',
  tarikhPraJkpak: '',
  ambangAmaranHari: 0,
  sasaranLiputanPeratus: 0,
  minimumPegawaiPemeriksa: 0,
  enforceCrossInspection: false,
  enforceCustodianGuard: false,
  enforceMaintenanceJustification: false,
  namaInstitusi: '',
  kodInstitusi: '',
  namaUnitAset: '',
  pegawaiAsetUtama: '',
  ketuaUnitAset: '',
  emelUnitAset: '',
  telefonUnitAset: '',
};

export type InspectionStatus = 'Belum Mula' | 'Sedang Dijalankan' | 'Selesai' | 'Tertangguh';

export type AssetCategory = 
  | 'Semua (Harta Modal & Aset Bernilai Rendah)'
  | 'Harta Modal Sahaja'
  | 'Aset Alih Bernilai Rendah Sahaja';

export type KodStatusAset = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

/** Bilangan aset bagi setiap status fizikal KEW.PA-11. */
export type PecahanStatus = Record<KodStatusAset, number>;

export interface JustifikasiStatus {
  /** Ada dokumen sokongan? (status C–F) */
  adaDokumen?: boolean;
  /** No. rujukan dokumen (pilihan). */
  rujukan?: string;
  /** Sebab piawai terpilih (status B — Tidak Digunakan). */
  sebab?: string;
}

export type JustifikasiMap = Partial<Record<KodStatusAset, JustifikasiStatus>>;

/** Status pematuhan bagi setiap elemen pemeriksaan PP AM 2.4. */
export type StatusPematuhanElemen = 'PATUH' | 'SEBAHAGIAN PATUH' | 'TIDAK PATUH';

export interface PenemuanElemen {
  status: StatusPematuhanElemen;
  catatan: string;
}

/** Penemuan tiga elemen pemeriksaan: fizikal, rekod daftar dan penyimpanan. */
export interface PematuhanElemen {
  fizikal: PenemuanElemen;
  rekod: PenemuanElemen;
  penyimpanan: PenemuanElemen;
}

export type TahapPematuhan = 'CEMERLANG' | 'BAIK' | 'MEMUASKAN' | 'KURANG MEMUASKAN';

/** Kiraan status fizikal aset berdaftar (`assets.status_fizikal`). */
export interface AssetHealth {
  jumlah: number;
  baik: number;
  rosak: number;
  usang: number;
  hilang: number;
}

/** Statistik agregat awam untuk halaman landing (tanpa data aset). */
export interface PublicStats {
  jabatan: number;
  lokasi: number;
  jadual: number;
  pegawai: number;
}

export interface LaporanPraJkpak {
  baik: number;
  rosak: number;
  usang: number;
  hilang: number;
  /** Pecahan penuh A–F (A Sedang Digunakan … F Hilang). */
  pecahan?: PecahanStatus;
  /** Justifikasi & dokumen sokongan bagi status B–F. */
  justifikasi?: JustifikasiMap;
  noLaporanKerosakan?: string;
  tarikhAduan?: string;
  noPesananKerajaan?: string;
  statusPenyelenggaraan?: string;
  sebabTidakDigunakan?: string;
  justifikasiTidakDigunakan?: string;
  syorTindakanUsang?: string;
  cadangan?: string;
  tarikhHantar?: string;
  disahkanOleh?: string;
  /** Penemuan elemen PP AM 2.4 — wajib sebelum KEW.PA-11 boleh dihantar. */
  pematuhanElemen?: PematuhanElemen;
  /** Tahap pematuhan keseluruhan; kosong = diterbitkan daripada penemuan elemen. */
  tahapPematuhan?: TahapPematuhan;
}

export interface InspectionSchedule {
  id: string;
  kod: string;
  /** Siri pemeriksaan 1/2/3 (sukuan) — satu ruang hanya dijadualkan sekali per sesi. */
  siri?: number;
  /** Asrama/kamsis: aras pada blok (jadual dipecah mengikut aras). */
  aras?: string;
  /** Hanya untuk permintaan pendaftaran: kunci kumpulan aras asrama (satu jadual setiap kumpulan). */
  kumpulanAras?: string[];
  /** Jumlah aset seluruh lokasi (KEW.PA-7); `kuantiti` ialah bahagian aras ini. */
  kuantitiLokasi?: number;
  /** Kod ruang direktori lokasi (untuk padanan jadual ↔ ruang). */
  kodRuang?: string;
  /** ID lokasi (untuk semakan aset / CSV KEW.PA-7). */
  locationId?: string;
  /** ID lokasi yang dipilih semasa pendaftaran jadual. */
  lokasiId?: string;
  jabatan: string;
  lokasi: string;
  kategori: AssetCategory;
  kuantiti: number;
  /** Kosong ('') = belum ditetapkan oleh Penyelia Lokasi. */
  tarikhMula: string;
  tarikhTamat: string;
  /** Kosong ('') = slot belum dituntut (self-assign pemeriksa). */
  pemeriksa1: string;
  pemeriksa1Email?: string;
  pemeriksa2: string;
  pemeriksa2Email?: string;
  penjaga: string;
  /** No. telefon Penyelia Lokasi (daripada direktori pegawai). */
  penjagaTel?: string;
  penjagaEmel?: string;
  /** Semua pegawai bertanggungjawab ruang (selaras Direktori Lokasi). */
  penjagaSenarai?: Array<{ nama: string; telefon: string; emel?: string }>;
  status: InspectionStatus;
  catatan?: string;
  /** R2 object key returned by the Cloudflare Worker API. */
  kewpa11DocKey?: string;
  laporanPraJkpak?: LaporanPraJkpak;
  /** Tahun sesi pemeriksaan (kepala laporan). */
  tahun?: number;
  pemeriksa1Gred?: string;
  pemeriksa2Gred?: string;
  /** Pegawai yang mengesahkan dapatan (pemisahan tugas). */
  disahkanOleh?: string;
  tarikhPengesahan?: string;
  createdBy?: string;
  createdAt?: string;
}

export type SystemRole = 
  | 'Ketua Jabatan / Unit (KJ/KU)'
  | 'Ketua Program (KP)'
  | 'Pegawai Aset (PA)'
  | 'Penolong Pegawai Aset Jabatan/Unit (PPAJ/PPAU)'
  | 'Penyelia Lokasi (PL)'
  | 'Pemantau / Penyelia Lokasi (Atas Nama)'
  | 'Pegawai Pemeriksa (PP)'
  | 'Pentadbir Sistem'
  | 'Pelawat Pengurusan (Baca-Sahaja)'
  | 'Belum Dilantik';

/** Ringkasan peranan aktif pegawai (jawatan + lantikan). */
export interface OfficerRoleSummary {
  roleId: string;
  roleName: string;
  kategori: 'JAWATAN' | 'LANTIKAN' | string;
  scopeType: string;
  scopeId: string | null;
  validTo: string | null;
}

/** Kiraan perubahan penjaga ruang selepas simpan (diff). */
export interface PerubahanPenjaga {
  ditambah: number;
  dikemasKini: number;
  dipadam: number;
  sama: number;
}

/** Ringkasan perubahan selepas KEW.PA-7 disimpan (data dikemas kini mengikut perbezaan). */
export interface RingkasanPerubahanKewpa7 {
  aset: { count: number; ditambah: number; dikemasKini: number; sama: number; dipadam: number };
  penjaga: PerubahanPenjaga | null;
  /** Benar jika ada aset/penyelia yang ditambah, dikemas kini atau dipadam. */
  adaPerubahan: boolean;
  mesej: string;
}

export interface UserSession {
  id?: string;
  email: string;
  name: string;
  dept: string;
  role: SystemRole | string;
  grade?: string;
  phone?: string;
  ext?: string;
  status?: 'Aktif' | 'Cuti' | 'Tidak Aktif';
  /** Semua peranan aktif — seorang pegawai boleh memegang lebih daripada satu. */
  roles?: OfficerRoleSummary[];
  /**
   * Ruang yang diselia — diterbitkan daripada lantikan PENYELIA_LOKASI (skop LOCATION)
   * dan penjaga ruang KEW.PA-7. Satu sumber dengan `v_locations_full.penjaga`,
   * jadi Direktori Pegawai dan Direktori Lokasi tidak boleh bercanggah.
   */
  lokasiDiselia?: OfficerLokasiDiselia[];
}

export interface OfficerLokasiDiselia {
  id: string;
  kodRuang: string;
  nama: string;
  bangunan?: string;
}

export interface DepartmentInfo {
  id: string;
  name: string;
  crossPartnerId: string;
  ketuaJabatan?: string;
  ketuaPemeriksa?: string;
  penyelaras?: string;
  penolongPegawaiAset?: string;
  totalLokasi?: number;
  totalAset?: number;
  blokBangunan?: string;
  statusPemeriksaan?: string;
  /** 0 = unit sistem/pentadbiran (bukan unit operasi pemeriksaan). */
  isOperational?: number;
}

export type RoleScopeType = 'GLOBAL' | 'DEPARTMENT' | 'LOCATION';
export type RoleAssignmentStatus = 'AKTIF' | 'DITAMATKAN';

export interface RoleDefinition {
  id: string;
  nama: string;
  scopeType: RoleScopeType;
  defaultTenureMonths?: number | null;
  keterangan?: string;
  /** JAWATAN = jawatan hakiki (1 pegawai); LANTIKAN = kuasa bertempoh. */
  kategori?: 'JAWATAN' | 'LANTIKAN';
}

export interface RoleAssignment {
  id: string;
  officerId: string;
  roleId: string;
  roleName: string;
  scopeType: RoleScopeType;
  scopeId?: string | null;
  validFrom: string;
  validTo?: string | null;
  status: RoleAssignmentStatus;
  notes?: string | null;
  createdAt?: string;
}

export interface RoleAssignmentInput {
  officerId?: string;
  officerEmail?: string;
  role?: string;
  scopeType?: RoleScopeType;
  scopeId?: string | null;
  validFrom?: string;
  validTo?: string;
  notes?: string;
}

/** Ringkasan lantikan Pegawai Pemeriksa bagi sesi semasa (tarikh luput). */
export interface AppointmentSummary {
  assignmentId: string;
  validFrom: string;
  validTo?: string | null;
  activeToday: boolean;
  daysRemaining?: number | null;
}

export type CycleMode = 'SEHALA' | 'TIMBAL_BALIK';
export type CycleStatus = 'DRAF' | 'AKTIF' | 'SELESAI';

export interface InspectionCycle {
  id: string;
  sessionId: string;
  kod: string;
  mode: CycleMode;
  tarikhMula: string;
  tarikhTamat: string;
  status: CycleStatus;
  snapshotAt?: string | null;
  createdAt?: string;
  totalLocations?: number;
  claimedSlots?: number;
  openSlots?: number;
  flaggedCount?: number;
}

export interface CycleAssignment {
  id: string;
  cycleId: string;
  scheduleId?: string | null;
  locationId: string;
  kodRuang?: string | null;
  locationName?: string | null;
  departmentId?: string | null;
  slot?: number | null;
  inspectorId?: string | null;
  inspectorName?: string | null;
  inspectorEmail?: string | null;
  status: string;
  claimedAt?: string | null;
}

export interface CycleFlag {
  assignmentId: string;
  code: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface CycleDetail {
  cycle: InspectionCycle;
  assignments: CycleAssignment[];
  flags: CycleFlag[];
}

export interface EligibleInspector {
  officerId: string;
  nama: string;
  emel: string;
  dept: string;
}

export type TenureNoticeType = 'LUPUT_60_HARI' | 'TAMAT';

export interface TenureNotice {
  id: string;
  assignmentId: string;
  officerId: string;
  officerName?: string | null;
  officerEmail?: string | null;
  roleId: string;
  roleName?: string | null;
  jenis: TenureNoticeType;
  tarikhLuput?: string | null;
  mesej: string;
  severity: 'info' | 'warning' | 'critical';
  status: 'BARU' | 'DIBACA';
  createdAt: string;
}

export type PairMode = 'TIMBAL_BALIK' | 'SEHALA';
export type OddUnitPolicy = 'SIMPANAN' | 'TIGA';

export interface CycleParams {
  cycleId: string;
  quota: number;
  tolerance: number;
  overload: number;
  split: number;
  oddPolicy: OddUnitPolicy;
  planVersion: number;
  lockedAt?: string | null;
}

export interface PlanUnitRow {
  unitId: string;
  assetCount: number;
  inspectorCount: number;
  groupCount: number;
  reserveCount: number;
}

export interface PlanGroupRow {
  id: string;
  unitId: string;
  memberIds: string[];
  reserveMemberIds: string[];
}

export interface PlanDecision {
  unitA: string;
  unitB?: string | null;
  mode: PairMode;
  weightAB?: number | null;
  weightBA?: number | null;
  reason: string;
}

export interface PlanAssignment {
  groupId: string;
  unitId: string;
  locationId: string;
  targetUnitId: string;
  assetCount: number;
  direction: PairMode;
  splitIndex: number;
}

export interface CyclePlan {
  cycle: { id: string; kod: string; tarikhMula: string; tarikhTamat: string };
  params: Omit<CycleParams, 'cycleId' | 'planVersion' | 'lockedAt'>;
  units: PlanUnitRow[];
  groups: PlanGroupRow[];
  decisions: PlanDecision[];
  allocation: {
    assignments: PlanAssignment[];
    unassigned: { locationId: string; unitId: string; assetCount: number }[];
    groupLoad: Record<string, number>;
    assignedAssets: number;
    totalAssets: number;
    coverage: number;
  };
  suggestedQuota: number;
  /** Zon pemeriksaan: unit digabung, beban per kumpulan, mod & sebab. */
  zones?: PlanZoneRow[];
  /** Amaran beban (maklumat sahaja). */
  warnings?: string[];
  /** Penghalang: Kunci Pelan ditolak selagi ada. */
  blockers?: string[];
  planVersion: number;
  activeInspectors: number;
}

export interface PlanZoneRow {
  id: string;
  unitIds: string[];
  assetCount: number;
  inspectorCount: number;
  groupCount: number;
  loadPerGroup: number;
  kind: 'PASANGAN' | 'GABUNGAN' | 'TUNGGAL' | 'TANPA_PEMERIKSA';
  mode: 'TIMBAL_BALIK' | 'SEHALA';
  note: string;
}

export interface LockPlanResult {
  planVersion: number;
  groups: number;
  pairings: number;
  targets: number;
  schedulesCreated: number;
  assignmentsCreated: number;
  preservedTargets: number;
}

export interface PegawaiBertanggungjawab {
  id: string;
  nama: string;
  jawatan?: string;
  emel?: string;
  tel?: string;
  /**
   * Asal nama dalam KEW.PA-7: `DISAHKAN` = (b) Disahkan oleh (Penyelia Lokasi — penjaga
   * ruang), `DISEDIAKAN` = (a) Disediakan oleh (KJ/KU — penyedia borang, bukan penjaga).
   */
  sumber?: 'DISAHKAN' | 'DISEDIAKAN';
}

/** Bangunan / blok kampus — pin peta ditetapkan pentadbir melalui `backend/routes/buildings.ts`. */
export interface BuildingInfo {
  id: string;
  kod: string;
  nama: string;
  /** Kedudukan pada imej peta kampus (peratus 0–100 dari kiri atas). */
  mapX?: number | null;
  mapY?: number | null;
  /** Saiz kotak (%); kosong/0 bermakna bangunan ditanda sebagai pin. */
  mapW?: number | null;
  mapH?: number | null;
  totalLokasi: number;
  totalAset: number;
}

export interface LocationInfo {
  id: string;
  kodRuang: string;
  nama: string;
  jabatan: string;
  kategoriRuang:
    | 'Makmal Komputer'
    | 'Bengkel Teknikal'
    | 'Bilik Kuliah'
    | 'Bilik Pelayan'
    | 'Stor & Arkib'
    | 'Pejabat Pentadbiran'
    | 'Studio'
    | 'Pusat Sumber'
    | 'Luar Bangunan';
  bangunan: string;
  /** Id bangunan kanonik (`buildings.id`) — gunakan untuk mengelompokkan ruang pada peta. */
  buildingId?: string;
  aras: string;
  /** Pin lokasi pada imej peta kampus (%, 0–100) — Luar Bangunan tiada pin bangunan. */
  mapX?: number;
  mapY?: number;
  /** Asrama: kunci blok+aras bilik ini (cth. `130101/BGN/ALA/01`); jadual dijana per kumpulan. */
  kumpulanAras?: string;
  kumpulanNama?: string;
  penjaga: string;
  penjagaJawatan?: string;
  penjagaEmel?: string;
  penjagaTel?: string;
  pegawaiBertanggungjawabList?: PegawaiBertanggungjawab[];
  anggaranAset: number;
  statusPemeriksaan: InspectionStatus;
  tarikhTerakhirDiperiksa?: string;
  jadualId?: string;
  kewpa7TerkiniId?: string;
  tarikhKemaskiniKewpa7?: string;
}

/** Satu sesi pemeriksaan tahunan (`inspection_sessions`) — disimpan dalam D1. */
export interface SessionYear {
  id: string;
  tahun: number;
  tarikhMula: string;
  tarikhTamat: string;
  tarikhPraJkpak: string;
  status: string;
  /** Sesi yang dipilih sebagai aktif dalam tetapan KV. */
  aktif: boolean;
}

export interface SystemSettings {
  sesiTahun: string;
  tarikhMulaSesi: string;
  tarikhTamatSesi: string;
  tarikhPraJkpak: string;
  ambangAmaranHari: number;
  sasaranLiputanPeratus: number;
  minimumPegawaiPemeriksa: number;
  enforceCrossInspection: boolean;
  enforceCustodianGuard: boolean;
  enforceMaintenanceJustification: boolean;
  namaInstitusi: string;
  kodInstitusi: string;
  namaUnitAset: string;
  pegawaiAsetUtama: string;
  /** Nama Ketua Unit Pengurusan Aset (UPA) — penyelia tertinggi unit aset. */
  ketuaUnitAset: string;
  emelUnitAset: string;
  telefonUnitAset: string;
  /** Imej peta kampus (R2) untuk penetapan pin/kotak bangunan. */
  petaKampusKey?: string;
  petaKampusNama?: string;
  petaKampusLebar?: number;
  petaKampusTinggi?: number;
}

export interface PbacAuditLog {
  id: string;
  userEmail: string;
  action: string;
  resourceId?: string;
  decision: 'PERMIT' | 'DENY';
  policyId: string;
  /** Peranan yang digunakan semasa tindakan diambil (acted_as_role). */
  actedAsRole?: string;
  /** Kod sebab penolakan, cth. APPOINTMENT_EXPIRED. */
  reason?: string;
  notes: string;
  timestamp: string;
}

export interface Kewpa7AssetItem {
  id: string;
  bil: number;
  noSiriPendaftaran: string;
  keteranganAset: string;
  tarikhPenempatan: string;
  statusFizikal?: 'Baik' | 'Rosak' | 'Usang' | 'Hilang';
  catatan?: string;
  kategori?: 'Harta Modal' | 'Aset Bernilai Rendah';
}

export interface Kewpa7Record {
  id: string;
  kodLokasi: string;
  lokasi: string;
  bahagian: string;
  pegawaiBertanggungjawabList: PegawaiBertanggungjawab[];
  senaraiAset: Kewpa7AssetItem[];
  tarikhMuatNaik: string;
  tarikhKemaskini?: string;
  uploadedByEmail: string;
  statusD1: 'Tersimpan D1' | 'Draf' | 'Disahkan';
  versi?: number;
  /** Kunci R2 dokumen sumber — digunakan untuk pautan sejarah KEW.PA-7 pada lokasi. */
  r2Key?: string;
}

/** Status kualiti hasil pengekstrakan KEW.PA-7 (dikira oleh `backend/src/lib/kewpa7Semakan.ts`). */
export type Kewpa7StatusSemakan = 'yakin' | 'semak' | 'kuarantin';

export interface Kewpa7Isu {
  /** Kod isu stabil, cth. `TARIKH_TIADA`, `KOD_LOKASI_TIDAK_SAH`. */
  kod: string;
  tahap: 'kuarantin' | 'semak';
  /** Laluan medan, cth. `kodLokasi`, `senaraiAset[3].tarikhPenempatan`. */
  medan: string;
  mesej: string;
}

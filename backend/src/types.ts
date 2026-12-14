import type { D1Database, KVNamespace, R2Bucket } from '@cloudflare/workers-types';

export interface Bindings {
  DB: D1Database;
  KV: KVNamespace;
  R2_BUCKET: R2Bucket;
  AI: any; // Cloudflare Workers AI binding
  ENVIRONMENT?: string;
  JWT_SECRET?: string;
  /** Bilangan iterasi PBKDF2 (string daripada vars/dev vars). */
  AUTH_ITERATIONS?: string;
  /** Resend API key (rahsia): `wrangler secret put RESEND_API_KEY`. */
  RESEND_API_KEY?: string;
  /** Pengirim e-mel yang domainnya MESTI disahkan di Resend. */
  RESEND_FROM?: string;
  /** URL portal untuk pautan dalam e-mel (lalai: worker URL produksi). */
  PORTAL_URL?: string;
}

export type InspectionStatus = 'Belum Mula' | 'Sedang Dijalankan' | 'Selesai' | 'Tertangguh';

export interface PegawaiBertanggungjawab {
  id: string;
  nama: string;
  jawatan?: string;
  emel?: string;
  tel?: string;
}

export interface LocationRecord {
  id: string;
  kodRuang: string;
  nama: string;
  jabatan: string;
  kategoriRuang: string;
  bangunan: string;
  /** Id bangunan kanonik (`locations.building_id`) — pautan ruang kepada pin peta. */
  buildingId: string;
  aras: string;
  /** Pin lokasi pada imej peta kampus (%, 0–100) — Luar Bangunan tiada pin bangunan. */
  mapX?: number;
  mapY?: number;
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

export interface ScheduleRecord {
  id: string;
  kod: string;
  aras?: string;
  kuantitiLokasi?: number;
  jabatan: string;
  lokasi: string;
  kategori: string;
  kuantiti: number;
  tarikhMula: string;
  tarikhTamat: string;
  pemeriksa1: string;
  pemeriksa1Email?: string;
  pemeriksa2: string;
  pemeriksa2Email?: string;
  penjaga: string;
  status: InspectionStatus;
  catatan?: string;
  kewpa11DocKey?: string;
  laporanPraJkpak?: any;
  tahun?: number;
  pemeriksa1Gred?: string;
  pemeriksa2Gred?: string;
  disahkanOleh?: string;
  tarikhPengesahan?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface SystemSettingsRecord {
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
  /** Profil Unit Pengurusan Aset (dipaparkan pada tetapan & surat). */
  namaUnitAset?: string;
  pegawaiAsetUtama?: string;
  /** Ketua Unit Pengurusan Aset (UPA) — pegawai tertinggi unit aset. */
  ketuaUnitAset?: string;
  emelUnitAset?: string;
  telefonUnitAset?: string;
  kodInstitusi?: string;
  /** Imej peta kampus (R2) untuk penetapan pin/kotak bangunan. */
  petaKampusKey?: string;
  petaKampusNama?: string;
  petaKampusLebar?: number;
  petaKampusTinggi?: number;
}

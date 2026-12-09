import type {
  InspectionSchedule,
  LaporanPraJkpak,
  PematuhanElemen,
  PecahanStatus,
  PenemuanElemen,
  StatusPematuhanElemen,
  TahapPematuhan,
} from './types';
import { PECAHAN_KOSONG, jumlahPecahan } from './statusAset';
import { pecahanDaripadaLaporan } from './praJkpak';
import { formatJulatTarikhMY, formatTarikhMY } from './tarikh';

/** Tiga elemen pemeriksaan PP AM 2.4 yang diisi bersama KEW.PA-11. */
export interface ElemenMeta {
  kunci: keyof PematuhanElemen;
  kod: string;
  label: string;
  keterangan: string;
}

export const ELEMEN_PEMERIKSAAN: ElemenMeta[] = [
  {
    kunci: 'fizikal',
    kod: '3.1',
    label: 'Pemeriksaan Fizikal & Identiti',
    keterangan:
      'Keberadaan aset, label Hak Kerajaan Malaysia & padanan No. Siri Pembuat/Casis.',
  },
  {
    kunci: 'rekod',
    kod: '3.2',
    label: 'Kesempurnaan Rekod Daftar',
    keterangan:
      'Daftar KEW.PA-3 & 4, paparan KEW.PA-7 di lokasi & rekod pinjaman KEW.PA-9.',
  },
  {
    kunci: 'penyimpanan',
    kod: '3.3',
    label: 'Penyimpanan & Keselamatan',
    keterangan:
      'Tempat simpanan selamat, kawalan aset menarik & rekod selenggara (KEW.PA-14/15).',
  },
];

export const STATUS_PEMATUHAN: StatusPematuhanElemen[] = [
  'PATUH',
  'SEBAHAGIAN PATUH',
  'TIDAK PATUH',
];

export const TAHAP_PEMATUHAN: TahapPematuhan[] = [
  'CEMERLANG',
  'BAIK',
  'MEMUASKAN',
  'KURANG MEMUASKAN',
];

function teks(nilai: unknown): string {
  return typeof nilai === 'string' ? nilai.trim() : '';
}

/** Gabung penemuan tersimpan dengan nilai lalai supaya setiap elemen sentiasa lengkap. */
export function normalisasiPematuhanElemen(
  input?: Partial<PematuhanElemen> | null
): PematuhanElemen {
  const hasil = {} as PematuhanElemen;
  for (const { kunci } of ELEMEN_PEMERIKSAAN) {
    const nilai = input?.[kunci] as PenemuanElemen | undefined;
    const status = STATUS_PEMATUHAN.includes(nilai?.status as StatusPematuhanElemen)
      ? (nilai?.status as StatusPematuhanElemen)
      : 'PATUH';
    hasil[kunci] = { status, catatan: teks(nilai?.catatan) };
  }
  return hasil;
}

/** Ralat yang menghalang KEW.PA-11 dihantar. */
export function validatePematuhanElemen(input?: Partial<PematuhanElemen> | null): string[] {
  const elemen = normalisasiPematuhanElemen(input);
  const ralat: string[] = [];
  for (const { kunci, label } of ELEMEN_PEMERIKSAAN) {
    const penemuan = elemen[kunci];
    if (penemuan.status !== 'PATUH' && !penemuan.catatan) {
      ralat.push(`Catatan penemuan bagi elemen "${label}" wajib diisi.`);
    }
  }
  return ralat;
}

/** Tahap dicadangkan daripada penemuan; pemeriksa boleh mengubahnya. */
export function terbitTahapPematuhan(elemen: PematuhanElemen): TahapPematuhan {
  const tidakPatuh = ELEMEN_PEMERIKSAAN.filter(
    ({ kunci }) => elemen[kunci].status === 'TIDAK PATUH'
  ).length;
  const sebahagian = ELEMEN_PEMERIKSAAN.filter(
    ({ kunci }) => elemen[kunci].status === 'SEBAHAGIAN PATUH'
  ).length;

  if (tidakPatuh === 0 && sebahagian === 0) return 'CEMERLANG';
  if (tidakPatuh === 0) return 'BAIK';
  if (tidakPatuh === 1) return 'MEMUASKAN';
  return 'KURANG MEMUASKAN';
}

/** Peratus pemeriksaan, satu titik perpuluhan; daftar sifar → "0%". */
export function kiraPeratus(diperiksa: number, daftar: number): string {
  if (!Number.isFinite(daftar) || daftar <= 0) return '0%';
  const nilai = (Math.max(diperiksa, 0) / daftar) * 100;
  return `${nilai.toFixed(1)}%`;
}

export interface ElemenLaporan extends ElemenMeta {
  status: StatusPematuhanElemen;
  catatan: string;
}

export interface LaporanPemeriksaan {
  institusi: string;
  tahun: number;
  jabatan: string;
  lokasi: string;
  kod: string;
  tarikh: string;
  pemeriksa: Array<{ nama: string; gred: string }>;
  pengesah: { nama: string; tarikh: string };
  pecahan: PecahanStatus;
  jumlahDaftar: number;
  jumlahDiperiksa: number;
  peratus: string;
  elemen: ElemenLaporan[];
  syor: string;
  tahap: TahapPematuhan;
  rumusan: string;
  /** `false` apabila penemuan elemen belum diisi (laporan lama). */
  lengkap: boolean;
}

function rumusanPemeriksaan(
  lokasi: string,
  tahap: TahapPematuhan,
  elemen: ElemenLaporan[]
): string {
  const perluTindakan = elemen.filter((item) => item.status !== 'PATUH').length;
  const asas = `Berdasarkan pemeriksaan terhadap tiga elemen utama PP AM 2.4, tahap pengurusan aset alih di ${lokasi} dinilai ${tahap}.`;

  if (perluTindakan === 0) {
    return `${asas} Ketiga-tiga elemen menunjukkan pematuhan penuh dan hanya memerlukan pemantauan berkala.`;
  }

  return `${asas} ${perluTindakan} daripada 3 elemen memerlukan tindakan susulan seperti dinyatakan dalam syor.`;
}

/**
 * Model paparan laporan per jadual. Semua medan maklumat am dan pegawai
 * diekstrak daripada rekod jadual (tiada input manual).
 */
export function binaLaporanPemeriksaan(
  schedule: InspectionSchedule,
  opsyen: { namaInstitusi?: string } = {}
): LaporanPemeriksaan {
  const laporan: LaporanPraJkpak | undefined = schedule.laporanPraJkpak;
  const { pecahan } = pecahanDaripadaLaporan(laporan);
  const elemenTersimpan = normalisasiPematuhanElemen(laporan?.pematuhanElemen);
  const elemen: ElemenLaporan[] = ELEMEN_PEMERIKSAAN.map((meta) => ({
    ...meta,
    status: elemenTersimpan[meta.kunci].status,
    catatan: elemenTersimpan[meta.kunci].catatan,
  }));

  const jumlahDaftar = Number(schedule.kuantiti) || 0;
  const jumlahDiperiksa = jumlahPecahan(pecahan) || 0;
  const lokasi = [schedule.jabatan, schedule.lokasi].filter(Boolean).join(' — ');
  const tahap = laporan?.tahapPematuhan ?? terbitTahapPematuhan(elemenTersimpan);

  return {
    institusi: opsyen.namaInstitusi?.trim() || 'POLITEKNIK KUCHING SARAWAK',
    tahun: schedule.tahun ?? new Date().getFullYear(),
    jabatan: schedule.jabatan || '—',
    lokasi: schedule.lokasi || '—',
    kod: schedule.kod || '—',
    tarikh: formatJulatTarikhMY(schedule.tarikhMula, schedule.tarikhTamat) || '—',
    pemeriksa: [
      { nama: schedule.pemeriksa1 || 'Belum dituntut', gred: schedule.pemeriksa1Gred || '—' },
      { nama: schedule.pemeriksa2 || 'Belum dituntut', gred: schedule.pemeriksa2Gred || '—' },
    ],
    pengesah: {
      nama: schedule.disahkanOleh || 'Belum disahkan',
      tarikh: formatTarikhMY(schedule.tarikhPengesahan) || '—',
    },
    pecahan: jumlahDiperiksa > 0 ? pecahan : { ...PECAHAN_KOSONG },
    jumlahDaftar,
    jumlahDiperiksa,
    peratus: kiraPeratus(jumlahDiperiksa, jumlahDaftar),
    elemen,
    syor: laporan?.cadangan?.trim() || '—',
    tahap,
    rumusan: rumusanPemeriksaan(lokasi || 'unit ini', tahap, elemen),
    lengkap: Boolean(laporan?.pematuhanElemen),
  };
}

import type { ScheduleRecord } from '../types';
import type { DB } from './db';
import type { TahapPematuhan } from './pematuhanElemen';

export interface ScheduleRow {
  id: string;
  kod: string;
  siri: number | null;
  tahun: number | null;
  aras: string | null;
  kuantitiLokasi: number;
  kodRuang: string;
  locationId: string;
  jabatan: string;
  lokasi: string;
  kodRuang: string;
  kategori: string;
  kuantiti: number;
  tarikhMula: string;
  tarikhTamat: string;
  pemeriksa1: string;
  pemeriksa1Email: string | null;
  pemeriksa1Gred: string | null;
  pemeriksa2: string;
  pemeriksa2Email: string | null;
  pemeriksa2Gred: string | null;
  penjaga: string;
  penjagaTel: string | null;
  penjagaEmel: string | null;
  penjagaSenarai: string | null;
  status: string;
  catatan: string | null;
  kewpa11DocKey: string | null;
  createdBy: string | null;
  createdAt: string | null;
  bilElok: number | null;
  bilRosak: number | null;
  bilUsang: number | null;
  bilHilang: number | null;
  pecahanStatus: string | null;
  justifikasiStatus: string | null;
  pematuhanElemen: string | null;
  tahapPematuhan: string | null;
  syorTindakan: string | null;
  tarikhPengesahan: string | null;
  disahkanOleh: string | null;
}

export function safeJson<T>(value: string): T | undefined {
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

/** "nama||telefon~~nama2||telefon2" → senarai pegawai bertanggungjawab ruang. */
export function parsePegawaiSenarai(value: string | null): Array<{ nama: string; telefon: string; emel: string }> {
  if (!value) return [];
  return value
    .split('~~')
    .map((pair) => {
      const [nama, telefon, emel] = pair.split('||');
      return {
        nama: (nama ?? '').trim(),
        telefon: (telefon ?? '').trim(),
        emel: (emel ?? '').trim(),
      };
    })
    .filter((pegawai) => pegawai.nama.length > 0);
}

export function mapSchedule(row: ScheduleRow): ScheduleRecord {
  const hasReport = row.bilElok !== null && row.bilElok !== undefined;

  return {
    id: row.id,
    kod: row.kod,
    siri: Number(row.siri) || 1,
    tahun: row.tahun ? Number(row.tahun) : undefined,
    aras: row.aras ?? undefined,
    kuantitiLokasi: Number(row.kuantitiLokasi) || 0,
    kodRuang: row.kodRuang,
    locationId: row.locationId,
    jabatan: row.jabatan,
    lokasi: row.lokasi,
    kategori: row.kategori as ScheduleRecord['kategori'],
    kuantiti: Number(row.kuantiti) || 0,
    tarikhMula: row.tarikhMula,
    tarikhTamat: row.tarikhTamat,
    pemeriksa1: row.pemeriksa1,
    pemeriksa1Email: row.pemeriksa1Email ?? undefined,
    pemeriksa1Gred: row.pemeriksa1Gred ?? undefined,
    pemeriksa2: row.pemeriksa2,
    pemeriksa2Email: row.pemeriksa2Email ?? undefined,
    pemeriksa2Gred: row.pemeriksa2Gred ?? undefined,
    penjaga: row.penjaga,
    penjagaTel: row.penjagaTel ?? '',
    penjagaEmel: row.penjagaEmel ?? '',
    penjagaSenarai: parsePegawaiSenarai(row.penjagaSenarai),
    status: row.status as ScheduleRecord['status'],
    catatan: row.catatan ?? undefined,
    kewpa11DocKey: row.kewpa11DocKey ?? undefined,
    laporanPraJkpak: hasReport
      ? {
          baik: Number(row.bilElok) || 0,
          rosak: Number(row.bilRosak) || 0,
          usang: Number(row.bilUsang) || 0,
          hilang: Number(row.bilHilang) || 0,
          pecahan: row.pecahanStatus ? safeJson(row.pecahanStatus) : undefined,
          justifikasi: row.justifikasiStatus ? safeJson(row.justifikasiStatus) : undefined,
          pematuhanElemen: row.pematuhanElemen ? safeJson(row.pematuhanElemen) : undefined,
          tahapPematuhan:
            (row.tahapPematuhan as TahapPematuhan | null) ?? undefined,
          cadangan: row.syorTindakan ?? undefined,
          tarikhHantar: row.tarikhPengesahan ?? undefined,
        }
      : undefined,
    disahkanOleh: row.disahkanOleh ?? undefined,
    tarikhPengesahan: row.tarikhPengesahan ?? undefined,
    createdBy: row.createdBy ?? undefined,
    createdAt: row.createdAt ?? undefined,
  };
}

export async function findScheduleRow(db: DB, id: string): Promise<ScheduleRow | null> {
  return db
    .prepare('SELECT * FROM v_schedules_full WHERE id = ? LIMIT 1')
    .bind(id)
    .first<ScheduleRow>();
}


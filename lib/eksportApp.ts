import type { InspectionSchedule } from './types';
import { ringkasLaporan, teksDokumen } from './praJkpak';
import { normalisasiPematuhanElemen, terbitTahapPematuhan } from './laporanPemeriksaan';

/** CSV ringkasan jadual pemeriksaan. */
export function binaCsvJadualPemeriksaan(schedules: InspectionSchedule[]): string {
  let csv =
    'Bil,Kod,Jabatan,Lokasi,Kategori,Kuantiti,TarikhMula,TarikhTamat,Pemeriksa1,Pemeriksa2,Penjaga,Status,Catatan\n';
  schedules.forEach((d, i) => {
    csv += `${i + 1},"${d.kod || ''}","${d.jabatan}","${d.lokasi}","${d.kategori}",${d.kuantiti},"${d.tarikhMula}","${d.tarikhTamat}","${d.pemeriksa1}","${d.pemeriksa2}","${d.penjaga || ''}","${d.status}","${d.catatan || ''}"\n`;
  });
  return csv;
}

/** CSV kompilasi laporan pemeriksaan (Pra-JKPAK). */
export function binaCsvPraJkpak(schedules: InspectionSchedule[]): string {
  let csv =
    'Bil,Jabatan,Lokasi,JumlahAset,A,B,C,D,E,F,DokumenC,DokumenD,DokumenE,DokumenF,SebabB,CadanganPraJKPAK,TarikhHantar,TahapPematuhan,ElemenFizikal,ElemenRekod,ElemenPenyimpanan,CatatanFizikal,CatatanRekod,CatatanPenyimpanan\n';
  const selesai = schedules.filter((s) => s.status === 'Selesai' && s.laporanPraJkpak);
  const sel = (nilai: string) => `"${String(nilai).replace(/"/g, '""')}"`;

  selesai.forEach((d, i) => {
    const ringkasan = ringkasLaporan(d.laporanPraJkpak);
    const { pecahan } = ringkasan;
    const dokumen = (kod: 'C' | 'D' | 'E' | 'F') => {
      const item = ringkasan.dokumen.find((dok) => dok.kod === kod);
      return item ? teksDokumen(item) : '';
    };
    const elemen = ringkasan.elemenLengkap
      ? normalisasiPematuhanElemen(ringkasan.pematuhanElemen)
      : null;
    const tahap = ringkasan.tahapPematuhan ?? (elemen ? terbitTahapPematuhan(elemen) : '');

    csv +=
      [
        i + 1,
        sel(d.jabatan),
        sel(d.lokasi),
        ringkasan.jumlahDiperiksa,
        pecahan.A,
        pecahan.B,
        pecahan.C,
        pecahan.D,
        pecahan.E,
        pecahan.F,
        sel(dokumen('C')),
        sel(dokumen('D')),
        sel(dokumen('E')),
        sel(dokumen('F')),
        sel(ringkasan.sebabTidakDigunakan),
        sel(ringkasan.cadangan),
        sel(ringkasan.tarikhHantar ?? ''),
        sel(tahap),
        sel(elemen?.fizikal.status ?? ''),
        sel(elemen?.rekod.status ?? ''),
        sel(elemen?.penyimpanan.status ?? ''),
        sel(elemen?.fizikal.catatan ?? ''),
        sel(elemen?.rekod.catatan ?? ''),
        sel(elemen?.penyimpanan.catatan ?? ''),
      ].join(',') + '\n';
  });

  return csv;
}

/** Muat turun teks CSV dalam pelayar (tanpa BOM, sama seperti eksport asal). */
export function muatTurunCsv(namaFail: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = namaFail;
  link.click();
  URL.revokeObjectURL(url);
}

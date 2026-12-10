import { jenisKodLokasi, normalisasiKodLokasi, type JenisKodLokasi } from './kodLokasi.ts';
import { KETERANGAN_LALAI, type Kewpa7Extracted } from './kewpa7Text.ts';

/**
 * Semakan kualiti hasil pengekstrakan KEW.PA-7.
 *
 * Prinsip `fail-safe`: pengekstrak tidak dibenarkan menyimpan data yang salah secara senyap.
 * Setiap lokasi diberi status `yakin` / `semak` / `kuarantin` berserta senarai isu supaya
 * pentadbir tahu medan mana perlu disemak — bukan sekadar medan kosong.
 */

export type TahapIsu = 'kuarantin' | 'semak';
export type StatusSemakan = 'yakin' | 'semak' | 'kuarantin';

export interface IsuKewpa7 {
  /** Kod isu stabil (boleh ditapis/dibuang dalam laporan). */
  kod: string;
  tahap: TahapIsu;
  /** Laluan medan, cth. `kodLokasi`, `senaraiAset[3].tarikhPenempatan`. */
  medan: string;
  mesej: string;
}

export interface HasilSemakan {
  status: StatusSemakan;
  jenisLokasi: JenisKodLokasi;
  jumlahAset: number;
  isu: IsuKewpa7[];
}

/** No. siri pendaftaran aset: sekurang-kurangnya tiga segmen, bermula dengan huruf. */
const NO_SIRI_RE = /^[A-Z][A-Z0-9]*(?:\/[A-Z0-9.-]+){2,}$/;

function tarikhSah(nilai: string): boolean {
  const padan = nilai.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!padan) return false;
  const hari = Number(padan[1]);
  const bulan = Number(padan[2]);
  const tahun = Number(padan[3]);
  if (tahun < 1900 || bulan < 1 || bulan > 12 || hari < 1) return false;
  const hariDalamBulan = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
  return hari <= hariDalamBulan;
}

function tarikhMasaDepan(nilai: string, hariIni: Date): boolean {
  const padan = nilai.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!padan) return false;
  const tarikh = Date.UTC(Number(padan[3]), Number(padan[2]) - 1, Number(padan[1]));
  const sempadan = Date.UTC(
    hariIni.getUTCFullYear(),
    hariIni.getUTCMonth(),
    hariIni.getUTCDate()
  );
  return tarikh > sempadan;
}

/**
 * Semak hasil pengekstrakan satu borang KEW.PA-7.
 *
 * `kuarantin` = data tidak boleh dipercayai langsung (kod lokasi hilang/tidak sah, tiada aset).
 * `semak`     = data boleh dipakai tetapi perlu pandangan manusia (medan kosong, tarikh pelik).
 * `yakin`     = tiada isu; selamat disimpan tanpa semakan tambahan.
 */
export function semakKewpa7(
  hasil: Kewpa7Extracted,
  opsyen: { hariIni?: Date; sumberTeks?: string } = {}
): HasilSemakan {
  const hariIni = opsyen.hariIni ?? new Date();
  const isu: IsuKewpa7[] = [];
  const tambah = (kod: string, tahap: TahapIsu, medan: string, mesej: string) => {
    isu.push({ kod, tahap, medan, mesej });
  };

  // Teks OCR tidak setepat lapisan teks PDF (cth. `3.` boleh dibaca `~~`), jadi hasil OCR
  // tidak pernah `yakin` — sentiasa ada sekurang-kurangnya satu isu untuk disemak manusia.
  if (opsyen.sumberTeks && /ocr/i.test(opsyen.sumberTeks)) {
    tambah(
      'TEKS_OCR',
      'semak',
      'fail',
      'Teks dibaca melalui OCR — semak semula no. siri, keterangan aset dan tarikh.'
    );
  }

  const kodMentah = String(hasil.kodLokasi ?? '').trim();
  const kodBersih = normalisasiKodLokasi(kodMentah);
  if (!kodMentah) {
    tambah('KOD_LOKASI_TIADA', 'kuarantin', 'kodLokasi', 'Kod Lokasi tidak ditemui pada borang.');
  } else if (!kodBersih) {
    tambah(
      'KOD_LOKASI_TIDAK_SAH',
      'kuarantin',
      'kodLokasi',
      `Kod lokasi "${kodMentah}" tidak mengikut bentuk 130101 / BGN / BLOK / ARAS / BILIK atau 130101 / KAW / KOD KAWASAN.`
    );
  } else if (kodBersih !== kodMentah) {
    tambah(
      'KOD_LOKASI_DINORMALKAN',
      'semak',
      'kodLokasi',
      `Kod lokasi ditulis semula daripada "${kodMentah}" kepada "${kodBersih}".`
    );
  }

  if (!String(hasil.bahagian ?? '').trim()) {
    tambah('BAHAGIAN_TIADA', 'semak', 'bahagian', 'Bahagian/Jabatan tidak ditemui pada borang.');
  }
  if (!String(hasil.lokasi ?? '').trim()) {
    tambah('LOKASI_TIADA', 'semak', 'lokasi', 'Nama lokasi tidak ditemui pada borang.');
  }

  const senaraiAset = Array.isArray(hasil.senaraiAset) ? hasil.senaraiAset : [];
  if (!senaraiAset.length) {
    tambah('TIADA_ASET', 'kuarantin', 'senaraiAset', 'Tiada baris aset dikesan pada borang.');
  }

  const kiraNoSiri = new Map<string, number>();
  senaraiAset.forEach((aset, indeks) => {
    const label = `senaraiAset[${indeks + 1}]`;
    const noSiri = String(aset.noSiriPendaftaran ?? '').trim();

    if (aset.bil !== indeks + 1) {
      tambah(
        'BIL_TIDAK_BERTURUTAN',
        'semak',
        `${label}.bil`,
        `Nombor bil ialah ${aset.bil}, sepatutnya ${indeks + 1}.`
      );
    }

    if (!NO_SIRI_RE.test(noSiri)) {
      tambah(
        'NO_SIRI_TIDAK_SAH',
        'semak',
        `${label}.noSiriPendaftaran`,
        `No. Siri Pendaftaran "${noSiri}" tidak mengikut bentuk standard.`
      );
    } else {
      const kali = (kiraNoSiri.get(noSiri) ?? 0) + 1;
      kiraNoSiri.set(noSiri, kali);
      if (kali === 2) {
        tambah(
          'NO_SIRI_BERULANG',
          'semak',
          `${label}.noSiriPendaftaran`,
          `No. Siri Pendaftaran "${noSiri}" berulang dalam borang yang sama.`
        );
      }
    }

    const tarikh = String(aset.tarikhPenempatan ?? '').trim();
    if (!tarikh) {
      tambah(
        'TARIKH_TIADA',
        'semak',
        `${label}.tarikhPenempatan`,
        'Tarikh penempatan tidak dikesan (mungkin tercetak pada baris sambungan).'
      );
    } else if (!tarikhSah(tarikh)) {
      tambah(
        'TARIKH_TIDAK_SAH',
        'semak',
        `${label}.tarikhPenempatan`,
        `Tarikh penempatan "${tarikh}" bukan tarikh sah (format dd/mm/yyyy).`
      );
    } else if (tarikhMasaDepan(tarikh, hariIni)) {
      tambah(
        'TARIKH_MASA_DEPAN',
        'semak',
        `${label}.tarikhPenempatan`,
        `Tarikh penempatan "${tarikh}" selepas tarikh hari ini.`
      );
    }

    const keterangan = String(aset.keteranganAset ?? '').trim();
    if (!keterangan || keterangan.toLowerCase() === KETERANGAN_LALAI.toLowerCase()) {
      tambah(
        'KETERANGAN_HILANG',
        'semak',
        `${label}.keteranganAset`,
        'Keterangan aset tidak dikesan pada borang.'
      );
    }
  });

  const pegawai = Array.isArray(hasil.pegawaiBertanggungjawabList)
    ? hasil.pegawaiBertanggungjawabList
    : [];
  if (!pegawai.length) {
    tambah(
      'PEGAWAI_TIADA',
      'semak',
      'pegawaiBertanggungjawabList',
      'Penyelia lokasi belum dilantik — pilih pegawai sebelum menyimpan.'
    );
  }
  pegawai.forEach((entri, indeks) => {
    if (!String(entri.jawatan ?? '').trim()) {
      tambah(
        'JAWATAN_TIADA',
        'semak',
        `pegawaiBertanggungjawabList[${indeks + 1}].jawatan`,
        `Jawatan bagi "${entri.nama}" tidak dikesan.`
      );
    }
  });

  const status: StatusSemakan = isu.some((satu) => satu.tahap === 'kuarantin')
    ? 'kuarantin'
    : isu.length
      ? 'semak'
      : 'yakin';

  return {
    status,
    jenisLokasi: jenisKodLokasi(kodBersih),
    jumlahAset: senaraiAset.length,
    isu,
  };
}

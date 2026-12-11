import { describe, expect, it } from 'vitest';
import { parseKewpa7Multi, parseKewpa7Officers, parseKewpa7Text, parseOfficerEntry } from './kewpa7Text';

describe('parseKewpa7Multi', () => {
  const halaman = (lokasi: string, kod: string, siri: string[]) =>
    [
      'Bahagian : UNIT KAMSIS',
      `Lokasi : ${lokasi}`,
      `Kod Lokasi : ${kod}`,
      ...siri.map((s, i) => `${i + 1}. ${s} ALMARI / ALMARI PAKAIAN 25/02/2014`),
    ].join('\n');

  it('memisahkan satu PDF kepada lokasi mengikut Kod Lokasi', () => {
    const hasil = parseKewpa7Multi([
      halaman('Asrama Lelaki Blok A Aras 1 Bilik 01', '130101 / BGN / ALA / 01 / B01', ['KPT/PKS/I/07/390', 'KPT/PKS/I/07/391']),
      halaman('Asrama Lelaki Blok A Aras 1 Bilik 02', '130101 / BGN / ALA / 01 / B02', ['KPT/PKS/I/07/388']),
    ]);
    expect(hasil).toHaveLength(2);
    expect(hasil[0].kodLokasi).toBe('130101 / BGN / ALA / 01 / B01');
    expect(hasil[0].senaraiAset).toHaveLength(2);
    expect(hasil[1].kodLokasi).toBe('130101 / BGN / ALA / 01 / B02');
    expect(hasil[1].senaraiAset.map((a) => a.noSiriPendaftaran)).toEqual(['KPT/PKS/I/07/388']);
  });

  it('mencantum halaman sambungan tanpa kod kepada lokasi sebelumnya', () => {
    const hasil = parseKewpa7Multi([
      halaman('BENGKEL MESIN', '130101 / BGN / JKM1 / 01 / B04', ['KPT/PKS/I/07/1']),
      '2. KPT/PKS/I/07/2 MEJA 25/02/2014',
    ]);
    expect(hasil).toHaveLength(1);
    expect(hasil[0].senaraiAset).toHaveLength(2);
  });

  it('satu halaman menghasilkan satu lokasi', () => {
    expect(parseKewpa7Multi([halaman('X', '1 / BGN / A / 01 / B1', ['KPT/PKS/I/07/9'])])).toHaveLength(1);
  });
});

const PLAIN_TEXT = [
  'KEW.PA-7  SENARAI ASET ALIH',
  'Bahagian: JKM',
  'Lokasi: Bengkel Mesin',
  'Kod Lokasi: 130101 / BGN / JKM1 / 01 / B02',
  'Pegawai Bertanggungjawab: Ahmad bin Ali - PPAJ',
  '1  KPT/PKS/H/07/13  Mesin Larik CNC  12/03/2024  Baik',
  '2  KPT/PKS/H/07/14  Kompresor Udara  15/03/2024  Rosak',
  '3  JKM/BGN/2026/0042  Meja Kerja Kayu  01/01/2026  Baik',
].join('\n');

const MARKDOWN_TABLE = [
  '# KEW.PA-7 SENARAI ASET ALIH',
  '',
  '**Jabatan**: JKM',
  '',
  '**Kod Lokasi**: 130101 / BGN / JKM1 / 01 / B02',
  '',
  '| Bil | No. Siri Pendaftaran | Keterangan Aset | Tarikh | Status |',
  '| --- | --- | --- | --- | --- |',
  '| 1 | KPT/PKS/H/07/13 | Mesin Larik CNC | 12/03/2024 | Baik |',
  '| 2 | JKM/BGN/2026/0042 | Meja Kerja Kayu | 01/01/2026 | Rosak |',
].join('\n');

describe('parseKewpa7Text', () => {
  it('mengekstrak senarai aset daripada teks rata', () => {
    const result = parseKewpa7Text(PLAIN_TEXT);

    expect(result).not.toBeNull();
    expect(result?.bahagian).toBe('JKM');
    expect(result?.lokasi).toBe('Bengkel Mesin');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B02');
    expect(result?.senaraiAset).toHaveLength(3);
    expect(result?.senaraiAset[0]).toEqual({
      bil: 1,
      noSiriPendaftaran: 'KPT/PKS/H/07/13',
      keteranganAset: 'Mesin Larik CNC',
      tarikhPenempatan: '12/03/2024',
      statusFizikal: 'Baik',
    });
    expect(result?.senaraiAset[1].statusFizikal).toBe('Rosak');
  });

  it('mengekstrak senarai aset daripada jadual markdown', () => {
    const result = parseKewpa7Text(MARKDOWN_TABLE);

    expect(result).not.toBeNull();
    expect(result?.bahagian).toBe('JKM');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B02');
    expect(result?.senaraiAset).toHaveLength(2);
    expect(result?.senaraiAset[0].noSiriPendaftaran).toBe('KPT/PKS/H/07/13');
    expect(result?.senaraiAset[0].keteranganAset).toBe('Mesin Larik CNC');
    expect(result?.senaraiAset[1].statusFizikal).toBe('Rosak');
  });

  it('memulangkan null apabila tiada kod pendaftaran aset', () => {
    expect(parseKewpa7Text('Tiada aset di sini\nHanya teks biasa.')).toBeNull();
    expect(parseKewpa7Text('')).toBeNull();
  });

  it('mengekstrak pegawai bertanggungjawab daripada baris berlabel', () => {
    const result = parseKewpa7Text(PLAIN_TEXT);

    expect(result?.pegawaiBertanggungjawabList).toHaveLength(1);
    expect(result?.pegawaiBertanggungjawabList[0]).toMatchObject({
      nama: 'Ahmad bin Ali',
      jawatan: 'PPAJ',
    });
  });
});

describe('parseOfficerEntry', () => {
  it('memisahkan nama dan jawatan dalam pelbagai format', () => {
    expect(parseOfficerEntry('Ahmad bin Ali - PPAJ')).toMatchObject({
      nama: 'Ahmad bin Ali',
      jawatan: 'PPAJ',
    });
    expect(parseOfficerEntry('Siti Aminah (Penyelia Lokasi)')).toMatchObject({
      nama: 'Siti Aminah',
      jawatan: 'Penyelia Lokasi',
    });
    expect(parseOfficerEntry('1. Tan Ah Kow, Ketua Jabatan')).toMatchObject({
      nama: 'Tan Ah Kow',
      jawatan: 'Ketua Jabatan',
    });
  });

  it('menolak baris jadual aset atau nilai tidak sah', () => {
    expect(parseOfficerEntry('KPT/PKS/H/07/13 Mesin Larik CNC')).toBeNull();
    expect(parseOfficerEntry('12/03/2024')).toBeNull();
    expect(parseOfficerEntry('Tiada')).toBeNull();
    expect(parseOfficerEntry('')).toBeNull();
  });
});

const REAL_FORM = [
  'Bahagian : JABATAN KEJURUTERAAN MEKANIKAL',
  'Lokasi : BENGKEL AUTOMOTIF',
  'Kod Lokasi : 130101 / BGN / JKM1 / 01 / B04',
  'Bil No Siri Pendaftaran Keterangan Aset Tarikh Penempatan',
  '1. KPT/PKS/R/80/33 BEKALAN KUASA / BATTERY/JUMPER POWER CHARGER 18/01/2017',
  '2. KPT/PKS/H/16/39 PERALATAN PENYELIDIKAN DAN PENGUJIAN / MULTIPLE GAS ANALYSER 15/12/2016',
  '(a) Disediakan oleh : (b) Disahkan oleh :',
  'Tandatangan Tandatangan',
  'Nama : Wilson Bin Intai Jawatan : PPPT Nama : AHMAD FAIRUZ BIN MOHAMED Jawatan : PPPT',
].join('\n');

describe('parseKewpa7Text — kod lokasi terpotong', () => {
  const ASSET = '1. KPT/PKS/R/80/33 BEKALAN KUASA 18/01/2017';

  it('menyambung kod yang berakhir dengan "/" pada baris berikutnya', () => {
    const result = parseKewpa7Text(
      ['Lokasi : BENGKEL AUTOMOTIF', 'Kod Lokasi : 130101 / BGN / JKM1 / 01 /', 'B04', ASSET].join('\n')
    );

    expect(result?.lokasi).toBe('BENGKEL AUTOMOTIF');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
  });

  it('menyambung segmen bilik yang tercicir pada baris berikutnya', () => {
    const result = parseKewpa7Text(
      ['Lokasi : BENGKEL AUTOMOTIF', 'Kod Lokasi : 130101 / BGN / JKM1 / 01', 'B04', ASSET].join('\n')
    );

    // `130101 / BGN / JKM1 / 01` + `B04` → kod mesti dipisah dengan '/'.
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
  });

  it('tidak menyambung perkataan biasa selepas kod lengkap', () => {
    const result = parseKewpa7Text(
      ['Kod Lokasi : 130101 / BGN / JKM1 / 01 / B04', 'Keterangan Aset', ASSET].join('\n')
    );

    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
  });
});

describe('parseKewpa7Text — luar bangunan (KAW)', () => {
  const ASSET = '1. KPT/PKS/R/80/33 BEKALAN KUASA 18/01/2017';

  it('mengekstrak kod KAW tiga segmen (tiada blok/aras)', () => {
    const result = parseKewpa7Text(
      [
        'Bahagian : PENTADBIRAN',
        'Lokasi : KUARTERS KELAS C',
        'Kod Lokasi : 130101 / KAW / RUMAH PENGARAH',
        ASSET,
      ].join('\n')
    );

    expect(result?.lokasi).toBe('KUARTERS KELAS C');
    expect(result?.kodLokasi).toBe('130101 / KAW / RUMAH PENGARAH');
  });

  it('menyambung kod KAW yang terpotong pada baris berikutnya', () => {
    const result = parseKewpa7Text(
      ['Lokasi : Tempat Parking Kenderaan Rasmi', 'Kod Lokasi : 130101 / KAW', '01', ASSET].join('\n')
    );

    expect(result?.kodLokasi).toBe('130101 / KAW / 01');
  });

  it('kod BGN tidak ditukar menjadi KAW dan sebaliknya', () => {
    expect(
      parseKewpa7Text(['Kod Lokasi : 130101 / BGN / ALA / 01 / B01', ASSET].join('\n'))?.kodLokasi
    ).toBe('130101 / BGN / ALA / 01 / B01');
  });
});

describe('parseKewpa7Text — ruang tak pecah (NBSP) daripada PDF', () => {
  it('menghurai label dan nilai yang dipisah oleh NBSP', () => {
    const nbsp = '\u00A0';
    const result = parseKewpa7Text(
      [
        `Bahagian${nbsp}:${nbsp}JABATAN KEJURUTERAAN MEKANIKAL`,
        `Lokasi${nbsp}:${nbsp}BENGKEL AUTOMOTIF`,
        `Kod${nbsp}Lokasi${nbsp}:${nbsp}130101 / BGN / JKM1 / 01 / B04`,
        '1. KPT/PKS/R/80/33 BEKALAN KUASA 18/01/2017',
      ].join('\n')
    );

    expect(result?.bahagian).toBe('JABATAN KEJURUTERAAN MEKANIKAL');
    expect(result?.lokasi).toBe('BENGKEL AUTOMOTIF');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
  });

  it('tidak mengisi lokasi dengan teks lain apabila label Lokasi tiada', () => {
    const result = parseKewpa7Text(
      [
        'Bahagian : JABATAN KEJURUTERAAN MEKANIKAL',
        'Kod Lokasi : 130101 / BGN / JKM1 / 01 / B04',
        'bilik Setiausaha Bahagian',
        '1. KPT/PKS/R/80/33 BEKALAN KUASA 18/01/2017',
      ].join('\n')
    );

    expect(result?.lokasi).toBe('');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
  });
});

describe('parseKewpa7Text — format medan tidak konsisten', () => {
  const ASSET_LINE = '1. KPT/PKS/R/80/33 BEKALAN KUASA 18/01/2017';

  it('menerima label tanpa titik bertindih', () => {
    const result = parseKewpa7Text(
      ['Bahagian  JABATAN KEJURUTERAAN MEKANIKAL', 'Lokasi  BENGKEL AUTOMOTIF', 'Kod Lokasi  130101 / BGN / JKM1 / 01 / B04', ASSET_LINE].join('\n')
    );

    expect(result?.bahagian).toBe('JABATAN KEJURUTERAAN MEKANIKAL');
    expect(result?.lokasi).toBe('BENGKEL AUTOMOTIF');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
  });

  it('menerima nilai pada baris berikutnya', () => {
    const result = parseKewpa7Text(
      ['Bahagian :', 'JABATAN KEJURUTERAAN MEKANIKAL', 'Lokasi :', 'BENGKEL AUTOMOTIF', 'Kod Lokasi :', '130101 / BGN / JKM1 / 01 / B04', ASSET_LINE].join('\n')
    );

    expect(result?.bahagian).toBe('JABATAN KEJURUTERAAN MEKANIKAL');
    expect(result?.lokasi).toBe('BENGKEL AUTOMOTIF');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
  });

  it('memotong nilai apabila medan lain menyusul dalam baris yang sama', () => {
    const result = parseKewpa7Text(
      ['Bahagian : JABATAN KEJURUTERAAN MEKANIKAL Lokasi : BENGKEL AUTOMOTIF Kod Lokasi : 130101 / BGN / JKM1 / 01 / B04', ASSET_LINE].join('\n')
    );

    expect(result?.bahagian).toBe('JABATAN KEJURUTERAAN MEKANIKAL');
    expect(result?.lokasi).toBe('BENGKEL AUTOMOTIF');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
  });

  it('tidak menggunakan baris medan lain sebagai nilai', () => {
    const result = parseKewpa7Text(
      ['Lokasi :', 'Kod Lokasi : 130101 / BGN / JKM1 / 01 / B04', ASSET_LINE].join('\n')
    );

    expect(result?.lokasi).toBe('');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
  });
});

describe('parseKewpa7Text — borang sebenar', () => {
  it('memetakan Bahagian/Lokasi/Kod Lokasi dengan betul', () => {
    const result = parseKewpa7Text(REAL_FORM);

    expect(result).not.toBeNull();
    expect(result?.bahagian).toBe('JABATAN KEJURUTERAAN MEKANIKAL');
    expect(result?.lokasi).toBe('BENGKEL AUTOMOTIF');
    expect(result?.kodLokasi).toBe('130101 / BGN / JKM1 / 01 / B04');
    expect(result?.senaraiAset).toHaveLength(2);
  });

  it('mengekstrak kedua-dua pegawai dan mendahulukan "Disahkan oleh"', () => {
    const result = parseKewpa7Text(REAL_FORM);
    const officers = result?.pegawaiBertanggungjawabList ?? [];

    expect(officers).toHaveLength(2);
    expect(officers.map((officer) => officer.nama)).toEqual([
      'AHMAD FAIRUZ BIN MOHAMED',
      'Wilson Bin Intai',
    ]);
    expect(officers[0].jawatan).toBe('PPPT');
  });

  it('tidak menganggap penanda seksyen sebagai nama pegawai', () => {
    const result = parseKewpa7Text(REAL_FORM);
    const names = (result?.pegawaiBertanggungjawabList ?? []).map((officer) =>
      officer.nama.toLowerCase()
    );

    expect(names.some((name) => name.includes('disahkan'))).toBe(false);
    expect(names.some((name) => name.includes('disediakan'))).toBe(false);
    expect(names.some((name) => name.includes('tandatangan'))).toBe(false);
  });
});

describe('parseKewpa7Officers', () => {
  it('mengendalikan nilai pada baris berikutnya', () => {
    const officers = parseKewpa7Officers([
      'Pegawai Bertanggungjawab:',
      'Nurul Huda binti Hassan - Penyelia Lokasi',
      'Senarai Aset',
    ]);

    expect(officers).toHaveLength(1);
    expect(officers[0].nama).toBe('Nurul Huda binti Hassan');
    expect(officers[0].jawatan).toBe('Penyelia Lokasi');
  });

  it('menggabungkan pasangan Nama/Jawatan dalam blok tandatangan', () => {
    const officers = parseKewpa7Officers([
      'Disediakan oleh',
      'Nama: Wong Mei Ling',
      'Jawatan: PPAJ',
    ]);

    expect(officers).toHaveLength(1);
    expect(officers[0]).toMatchObject({ nama: 'Wong Mei Ling', jawatan: 'PPAJ' });
  });

  it('tidak mengulang pegawai yang sama', () => {
    const officers = parseKewpa7Officers([
      'Pegawai Bertanggungjawab: Ahmad bin Ali - PPAJ',
      'Nama: Ahmad bin Ali',
      'Jawatan: PPAJ',
    ]);

    expect(officers).toHaveLength(1);
  });

  it('memulangkan senarai kosong apabila tiada pegawai dinyatakan', () => {
    expect(parseKewpa7Officers(['Senarai Aset', 'KPT/PKS/H/07/13 Mesin Larik'])).toEqual([]);
  });

  it('menanda (b) Disahkan sebagai penjaga dan (a) Disediakan sebagai penyedia', () => {
    const officers = parseKewpa7Officers([
      '(a) Disediakan oleh :                     (b) Disahkan oleh :',
      'Nama : Wilson Bin Intai                    Nama : MARGRET AK. JENANG',
      'Jawatan : PPPT                             Jawatan : PENYELIA ASRAMA',
    ]);

    expect(officers).toHaveLength(2);
    // (b) Disahkan didahulukan sebagai pegawai utama.
    expect(officers[0]).toMatchObject({
      nama: 'MARGRET AK. JENANG',
      jawatan: 'PENYELIA ASRAMA',
      sumber: 'DISAHKAN',
    });
    expect(officers[1]).toMatchObject({
      nama: 'Wilson Bin Intai',
      jawatan: 'PPPT',
      sumber: 'DISEDIAKAN',
    });
  });

  it('tidak menanda sumber apabila hanya satu blok tandatangan dikesan', () => {
    const officers = parseKewpa7Officers(['Disediakan oleh', 'Nama: Wong Mei Ling', 'Jawatan: PPAJ']);

    expect(officers[0]).toMatchObject({ nama: 'Wong Mei Ling', jawatan: 'PPAJ' });
    expect(officers[0].sumber).toBeUndefined();
  });
});

/**
 * Teks verbatim daripada `sample/pop_act_search_HI_Location_pa.pdf` (Luar Bangunan / KAW)
 * selepas pengekstrakan PDF. Keterangan aset dicetak dalam sel tinggi: bahagian pertama di
 * atas baris kod, sambungan `(S/N: …)` di bawah.
 */
const PDF_KAW = [
  'KEW.PA-7',
  'Politeknik Kuching Sarawak',
  'SENARAI ASET ALIH',
  'Bahagian : UNIT PENTADBIRAN',
  'Lokasi : Tempat Parking Kenderaan Rasmi',
  'Kod Lokasi : 130101 / KAW / 01',
  'Tarikh',
  'Bil No Siri Pendaftaran Keterangan Aset',
  'Penempatan',
  'KERETA / MPV',
  '1. KPT/PKS/H/14/17 27/06/2024',
  'CR - V 2.OL I - VTEC ( A ) (S/N: PMHRM2830FD702314)',
  'KERETA / VAN',
  '2. KPT/PKS/H/14/7 27/06/2024',
  'VAN/TOYOTA HIACE WINDOW VAN 2.7 (P) (S/N: PN1JX02PX 04006486)',
  'KERETA / KERETA',
  '3. KPT/PKS/H/24/17 26/10/2026',
  'VAN GOLDEN DRAGON (S/N: PPXGA86VRPJ000292)',
  'BAS / BAS 40 PENUMPANG',
  '4. KPT/PKS/H/00/2 27/06/2024',
  'AKIJRKA (S/N: AKIJRK - 10427)',
  'BAS / BAS 40 PENUMPANG',
  '5. KPT/PKS/H/05/33 27/06/2024',
  'HINO , AKIJRKA (S/N: AKIJRK - 12238)',
  'BAS / BAS 40 PENUMPANG',
  '6. KPT/PKS/H/20/1 27/06/2024',
  'SKS COACHBUILDERS SDN BHD (S/N: PNSKS138300H19304)',
  'BAS / BAS 25 PENUMPANG',
  '7. KPT/PKS/H/12/11 27/06/2024',
  'BAS/COASTER 25 TEMPAT DUDUK/HINO XZU423R-HKMRDI (S/N: JHFYT20HX07001911)',
  'LORI/TRAK / LORI 3 TON',
  '8. KPT/PKS/H/05/32 27/06/2024',
  'HICOM LORI, MTB50DX (S/N: PML60CL2R6P012125)',
  '(a) Disediakan oleh : (b) Disahkan oleh :',
  '.............................................................. ..............................................................',
  'Tandatangan Tandatangan',
  'Nama :Wilson Bin Intai Nama :YAYAH BIN MOHAMAD OSMAN',
  'Jawatan:PPPT Jawatan:PEMANDU KENDERAAN',
  'Tarikh :10-December-2026 Tarikh :',
].join('\n');

const PDF_BGN_HALAMAN_1 = [
  'KEW.PA-7',
  'Politeknik Kuching Sarawak',
  'SENARAI ASET ALIH',
  'Bahagian : UNIT KAMSIS',
  'Lokasi : Asrama Lelaki Blok A Aras 1 Bilik 01',
  'Kod Lokasi : 130101 / BGN / ALA / 01 / B01',
  'Tarikh',
  'Bil No Siri Pendaftaran Keterangan Aset',
  'Penempatan',
  '1. KPT/PKS/I/07/390 MEJA / MEJA MESYUARAT PENDEK 25/02/2014',
  '2. KPT/PKS/I/07/391 MEJA / MEJA MESYUARAT PENDEK 25/02/2014',
  '3. KPT/PKS/R/26/401 ALMARI / ALMARI PAKAIAN (WARDROBE) 26/02/2026',
  '4. KPT/PKS/R/26/402 ALMARI / ALMARI PAKAIAN (WARDROBE) 26/02/2026',
  '5. KPT/PKS/R/26/101 KELENGKAPAN TIDUR / KATIL SINGLE 16/03/2026',
  '6. KPT/PKS/R/26/102 KELENGKAPAN TIDUR / KATIL SINGLE 16/03/2026',
  '(a) Disediakan oleh : (b) Disahkan oleh :',
  'Nama :Wilson Bin Intai Nama :AWANG ZULHANNAN BIN HJ. AWANG MOHAMAD',
  'Jawatan:PPPT Jawatan:PENYELIA ASRAMA',
].join('\n');

const PDF_BGN_HALAMAN_2 = [
  'KEW.PA-7',
  'Politeknik Kuching Sarawak',
  'SENARAI ASET ALIH',
  'Bahagian : UNIT KAMSIS',
  'Lokasi : Asrama Lelaki Blok A Aras 1 Bilik 02',
  'Kod Lokasi : 130101 / BGN / ALA / 01 / B02',
  'Tarikh',
  'Bil No Siri Pendaftaran Keterangan Aset',
  'Penempatan',
  '1. KPT/PKS/I/07/388 MEJA / MEJA MESYUARAT PENDEK 25/02/2014',
  '2. KPT/PKS/I/07/389 MEJA / MEJA MESYUARAT PENDEK 25/02/2014',
  '3. KPT/PKS/R/26/403 ALMARI / ALMARI PAKAIAN (WARDROBE) 03/03/2026',
  '4. KPT/PKS/R/26/404 ALMARI / ALMARI PAKAIAN (WARDROBE) 03/03/2026',
  'KELENGKAPAN TIDUR / KATIL',
  '5. KPT/PKS/I/11/279 01/03/2024',
  'Katil Bujang (kayu)',
  '6. KPT/PKS/R/26/103 KELENGKAPAN TIDUR / KATIL SINGLE 16/03/2026',
  '(a) Disediakan oleh : (b) Disahkan oleh :',
  'Nama :Wilson Bin Intai Nama :AWANG ZULHANNAN BIN HJ. AWANG MOHAMAD',
  'Jawatan:PPPT Jawatan:PENYELIA ASRAMA',
].join('\n');

describe('parseKewpa7Text — borang KAW sebenar (PDF contoh)', () => {
  const result = parseKewpa7Text(PDF_KAW);

  it('mengambil kod tiga segmen dan tidak mencipta blok/aras', () => {
    expect(result?.kodLokasi).toBe('130101 / KAW / 01');
    expect(result?.lokasi).toBe('Tempat Parking Kenderaan Rasmi');
    expect(result?.bahagian).toBe('UNIT PENTADBIRAN');
  });

  it('mengekstrak kesemua lapan aset', () => {
    expect(result?.senaraiAset).toHaveLength(8);
    expect(result?.senaraiAset.map((aset) => aset.noSiriPendaftaran)).toEqual([
      'KPT/PKS/H/14/17',
      'KPT/PKS/H/14/7',
      'KPT/PKS/H/24/17',
      'KPT/PKS/H/00/2',
      'KPT/PKS/H/05/33',
      'KPT/PKS/H/20/1',
      'KPT/PKS/H/12/11',
      'KPT/PKS/H/05/32',
    ]);
    expect(result?.senaraiAset[6].tarikhPenempatan).toBe('27/06/2024');
  });

  it('menggabungkan keterangan yang terbelah atas dan bawah baris kod', () => {
    expect(result?.senaraiAset[0].keteranganAset).toBe(
      'KERETA / MPV CR - V 2.OL I - VTEC ( A ) (S/N: PMHRM2830FD702314)'
    );
    expect(result?.senaraiAset[7].keteranganAset).toBe(
      'LORI/TRAK / LORI 3 TON HICOM LORI, MTB50DX (S/N: PML60CL2R6P012125)'
    );
    expect(result?.senaraiAset.map((aset) => aset.keteranganAset)).not.toContain('Aset alih');
  });

  it('memadankan setiap lajur Nama dengan Jawatan yang betul', () => {
    expect(result?.pegawaiBertanggungjawabList).toEqual([
      {
        id: 'OFF-1',
        nama: 'YAYAH BIN MOHAMAD OSMAN',
        jawatan: 'PEMANDU KENDERAAN',
        sumber: 'DISAHKAN',
      },
      { id: 'OFF-2', nama: 'Wilson Bin Intai', jawatan: 'PPPT', sumber: 'DISEDIAKAN' },
    ]);
  });
});

describe('parseKewpa7Multi — borang BGN sebenar (PDF contoh)', () => {
  const hasil = parseKewpa7Multi([PDF_BGN_HALAMAN_1, PDF_BGN_HALAMAN_2]);

  it('memisahkan dua bilik asrama mengikut kod BGN', () => {
    expect(hasil.map((lokasi) => lokasi.kodLokasi)).toEqual([
      '130101 / BGN / ALA / 01 / B01',
      '130101 / BGN / ALA / 01 / B02',
    ]);
    expect(hasil.map((lokasi) => lokasi.lokasi)).toEqual([
      'Asrama Lelaki Blok A Aras 1 Bilik 01',
      'Asrama Lelaki Blok A Aras 1 Bilik 02',
    ]);
  });

  it('mengekalkan keterangan baris tunggal dan baris berkembar', () => {
    expect(hasil[0].senaraiAset).toHaveLength(6);
    expect(hasil[1].senaraiAset).toHaveLength(6);
    expect(hasil[1].senaraiAset[0].keteranganAset).toBe('MEJA / MEJA MESYUARAT PENDEK');
    expect(hasil[1].senaraiAset[4].keteranganAset).toBe(
      'KELENGKAPAN TIDUR / KATIL Katil Bujang (kayu)'
    );
  });

  it('tidak mengambil tajuk medan atau tanda tangan sebagai keterangan', () => {
    const keterangan = hasil.flatMap((lokasi) => lokasi.senaraiAset.map((a) => a.keteranganAset));
    expect(keterangan.every((teks) => !/tandatangan|disediakan|keterangan aset|penempatan/i.test(teks))).toBe(true);
  });

  it('mendahulukan pegawai "Disahkan oleh" sebagai pegawai utama', () => {
    expect(hasil[0].pegawaiBertanggungjawabList).toEqual([
      {
        id: 'OFF-1',
        nama: 'AWANG ZULHANNAN BIN HJ. AWANG MOHAMAD',
        jawatan: 'PENYELIA ASRAMA',
        sumber: 'DISAHKAN',
      },
      { id: 'OFF-2', nama: 'Wilson Bin Intai', jawatan: 'PPPT', sumber: 'DISEDIAKAN' },
    ]);
  });
});

/**
 * Teks verbatim daripada pdf.js (`unpdf`), iaitu pengekstrak yang digunakan oleh Worker.
 * Susun aturnya berbeza daripada teks rata: baris aset dipecah kepada dua baris dan blok
 * tandatangan tercetak satu lajur.
 */
const PDF_KAW_PDFJS = `
Bahagian : UNIT PENTADBIRAN
Lokasi : Tempat Parking Kenderaan Rasmi
Kod Lokasi : 130101 / KAW / 01
Bil No Siri Pendaftaran Keterangan Aset Tarikh
Penempatan
1. KPT/PKS/H/14/17 KERETA / MPV
CR - V 2.OL I - VTEC ( A ) (S/N: PMHRM2830FD702314) 27/06/2024
2. KPT/PKS/H/14/7 KERETA / VAN
VAN/TOYOTA HIACE WINDOW VAN 2.7 (P) (S/N: PN1JX02PX 04006486) 27/06/2024
3. KPT/PKS/H/24/17 KERETA / KERETA
VAN GOLDEN DRAGON (S/N: PPXGA86VRPJ000292) 26/10/2026
4. KPT/PKS/H/00/2 BAS / BAS 40 PENUMPANG
AKIJRKA (S/N: AKIJRK - 10427) 27/06/2024
5. KPT/PKS/H/05/33 BAS / BAS 40 PENUMPANG
HINO , AKIJRKA (S/N: AKIJRK - 12238) 27/06/2024
6. KPT/PKS/H/20/1 BAS / BAS 40 PENUMPANG
SKS COACHBUILDERS SDN BHD (S/N: PNSKS138300H19304) 27/06/2024
7. KPT/PKS/H/12/11 BAS / BAS 25 PENUMPANG
BAS/COASTER 25 TEMPAT DUDUK/HINO XZU423R-HKMRDI (S/N: JHFYT20HX07001911) 27/06/2024
8. KPT/PKS/H/05/32 LORI/TRAK / LORI 3 TON
HICOM LORI, MTB50DX (S/N: PML60CL2R6P012125) 27/06/2024
(a) Disediakan oleh :
..............................................................
Tandatangan
Nama : Wilson Bin Intai
Jawatan : PPPT
Tarikh : 10-December-2026
(b) Disahkan oleh :
..............................................................
Tandatangan
Nama : YAYAH BIN MOHAMAD OSMAN
Jawatan : PEMANDU KENDERAAN
Tarikh :`;

const PDF_BGN_PDFJS_HALAMAN_2 = `
Bahagian : UNIT KAMSIS
Lokasi : Asrama Lelaki Blok A Aras 1 Bilik 02
Kod Lokasi : 130101 / BGN / ALA / 01 / B02
Bil No Siri Pendaftaran Keterangan Aset Tarikh
Penempatan
1. KPT/PKS/I/07/388 MEJA / MEJA MESYUARAT PENDEK 25/02/2014
2. KPT/PKS/I/07/389 MEJA / MEJA MESYUARAT PENDEK 25/02/2014
3. KPT/PKS/R/26/403 ALMARI / ALMARI PAKAIAN (WARDROBE) 03/03/2026
4. KPT/PKS/R/26/404 ALMARI / ALMARI PAKAIAN (WARDROBE) 03/03/2026
5. KPT/PKS/I/11/279 KELENGKAPAN TIDUR / KATIL
Katil Bujang (kayu) 01/03/2024
6. KPT/PKS/R/26/103 KELENGKAPAN TIDUR / KATIL SINGLE 16/03/2026
(a) Disediakan oleh :`;

describe('parseKewpa7Text — susun atur pdf.js (baris aset dua baris)', () => {
  const result = parseKewpa7Text(PDF_KAW_PDFJS);

  it('mengambil tarikh penempatan daripada baris sambungan', () => {
    expect(result?.senaraiAset).toHaveLength(8);
    expect(result?.senaraiAset.every((aset) => aset.tarikhPenempatan)).toBe(true);
    expect(result?.senaraiAset[0].tarikhPenempatan).toBe('27/06/2024');
    expect(result?.senaraiAset[7].tarikhPenempatan).toBe('27/06/2024');
  });

  it('menggabungkan keterangan dua baris menjadi satu', () => {
    expect(result?.senaraiAset[0].keteranganAset).toBe(
      'KERETA / MPV CR - V 2.OL I - VTEC ( A ) (S/N: PMHRM2830FD702314)'
    );
    expect(result?.senaraiAset[6].keteranganAset).toBe(
      'BAS / BAS 25 PENUMPANG BAS/COASTER 25 TEMPAT DUDUK/HINO XZU423R-HKMRDI (S/N: JHFYT20HX07001911)'
    );
  });

  it('membaca blok tandatangan satu lajur tanpa menggabungkan jawatan', () => {
    expect(result?.pegawaiBertanggungjawabList).toEqual([
      {
        id: 'OFF-1',
        nama: 'YAYAH BIN MOHAMAD OSMAN',
        jawatan: 'PEMANDU KENDERAAN',
        sumber: 'DISAHKAN',
      },
      { id: 'OFF-2', nama: 'Wilson Bin Intai', jawatan: 'PPPT', sumber: 'DISEDIAKAN' },
    ]);
  });

  it('tidak menyambung tajuk medan atau nota sebagai keterangan', () => {
    expect(result?.senaraiAset.map((aset) => aset.keteranganAset)).not.toContain('Aset alih');
    expect(
      (result?.senaraiAset ?? []).every(
        (aset) => !/penempatan|tandatangan|nota/i.test(aset.keteranganAset)
      )
    ).toBe(true);
  });
});

describe('parseKewpa7Text — baris keterangan bergantung pada baris berikutnya', () => {
  const result = parseKewpa7Text(PDF_BGN_PDFJS_HALAMAN_2);

  it('menyambung keterangan dan tarikh yang tercicir pada baris aset', () => {
    expect(result?.senaraiAset[4]).toEqual({
      bil: 5,
      noSiriPendaftaran: 'KPT/PKS/I/11/279',
      keteranganAset: 'KELENGKAPAN TIDUR / KATIL Katil Bujang (kayu)',
      tarikhPenempatan: '01/03/2024',
      statusFizikal: 'Baik',
    });
    expect(result?.senaraiAset[5].keteranganAset).toBe('KELENGKAPAN TIDUR / KATIL SINGLE');
    expect(result?.senaraiAset[5].tarikhPenempatan).toBe('16/03/2026');
  });
});

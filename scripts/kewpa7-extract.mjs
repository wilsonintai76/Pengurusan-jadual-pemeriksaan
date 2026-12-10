#!/usr/bin/env node
/**
 * CLI pengekstrakan pukal KEW.PA-7 → JSON + laporan semakan.
 *
 * Menggunakan penghurai yang SAMA dengan Worker (`backend/src/lib/kewpa7Text.ts`) supaya
 * keputusan CLI dan portal tidak pernah berbeza. Tiada panggilan AI: input ialah lapisan
 * teks PDF melalui pdf.js (`unpdf`). PDF imbasan dikuarantin, atau diproses dengan OCR
 * tempatan apabila `--ocr` diberi.
 *
 * Penggunaan:
 *   node scripts/kewpa7-extract.mjs --in sample/ --out hasil-kewpa7
 *   node scripts/kewpa7-extract.mjs --in "borang/a.pdf" --in "borang/b.pdf"
 *   node scripts/kewpa7-extract.mjs --in "borang-imbasan/" --ocr
 *
 * Pilihan:
 *   --in <laluan>          Fail PDF atau folder (boleh berulang). Wajib.
 *   --out <folder>         Folder output (lalai: kewpa7-hasil-<tarikh>).
 *   --ocr                  OCR tempatan (tesseract.js) untuk PDF tiada lapisan teks.
 *   --ocr-bahasa <b>       Bahasa tesseract (lalai `msa+eng`).
 *   --ocr-dpi <n>          Resolusi raster (lalai 200).
 *   --ocr-maks-halaman <n> Had halaman setiap PDF (lalai 25).
 *   --fail-on-kuarantin    Keluar dengan kod 2 jika ada rekod dikuarantin (untuk CI).
 *   --quiet                Hanya cetak ringkasan akhir.
 *   --help                 Papar bantuan.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { KEWPA7_PARSER_VERSION, parseKewpa7Multi, parseKewpa7Text } from '../backend/src/lib/kewpa7Text.ts';
import { semakKewpa7 } from '../backend/src/lib/kewpa7Semakan.ts';
import { ocrPdf, ocrTersedia, OCR_LALAI } from '../backend/src/lib/kewpa7Ocr.ts';

const AKAR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** PDF di bawah saiz ini hampir pasti tiada lapisan teks yang berguna. */
const MIN_TEKS = 40;

function bantuan() {
  console.log(`Pengekstrakan pukal KEW.PA-7 (parser v${KEWPA7_PARSER_VERSION})

Penggunaan:
  node scripts/kewpa7-extract.mjs --in <fail|folder> [--in ...] [--out <folder>] [--ocr]

Pilihan:
  --out <folder>        Folder output (lalai: kewpa7-hasil-YYYYMMDD-HHMM)
  --ocr                 OCR tempatan (tesseract.js) untuk PDF tiada lapisan teks
  --ocr-bahasa <b>      Bahasa tesseract (lalai ${OCR_LALAI.bahasa})
  --ocr-dpi <n>         Resolusi raster (lalai ${OCR_LALAI.dpi})
  --ocr-maks-halaman <n>  Had halaman setiap PDF (lalai ${OCR_LALAI.maksHalaman})
  --fail-on-kuarantin   Kod keluar 2 jika ada rekod dikuarantin (sesuai untuk CI)
  --quiet               Hanya cetak ringkasan akhir
  --help                Papar bantuan ini`);
}

function huraiArgumen(argv) {
  const opsyen = {
    masuk: [],
    keluar: '',
    failOnKuarantin: false,
    senyap: false,
    ocr: false,
    ocrBahasa: OCR_LALAI.bahasa,
    ocrDpi: OCR_LALAI.dpi,
    ocrMaksHalaman: OCR_LALAI.maksHalaman,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      bantuan();
      process.exit(0);
    } else if (arg === '--in') {
      const nilai = argv[i + 1];
      if (!nilai) throw new Error('--in memerlukan laluan fail atau folder.');
      opsyen.masuk.push(nilai);
      i += 1;
    } else if (arg === '--out') {
      opsyen.keluar = argv[i + 1] ?? '';
      if (!opsyen.keluar) throw new Error('--out memerlukan laluan folder.');
      i += 1;
    } else if (arg === '--ocr') {
      opsyen.ocr = true;
    } else if (arg === '--ocr-bahasa') {
      opsyen.ocrBahasa = argv[i + 1] ?? opsyen.ocrBahasa;
      i += 1;
    } else if (arg === '--ocr-dpi') {
      opsyen.ocrDpi = Number(argv[i + 1]) || opsyen.ocrDpi;
      i += 1;
    } else if (arg === '--ocr-maks-halaman') {
      opsyen.ocrMaksHalaman = Number(argv[i + 1]) || opsyen.ocrMaksHalaman;
      i += 1;
    } else if (arg === '--fail-on-kuarantin') {
      opsyen.failOnKuarantin = true;
    } else if (arg === '--quiet') {
      opsyen.senyap = true;
    } else {
      throw new Error(`Pilihan tidak dikenali: ${arg}`);
    }
  }
  if (!opsyen.masuk.length) throw new Error('Tiada input. Guna --in <fail|folder>.');
  return opsyen;
}

function capMasa() {
  const d = new Date();
  const dua = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${dua(d.getMonth() + 1)}${dua(d.getDate())}-${dua(d.getHours())}${dua(d.getMinutes())}`;
}

/** Kumpul semua fail PDF di bawah laluan input (rekursif). */
function kumpulPdf(laluan, terkumpul = []) {
  const penuh = resolve(laluan);
  if (!existsSync(penuh)) throw new Error(`Laluan tidak wujud: ${laluan}`);
  const maklumat = statSync(penuh);

  if (maklumat.isDirectory()) {
    for (const nama of readdirSync(penuh).sort()) {
      if (nama.startsWith('.') || nama === 'node_modules') continue;
      kumpulPdf(join(penuh, nama), terkumpul);
    }
    return terkumpul;
  }

  if (extname(penuh).toLowerCase() === '.pdf') terkumpul.push(penuh);
  return terkumpul;
}

/** Nama fail output yang selamat & unik (kekalkan struktur folder input). */
function namaOutput(fail, akarInput, folderKeluar, digunakan) {
  let relatif = relative(akarInput, fail).replace(/\.pdf$/i, '');
  if (relatif.startsWith('..') || relatif.includes(':')) relatif = basename(fail, extname(fail));
  relatif = relatif.split(/[\\/]+/).join(sep);

  let calon = `${relatif}.json`;
  let pembilang = 2;
  while (digunakan.has(calon.toLowerCase())) {
    calon = `${relatif}-${pembilang}.json`;
    pembilang += 1;
  }
  digunakan.add(calon.toLowerCase());
  return join(folderKeluar, calon);
}

async function teksHalaman(buffer) {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: false });
  return (Array.isArray(text) ? text : [String(text ?? '')]).map((halaman) => String(halaman));
}

/** Status terburuk antara semua lokasi dalam satu fail. */
function statusFail(statusLokasi) {
  if (statusLokasi.includes('kuarantin')) return 'kuarantin';
  if (statusLokasi.includes('semak')) return 'semak';
  return 'yakin';
}

async function prosesFail(fail, akarInput, folderKeluar, digunakan, opsyen) {
  const { senyap } = opsyen;
  const buffer = readFileSync(fail);
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const nama = relative(AKAR, fail) || fail;

  let halaman = await teksHalaman(buffer);
  let teks = halaman.join('\n').trim();
  let sumberTeks = 'pdf.js (tempatan)';
  let ocr = null;

  // PDF imbasan: tiada lapisan teks. OCR tempatan (jika dibenarkan) mengisi semula halaman.
  if (teks.length < MIN_TEKS && opsyen.ocr) {
    try {
      const hasilOcr = await ocrPdf(new Uint8Array(buffer), {
        bahasa: opsyen.ocrBahasa,
        dpi: opsyen.ocrDpi,
        maksHalaman: opsyen.ocrMaksHalaman,
      });
      const teksOcr = hasilOcr.halaman.join('\n').trim();
      if (teksOcr.length >= MIN_TEKS) {
        halaman = hasilOcr.halaman;
        teks = teksOcr;
        sumberTeks = 'OCR tempatan (tesseract.js)';
        ocr = {
          bahasa: hasilOcr.bahasa,
          dpi: hasilOcr.dpi,
          halaman: hasilOcr.halamanDiproses,
          dipotong: hasilOcr.dipotong,
          tempohMs: hasilOcr.tempohMs,
        };
      } else {
        ocr = { bahasa: hasilOcr.bahasa, dpi: hasilOcr.dpi, halaman: hasilOcr.halamanDiproses, kosong: true };
      }
    } catch (ralat) {
      ocr = { ralat: ralat?.message ?? String(ralat) };
    }
  }

  const asas = {
    fail: nama,
    sha256,
    saizBait: buffer.byteLength,
    halaman: halaman.length,
    parserVersion: KEWPA7_PARSER_VERSION,
    diekstrakPada: new Date().toISOString(),
    ...(ocr ? { ocr } : {}),
  };

  if (teks.length < MIN_TEKS) {
    const mesej = ocr?.ralat
      ? `PDF tiada lapisan teks dan OCR gagal: ${ocr.ralat}`
      : ocr
        ? 'PDF tiada lapisan teks dan OCR tidak menghasilkan teks yang boleh dibaca (cuba --ocr-dpi lebih tinggi).'
        : 'PDF tiada lapisan teks (imbasan/gambar) — jalankan semula dengan --ocr, atau OCR dokumen terlebih dahulu.';

    const keputusan = {
      ...asas,
      sumberTeks: ocr ? 'OCR tempatan (tesseract.js)' : 'tiada',
      status: 'kuarantin',
      lokasi: [],
      isuFail: [{ kod: 'TIADA_LAPISAN_TEKS', tahap: 'kuarantin', medan: 'fail', mesej }],
    };
    const laluan = namaOutput(fail, akarInput, folderKeluar, digunakan);
    mkdirSync(dirname(laluan), { recursive: true });
    writeFileSync(laluan, `${JSON.stringify(keputusan, null, 2)}\n`, 'utf8');
    if (!senyap) console.log(`  ⛔ ${nama} — ${mesej}`);
    return keputusan;
  }

  const lokasi =
    halaman.length > 1
      ? parseKewpa7Multi(halaman)
      : [parseKewpa7Text(teks)].filter(Boolean);
  const senarai = lokasi.length ? lokasi : [parseKewpa7Text(teks)].filter(Boolean);

  const hasilLokasi = senarai.map((satu, indeks) => {
    const semakan = semakKewpa7(satu, { sumberTeks });
    return {
      indeks: indeks + 1,
      kodLokasi: satu.kodLokasi,
      jenisLokasi: semakan.jenisLokasi,
      lokasi: satu.lokasi,
      bahagian: satu.bahagian,
      status: semakan.status,
      jumlahAset: semakan.jumlahAset,
      isu: semakan.isu,
      pegawaiBertanggungjawabList: satu.pegawaiBertanggungjawabList,
      senaraiAset: satu.senaraiAset,
    };
  });

  const status =
    hasilLokasi.length === 0
      ? 'kuarantin'
      : statusFail(hasilLokasi.map((satu) => satu.status));

  const keputusan = {
    ...asas,
    sumberTeks,
    status,
    lokasi: hasilLokasi,
    isuFail:
      hasilLokasi.length === 0
        ? [
            {
              kod: 'TIADA_BORANG',
              tahap: 'kuarantin',
              medan: 'fail',
              mesej: 'Teks wujud tetapi tiada baris aset KEW.PA-7 yang dapat dihurai.',
            },
          ]
        : [],
  };

  const laluan = namaOutput(fail, akarInput, folderKeluar, digunakan);
  mkdirSync(dirname(laluan), { recursive: true });
  writeFileSync(laluan, `${JSON.stringify(keputusan, null, 2)}\n`, 'utf8');

  if (!senyap) {
    const lencana = { yakin: '✅', semak: '⚠️ ', kuarantin: '⛔' }[status] ?? '•';
    const jumlahAset = hasilLokasi.reduce((jumlah, satu) => jumlah + satu.jumlahAset, 0);
    const notaOcr = ocr ? `, OCR ${ocr.halaman} hlm` : '';
    console.log(
      `  ${lencana} ${nama} — ${hasilLokasi.length} lokasi, ${jumlahAset} aset (${status}${notaOcr})`
    );
  }

  return keputusan;
}

function barisCsv(keputusan) {
  const baris = [];
  for (const lokasi of keputusan.lokasi ?? []) {
    const pegawai = lokasi.pegawaiBertanggungjawabList?.[0];
    baris.push([
      keputusan.fail,
      keputusan.sha256.slice(0, 12),
      keputusan.sumberTeks,
      keputusan.halaman,
      lokasi.kodLokasi,
      lokasi.jenisLokasi,
      lokasi.lokasi,
      lokasi.bahagian,
      lokasi.status,
      lokasi.jumlahAset,
      pegawai?.nama ?? '',
      pegawai?.jawatan ?? '',
      (lokasi.isu ?? []).map((satu) => satu.kod).join('; '),
      (lokasi.isu ?? []).map((satu) => satu.mesej).join(' | '),
    ]);
  }
  if (!baris.length) {
    baris.push([
      keputusan.fail,
      keputusan.sha256.slice(0, 12),
      keputusan.sumberTeks,
      keputusan.halaman,
      '',
      '',
      '',
      '',
      keputusan.status,
      0,
      '',
      '',
      (keputusan.isuFail ?? []).map((satu) => satu.kod).join('; '),
      (keputusan.isuFail ?? []).map((satu) => satu.mesej).join(' | '),
    ]);
  }
  return baris;
}

function petikCsv(nilai) {
  const teks = String(nilai ?? '');
  return /[",\r\n]/.test(teks) ? `"${teks.replace(/"/g, '""')}"` : teks;
}

async function main() {
  const opsyen = huraiArgumen(process.argv.slice(2));
  const failSemua = [...new Set(opsyen.masuk.flatMap((laluan) => kumpulPdf(laluan)))];

  if (!failSemua.length) {
    console.error('Tiada fail PDF ditemui.');
    process.exit(1);
  }

  const folderKeluar = resolve(opsyen.keluar || `kewpa7-hasil-${capMasa()}`);
  mkdirSync(folderKeluar, { recursive: true });
  const akarInput = resolve(opsyen.masuk[0]);
  const akarFolder = statSync(akarInput).isDirectory() ? akarInput : dirname(akarInput);

  console.log(`Pengekstrakan KEW.PA-7 — parser v${KEWPA7_PARSER_VERSION}`);
  console.log(`Fail     : ${failSemua.length} PDF`);
  console.log(`Output   : ${folderKeluar}`);
  if (opsyen.ocr) {
    const { ada, hilang } = await ocrTersedia();
    if (!ada) {
      console.error(`\n--ocr memerlukan pakej: ${hilang.join(', ')} (npm install).`);
      process.exit(1);
    }
    console.log(
      `OCR      : ${opsyen.ocrBahasa} @ ${opsyen.ocrDpi} dpi, maks ${opsyen.ocrMaksHalaman} halaman`
    );
  }
  console.log('');

  const digunakan = new Set();
  const semua = [];
  for (const fail of failSemua) {
    semua.push(await prosesFail(fail, akarFolder, folderKeluar, digunakan, opsyen));
  }

  const kiraStatus = { yakin: 0, semak: 0, kuarantin: 0 };
  const kiraLokasi = { yakin: 0, semak: 0, kuarantin: 0 };
  let jumlahAset = 0;
  let jumlahIsu = 0;
  let jumlahOcr = 0;

  for (const keputusan of semua) {
    kiraStatus[keputusan.status] += 1;
    if (keputusan.ocr && !keputusan.ocr.ralat && !keputusan.ocr.kosong) jumlahOcr += 1;
    for (const lokasi of keputusan.lokasi ?? []) {
      kiraLokasi[lokasi.status] += 1;
      jumlahAset += lokasi.jumlahAset ?? 0;
      jumlahIsu += (lokasi.isu ?? []).length;
    }
    jumlahIsu += (keputusan.isuFail ?? []).length;
  }

  const ringkasan = {
    parserVersion: KEWPA7_PARSER_VERSION,
    dijanaPada: new Date().toISOString(),
    jumlahFail: semua.length,
    jumlahLokasi: Object.values(kiraLokasi).reduce((a, b) => a + b, 0),
    jumlahAset,
    jumlahIsu,
    jumlahOcr,
    statusFail: kiraStatus,
    statusLokasi: kiraLokasi,
    fail: semua.map((keputusan) => ({
      fail: keputusan.fail,
      sha256: keputusan.sha256,
      halaman: keputusan.halaman,
      status: keputusan.status,
      lokasi: (keputusan.lokasi ?? []).map((lokasi) => lokasi.kodLokasi),
      jumlahAset: (keputusan.lokasi ?? []).reduce((jumlah, satu) => jumlah + satu.jumlahAset, 0),
      isu: (keputusan.isuFail ?? []).length + (keputusan.lokasi ?? []).reduce((j, s) => j + (s.isu ?? []).length, 0),
    })),
  };

  writeFileSync(join(folderKeluar, 'laporan.json'), `${JSON.stringify(ringkasan, null, 2)}\n`, 'utf8');

  const tajuk = [
    'fail',
    'sha256',
    'sumberTeks',
    'halaman',
    'kodLokasi',
    'jenisLokasi',
    'lokasi',
    'bahagian',
    'status',
    'jumlahAset',
    'pegawaiUtama',
    'jawatan',
    'kodIsu',
    'mesejIsu',
  ];
  const baris = [tajuk, ...semua.flatMap((keputusan) => barisCsv(keputusan))];
  // BOM supaya Excel membaca aksara Melayu dengan betul.
  const csv = `\uFEFF${baris.map((satu) => satu.map(petikCsv).join(',')).join('\r\n')}\r\n`;
  writeFileSync(join(folderKeluar, 'laporan.csv'), csv, 'utf8');

  console.log(`\nRingkasan`);
  console.log(`  Fail    : ${ringkasan.jumlahFail} (yakin ${kiraStatus.yakin}, semak ${kiraStatus.semak}, kuarantin ${kiraStatus.kuarantin})`);
  console.log(`  Lokasi  : ${ringkasan.jumlahLokasi} (yakin ${kiraLokasi.yakin}, semak ${kiraLokasi.semak}, kuarantin ${kiraLokasi.kuarantin})`);
  console.log(`  Aset    : ${jumlahAset}`);
  console.log(`  Isu     : ${jumlahIsu}`);
  if (jumlahOcr) console.log(`  OCR     : ${jumlahOcr} PDF diproses dengan OCR tempatan`);
  console.log(`  Laporan : ${join(folderKeluar, 'laporan.json')}`);
  console.log(`            ${join(folderKeluar, 'laporan.csv')}`);

  if (opsyen.failOnKuarantin && kiraStatus.kuarantin > 0) {
    console.error(`\n${kiraStatus.kuarantin} fail dikuarantin — keluar dengan kod 2.`);
    process.exit(2);
  }
}

main().catch((ralat) => {
  console.error(`Ralat: ${ralat?.message ?? ralat}`);
  process.exit(1);
});

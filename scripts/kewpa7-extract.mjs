#!/usr/bin/env node
/**
 * CLI pengekstrakan pukal KEW.PA-7 → JSON + laporan semakan.
 *
 * Menggunakan penghurai yang SAMA dengan Worker (`backend/src/lib/kewpa7Text.ts`) supaya
 * keputusan CLI dan portal tidak pernah berbeza. Tiada panggilan AI: input ialah lapisan
 * teks PDF melalui pdf.js (`unpdf`). PDF imbasan ditandakan `kuarantin` (perlu OCR).
 *
 * Penggunaan:
 *   node scripts/kewpa7-extract.mjs --in sample/ --out hasil-kewpa7
 *   node scripts/kewpa7-extract.mjs --in "borang/a.pdf" --in "borang/b.pdf"
 *
 * Pilihan:
 *   --in <laluan>          Fail PDF atau folder (boleh berulang). Wajib.
 *   --out <folder>         Folder output (lalai: kewpa7-hasil-<tarikh>).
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

const AKAR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** PDF di bawah saiz ini hampir pasti tiada lapisan teks yang berguna. */
const MIN_TEKS = 40;

function bantuan() {
  console.log(`Pengekstrakan pukal KEW.PA-7 (parser v${KEWPA7_PARSER_VERSION})

Penggunaan:
  node scripts/kewpa7-extract.mjs --in <fail|folder> [--in ...] [--out <folder>]

Pilihan:
  --out <folder>        Folder output (lalai: kewpa7-hasil-YYYYMMDD-HHMM)
  --fail-on-kuarantin   Kod keluar 2 jika ada rekod dikuarantin (sesuai untuk CI)
  --quiet               Hanya cetak ringkasan akhir
  --help                Papar bantuan ini`);
}

function huraiArgumen(argv) {
  const opsyen = { masuk: [], keluar: '', failOnKuarantin: false, senyap: false };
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

async function prosesFail(fail, akarInput, folderKeluar, digunakan, senyap) {
  const buffer = readFileSync(fail);
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const nama = relative(AKAR, fail) || fail;

  const halaman = await teksHalaman(buffer);
  const teks = halaman.join('\n').trim();
  const asas = {
    fail: nama,
    sha256,
    saizBait: buffer.byteLength,
    halaman: halaman.length,
    parserVersion: KEWPA7_PARSER_VERSION,
    diekstrakPada: new Date().toISOString(),
  };

  if (teks.length < MIN_TEKS) {
    const keputusan = {
      ...asas,
      sumberTeks: 'tiada',
      status: 'kuarantin',
      lokasi: [],
      isuFail: [
        {
          kod: 'TIADA_LAPISAN_TEKS',
          tahap: 'kuarantin',
          medan: 'fail',
          mesej: 'PDF tiada lapisan teks (imbasan/gambar) — perlu OCR sebelum pengekstrakan.',
        },
      ],
    };
    const laluan = namaOutput(fail, akarInput, folderKeluar, digunakan);
    mkdirSync(dirname(laluan), { recursive: true });
    writeFileSync(laluan, `${JSON.stringify(keputusan, null, 2)}\n`, 'utf8');
    if (!senyap) console.log(`  ⛔ ${nama} — tiada lapisan teks (kuarantin)`);
    return keputusan;
  }

  const lokasi =
    halaman.length > 1
      ? parseKewpa7Multi(halaman)
      : [parseKewpa7Text(teks)].filter(Boolean);
  const senarai = lokasi.length ? lokasi : [parseKewpa7Text(teks)].filter(Boolean);

  const hasilLokasi = senarai.map((satu, indeks) => {
    const semakan = semakKewpa7(satu);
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
    sumberTeks: 'pdf.js (tempatan)',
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
    console.log(
      `  ${lencana} ${nama} — ${hasilLokasi.length} lokasi, ${jumlahAset} aset (${status})`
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
  console.log(`Output   : ${folderKeluar}\n`);

  const digunakan = new Set();
  const semua = [];
  for (const fail of failSemua) {
    semua.push(await prosesFail(fail, akarFolder, folderKeluar, digunakan, opsyen.senyap));
  }

  const kiraStatus = { yakin: 0, semak: 0, kuarantin: 0 };
  const kiraLokasi = { yakin: 0, semak: 0, kuarantin: 0 };
  let jumlahAset = 0;
  let jumlahIsu = 0;

  for (const keputusan of semua) {
    kiraStatus[keputusan.status] += 1;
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

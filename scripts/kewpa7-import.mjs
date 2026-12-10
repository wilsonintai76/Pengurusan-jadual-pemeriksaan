#!/usr/bin/env node
/**
 * Import hasil pengekstrakan pukal KEW.PA-7 (output `kewpa7-extract.mjs`) ke D1.
 *
 * Tidak menulis semula logik perniagaan lokasi/aset: yang didaftarkan ialah **dokumen**
 * dalam `kewpa7_documents` (dengan status semakan, hash dan versi penghurai). Pentadbir
 * kemudian memadankan dokumen dengan ruang melalui UI sedia ada.
 *
 * Idempotensi: id baris ialah `K7-CLI-<sha256 12 aksara>-<indeks lokasi>`, jadi menjalankan
 * import dua kali mengemas kini baris yang sama (bukan menduplikasi).
 *
 * Penggunaan:
 *   node scripts/kewpa7-import.mjs --in hasil-kewpa7 --dry-run
 *   node scripts/kewpa7-import.mjs --in hasil-kewpa7 --apply
 *   node scripts/kewpa7-import.mjs --in hasil-kewpa7 --apply --only yakin,semak --local
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const AKAR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB_NAME = 'poliku-aset-d1';
const WRANGLER_CONFIG = 'backend/wrangler.jsonc';
const STATUS_SAH = ['yakin', 'semak', 'kuarantin'];

function bantuan() {
  console.log(`Import dokumen KEW.PA-7 ke D1

Penggunaan:
  node scripts/kewpa7-import.mjs --in <folder|fail> [pilihan]

Pilihan:
  --apply            Jalankan SQL ke D1 (lalai: hanya jana fail SQL)
  --local            Guna D1 tempatan (--remote digunakan secara lalai)
  --persist-to <dir> Folder keadaan D1 tempatan (untuk ujian/CI)
  --only <status>    Hadkan kepada status tertentu, cth. --only yakin,semak
  --keep             Simpan fail SQL selepas dijalankan
  --emit-sql         Cetak SQL ke stdout sahaja (tiada fail, tiada D1)
  --help             Papar bantuan ini`);
}

function huraiArgumen(argv) {
  const opsyen = {
    masuk: '',
    guna: false,
    tempatan: false,
    hanya: null,
    simpan: false,
    persistTo: '',
    cetakSql: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      bantuan();
      process.exit(0);
    } else if (arg === '--in') {
      opsyen.masuk = argv[i + 1] ?? '';
      i += 1;
    } else if (arg === '--apply') {
      opsyen.guna = true;
    } else if (arg === '--local') {
      opsyen.tempatan = true;
    } else if (arg === '--persist-to') {
      opsyen.persistTo = argv[i + 1] ?? '';
      i += 1;
    } else if (arg === '--emit-sql') {
      opsyen.cetakSql = true;
    } else if (arg === '--keep') {
      opsyen.simpan = true;
    } else if (arg === '--only') {
      const nilai = (argv[i + 1] ?? '').split(',').map((satu) => satu.trim()).filter(Boolean);
      const tidakSah = nilai.filter((satu) => !STATUS_SAH.includes(satu));
      if (tidakSah.length) throw new Error(`Status tidak sah: ${tidakSah.join(', ')}`);
      opsyen.hanya = nilai;
      i += 1;
    } else {
      throw new Error(`Pilihan tidak dikenali: ${arg}`);
    }
  }
  if (!opsyen.masuk && !opsyen.cetakSql) {
    throw new Error('Tiada input. Guna --in <folder|fail>.');
  }
  return opsyen;
}

/** Kumpul semua JSON (rekursif) kecuali laporan ringkasan. */
function kumpulJson(laluan, terkumpul = []) {
  const penuh = resolve(laluan);
  if (!existsSync(penuh)) throw new Error(`Laluan tidak wujud: ${laluan}`);

  if (statSync(penuh).isDirectory()) {
    for (const nama of readdirSync(penuh).sort()) {
      if (nama.startsWith('.') || nama === 'laporan.json' || nama === 'import-kewpa7.sql') continue;
      kumpulJson(join(penuh, nama), terkumpul);
    }
    return terkumpul;
  }
  if (extname(penuh).toLowerCase() === '.json') terkumpul.push(penuh);
  return terkumpul;
}

const petik = (nilai) => `'${String(nilai ?? '').replace(/'/g, "''")}'`;
const petikNombor = (nilai) => (Number.isFinite(Number(nilai)) ? String(Number(nilai)) : 'NULL');
const jsonSql = (nilai) => (nilai == null ? 'NULL' : petik(JSON.stringify(nilai)));

/** Rujuk lokasi sedia ada melalui kod ruang (dinormalkan) — tanpa pra-pertanyaan berasingan. */
const subLokasi = (kod) =>
  kod
    ? `(SELECT id FROM locations WHERE REPLACE(UPPER(kod_ruang), ' ', '') = REPLACE(UPPER(${petik(
        kod
      )}), ' ', '') LIMIT 1)`
    : 'NULL';

function barisSql(dokumen, lokasi, indeks) {
  const sha = String(dokumen.sha256 ?? '');
  const id = `K7-CLI-${sha.slice(0, 12)}-${indeks}`;
  const kod = String(lokasi?.kodLokasi ?? '');

  const data = lokasi
    ? {
        bahagian: lokasi.bahagian,
        lokasi: lokasi.lokasi,
        kodLokasi: kod,
        pegawaiBertanggungjawabList: lokasi.pegawaiBertanggungjawabList ?? [],
        senaraiAset: lokasi.senaraiAset ?? [],
        _meta: {
          parserVersion: dokumen.parserVersion,
          status: lokasi.status,
          isu: lokasi.isu ?? [],
          import: 'cli',
        },
      }
    : {
        _meta: {
          parserVersion: dokumen.parserVersion,
          status: dokumen.status,
          isu: dokumen.isuFail ?? [],
          import: 'cli',
        },
      };

  const isu = lokasi ? lokasi.isu ?? [] : dokumen.isuFail ?? [];
  const status = lokasi ? lokasi.status : dokumen.status;

  return `INSERT INTO kewpa7_documents
  (id, location_id, r2_file_key, file_name, file_size, mime_type, extracted_json, ai_model_used,
   file_sha256, parser_version, status, issues_json, sumber_teks, imported_at)
VALUES
  (${petik(id)}, ${subLokasi(kod)}, ${petik(`cli/${sha}_${basename(dokumen.fail ?? 'dokumen.pdf')}`)},
   ${petik(basename(dokumen.fail ?? 'dokumen.pdf'))}, ${petikNombor(dokumen.saizBait)}, 'application/pdf',
   ${petik(JSON.stringify(data))}, 'cli-import', ${petik(sha)}, ${petik(dokumen.parserVersion)},
   ${petik(status)}, ${petik(JSON.stringify(isu))}, ${petik(dokumen.sumberTeks ?? '')}, ${petik(
    new Date().toISOString()
  )})
ON CONFLICT(id) DO UPDATE SET
  location_id = excluded.location_id,
  r2_file_key = excluded.r2_file_key,
  file_name = excluded.file_name,
  file_size = excluded.file_size,
  extracted_json = excluded.extracted_json,
  ai_model_used = excluded.ai_model_used,
  file_sha256 = excluded.file_sha256,
  parser_version = excluded.parser_version,
  status = excluded.status,
  issues_json = excluded.issues_json,
  sumber_teks = excluded.sumber_teks,
  imported_at = excluded.imported_at;`;
}

/**
 * Hasilkan SQL import daripada senarai dokumen JSON.
 * Dieksport supaya boleh diuji (`kewpa7Import.test.ts`) tanpa wrangler.
 */
export function janaSql(dokumen, opsyen = {}) {
  const kira = { yakin: 0, semak: 0, kuarantin: 0, dilangkau: 0 };
  const sql = [];

  for (const satu of dokumen) {
    if (!satu?.sha256) {
      kira.dilangkau += 1;
      continue;
    }
    const lokasi = Array.isArray(satu.lokasi) ? satu.lokasi : [];
    const senarai = lokasi.length ? lokasi : [null];

    senarai.forEach((baris, indeks) => {
      const status = baris ? baris.status : satu.status;
      if (opsyen.hanya && !opsyen.hanya.includes(status)) {
        kira.dilangkau += 1;
        return;
      }
      kira[status] = (kira[status] ?? 0) + 1;
      sql.push(barisSql(satu, baris, indeks + 1));
    });
  }

  return { sql, kira };
}

function main() {
  const opsyen = huraiArgumen(process.argv.slice(2));
  const fail = kumpulJson(opsyen.masuk);
  if (!fail.length) {
    console.error('Tiada fail JSON ditemui. Jalankan `npm run kewpa7:extract` dahulu.');
    process.exit(1);
  }

  const dokumen = [];
  for (const laluan of fail) {
    try {
      dokumen.push(JSON.parse(readFileSync(laluan, 'utf8')));
    } catch (ralat) {
      console.warn(`  ⚠️  ${laluan} — JSON tidak sah (${ralat.message}), dilangkau.`);
    }
  }

  const { sql: pernyataan, kira } = janaSql(dokumen, { hanya: opsyen.hanya });
  const sql = ['-- Dijana oleh scripts/kewpa7-import.mjs', 'PRAGMA foreign_keys = ON;', '', ...pernyataan, ''];

  if (opsyen.cetakSql) {
    process.stdout.write(`${sql.join('\n')}\n`);
    return;
  }

  const kandungan = `${sql.join('\n')}\n`;
  const failSql = join(
    existsSync(resolve(opsyen.masuk)) && statSync(resolve(opsyen.masuk)).isDirectory()
      ? resolve(opsyen.masuk)
      : dirname(resolve(opsyen.masuk)),
    'import-kewpa7.sql'
  );
  writeFileSync(failSql, kandungan, 'utf8');

  const jumlah = kira.yakin + kira.semak + kira.kuarantin;
  console.log(`Import KEW.PA-7 → D1${opsyen.tempatan ? ' (tempatan)' : ' (remote)'}`);
  console.log(`  Fail JSON  : ${dokumen.length}`);
  console.log(`  Baris SQL  : ${jumlah} (yakin ${kira.yakin}, semak ${kira.semak}, kuarantin ${kira.kuarantin})`);
  if (kira.dilangkau) console.log(`  Dilangkau  : ${kira.dilangkau}`);
  console.log(`  SQL        : ${failSql}`);

  if (!opsyen.guna) {
    console.log('\nMod semakan: tiada perubahan pada D1. Jalankan semula dengan --apply untuk import.');
    return;
  }
  if (!jumlah) {
    console.log('\nTiada baris untuk diimport selepas penapis — D1 tidak disentuh.');
    return;
  }

  const arahan = [
    'npx wrangler d1 execute',
    DB_NAME,
    opsyen.tempatan ? '--local' : '--remote',
    '--config',
    WRANGLER_CONFIG,
    `--file="${failSql}"`,
    opsyen.persistTo ? `--persist-to="${resolve(opsyen.persistTo)}"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const hasil = spawnSync(arahan, { cwd: AKAR, stdio: 'inherit', shell: true });

  if (hasil.status !== 0) {
    console.error(`\nImport gagal (kod ${hasil.status}). Fail SQL dikekalkan: ${failSql}`);
    process.exit(hasil.status ?? 1);
  }

  if (!opsyen.simpan) {
    try {
      writeFileSync(failSql, '-- Import selesai; fail ini boleh dipadam.\n', 'utf8');
    } catch {
      /* tidak kritikal */
    }
  }
  console.log(`\n✅ ${jumlah} baris diimport ke ${DB_NAME}.`);
}

// Hanya jalankan CLI apabila fail ini dieksekusi terus (bukan diimport oleh ujian).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (ralat) {
    console.error(`Ralat: ${ralat.message}`);
    process.exit(1);
  }
}

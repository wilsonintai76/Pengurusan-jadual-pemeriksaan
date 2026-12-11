#!/usr/bin/env node
/**
 * Versioned Cloudflare deploy.
 *
 *   1. Bumps the build counter in version.json (`<pkg.version>+build.N`)
 *   2. Migrates the remote D1 schema and deploys the Hono worker (optional)
 *   3. Builds the Vite SPA with the backend URL baked in
 *   4. Deploys the SPA worker with the version as the Cloudflare version tag
 *
 * Usage:
 *   node scripts/deploy.mjs                 # backend + frontend
 *   node scripts/deploy.mjs --backend-only
 *   node scripts/deploy.mjs --frontend-only # needs VITE_API_URL or a deployed backend
 *   node scripts/deploy.mjs --skip-migrate
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);

const flags = new Set(process.argv.slice(2));
const backendOnly = flags.has('--backend-only');
const frontendOnly = flags.has('--frontend-only');
const skipMigrate = flags.has('--skip-migrate');

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const { build: previousBuild } = JSON.parse(readFileSync('version.json', 'utf8'));
const build = previousBuild + 1;
const version = `${pkg.version}+build.${build}`;
const tag = `v${pkg.version}-build.${build}`;
const message = `Deploy ${version} pada ${new Date().toISOString()}`;

function run(command, { capture = false, env = process.env } = {}) {
  const result = spawnSync(command, {
    cwd: root,
    env,
    shell: true,
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
  });

  if (capture && result.stdout) process.stdout.write(result.stdout);
  if (result.status !== 0) {
    if (capture && result.stderr) process.stderr.write(result.stderr);
    throw new Error(`Arahan gagal (kod ${result.status}): ${command}`);
  }
  return result.stdout ?? '';
}

function findWorkersUrl(output) {
  const match = output.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i);
  return match ? match[0] : null;
}

function readProductionApiUrl() {
  try {
    const content = readFileSync('.env.production', 'utf8');
    const match = content.match(/^\s*VITE_API_URL\s*=\s*"?([^"\n]+)"?\s*$/m);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

function discoverBackendUrl() {
  return (
    process.env.VITE_API_URL ||
    readProductionApiUrl() ||
    findWorkersUrl(
      run('npx wrangler deployments status --config backend/wrangler.jsonc --json', {
        capture: true,
      })
    )
  );
}

console.log(`\n▶ Versi deploy: ${version} (tag: ${tag})\n`);

let backendUrl = frontendOnly ? discoverBackendUrl() : null;

if (!frontendOnly) {
  if (!skipMigrate) {
    // Migrasi bersyarat: SQLite tidak boleh membuang NOT NULL melalui ALTER TABLE,
    // jadi jadual `inspection_schedules` dibina semula apabila lajur `siri` belum ada.
    const columns = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "PRAGMA table_info(inspection_schedules)"',
      { capture: true }
    );
    if (!/"name"\s*:\s*"siri"/.test(columns)) {
      console.log('\u25b8 Migrasi: siri pemeriksaan + tarikh/pemeriksa boleh kosong\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-10-30-schedule-siri.sql'
      );
    }

    const reportColumns = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "PRAGMA table_info(inspection_reports)"',
      { capture: true }
    );
    if (!/"name"\s*:\s*"pecahan_status"/.test(reportColumns)) {
      console.log('\u25b8 Migrasi: pecahan status fizikal aset A\u2013F (KEW.PA-11)\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-10-30-kewpa11-pecahan.sql'
      );
    }
    const scheduleColumns = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "PRAGMA table_info(inspection_schedules)"',
      { capture: true }
    );
    if (!/"name"\s*:\s*"aras"/.test(scheduleColumns)) {
      console.log('\u25b8 Migrasi: jadual mengikut aras (asrama/kamsis)\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-11-02-schedule-aras.sql'
      );
    }
    const locationColumns = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "PRAGMA table_info(locations)"',
      { capture: true }
    );
    if (!/"name"\s*:\s*"kumpulan_aras"/.test(locationColumns)) {
      console.log('\u25b8 Migrasi: kumpulan aras bilik asrama\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-11-02-location-kumpulan-aras.sql'
      );
    }

    // Bersihkan lajur warisan `officers.jawatan` & `officers.peranan`: peranan kini
    // hanya dalam `role_assignments`. Backfill + cipta semula view +DROP COLUMN.
    const officerColumns = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "PRAGMA table_info(officers)"',
      { capture: true }
    );
    if (/"name"\s*:\s*"peranan"/.test(officerColumns) || /"name"\s*:\s*"jawatan"/.test(officerColumns)) {
      console.log('\u25b8 Migrasi: buang officers.jawatan & officers.peranan (peranan ikut role_assignments)\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-11-03-buang-officers-jawatan-peranan.sql'
      );
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --command "ALTER TABLE officers DROP COLUMN jawatan"'
      );
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --command "ALTER TABLE officers DROP COLUMN peranan"'
      );
    }

    // Buang peranan PENSYARAH: tiada lagi konsep "jawatan hakiki".
    const pensyarahRows = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "SELECT COUNT(*) AS n FROM roles WHERE id = \'PENSYARAH\'"',
      { capture: true }
    );
    if (/"n"\s*:\s*1/.test(pensyarahRows)) {
      console.log('\u25b8 Migrasi: buang peranan PENSYARAH (tiada jawatan hakiki)\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-11-03-buang-peranan-pensyarah.sql'
      );
    }
    // Buang koordinat GPS (peta kini guna imej kampus).
    const gpsColumns = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "PRAGMA table_info(locations)"',
      { capture: true }
    );
    if (/"name"\s*:\s*"latitude"/.test(gpsColumns)) {
      console.log('\u25b8 Migrasi: buang koordinat GPS (locations & buildings)\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-08-buang-koordinat-gps.sql'
      );
    }

    // Kedudukan bangunan pada imej peta kampus (pin/kotak).
    const buildingColumns = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "PRAGMA table_info(buildings)"',
      { capture: true }
    );
    if (!/"name"\s*:\s*"map_x"/.test(buildingColumns)) {
      console.log('\u25b8 Migrasi: kedudukan pin/kotak bangunan pada peta kampus\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-08-building-map-shape.sql'
      );
    }

    // Laporan digital PP AM 2.4: penemuan elemen + tahap pematuhan bersama KEW.PA-11.
    const laporanColumns = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "PRAGMA table_info(inspection_reports)"',
      { capture: true }
    );
    if (!/"name"\s*:\s*"pematuhan_elemen"/.test(laporanColumns)) {
      console.log('\u25b8 Migrasi: penemuan elemen PP AM 2.4 (laporan KEW.PA-11)\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-09-laporan-pematuhan.sql'
      );
    }

    // Peranan PELAWAT (pengurusan tertinggi, baca-sahaja).
    const pelawatRole = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "SELECT COUNT(*) AS n FROM roles WHERE id = \'PELAWAT\'"',
      { capture: true }
    );
    if (!/"n"\s*:\s*1/.test(pelawatRole)) {
      console.log('\u25b8 Migrasi: peranan PELAWAT (pengurusan tertinggi)\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-09-peranan-pelawat.sql'
      );
    }

    // Direktori jabatan & unit rasmi PKS (sekali sahaja; baris sedia ada tidak ditimpa).
    const unitAset = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "SELECT COUNT(*) AS n FROM departments WHERE id = \'UPA\'"',
      { capture: true }
    );
    if (!/"n"\s*:\s*1/.test(unitAset)) {
      console.log('\u25b8 Migrasi: direktori jabatan & unit (28 jabatan/unit)\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-10-direktori-jabatan-unit.sql'
      );
    }

    // Kod unit tanpa akronim rasmi ditukar kepada pilihan sekolah (UKEU→UK, UPKESH→UPSK).
    const kodUnitLama = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "SELECT COUNT(*) AS n FROM departments WHERE id = \'UKEU\'"',
      { capture: true }
    );
    if (/"n"\s*:\s*1/.test(kodUnitLama)) {
      console.log('\u25b8 Migrasi: tukar kod unit UK / UPSK\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-10-tukar-kod-unit.sql'
      );
    }

    // Jejak audit pengekstrakan KEW.PA-7 (hash, versi penghurai, status semakan).
    const kewpa7Columns = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "PRAGMA table_info(kewpa7_documents)"',
      { capture: true }
    );
    if (!/"name"\s*:\s*"file_sha256"/.test(kewpa7Columns)) {
      console.log('\u25b8 Migrasi: jejak audit KEW.PA-7 (sha256, parser, status)\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-10-kewpa7-audit.sql'
      );
    }

    // Token set semula kata laluan (hash SHA-256, sekali guna).
    const tokenTable = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = \'table\' AND name = \'password_reset_tokens\'"',
      { capture: true }
    );
    if (!/"n"\s*:\s*1/.test(tokenTable)) {
      console.log('\u25b8 Migrasi: token set semula kata laluan\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-10-token-set-semula.sql'
      );
    }

    // Peranan PEMANTAU (PIC atas nama) + jabatan Pejabat Pengarah.
    const pemantauRole = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "SELECT COUNT(*) AS n FROM roles WHERE id = \'PEMANTAU\'"',
      { capture: true }
    );
    if (!/"n"\s*:\s*1/.test(pemantauRole)) {
      console.log('\u25b8 Migrasi: peranan PEMANTAU & Pejabat Pengarah\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-11-peranan-pemantau.sql'
      );
    }

    // Jabatan pejabat pengurusan tertinggi: TPA & TPSA (PENGARAH dicipta bersama PEMANTAU).
    const pejabatTpa = run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --json --command "SELECT COUNT(*) AS n FROM departments WHERE id IN (\'TPA\',\'TPSA\')"',
      { capture: true }
    );
    if (!/"n"\s*:\s*2/.test(pejabatTpa)) {
      console.log('\u25b8 Migrasi: Pejabat Timbalan Pengarah Akademik & Sokongan Akademik\u2026');
      run(
        'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/migrations/2026-12-11-pejabat-timbalan-pengarah.sql'
      );
    }

    console.log('▶ Migrasi skema D1 (remote)…');
    run(
      'npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/schema.sql'
    );
  }

  console.log('▶ Deploy backend Hono…');
  const outputDeploy = run(
    `npx wrangler deploy --config backend/wrangler.jsonc --tag ${tag} --message "${message}"`,
    { capture: true }
  );
  const workersUrl = findWorkersUrl(outputDeploy) || discoverBackendUrl();

  // URL API untuk build frontend: VITE_API_URL eksplisit → domain dalam `.env.production`
  // (cth. https://api.inspect-able.com) → URL workers.dev.
  backendUrl = process.env.VITE_API_URL?.trim() || readProductionApiUrl() || workersUrl;
  if (backendUrl && workersUrl && backendUrl !== workersUrl) {
    console.log(`  API awam: ${backendUrl} (workers.dev: ${workersUrl})`);
  }
}

if (!backendOnly && !backendUrl) {
  throw new Error(
    'URL backend tidak diketahui. Tetapkan VITE_API_URL atau jalankan deploy backend terlebih dahulu.'
  );
}

writeFileSync('version.json', `${JSON.stringify({ build }, null, 2)}\n`);

let frontendUrl = null;

if (!backendOnly) {
  console.log(`\n▶ Build frontend (VITE_API_URL=${backendUrl})…`);
  run('npm run build', {
    env: { ...process.env, VITE_API_URL: backendUrl },
  });

  console.log('▶ Deploy frontend (Workers Static Assets)…');
  frontendUrl = findWorkersUrl(
    run(
      `npx wrangler deploy --config wrangler.jsonc --tag ${tag} --message "${message}"`,
      { capture: true }
    )
  );
}

console.log('\n✅ Selesai');
console.log(`   Versi    : ${version}`);
if (backendUrl) console.log(`   Backend  : ${backendUrl}`);
if (frontendUrl) console.log(`   Frontend : ${frontendUrl}`);

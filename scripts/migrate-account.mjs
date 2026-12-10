#!/usr/bin/env node
/**
 * Migrasi infrastruktur POLIKU ke akaun Cloudflare lain.
 *
 * Tiga fasa, kerana dua akaun tidak boleh diakses serentak dengan satu kredensial:
 *
 *   node scripts/migrate-account.mjs export     # akaun LAMA (OAuth semasa) → folder _migrasi
 *   node scripts/migrate-account.mjs create     # akaun BAHARU (CLOUDFLARE_API_TOKEN) → new-ids.json
 *   node scripts/migrate-account.mjs load       # akaun BAHARU → import data + muat naik fail
 *
 * `create`/`load` memerlukan `backend/wrangler.jsonc` sudah dikemas kini dengan ID baharu
 * (dilakukan selepas `create`). Kredensial akaun baharu dibaca daripada `.env.migrate`
 * (gitignored) atau pemboleh ubah persekutuan CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const AKAR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_BACKEND = 'backend/wrangler.jsonc';
const DB_NAME = 'poliku-aset-d1';
const KV_BUCKET_NAME = 'poliku-settings-kv';
const BUCKET = 'poliku-aset-documents';
const FOLDER = resolve(AKAR, '_migrasi');

function hurai(argv) {
  const opsyen = { fasa: argv[0] ?? '', folder: FOLDER, senyap: false };
  for (let i = 1; i < argv.length; i += 1) {
    if (argv[i] === '--out' || argv[i] === '--in') {
      opsyen.folder = resolve(argv[i + 1] ?? '');
      i += 1;
    } else if (argv[i] === '--quiet') {
      opsyen.senyap = true;
    }
  }
  if (!['export', 'create', 'load'].includes(opsyen.fasa)) {
    console.error('Penggunaan: node scripts/migrate-account.mjs <export|create|load> [--out <folder>]');
    process.exit(1);
  }
  return opsyen;
}

/** Kredensial akaun baharu daripada `.env.migrate` (jika ada) + persekitaran. */
function muatKredensial() {
  const env = { ...process.env };
  const fail = join(AKAR, '.env.migrate');
  if (existsSync(fail)) {
    for (const baris of readFileSync(fail, 'utf8').split(/\r?\n/)) {
      const padan = baris.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/);
      if (padan && !env[padan[1]]) env[padan[1]] = padan[2];
    }
  }
  return env;
}

function jalankan(arahan, { env = process.env, capture = false, benarkanGagal = false } = {}) {
  const hasil = spawnSync(arahan, {
    cwd: AKAR,
    env,
    shell: true,
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (hasil.status !== 0 && !benarkanGagal) {
    throw new Error(`Arahan gagal (kod ${hasil.status}): ${arahan}\n${hasil.stderr ?? ''}`);
  }
  return { status: hasil.status, stdout: hasil.stdout ?? '', stderr: hasil.stderr ?? '' };
}

/** ID daripada `wrangler.jsonc` (untuk fasa export). */
function idSediaAda() {
  const teks = readFileSync(join(AKAR, CONFIG_BACKEND), 'utf8');
  const db = teks.match(/"database_id"\s*:\s*"([^"]+)"/)?.[1] ?? '';
  const kv = teks.match(/"id"\s*:\s*"([^"]+)"/)?.[1] ?? '';
  return { db, kv };
}

/** Kunci objek R2 diambil daripada dump D1 (`kewpa7_documents.r2_file_key`). */
function kunciR2DaripadaDump(sql) {
  const set = new Set();
  for (const padan of sql.matchAll(/kewpa7\/[A-Za-z0-9._-]+/g)) set.add(padan[0]);
  return [...set].sort();
}

function fasaExport(folder) {
  mkdirSync(join(folder, 'r2'), { recursive: true });
  const { db, kv } = idSediaAda();
  console.log(`▶ Eksport akaun LAMA (D1 ${db.slice(0, 8)}…, KV ${kv.slice(0, 8)}…)\n`);

  const failSql = join(folder, 'd1.sql');
  if (existsSync(failSql) && statSync(failSql).size > 1024) {
    console.log(`  ⏭  dump sedia ada digunakan: ${failSql}`);
  } else {
    console.log('  ▸ Eksport D1…');
    jalankan(
      `npx wrangler d1 export ${DB_NAME} --remote --config ${CONFIG_BACKEND} --output="${failSql}"`
    );
  }

  const sql = readFileSync(failSql, 'utf8');
  const kunci = kunciR2DaripadaDump(sql);
  writeFileSync(join(folder, 'r2-keys.txt'), `${kunci.join('\n')}\n`, 'utf8');
  console.log(`  ▸ ${kunci.length} objek R2 dirujuk oleh pangkalan data`);

  console.log('  ▸ Salin kunci KV `system_settings`…');
  const kvHasil = jalankan(
    `npx wrangler kv key get system_settings --namespace-id=${kv} --remote`,
    { capture: true, benarkanGagal: true }
  );
  if (kvHasil.status === 0 && kvHasil.stdout.trim()) {
    writeFileSync(join(folder, 'kv-system_settings.txt'), kvHasil.stdout, 'utf8');
    console.log('    ✔ disimpan');
  } else {
    console.log('    ⚠ gagal dibaca (kunci mungkin tiada) — boleh dilangkau');
  }

  console.log('  ▸ Muat turun objek R2…');
  let siap = 0;
  for (const kunciObjek of kunci) {
    const tujuan = join(folder, 'r2', basename(kunciObjek));
    if (existsSync(tujuan) && statSync(tujuan).size > 0) {
      siap += 1;
      continue;
    }
    const hasil = jalankan(`npx wrangler r2 object get "${BUCKET}/${kunciObjek}" --file="${tujuan}" --remote`, {
      capture: true,
      benarkanGagal: true,
    });
    if (hasil.status === 0) {
      siap += 1;
      process.stdout.write(`\r    ${siap}/${kunci.length} objek`);
    } else {
      console.log(`\n    ⚠ gagal: ${kunciObjek} — ${hasil.stderr.split('\n')[0]}`);
    }
  }
  console.log(`\r    ${siap}/${kunci.length} objek dimuat turun`);

  console.log(`\n✅ Eksport selesai → ${folder}`);
  console.log('   Seterusnya: tetapkan token akaun baharu dalam `.env.migrate`, kemudian:');
  console.log('   node scripts/migrate-account.mjs create');
}

function fasaCreate(folder) {
  const env = muatKredensial();
  if (!env.CLOUDFLARE_API_TOKEN) {
    throw new Error('CLOUDFLARE_API_TOKEN tiada. Letakkan dalam `.env.migrate` atau persekitaran.');
  }
  console.log('▶ Cipta resource dalam akaun BAHARU\n');
  jalankan('npx wrangler whoami', { env });

  const d1 = jalankan(`npx wrangler d1 create ${DB_NAME}`, { env, capture: true, benarkanGagal: true });
  const dbId =
    d1.stdout.match(/"database_id"\s*:\s*"([^"]+)"/)?.[1] ??
    d1.stdout.match(/database_id\s*[:=]\s*"?([0-9a-f-]{36})"?/i)?.[1] ??
    '';
  if (!dbId) {
    console.log(d1.stdout);
    throw new Error('ID pangkalan data baharu tidak dapat dibaca (mungkin sudah wujud).');
  }

  const kvHasil = jalankan(`npx wrangler kv namespace create ${KV_BUCKET_NAME}`, {
    env,
    capture: true,
    benarkanGagal: true,
  });
  // Format output berbeza mengikut versi wrangler: `id = "..."` (TOML) atau `"id": "..."` (JSON).
  const kvId =
    kvHasil.stdout.match(/id\s*[=:]\s*"([0-9a-f]{32})"/)?.[1] ??
    kvHasil.stdout.match(/"id"\s*:\s*"([0-9a-f]{32})"/)?.[1] ??
    '';

  jalankan(`npx wrangler r2 bucket create ${BUCKET}`, { env, capture: true, benarkanGagal: true });

  writeFileSync(
    join(folder, 'new-ids.json'),
    `${JSON.stringify({ databaseId: dbId, kvNamespaceId: kvId, accountId: env.CLOUDFLARE_ACCOUNT_ID ?? '' }, null, 2)}\n`,
    'utf8'
  );

  console.log(`\n✅ Resource dicipta`);
  console.log(`   DB  : ${dbId}`);
  console.log(`   KV  : ${kvId}`);
  console.log(`   IDs disimpan: ${join(folder, 'new-ids.json')}`);
  console.log('   Kemas kini backend/wrangler.jsonc dengan ID ini, kemudian jalankan:');
  console.log('   node scripts/migrate-account.mjs load');
}

function fasaLoad(folder) {
  const env = muatKredensial();
  if (!env.CLOUDFLARE_API_TOKEN) {
    throw new Error('CLOUDFLARE_API_TOKEN tiada. Letakkan dalam `.env.migrate` atau persekitaran.');
  }
  const idsFail = join(folder, 'new-ids.json');
  if (!existsSync(idsFail)) throw new Error('new-ids.json tiada — jalankan fasa `create` dahulu.');
  const ids = JSON.parse(readFileSync(idsFail, 'utf8'));

  const konfig = readFileSync(join(AKAR, CONFIG_BACKEND), 'utf8');
  if (!konfig.includes(ids.databaseId)) {
    throw new Error(
      'backend/wrangler.jsonc masih menggunakan ID lama. Kemas kini database_id + KV id daripada new-ids.json dahulu.'
    );
  }

  console.log('▶ Import data ke akaun BAHARU\n');
  const failSql = join(folder, 'd1.sql');
  console.log('  ▸ Import D1…');
  jalankan(`npx wrangler d1 execute ${DB_NAME} --remote --config ${CONFIG_BACKEND} --file="${failSql}"`, { env });

  const failKv = join(folder, 'kv-system_settings.txt');
  if (existsSync(failKv)) {
    console.log('  ▸ Tulis kunci KV…');
    jalankan(
      `npx wrangler kv key put system_settings --path="${failKv}" --namespace-id=${ids.kvNamespaceId} --remote`,
      { env, benarkanGagal: true }
    );
  }

  const folderR2 = join(folder, 'r2');
  if (existsSync(folderR2)) {
    const fail = readdirSync(folderR2).filter((nama) => statSync(join(folderR2, nama)).isFile());
    // Nama fail simpanan = basename kunci; peta semula kepada kunci asal.
    const kunci = readFileSync(join(folder, 'r2-keys.txt'), 'utf8').split('\n').filter(Boolean);
    const peta = new Map(kunci.map((k) => [basename(k), k]));
    let siap = 0;
    console.log(`  ▸ Muat naik ${fail.length} objek R2…`);
    for (const nama of fail) {
      const kunciObjek = peta.get(nama);
      if (!kunciObjek) continue;
      const hasil = jalankan(
        `npx wrangler r2 object put "${BUCKET}/${kunciObjek}" --file="${join(folderR2, nama)}" --remote`,
        { env, capture: true, benarkanGagal: true }
      );
      if (hasil.status === 0) {
        siap += 1;
        process.stdout.write(`\r    ${siap}/${fail.length} objek`);
      } else {
        console.log(`\n    ⚠ gagal: ${kunciObjek} — ${hasil.stderr.split('\n')[0]}`);
      }
    }
    console.log(`\r    ${siap}/${fail.length} objek dimuat naik`);
  }

  console.log('\n✅ Import selesai. Seterusnya: set rahsia + deploy.');
  console.log('   npx wrangler secret put JWT_SECRET --config backend/wrangler.jsonc');
  console.log('   npx wrangler secret put RESEND_API_KEY --config backend/wrangler.jsonc');
  console.log('   npm run deploy -- --skip-migrate');
}

try {
  const opsyen = hurai(process.argv.slice(2));
  mkdirSync(opsyen.folder, { recursive: true });
  if (opsyen.fasa === 'export') fasaExport(opsyen.folder);
  else if (opsyen.fasa === 'create') fasaCreate(opsyen.folder);
  else fasaLoad(opsyen.folder);
} catch (ralat) {
  console.error(`\n❌ ${ralat.message}`);
  process.exit(1);
}

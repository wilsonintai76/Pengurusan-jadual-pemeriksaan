import type { DB, OfficerInput } from './db';
import { ensureOfficerId } from './db';

export function custodianInputs(body: Record<string, any>): OfficerInput[] {
  if (Array.isArray(body.pegawaiBertanggungjawabList) && body.pegawaiBertanggungjawabList.length > 0) {
    return body.pegawaiBertanggungjawabList;
  }
  if (body.penjaga) {
    return [
      {
        nama: body.penjaga,
        jawatan: body.penjagaJawatan,
        emel: body.penjagaEmel,
        tel: body.penjagaTel,
      },
    ];
  }
  return [];
}

/**
 * Id lantikan unik merentas baris dalam milisaat yang sama.
 *
 * `Date.now()` sahaja menyebabkan `PRIMARY KEY` bertembung apabila dua penjaga ruang
 * disimpan serentak (ruang berbilang penjaga), yang muncul sebagai ralat
 * "Kod ruang telah wujud" yang mengelirukan.
 */
export function idLantikanUnik(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
}

export interface PerubahanPenjaga {
  ditambah: number;
  dikemasKini: number;
  dipadam: number;
  sama: number;
}

/** Jawatan pengurusan yang dinamakan PIC pada KEW.PA-7 → lantikan PMT (baca-sahaja). */
const JAWATAN_PIC_PMT = [
  'PENTADBIR_SISTEM',
  'KETUA_JABATAN',
  'KETUA_PROGRAM',
  'PEGAWAI_ASET',
  'PENOLONG_PEGAWAI_ASET',
] as const;

/**
 * Peranan penjaga ruang yang sesuai:
 * - sudah PL/PMT (ruang ini diutamakan) → kekalkan peranan itu
 * - memegang jawatan pengurusan → PMT (PIC baca-sahaja; tugas aset oleh PPAJ/PPAU)
 * - tiada jawatan → PL (penjaga ruang sebenar)
 */
async function pilihPerananPenjaga(
  db: DB,
  officerId: string,
  locationId: string
): Promise<'PENYELIA_LOKASI' | 'PEMANTAU'> {
  const { results } = await db
    .prepare(
      `SELECT role_id, scope_id FROM role_assignments
        WHERE officer_id = ? AND status = 'AKTIF'
          AND valid_from <= date('now') AND (valid_to IS NULL OR valid_to >= date('now'))
          AND role_id IN ('PENYELIA_LOKASI','PEMANTAU',${JAWATAN_PIC_PMT.map(() => '?').join(',')})`
    )
    .bind(officerId, ...JAWATAN_PIC_PMT)
    .all<{ role_id: string; scope_id: string | null }>();

  const aktif = results ?? [];
  const diRuang = (roleId: string) =>
    aktif.some((item) => item.role_id === roleId && item.scope_id === locationId);

  if (diRuang('PENYELIA_LOKASI')) return 'PENYELIA_LOKASI';
  if (diRuang('PEMANTAU')) return 'PEMANTAU';
  if (aktif.some((item) => item.role_id === 'PENYELIA_LOKASI')) return 'PENYELIA_LOKASI';
  if (aktif.some((item) => item.role_id === 'PEMANTAU')) return 'PEMANTAU';

  const jawatanPic = new Set<string>(JAWATAN_PIC_PMT);
  return aktif.some((item) => jawatanPic.has(item.role_id)) ? 'PEMANTAU' : 'PENYELIA_LOKASI';
}

/**
 * Selaraskan penjaga ruang dengan senarai yang dihantar (diff, bukan padam-tulis-semula):
 * - pegawai sama + jenis sama → **dilangkau** (id `location_custodians` dikekalkan)
 * - pegawai sama tetapi kedudukan berubah (Utama/Pembantu) → **dikemas kini**
 * - pegawai baharu → **ditambah**
 * - pegawai tiada lagi dalam senarai → **dipadam** (lantikan PL/PMT ditamatkan, sejarah kekal)
 */
export async function syncCustodians(
  db: DB,
  locationId: string,
  departmentId: string,
  inputs: OfficerInput[]
): Promise<PerubahanPenjaga> {
  const diingini: Array<{ officerId: string; jenis: string }> = [];
  for (const input of inputs) {
    const officerId = await ensureOfficerId(db, input, departmentId);
    if (!officerId) continue;
    if (diingini.some((item) => item.officerId === officerId)) continue;

    diingini.push({
      officerId,
      jenis:
        diingini.length === 0 ? 'Pegawai Bertanggungjawab Utama' : 'Pembantu',
    });
  }

  const { results: sediaAda } = await db
    .prepare(
      'SELECT id, officer_id, jenis_penjaga FROM location_custodians WHERE location_id = ?'
    )
    .bind(locationId)
    .all<{ id: string; officer_id: string; jenis_penjaga: string | null }>();

  const mengikutPegawai = new Map(
    (sediaAda ?? []).map((row) => [row.officer_id, row] as const)
  );
  const perubahan: PerubahanPenjaga = { ditambah: 0, dikemasKini: 0, dipadam: 0, sama: 0 };
  const officerIds: string[] = diingini.map((item) => item.officerId);

  for (const row of sediaAda ?? []) {
    if (officerIds.includes(row.officer_id)) continue;
    await db.prepare('DELETE FROM location_custodians WHERE id = ?').bind(row.id).run();
    perubahan.dipadam += 1;
  }

  for (const item of diingini) {
    const sedia = mengikutPegawai.get(item.officerId);

    if (!sedia) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO location_custodians (id, location_id, officer_id, jenis_penjaga)
           VALUES (?, ?, ?, ?)`
        )
        .bind(`LC-${locationId}-${idLantikanUnik()}`, locationId, item.officerId, item.jenis)
        .run();
      perubahan.ditambah += 1;
      continue;
    }

    if ((sedia.jenis_penjaga ?? '') === item.jenis) {
      perubahan.sama += 1;
      continue;
    }

    await db
      .prepare('UPDATE location_custodians SET jenis_penjaga = ? WHERE id = ?')
      .bind(item.jenis, sedia.id)
      .run();
    perubahan.dikemasKini += 1;
  }

  // Lantikan PL/PMT bagi ruang ini diselaraskan dengan senarai penjaga:
  // yang tiada lagi dalam senarai ditamatkan (sejarah kekal), yang baharu ditambah.
  const keepClause = officerIds.length ? `AND officer_id NOT IN (${officerIds.map(() => '?').join(',')})` : '';
  await db
    .prepare(
      `UPDATE role_assignments
          SET status = 'DITAMATKAN',
              valid_to = COALESCE(valid_to, date('now')),
              notes = TRIM(COALESCE(notes, '') || ' [Diganti]'),
              updated_at = datetime('now')
        WHERE scope_type = 'LOCATION' AND scope_id = ?
          AND role_id IN ('PENYELIA_LOKASI','PEMANTAU')
          AND status = 'AKTIF' ${keepClause}`
    )
    .bind(locationId, ...officerIds)
    .run();

  for (const officerId of officerIds) {
    const roleId = await pilihPerananPenjaga(db, officerId, locationId);
    const existing = await db
      .prepare(
        `SELECT id FROM role_assignments
          WHERE scope_type = 'LOCATION' AND scope_id = ? AND role_id = ?
            AND officer_id = ? AND status = 'AKTIF'
          LIMIT 1`
      )
      .bind(locationId, roleId, officerId)
      .first<{ id: string }>();

    if (existing) continue;

    await db
      .prepare(
        `INSERT INTO role_assignments (id, officer_id, role_id, scope_type, scope_id, valid_from, status)
         VALUES (?, ?, ?, 'LOCATION', ?, date('now'), 'AKTIF')`
      )
      .bind(`RA-LOC-${locationId}-${idLantikanUnik()}`, officerId, roleId, locationId)
      .run();
  }

  return perubahan;
}


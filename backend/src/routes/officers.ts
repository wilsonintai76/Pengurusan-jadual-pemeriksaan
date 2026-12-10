import { Hono } from 'hono';
import { resolveDepartmentId } from '../lib/db';
import { resolveRegistrationDepartment } from '../lib/departments';
import {
  ACCOUNT_EMAIL_DOMAIN,
  generateUniqueUsername,
  issueCredentials,
} from '../lib/credentials';
import { assignDefaultRoleForOfficer, hasActiveRole, resolveDisplayRole, resolveRoleId, roleDefinition } from '../lib/roles';
import { getAuthUser, requireAuth, requireRole, type AppEnv } from '../middleware/auth';
import { canManageDepartment, loadManageScope } from '../lib/permissions';
import { resolveAccess } from '../lib/access';
import { ciptaPenghantar, emelAkaunBaru, pautanPortal } from '../lib/email';

/**
 * Hantar e-mel akaun baharu (best-effort). Pulangkan status ringkas untuk UI supaya
 * pentadbir tahu sama ada perlu menyerahkan kredensial secara manual.
 */
async function hantarEmelAkaunBaru(
  env: Parameters<typeof ciptaPenghantar>[0],
  input: { nama: string; emel: string; namaPengguna: string; kataLaluanSementara: string }
): Promise<{ dihantar: boolean; sebab?: string }> {
  const mesej = emelAkaunBaru({
    nama: input.nama || input.namaPengguna,
    namaPengguna: input.namaPengguna,
    kataLaluanSementara: input.kataLaluanSementara,
    pautan: pautanPortal(env),
  });

  const hasil = await ciptaPenghantar(env)({ kepada: input.emel, ...mesej });
  if (!hasil.dihantar && !hasil.dilangkau) {
    console.warn('E-mel akaun baharu tidak dihantar:', hasil.sebab);
  }
  return { dihantar: hasil.dihantar, sebab: hasil.sebab };
}
import type { DB } from '../lib/db';

/**
 * Pendaftaran/kemaskini pegawai: Pentadbir Sistem (semua jabatan) atau
 * Penolong Pegawai Aset (PPAJ/PPAU) bagi jabatan dalam skopnya sahaja.
 */
async function bolehUrusPegawaiJabatan(
  db: DB,
  auth: { id: string } | null,
  departmentId: string
): Promise<boolean> {
  if (!auth) return false;
  if (await hasActiveRole(db, auth.id, 'PENTADBIR_SISTEM')) return true;

  const pembantuAset = await hasActiveRole(db, auth.id, 'PENOLONG_PEGAWAI_ASET');
  if (!pembantuAset) return false;

  const scope = await loadManageScope(db, auth.id);
  return scope.departmentIds.includes(departmentId);
}

const OFFICER_SELECT = `
  SELECT
    o.id,
    o.nama,
    o.emel,
    o.gred,
    o.telefon,
    o.sambungan,
    o.department_id AS dept,
    -- Peranan TIDAK lagi dikira di sini: loadActiveRoles mengambil semua lantikan aktif
    -- dalam SATU pertanyaan dan resolveDisplayRole menerbitkan label. Subkueri berkorelasi
    -- per pegawai hanya menggandakan bacaan D1 (kuota harian percuma 5 juta baris).
    '' AS role,
    o.status
  FROM officers o
`;

export interface OfficerRoleRow {
  roleId: string;
  roleName: string;
  kategori: string;
  scopeType: string;
  scopeId: string | null;
  validTo: string | null;
}

export interface OfficerLokasiRow {
  id: string;
  kodRuang: string;
  nama: string;
  bangunan: string;
}

/**
 * Ruang yang diselia setiap pegawai.
 *
 * Sumbernya sama seperti `v_locations_full.penjaga`: penjaga ruang (KEW.PA-7) dan
 * lantikan `PENYELIA_LOKASI` berskop LOCATION. Dengan ini Direktori Pegawai memaparkan
 * ruang yang SAMA dengan Direktori Lokasi tanpa perlu menyimpan teks berasingan.
 */
async function loadLokasiDiselia(
  db: AppEnv['Bindings']['DB'],
  officerIds: string[]
): Promise<Map<string, OfficerLokasiRow[]>> {
  const grouped = new Map<string, OfficerLokasiRow[]>();
  if (!officerIds.length) return grouped;

  for (let index = 0; index < officerIds.length; index += 40) {
    const chunk = officerIds.slice(index, index + 40);
    const placeholders = chunk.map(() => '?').join(',');
    const { results } = await db
      .prepare(
        `SELECT lc.officer_id AS officerId,
                l.id, l.kod_ruang AS kodRuang, l.nama, b.nama AS bangunan
           FROM location_custodians lc
           JOIN locations l ON l.id = lc.location_id
           JOIN buildings b ON b.id = l.building_id
          WHERE lc.officer_id IN (${placeholders})
         UNION
         SELECT ra.officer_id, l.id, l.kod_ruang, l.nama, b.nama
           FROM role_assignments ra
           JOIN locations l ON l.id = ra.scope_id
           JOIN buildings b ON b.id = l.building_id
          WHERE ra.scope_type = 'LOCATION' AND ra.role_id = 'PENYELIA_LOKASI'
            AND ra.status = 'AKTIF' AND ra.valid_from <= date('now')
            AND (ra.valid_to IS NULL OR ra.valid_to >= date('now'))
            AND ra.officer_id IN (${placeholders})
          ORDER BY kodRuang`
      )
      .bind(...chunk, ...chunk)
      .all<{ officerId: string } & OfficerLokasiRow>();

    (results ?? []).forEach((row) => {
      const list = grouped.get(row.officerId) ?? [];
      list.push({
        id: row.id,
        kodRuang: row.kodRuang,
        nama: row.nama,
        bangunan: row.bangunan,
      });
      grouped.set(row.officerId, list);
    });
  }

  return grouped;
}

/** Peranan aktif (jawatan + lantikan) bagi sekumpulan pegawai, dikumpul sekali gus. */
async function loadActiveRoles(
  db: AppEnv['Bindings']['DB'],
  officerIds: string[]
): Promise<Map<string, OfficerRoleRow[]>> {
  const grouped = new Map<string, OfficerRoleRow[]>();
  if (!officerIds.length) return grouped;

  // D1 mengehadkan bilangan parameter; proses dalam kelompok kecil.
  for (let index = 0; index < officerIds.length; index += 40) {
    const chunk = officerIds.slice(index, index + 40);
    const placeholders = chunk.map(() => '?').join(',');
    const { results } = await db
      .prepare(
        `SELECT ra.officer_id AS officerId, ra.role_id AS roleId, r.nama AS roleName,
                COALESCE(rc.kategori, 'LANTIKAN') AS kategori,
                ra.scope_type AS scopeType, ra.scope_id AS scopeId, ra.valid_to AS validTo
         FROM role_assignments ra
         JOIN roles r ON r.id = ra.role_id
         LEFT JOIN role_category rc ON rc.role_id = ra.role_id
         WHERE ra.status = 'AKTIF' AND ra.officer_id IN (${placeholders})
           AND ra.valid_from <= date('now') AND (ra.valid_to IS NULL OR ra.valid_to >= date('now'))
         ORDER BY ra.role_id`
      )
      .bind(...chunk)
      .all<{ officerId: string } & OfficerRoleRow>();

    (results ?? []).forEach((row) => {
      const list = grouped.get(row.officerId) ?? [];
      list.push({
        roleId: row.roleId,
        roleName: row.roleName,
        kategori: row.kategori,
        scopeType: row.scopeType,
        scopeId: row.scopeId,
        validTo: row.validTo,
      });
      grouped.set(row.officerId, list);
    });
  }

  return grouped;
}

/**
 * Lampirkan senarai peranan aktif pada respons pegawai tunggal supaya klien
 * tidak kehilangan `roles` selepas kemaskini (jadual sentiasa segerak).
 */
async function withRoles<T extends { id: string }>(
  db: AppEnv['Bindings']['DB'],
  row: T | null | undefined
): Promise<(T & { roles: OfficerRoleRow[]; lokasiDiselia: OfficerLokasiRow[] }) | null> {
  if (!row) return null;
  const [roles, lokasi] = await Promise.all([
    loadActiveRoles(db, [row.id]),
    loadLokasiDiselia(db, [row.id]),
  ]);
  return {
    ...row,
    roles: roles.get(row.id) ?? [],
    lokasiDiselia: lokasi.get(row.id) ?? [],
  };
}

export const officersRoute = new Hono<AppEnv>()

  // 1. LIST OFFICERS (optionally filtered by department)
  .get('/', async (c) => {
    const dept = c.req.query('dept');

    try {
      const isFiltered = !!dept && dept !== 'SEMUA';
      const statement = c.env.DB.prepare(
        `${OFFICER_SELECT} ${isFiltered ? 'WHERE o.department_id = ?' : ''} ORDER BY o.nama ASC`
      );

      const { results } = isFiltered
        ? await statement.bind(dept).all()
        : await statement.all();

      const officers = (results ?? []) as Array<{ id: string }>;
      const [rolesByOfficer, lokasiByOfficer] = await Promise.all([
        loadActiveRoles(
          c.env.DB,
          officers.map((officer) => officer.id)
        ),
        loadLokasiDiselia(
          c.env.DB,
          officers.map((officer) => officer.id)
        ),
      ]);

      const data = officers.map((officer) => {
        const roles = rolesByOfficer.get(officer.id) ?? [];
        return {
          ...officer,
          // Label jawatan diterbitkan daripada lantikan aktif — bukan terus daripada `officers.peranan`.
          role: resolveDisplayRole(roles, (officer as { role?: string }).role ?? ''),
          roles,
          lokasiDiselia: lokasiByOfficer.get(officer.id) ?? [],
        };
      });

      return c.json({ success: true, total: data.length, data });
    } catch (e: any) {
      return c.json({ success: false, message: 'Ralat mendapatkan direktori pegawai: ' + e.message }, 500);
    }
  })

  // 2. DAFTAR PEGAWAI + JANA NAMA PENGGUNA & KATA LALUAN
  //    Pentadbir Sistem (semua jabatan) atau PPAJ/PPAU (jabatan sendiri).
  .post('/', async (c) => {
    try {
      const body = await c.req.json();

      if (!body.nama || !body.dept) {
        return c.json(
          { success: false, message: 'Nama penuh dan jabatan / unit wajib diisi.' },
          400
        );
      }

      const requestedJawatan = String(body.role ?? body.peranan ?? body.jawatan ?? '').trim();
      const jawatanId = requestedJawatan ? resolveRoleId(requestedJawatan) : null;
      const jawatan = jawatanId ? roleDefinition(jawatanId) : null;

      // Pendaftaran tanpa jawatan dibenarkan: pegawai didaftarkan sebagai staf dan
      // peranan diberi kemudian melalui Peranan & Lantikan mengikut polisi skop.
      // Jika jawatan diberi, ia mesti salah satu JAWATAN hakiki (bukan lantikan).
      if (requestedJawatan && (!jawatan || jawatan.kategori !== 'JAWATAN')) {
        return c.json(
          {
            success: false,
            code: 'APPOINTMENT_REQUIRED',
            message:
              'Pegawai Pemeriksa (PP) ialah lantikan, bukan jawatan. Daftarkan pegawai tanpa jawatan (atau dengan jawatan hakiki), kemudian lantik melalui menu Peranan & Lantikan.',
          },
          400
        );
      }

      /** Label kosong bermaksud pegawai belum memegang jawatan. */
      const role = jawatan ? jawatan.nama : '';
      const department = await resolveRegistrationDepartment(c.env.DB, String(body.dept), role);
      if (!department.departmentId) {
        return c.json(
          {
            success: false,
            code: department.error?.code ?? 'UNKNOWN_DEPARTMENT',
            message: department.error?.message ?? 'Jabatan tidak sah',
          },
          400
        );
      }
      const departmentId = department.departmentId;

      const auth = getAuthUser(c);
      if (!(await bolehUrusPegawaiJabatan(c.env.DB, auth, departmentId))) {
        return c.json(
          {
            success: false,
            code: 'DEPARTMENT_FORBIDDEN',
            message:
              'Akses ditolak: anda hanya boleh mendaftar pegawai bagi jabatan/unit anda sendiri.',
          },
          403
        );
      }

      // Emel pilihan: jika pentadbir beri emel rasmi, guna; jika tidak, jana daripada nama.
      const requestedEmail = String(body.emel ?? body.email ?? '').trim().toLowerCase();

      // Nama yang sama dalam jabatan yang sama tidak didaftarkan dua kali
      // (cth. muat naik KEW.PA-7 berbilang lokasi bagi pegawai yang sama).
      const namaBaharu = String(body.nama ?? '').trim();
      const existingByName = namaBaharu
        ? await c.env.DB.prepare(
            `SELECT id, nama, emel, department_id AS jabatan FROM officers
              WHERE TRIM(UPPER(nama)) = TRIM(UPPER(?)) AND department_id = ? LIMIT 1`
          )
            .bind(namaBaharu, departmentId)
            .first<{ id: string; nama: string; emel: string; jabatan: string }>()
        : null;

      if (existingByName && !requestedEmail) {
        const sedia = await c.env.DB.prepare(`${OFFICER_SELECT} WHERE o.id = ?`)
          .bind(existingByName.id)
          .first();
        return c.json({
          success: true,
          existing: true,
          message: `${existingByName.nama} sudah ada dalam direktori — rekod sedia ada digunakan.`,
          data: sedia,
          credentials: null,
        });
      }

      let emel: string;
      if (requestedEmail) {
        if (!/^[^@\s]+@[^@\s]+$/.test(requestedEmail)) {
          return c.json({ success: false, message: 'Format emel tidak sah.' }, 400);
        }
        const clash = await c.env.DB.prepare(
          'SELECT id FROM officers WHERE emel = ? COLLATE NOCASE LIMIT 1'
        )
          .bind(requestedEmail)
          .first<{ id: string }>();
        if (clash) {
          return c.json(
            { success: false, code: 'EMAIL_EXISTS', message: 'Emel pegawai telah didaftarkan.' },
            409
          );
        }
        emel = requestedEmail;
      } else {
        const username = await generateUniqueUsername(c.env.DB, String(body.nama));
        emel = `${username}@${ACCOUNT_EMAIL_DOMAIN}`;
      }

      const id = body.id || `PEG-${Date.now().toString(36).toUpperCase()}`;

      await c.env.DB.prepare(
        `INSERT INTO officers (id, nama, emel, gred, telefon, sambungan, department_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          id,
          String(body.nama).trim(),
          emel,
          body.gred || body.grade || '-',
          body.telefon || body.phone || null,
          body.sambungan || body.ext || null,
          departmentId,
          body.status || 'Aktif'
        )
        .run();

      // Lantikan PBAC awal supaya pegawai baharu terus memegang peranan skopnya.
      // Pendaftaran tanpa jawatan tidak mencipta lantikan automatik.
      if (jawatan) {
        await assignDefaultRoleForOfficer(c.env.DB, {
          officerId: id,
          roleValue: role,
          departmentId,
          createdById: getAuthUser(c)?.id ?? null,
        });
      }

      // Kredensial dijana serta-merta; kata laluan hanya dipaparkan sekali kepada pentadbir.
      const credentials = await issueCredentials(c.env, id, emel, getAuthUser(c)?.id ?? null);

      // Best-effort: e-mel butiran log masuk. Kegagalan e-mel TIDAK menggagalkan pendaftaran —
      // pentadbir masih boleh menyerahkan kredensial yang dipulangkan di bawah.
      const emelHasil = await hantarEmelAkaunBaru(c.env, {
        nama: String(body.nama ?? '').trim(),
        emel,
        namaPengguna: credentials.username,
        kataLaluanSementara: credentials.temporaryPassword,
      });

      const saved = await withRoles(
        c.env.DB,
        await c.env.DB.prepare(`${OFFICER_SELECT} WHERE o.id = ?`).bind(id).first()
      );

      return c.json(
        {
          success: true,
          message: emelHasil.dihantar
            ? 'Pegawai berjaya didaftarkan. Butiran log masuk telah di-e-mel kepada pegawai.'
            : 'Pegawai berjaya didaftarkan. Serahkan kredensial kepada pegawai berkenaan.',
          data: saved,
          credentials,
          emel: emelHasil,
        },
        201
      );
    } catch (e: any) {
      const duplicate = /UNIQUE/i.test(e.message);
      return c.json(
        { success: false, message: duplicate ? 'Emel pegawai telah wujud' : e.message },
        duplicate ? 409 : 500
      );
    }
  })

  // 2a. DAFTAR PEGAWAI KE DIREKTORI SAHAJA (tanpa akaun log masuk)
  // PPAJ/PPAU & Ketua Jabatan boleh mendaftar nama daripada KEW.PA-7 bagi jabatan
  // sendiri; kredensial tetap dijana oleh Pentadbir Sistem kemudian.
  .post('/directory', async (c) => {
    try {
      const body = await c.req.json();
      const auth = getAuthUser(c);
      if (!auth) {
        return c.json(
          { success: false, code: 'UNAUTHENTICATED', message: 'Sesi tidak sah. Sila log masuk semula.' },
          401
        );
      }

      if (!body.nama || !body.dept) {
        return c.json(
          { success: false, message: 'Nama penuh dan jabatan / unit wajib diisi.' },
          400
        );
      }

      const scope = await loadManageScope(c.env.DB, auth.id);
      if (!scope.canManage) {
        return c.json(
          {
            success: false,
            code: 'FORBIDDEN',
            message:
              'Akses ditolak: hanya Ketua Jabatan, Penolong Pegawai Aset atau Penyelia Lokasi boleh mendaftar pegawai.',
          },
          403
        );
      }

      const requestedJawatan = String(body.role ?? body.peranan ?? body.jawatan ?? '').trim();
      const jawatan = requestedJawatan ? roleDefinition(resolveRoleId(requestedJawatan) ?? '') : null;

      // Pendaftaran ke direktori tanpa peranan dibenarkan; peranan diberi kemudian.
      if (requestedJawatan && !jawatan) {
        return c.json(
          {
            success: false,
            code: 'UNKNOWN_ROLE',
            message: `Peranan '${requestedJawatan}' tidak dikenali.`,
          },
          400
        );
      }

      const department = await resolveRegistrationDepartment(
        c.env.DB,
        String(body.dept),
        jawatan?.nama ?? ''
      );
      if (!department.departmentId) {
        return c.json(
          {
            success: false,
            code: department.error?.code ?? 'UNKNOWN_DEPARTMENT',
            message: department.error?.message ?? 'Jabatan tidak sah',
          },
          400
        );
      }

      if (!canManageDepartment(scope, department.departmentId)) {
        return c.json(
          {
            success: false,
            code: 'DEPARTMENT_FORBIDDEN',
            message: 'Akses ditolak: anda hanya boleh mendaftar pegawai bagi jabatan/unit anda sendiri.',
          },
          403
        );
      }

      const nama = String(body.nama).trim();
      const existing = await c.env.DB.prepare(
        'SELECT id FROM officers WHERE nama = ? COLLATE NOCASE LIMIT 1'
      )
        .bind(nama)
        .first<{ id: string }>();
      if (existing) {
        return c.json(
          { success: false, code: 'OFFICER_EXISTS', message: `${nama} sudah ada dalam direktori.` },
          409
        );
      }

      const username = await generateUniqueUsername(c.env.DB, nama);
      const emel = `${username}@${ACCOUNT_EMAIL_DOMAIN}`;
      const id = `PEG-${Date.now().toString(36).toUpperCase()}`;

      await c.env.DB.prepare(
        `INSERT INTO officers (id, nama, emel, gred, telefon, sambungan, department_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(id, nama, emel, '-', body.telefon || null, null, department.departmentId, 'Aktif')
        .run();

      await assignDefaultRoleForOfficer(c.env.DB, {
        officerId: id,
        roleValue: jawatan?.nama ?? null,
        departmentId: department.departmentId,
        createdById: auth.id,
      });

      const saved = await withRoles(
        c.env.DB,
        await c.env.DB.prepare(`${OFFICER_SELECT} WHERE o.id = ?`).bind(id).first()
      );

      return c.json(
        {
          success: true,
          message: `${nama} didaftarkan dalam direktori. Akaun log masuk perlu dijana oleh Pentadbir Sistem.`,
          data: saved,
        },
        201
      );
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal mendaftar pegawai: ' + e.message }, 500);
    }
  })

  // 2b. CAPAIAN BERKESAN (PBAC) — peranan × skop × tempoh → senarai kebenaran
  .get('/:id/access', requireAuth, async (c) => {
    const identifier = c.req.param('id');
    const auth = getAuthUser(c);

    try {
      const target = await c.env.DB.prepare(
        'SELECT id, department_id AS dept FROM officers WHERE id = ? OR emel = ? COLLATE NOCASE LIMIT 1'
      )
        .bind(identifier, identifier)
        .first<{ id: string; dept: string }>();

      if (!target) {
        return c.json({ success: false, message: 'Pegawai tidak dijumpai.' }, 404);
      }

      const sendiri = auth?.id === target.id || auth?.emel === identifier;
      if (!sendiri && !(await bolehUrusPegawaiJabatan(c.env.DB, auth, target.dept))) {
        return c.json(
          {
            success: false,
            code: 'FORBIDDEN',
            message: 'Akses ditolak: anda hanya boleh menyemak capaian pegawai jabatan anda sendiri.',
          },
          403
        );
      }

      const access = await resolveAccess(c.env.DB, target.id);
      if (!access) {
        return c.json({ success: false, message: 'Pegawai tidak dijumpai.' }, 404);
      }

      return c.json({ success: true, data: access });
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal membaca capaian: ' + e.message }, 500);
    }
  })
  // 2c. JANA SEMULA KATA LALUAN SEMENTARA (Pentadbir Sistem sahaja)
  .post('/:id/credentials', requireRole('PENTADBIR_SISTEM'), async (c) => {
    const identifier = c.req.param('id');
    try {
      const officer = await c.env.DB.prepare(
        'SELECT id, nama, emel FROM officers WHERE id = ? OR emel = ? COLLATE NOCASE LIMIT 1'
      )
        .bind(identifier, identifier)
        .first<{ id: string; nama: string; emel: string }>();

      if (!officer) {
        return c.json({ success: false, message: 'Pegawai tidak dijumpai.' }, 404);
      }

      const credentials = await issueCredentials(c.env, officer.id, officer.emel, getAuthUser(c)?.id ?? null);
      const emel = await hantarEmelAkaunBaru(c.env, {
        nama: officer.nama,
        emel: officer.emel,
        namaPengguna: credentials.username,
        kataLaluanSementara: credentials.temporaryPassword,
      });

      return c.json({
        success: true,
        message: emel.dihantar
          ? 'Kata laluan sementara baharu dijana dan di-e-mel kepada pegawai. Kata laluan lama tidak lagi sah.'
          : 'Kata laluan sementara baharu dijana. Kata laluan lama tidak lagi sah.',
        credentials,
        emel,
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal menjana kata laluan: ' + e.message }, 500);
    }
  })
  // 2c. TETAPKAN JAWATAN UTAMA (Pentadbir Sistem sahaja)
  .put('/:id/primary-role', requireRole('PENTADBIR_SISTEM'), async (c) => {
    const identifier = c.req.param('id');
    try {
      const body = await c.req.json().catch(() => ({}));
      const roleId = resolveRoleId(String(body?.roleId ?? body?.role ?? ''));
      const definition = roleId ? roleDefinition(roleId) : null;

      if (!definition || definition.kategori !== 'JAWATAN') {
        return c.json(
          {
            success: false,
            code: 'JAWATAN_REQUIRED',
            message: 'Jawatan utama mesti salah satu jawatan hakiki (bukan lantikan).',
          },
          400
        );
      }

      const officer = await c.env.DB.prepare(
        'SELECT id FROM officers WHERE id = ? OR emel = ? COLLATE NOCASE LIMIT 1'
      )
        .bind(identifier, identifier)
        .first<{ id: string }>();

      if (!officer) {
        return c.json({ success: false, message: 'Pegawai tidak dijumpai.' }, 404);
      }

      const active = await c.env.DB.prepare(
        `SELECT 1 AS ok FROM role_assignments
         WHERE officer_id = ? AND role_id = ? AND status = 'AKTIF'
           AND valid_from <= date('now') AND (valid_to IS NULL OR valid_to >= date('now'))
         LIMIT 1`
      )
        .bind(officer.id, definition.id)
        .first<{ ok: number }>();

      if (!active) {
        return c.json(
          {
            success: false,
            code: 'ASSIGNMENT_REQUIRED',
            message: `Pegawai belum memegang ${definition.nama}. Tambah peranan itu dahulu.`,
          },
          409
        );
      }

      // Peranan utama kini diterbitkan automatik daripada lantikan aktif (tiada lajur pada officers).
      const saved = await withRoles(
        c.env.DB,
        await c.env.DB.prepare(`${OFFICER_SELECT} WHERE o.id = ?`).bind(officer.id).first()
      );

      return c.json({
        success: true,
        message: `Peranan utama diterbitkan automatik daripada lantikan aktif (${definition.nama}).`,
        data: saved,
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal menetapkan jawatan utama: ' + e.message }, 500);
    }
  })

  // 3. UPDATE OFFICER (by id or e-mail) — Pentadbir Sistem atau PPAJ/PPAU jabatan itu
  .put('/:id', async (c) => {
    const identifier = c.req.param('id');

    try {
      const body = await c.req.json();

      const current = await c.env.DB.prepare(
        'SELECT id, department_id AS departmentId FROM officers WHERE id = ? OR emel = ? COLLATE NOCASE LIMIT 1'
      )
        .bind(identifier, identifier)
        .first<{ id: string; departmentId: string }>();

      if (!current) {
        return c.json({ success: false, message: 'Pegawai tidak dijumpai' }, 404);
      }

      const auth = getAuthUser(c);
      if (!(await bolehUrusPegawaiJabatan(c.env.DB, auth, current.departmentId))) {
        return c.json(
          {
            success: false,
            code: 'DEPARTMENT_FORBIDDEN',
            message: 'Akses ditolak: anda hanya boleh mengemas kini pegawai jabatan/unit anda sendiri.',
          },
          403
        );
      }

      const assignments: string[] = [];
      const params: unknown[] = [];
      const set = (column: string, value: unknown) => {
        assignments.push(`${column} = ?`);
        params.push(value);
      };

      if (body.nama !== undefined) set('nama', body.nama);
      if (body.emel !== undefined) set('emel', body.emel);
      if (body.gred !== undefined) set('gred', body.gred);
      if (body.grade !== undefined) set('gred', body.grade);
      if (body.telefon !== undefined) set('telefon', body.telefon);
      if (body.phone !== undefined) set('telefon', body.phone);
      if (body.sambungan !== undefined) set('sambungan', body.sambungan);
      if (body.ext !== undefined) set('sambungan', body.ext);
      // `body.role`/`body.jawatan` diabaikan: peranan hanya melalui `role_assignments`.
      if (body.status !== undefined) set('status', body.status);

      if (body.dept !== undefined) {
        const departmentId = await resolveDepartmentId(c.env.DB, body.dept);
        if (!departmentId) {
          return c.json({ success: false, message: `Jabatan '${body.dept}' tidak dijumpai` }, 400);
        }
        // Pindah jabatan juga perlu dalam skop PPAJ/PPAU.
        if (!(await bolehUrusPegawaiJabatan(c.env.DB, getAuthUser(c), departmentId))) {
          return c.json(
            {
              success: false,
              code: 'DEPARTMENT_FORBIDDEN',
              message: 'Akses ditolak: jabatan sasaran di luar skop anda.',
            },
            403
          );
        }
        set('department_id', departmentId);
      }

      if (assignments.length > 0) {
        await c.env.DB.prepare(
          `UPDATE officers SET ${assignments.join(', ')}, updated_at = datetime('now') WHERE id = ?`
        )
          .bind(...params, current.id)
          .run();
      }

      const saved = await withRoles(
        c.env.DB,
        await c.env.DB.prepare(`${OFFICER_SELECT} WHERE o.id = ?`).bind(current.id).first()
      );

      return c.json({ success: true, message: 'Maklumat pegawai dikemaskini', data: saved });
    } catch (e: any) {
      const duplicate = /UNIQUE/i.test(e.message);
      return c.json(
        { success: false, message: duplicate ? 'E-mel pegawai telah wujud' : e.message },
        duplicate ? 409 : 500
      );
    }
  })

  // 4. DELETE OFFICER — Pentadbir Sistem sahaja
  .delete('/:id', requireRole('PENTADBIR_SISTEM'), async (c) => {
    const identifier = c.req.param('id');

    try {
      const existing = await c.env.DB.prepare(
        'SELECT id FROM officers WHERE id = ? OR emel = ? COLLATE NOCASE LIMIT 1'
      )
        .bind(identifier, identifier)
        .first<{ id: string }>();

      if (!existing) {
        return c.json({ success: false, message: 'Pegawai tidak dijumpai' }, 404);
      }

      await c.env.DB.prepare('DELETE FROM officers WHERE id = ?').bind(existing.id).run();

      return c.json({ success: true, message: 'Pegawai berjaya dipadam' });
    } catch (e: any) {
      const referenced = /FOREIGN KEY/i.test(e.message);
      return c.json(
        {
          success: false,
          message: referenced
            ? 'Pegawai tidak boleh dipadam kerana masih dirujuk oleh lokasi atau jadual pemeriksaan'
            : e.message,
        },
        referenced ? 409 : 500
      );
    }
  });

import { Hono } from 'hono';
import { getAuthUser, requireAuth, requireRole, type AppEnv } from '../middleware/auth';
import { recordAudit } from '../lib/audit';

/** Kod bangunan: huruf besar, nombor, sengkang. Cth. JKM1, BLOK-E. */
const BUILDING_CODE = /^[A-Z0-9][A-Z0-9-]{1,23}$/;

interface BuildingRow {
  id: string;
  kod: string;
  nama: string;
  mapX: number | null;
  mapY: number | null;
  mapW: number | null;
  mapH: number | null;
  totalLokasi: number;
  totalAset: number;
}

const BUILDING_FIELDS = `
    b.id,
    b.kod,
    b.nama,
    b.map_x AS mapX,
    b.map_y AS mapY,
    b.map_w AS mapW,
    b.map_h AS mapH,
    (SELECT COUNT(*) FROM locations l WHERE l.building_id = b.id) AS totalLokasi,
    (SELECT COUNT(*) FROM assets a
       JOIN locations l2 ON l2.id = a.location_id
      WHERE l2.building_id = b.id) AS totalAset
`;

const SELECT_ONE = `
  SELECT ${BUILDING_FIELDS}
  FROM buildings b
  WHERE b.id = ?
`;

/** Kod unik daripada nama bangunan (cth. "Blok E (JTMK)" → "BLOK-E-JTMK"). */
function deriveCode(nama: string): string {
  const base = nama
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  return base || 'BANGUNAN';
}

async function findBuildingCode(
  db: AppEnv['Bindings']['DB'],
  kod: string,
  excludeId?: string
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT kod FROM buildings
        WHERE kod = ? COLLATE NOCASE AND id <> ?
        LIMIT 1`
    )
    .bind(kod, excludeId ?? '')
    .first<{ kod: string }>();
  return row?.kod ?? null;
}

/** Nama bangunan mesti unik — elak pendua seperti "JKM1" dicipta semula. */
async function findBuildingName(
  db: AppEnv['Bindings']['DB'],
  nama: string,
  excludeId?: string
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT nama FROM buildings
        WHERE nama = ? COLLATE NOCASE AND id <> ?
        LIMIT 1`
    )
    .bind(nama, excludeId ?? '')
    .first<{ nama: string }>();
  return row?.nama ?? null;
}

async function uniqueCode(db: AppEnv['Bindings']['DB'], nama: string): Promise<string> {
  const base = deriveCode(nama);
  let candidate = base;
  let counter = 2;
  while (await findBuildingCode(db, candidate)) {
    candidate = `${base}-${counter}`.slice(0, 24);
    counter += 1;
  }
  return candidate;
}

/** Peratus kedudukan pada imej peta (0–100); `undefined` apabila tidak dihantar. */
function parseMapPercent(value: unknown): { provided: boolean; value: number | null } {
  if (value === undefined || value === null || value === '') return { provided: false, value: null };
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 100) return { provided: true, value: null };
  return { provided: true, value: number };
}

/**
 * Bangunan & blok kampus. Setiap lokasi (KEW.PA-7) merujuk satu bangunan melalui
 * `locations.building_id`; pentadbir boleh membetulkan nama/kod serta meletakkan
 * pin bangunan pada peta satelit langsung.
 */
export const buildingsRoute = new Hono<AppEnv>()

  // 1. SENARAI BANGUNAN + kiraan ruang/aset
  .get('/', requireAuth, async (c) => {
    try {
      const { results } = await c.env.DB.prepare(
        `SELECT ${BUILDING_FIELDS}
         FROM buildings b
         ORDER BY b.nama COLLATE NOCASE ASC`
      ).all<BuildingRow>();

      return c.json({ success: true, total: (results ?? []).length, data: results ?? [] });
    } catch (e: any) {
      return c.json(
        { success: false, message: 'Ralat mendapatkan senarai bangunan: ' + e.message },
        500
      );
    }
  })

  // 2. DAFTAR BANGUNAN / BLOK (pin pada peta)
  .post('/', requireRole('PENTADBIR_SISTEM'), async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const nama = String(body?.nama ?? '').trim();
      if (nama.length < 2) {
        return c.json(
          { success: false, code: 'INVALID_INPUT', message: 'Nama bangunan/blok wajib diisi.' },
          400
        );
      }

      const sameName = await findBuildingName(c.env.DB, nama);
      if (sameName) {
        return c.json(
          {
            success: false,
            code: 'NAME_EXISTS',
            message: `Bangunan "${sameName}" sudah wujud. Pilih bangunan itu dalam senarai untuk menanda pin/kotak.`,
          },
          409
        );
      }

      const mapX = parseMapPercent(body?.mapX);
      const mapY = parseMapPercent(body?.mapY);
      const mapW = parseMapPercent(body?.mapW);
      const mapH = parseMapPercent(body?.mapH);

      if (
        (mapX.provided && mapX.value === null) ||
        (mapY.provided && mapY.value === null) ||
        (mapW.provided && mapW.value === null) ||
        (mapH.provided && mapH.value === null)
      ) {
        return c.json(
          { success: false, code: 'INVALID_MAP_POSITION', message: 'Kedudukan pada peta tidak sah.' },
          400
        );
      }

      if (mapX.provided !== mapY.provided) {
        return c.json(
          {
            success: false,
            code: 'INVALID_MAP_POSITION',
            message: 'Kedudukan peta perlukan kedua-dua nilai X dan Y.',
          },
          400
        );
      }

      if (mapX.value === null || mapY.value === null) {
        return c.json(
          {
            success: false,
            code: 'INVALID_MAP_POSITION',
            message: 'Klik pada peta untuk meletakkan pin atau kotak bangunan terlebih dahulu.',
          },
          400
        );
      }

      const kodInput = String(body?.kod ?? '')
        .trim()
        .toUpperCase();
      let kod: string;
      if (kodInput) {
        if (!BUILDING_CODE.test(kodInput)) {
          return c.json(
            {
              success: false,
              code: 'INVALID_CODE',
              message:
                'Kod bangunan mesti bermula dengan huruf/nombor dan mengandungi huruf besar, nombor atau sengkang sahaja.',
            },
            400
          );
        }
        if (await findBuildingCode(c.env.DB, kodInput)) {
          return c.json(
            { success: false, code: 'CODE_EXISTS', message: `Kod bangunan '${kodInput}' telah wujud.` },
            409
          );
        }
        kod = kodInput;
      } else {
        kod = await uniqueCode(c.env.DB, nama);
      }

      const id = `BGN-${Date.now().toString(36).toUpperCase()}`;

      await c.env.DB.prepare(
        `INSERT INTO buildings (id, kod, nama, map_x, map_y, map_w, map_h)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(id, kod, nama, mapX.value, mapY.value, mapW.value ?? 0, mapH.value ?? 0)
        .run();

      const auth = getAuthUser(c);
      await recordAudit(c.env.DB, {
        actorId: auth?.id ?? null,
        actorName: auth?.emel ?? 'sistem',
        actedAsRole: auth?.role ?? 'Pentadbir Sistem',
        action: 'building:create',
        departmentId: auth?.dept ?? 'PENTADBIRAN',
        decision: 'PERMIT',
        policyId: 'POL_ORGANISATION_DIRECTORY',
        resourceId: id,
        notes: `Bangunan ${kod} (${nama}) ditanda pada peta (${mapX.value.toFixed(1)}%, ${mapY.value.toFixed(1)}%).`,
      });

      return c.json(
        {
          success: true,
          message: 'Bangunan berjaya didaftarkan.',
          data: await c.env.DB.prepare(SELECT_ONE).bind(id).first<BuildingRow>(),
        },
        201
      );
    } catch (e: any) {
      const duplicate = /UNIQUE/i.test(e.message);
      return c.json(
        {
          success: false,
          code: duplicate ? 'CODE_EXISTS' : 'CREATE_FAILED',
          message: duplicate ? 'Kod bangunan telah wujud.' : 'Ralat mendaftar bangunan: ' + e.message,
        },
        duplicate ? 409 : 500
      );
    }
  })

  // 3. KEMAS KINI BANGUNAN (nama, kod, pin peta)
  .put('/:id', requireRole('PENTADBIR_SISTEM'), async (c) => {
    try {
      const id = c.req.param('id');
      const current = await c.env.DB.prepare(SELECT_ONE).bind(id).first<BuildingRow>();
      if (!current) {
        return c.json({ success: false, code: 'NOT_FOUND', message: 'Bangunan tidak dijumpai.' }, 404);
      }

      const body = await c.req.json().catch(() => ({}));
      const assignments: string[] = [];
      const params: unknown[] = [];
      const set = (column: string, value: unknown) => {
        assignments.push(`${column} = ?`);
        params.push(value);
      };

      if (body?.nama !== undefined) {
        const nama = String(body.nama).trim();
        if (nama.length < 2) {
          return c.json(
            { success: false, code: 'INVALID_INPUT', message: 'Nama bangunan tidak boleh kosong.' },
            400
          );
        }
        const sameName = await findBuildingName(c.env.DB, nama, id);
        if (sameName) {
          return c.json(
            {
              success: false,
              code: 'NAME_EXISTS',
              message: `Bangunan "${sameName}" sudah wujud.`,
            },
            409
          );
        }
        set('nama', nama);
      }

      if (body?.kod !== undefined) {
        const kod = String(body.kod).trim().toUpperCase();
        if (!BUILDING_CODE.test(kod)) {
          return c.json(
            {
              success: false,
              code: 'INVALID_CODE',
              message: 'Kod bangunan tidak sah (huruf besar, nombor dan sengkang sahaja).',
            },
            400
          );
        }
        const existing = await findBuildingCode(c.env.DB, kod, id);
        if (existing) {
          return c.json(
            { success: false, code: 'CODE_EXISTS', message: `Kod bangunan '${kod}' telah wujud.` },
            409
          );
        }
        set('kod', kod);
      }

      const mapFields: Array<[string, unknown, string]> = [
        ['mapX', body?.mapX, 'map_x'],
        ['mapY', body?.mapY, 'map_y'],
        ['mapW', body?.mapW, 'map_w'],
        ['mapH', body?.mapH, 'map_h'],
      ];
      for (const [field, raw, column] of mapFields) {
        if (raw === undefined) continue;
        if (raw === null || raw === '') {
          set(column, null);
          continue;
        }
        const parsed = parseMapPercent(raw);
        if (parsed.value === null) {
          return c.json(
            {
              success: false,
              code: 'INVALID_MAP_POSITION',
              message: `Nilai ${field} pada peta tidak sah.`,
            },
            400
          );
        }
        set(column, parsed.value);
      }

      if (assignments.length > 0) {
        await c.env.DB.prepare(`UPDATE buildings SET ${assignments.join(', ')} WHERE id = ?`)
          .bind(...params, id)
          .run();
      }

      const auth = getAuthUser(c);
      await recordAudit(c.env.DB, {
        actorId: auth?.id ?? null,
        actorName: auth?.emel ?? 'sistem',
        actedAsRole: auth?.role ?? 'Pentadbir Sistem',
        action: 'building:update',
        departmentId: auth?.dept ?? 'PENTADBIRAN',
        decision: 'PERMIT',
        policyId: 'POL_ORGANISATION_DIRECTORY',
        resourceId: id,
        notes: `Bangunan ${current.kod} (${current.nama}) dikemas kini (${assignments.length} medan).`,
      });

      return c.json({
        success: true,
        message: 'Bangunan dikemas kini.',
        data: await c.env.DB.prepare(SELECT_ONE).bind(id).first<BuildingRow>(),
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Ralat mengemas kini bangunan: ' + e.message }, 500);
    }
  })

  // 4. PAUTKAN RUANG KEPADA BANGUNAN (baiki ruang yang terpaut pada rekod pendua)
  .post('/:id/rooms', requireRole('PENTADBIR_SISTEM'), async (c) => {
    try {
      const id = c.req.param('id');
      const current = await c.env.DB.prepare(SELECT_ONE).bind(id).first<BuildingRow>();
      if (!current) {
        return c.json({ success: false, code: 'NOT_FOUND', message: 'Bangunan tidak dijumpai.' }, 404);
      }

      const body = await c.req.json().catch(() => ({}));
      const raw = Array.isArray(body?.locationIds) ? body.locationIds : [];
      const locationIds = Array.from(
        new Set(raw.map((value: unknown) => String(value ?? '').trim()).filter(Boolean))
      ).slice(0, 500);
      if (locationIds.length === 0) {
        return c.json(
          { success: false, code: 'INVALID_INPUT', message: 'Tiada lokasi dipilih untuk dipautkan.' },
          400
        );
      }

      const placeholders = locationIds.map(() => '?').join(', ');
      const dijangka = await c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM locations WHERE id IN (${placeholders})`
      )
        .bind(...locationIds)
        .first<{ n: number }>();
      if (Number(dijangka?.n ?? 0) === 0) {
        return c.json(
          { success: false, code: 'NOT_FOUND', message: 'Lokasi yang dipilih tidak dijumpai.' },
          404
        );
      }

      const hasil = await c.env.DB.prepare(
        `UPDATE locations SET building_id = ?, updated_at = datetime('now')
          WHERE id IN (${placeholders})`
      )
        .bind(id, ...locationIds)
        .run();
      const moved = Number(hasil.meta?.changes ?? 0);

      const auth = getAuthUser(c);
      await recordAudit(c.env.DB, {
        actorId: auth?.id ?? null,
        actorName: auth?.emel ?? 'sistem',
        actedAsRole: auth?.role ?? 'Pentadbir Sistem',
        action: 'building:assign-rooms',
        departmentId: auth?.dept ?? 'PENTADBIRAN',
        decision: 'PERMIT',
        policyId: 'POL_ORGANISATION_DIRECTORY',
        resourceId: id,
        notes: `${moved} lokasi dipautkan kepada bangunan ${current.kod} (${current.nama}).`,
      });

      return c.json({
        success: true,
        message: `${moved} lokasi dipautkan kepada ${current.nama}.`,
        data: {
          moved,
          building: await c.env.DB.prepare(SELECT_ONE).bind(id).first<BuildingRow>(),
        },
      });
    } catch (e: any) {
      return c.json(
        { success: false, message: 'Ralat memautkan lokasi: ' + e.message },
        500
      );
    }
  })

  // 5. PADAM BANGUNAN (disekat jika masih mempunyai ruang berdaftar)
  .delete('/:id', requireRole('PENTADBIR_SISTEM'), async (c) => {
    try {
      const id = c.req.param('id');
      const current = await c.env.DB.prepare(SELECT_ONE).bind(id).first<BuildingRow>();
      if (!current) {
        return c.json({ success: false, code: 'NOT_FOUND', message: 'Bangunan tidak dijumpai.' }, 404);
      }

      if (Number(current.totalLokasi) > 0) {
        return c.json(
          {
            success: false,
            code: 'IN_USE',
            message: `Bangunan ${current.kod} masih mempunyai ${current.totalLokasi} lokasi berdaftar. Pindahkan lokasi tersebut ke bangunan lain dahulu.`,
          },
          409
        );
      }

      await c.env.DB.prepare('DELETE FROM buildings WHERE id = ?').bind(id).run();

      const auth = getAuthUser(c);
      await recordAudit(c.env.DB, {
        actorId: auth?.id ?? null,
        actorName: auth?.emel ?? 'sistem',
        actedAsRole: auth?.role ?? 'Pentadbir Sistem',
        action: 'building:delete',
        departmentId: auth?.dept ?? 'PENTADBIRAN',
        decision: 'PERMIT',
        policyId: 'POL_ORGANISATION_DIRECTORY',
        resourceId: id,
        notes: `Bangunan ${current.kod} (${current.nama}) dipadam.`,
      });

      return c.json({ success: true, message: `Bangunan ${current.kod} dipadam.` });
    } catch (e: any) {
      const referenced = /FOREIGN KEY/i.test(e.message);
      return c.json(
        {
          success: false,
          code: referenced ? 'IN_USE' : 'DELETE_FAILED',
          message: referenced
            ? 'Bangunan tidak boleh dipadam kerana masih dirujuk oleh lokasi berdaftar.'
            : 'Ralat memadam bangunan: ' + e.message,
        },
        referenced ? 409 : 500
      );
    }
  });

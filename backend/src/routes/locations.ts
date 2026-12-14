import { Hono } from 'hono';
import type { LocationRecord, PegawaiBertanggungjawab } from '../types';
import { getAuthUser, type AppEnv } from '../middleware/auth';
import { canManageDepartment, canManageLocation, loadManageScope } from '../lib/permissions';
import { bangunanKediaman, kumpulanArasDaripadaKod } from '../lib/kumpulanAras';
import { custodianInputs, idLantikanUnik, syncCustodians, type PerubahanPenjaga } from '../lib/lokasiPenjaga';
import { kodAsetSah, normalisasiKodAset } from '../lib/kodAset';
import {
  ensureBuildingId,
  ensureKawasanBuildingId,
  isKodKawasan,
  KAWASAN_ROOM_CATEGORY,
  resolveAssetCategoryId,
  resolveDepartmentId,
  resolveRoomCategoryId,
  resolveStatusId,
} from '../lib/db';

interface LocationRow {
  id: string;
  kodRuang: string;
  nama: string;
  jabatan: string;
  namaJabatan: string;
  kategoriRuang: string;
  bangunan: string;
  buildingId: string;
  aras: string;
  mapX: number | null;
  mapY: number | null;
  kumpulanAras: string | null;
  kumpulanNama: string | null;
  statusPemeriksaan: string;
  tarikhTerakhirDiperiksa: string | null;
  anggaranAset: number;
  penjaga: string;
  penjagaJawatan: string | null;
  penjagaEmel: string | null;
  penjagaTel: string | null;
  jadualId: string | null;
  kewpa7TerkiniId: string | null;
  tarikhKemaskiniKewpa7: string | null;
}

interface CustodianRow {
  location_id: string;
  id: string;
  nama: string;
  jawatan: string | null;
  emel: string | null;
  tel: string | null;
}

const CUSTODIAN_SELECT = `
  SELECT lc.location_id, o.id, o.nama,
         (SELECT r.nama FROM role_assignments ra JOIN roles r ON r.id = ra.role_id
           WHERE ra.officer_id = o.id AND ra.status = 'AKTIF'
             AND ra.valid_from <= date('now')
             AND (ra.valid_to IS NULL OR ra.valid_to >= date('now'))
           ORDER BY ra.valid_from DESC LIMIT 1) AS jawatan,
         o.emel, o.telefon AS tel
  FROM location_custodians lc
  JOIN officers o ON o.id = lc.officer_id
`;

function mapOfficer(row: CustodianRow): PegawaiBertanggungjawab {
  return {
    id: row.id,
    nama: row.nama,
    jawatan: row.jawatan ?? undefined,
    emel: row.emel ?? undefined,
    tel: row.tel ?? undefined,
  };
}

function mapLocation(row: LocationRow, officers: PegawaiBertanggungjawab[]): LocationRecord {
  // Pegawai penjaga boleh datang daripada lantikan PENYELIA_LOKASI (Direktori Pegawai)
  // walaupun tiada baris location_custodians — pastikan ia kelihatan dalam borang.
  const assignedOfficers =
    officers.length > 0
      ? officers
      : row.penjaga && row.penjaga !== 'Belum Dilantik'
        ? [
            {
              id: '',
              nama: row.penjaga,
              jawatan: row.penjagaJawatan ?? undefined,
              emel: row.penjagaEmel ?? undefined,
              tel: row.penjagaTel ?? undefined,
            },
          ]
        : [];

  return {
    id: row.id,
    kodRuang: row.kodRuang,
    nama: row.nama,
    jabatan: row.jabatan,
    kategoriRuang: row.kategoriRuang,
    bangunan: row.bangunan,
    buildingId: row.buildingId,
    aras: row.aras,
    mapX: row.mapX ?? undefined,
    mapY: row.mapY ?? undefined,
    kumpulanAras: row.kumpulanAras ?? undefined,
    kumpulanNama: row.kumpulanNama ?? undefined,
    penjaga: row.penjaga,
    penjagaJawatan: row.penjagaJawatan ?? undefined,
    penjagaEmel: row.penjagaEmel ?? undefined,
    penjagaTel: row.penjagaTel ?? undefined,
    anggaranAset: Number(row.anggaranAset) || 0,
    statusPemeriksaan: row.statusPemeriksaan as LocationRecord['statusPemeriksaan'],
    tarikhTerakhirDiperiksa: row.tarikhTerakhirDiperiksa ?? undefined,
    jadualId: row.jadualId ?? undefined,
    kewpa7TerkiniId: row.kewpa7TerkiniId ?? undefined,
    tarikhKemaskiniKewpa7: row.tarikhKemaskiniKewpa7 ?? undefined,
    pegawaiBertanggungjawabList: assignedOfficers,
  };
}

export const locationsRoute = new Hono<AppEnv>()

  // 1. GET ALL LOCATIONS (Filtered by Dept / Status / Search)
  .get('/', async (c) => {
    const dept = c.req.query('dept');
    const status = c.req.query('status');
    const search = c.req.query('q');

    try {
      const clauses: string[] = [];
      const params: unknown[] = [];

      if (dept && dept !== 'SEMUA') {
        clauses.push('jabatan = ?');
        params.push(dept);
      }

      if (status && status !== 'SEMUA') {
        clauses.push('statusPemeriksaan = ?');
        params.push(status);
      }

      if (search) {
        clauses.push('(kodRuang LIKE ? OR nama LIKE ? OR bangunan LIKE ? OR penjaga LIKE ?)');
        const wildcard = `%${search}%`;
        params.push(wildcard, wildcard, wildcard, wildcard);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const { results } = await c.env.DB.prepare(
        `SELECT * FROM v_locations_full ${where} ORDER BY kodRuang ASC`
      )
        .bind(...params)
        .all<LocationRow>();

      const { results: custodianRows } = await c.env.DB.prepare(CUSTODIAN_SELECT).all<CustodianRow>();
      const officersByLocation = new Map<string, PegawaiBertanggungjawab[]>();

      for (const row of custodianRows ?? []) {
        const list = officersByLocation.get(row.location_id) ?? [];
        list.push(mapOfficer(row));
        officersByLocation.set(row.location_id, list);
      }

      const locations = (results ?? []).map((row) =>
        mapLocation(row, officersByLocation.get(row.id) ?? [])
      );

      return c.json({
        success: true,
        total: locations.length,
        data: locations,
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Ralat mendapatkan senarai lokasi: ' + e.message }, 500);
    }
  })

  // 2. GET SINGLE LOCATION BY ID OR ROOM CODE
  .get('/:id', async (c) => {
    const id = c.req.param('id');

    try {
      const row = await c.env.DB.prepare(
        'SELECT * FROM v_locations_full WHERE id = ? OR kodRuang = ? LIMIT 1'
      )
        .bind(id, id)
        .first<LocationRow>();

      if (!row) {
        return c.json({ success: false, message: 'Lokasi tidak dijumpai' }, 404);
      }

      const { results: custodianRows } = await c.env.DB.prepare(
        `${CUSTODIAN_SELECT} WHERE lc.location_id = ?`
      )
        .bind(row.id)
        .all<CustodianRow>();

      return c.json({
        success: true,
        data: mapLocation(row, (custodianRows ?? []).map(mapOfficer)),
      });
    } catch (e: any) {
      return c.json({ success: false, message: e.message }, 500);
    }
  })

  // 3. CREATE NEW LOCATION WITH GPS COORDINATES
  .post('/', async (c) => {
    try {
      const body = await c.req.json();
      const inputs = custodianInputs(body);
      // Muat naik KEW.PA-7 tanpa blok pegawai tidak sepatutnya mengosongkan penyelia sedia ada.
      // Hanya selaraskan penjaga apabila klien menghantar medan pegawai secara eksplisit.
      const hasCustodianInput =
        Array.isArray(body.pegawaiBertanggungjawabList) || body.penjaga !== undefined;

      if (!body.kodRuang || !body.nama || !body.jabatan) {
        return c.json(
          { success: false, message: 'Kod Lokasi, Nama dan Jabatan wajib diisi' },
          400
        );
      }

      const departmentId = await resolveDepartmentId(c.env.DB, body.jabatan);
      if (!departmentId) {
        return c.json({ success: false, message: `Jabatan '${body.jabatan}' tidak dijumpai` }, 400);
      }

      // PPAJ/PPAU (dan KJ/KU, Penyelia Lokasi) hanya boleh mendaftar lokasi bagi
      // jabatan/unit sendiri; Pentadbir Sistem tidak terhad.
      const auth = getAuthUser(c);
      if (!auth) {
        return c.json(
          { success: false, code: 'UNAUTHENTICATED', message: 'Sesi tidak sah. Sila log masuk semula.' },
          401
        );
      }

      const scope = await loadManageScope(c.env.DB, auth.id);
      if (!scope.canManage) {
        return c.json(
          {
            success: false,
            code: 'FORBIDDEN',
            message:
              'Akses ditolak: hanya Ketua Jabatan, Penolong Pegawai Aset atau Penyelia Lokasi boleh mengurus lokasi.',
          },
          403
        );
      }

      // Kawasan terbuka (`130101 / KAW / 01`) tiada blok/aras — dikumpulkan di bawah
      // bangunan pseudo supaya `building_id` kekal sah.
      const kawasan = isKodKawasan(body.kodRuang);
      const buildingId = kawasan
        ? await ensureKawasanBuildingId(c.env.DB)
        : await ensureBuildingId(c.env.DB, body.bangunan);
      const categoryId = await resolveRoomCategoryId(
        c.env.DB,
        kawasan ? KAWASAN_ROOM_CATEGORY : body.kategoriRuang
      );
      const statusId = await resolveStatusId(c.env.DB, body.statusPemeriksaan);
      const aras = kawasan ? '' : body.aras || 'Aras 1';

      // Kod lokasi ialah kunci unik. Muat naik semula KEW.PA-7 dengan kod yang sama
      // menimpa rekod sedia ada (aset + penyelia), bukan mencipta ruang pendua.
      const normalisedCode = String(body.kodRuang).replace(/\s+/g, ' ').trim();
      const existing = await c.env.DB.prepare(
        `SELECT id, department_id FROM locations
          WHERE REPLACE(UPPER(kod_ruang), ' ', '') = REPLACE(UPPER(?), ' ', '')
          LIMIT 1`
      )
        .bind(normalisedCode)
        .first<{ id: string; department_id: string }>();

      if (existing) {
        // Kemaskini ruang sedia ada: Penyelia Lokasi ruang itu juga dibenarkan.
        if (
          !canManageLocation(scope, { id: existing.id, departmentId: existing.department_id }) ||
          !canManageDepartment(scope, departmentId)
        ) {
          return c.json(
            {
              success: false,
              code: 'DEPARTMENT_FORBIDDEN',
              message:
                'Akses ditolak: anda hanya boleh mengemas kini lokasi yang anda selia atau jabatan/unit anda sendiri.',
            },
            403
          );
        }
      } else if (!canManageDepartment(scope, departmentId)) {
        // Cipta ruang baharu: memerlukan skop jabatan (KJ/KU, PPAJ/PPAU, Pentadbir Sistem).
        return c.json(
          {
            success: false,
            code: 'DEPARTMENT_FORBIDDEN',
            message: `Anda hanya boleh mendaftar lokasi baharu bagi jabatan/unit anda sendiri (${scope.departmentIds.join(', ') || '-'}).`,
          },
          403
        );
      }

      const id = existing?.id || body.id || `LOK-${Date.now().toString(36).toUpperCase()}`;
      const bangunanNama =
        (
          await c.env.DB.prepare('SELECT nama FROM buildings WHERE id = ?')
            .bind(buildingId)
            .first<{ nama: string }>()
        )?.nama ?? String(body.bangunan ?? '');
      const kumpulan = kumpulanArasDaripadaKod(
        normalisedCode,
        String(body.nama ?? ''),
        bangunanNama,
        aras,
        await bangunanKediaman(c.env.DB, buildingId)
      );

      if (existing) {
        await c.env.DB.prepare(
          `UPDATE locations
              SET kod_ruang = ?, nama = ?, department_id = ?, building_id = ?, aras = ?,
                  category_id = ?, kumpulan_aras = ?, kumpulan_nama = ?, updated_at = datetime('now')
            WHERE id = ?`
        )
          .bind(
            normalisedCode,
            body.nama,
            departmentId,
            buildingId,
            aras,
            categoryId,
            kumpulan?.kunci ?? null,
            kumpulan?.nama ?? null,
            id
          )
          .run();
      } else {
        await c.env.DB.prepare(
          `INSERT INTO locations (
            id, kod_ruang, nama, department_id, building_id, aras, category_id,
            status_id, tarikh_terakhir_diperiksa, kumpulan_aras, kumpulan_nama
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            id,
            normalisedCode,
            body.nama,
            departmentId,
            buildingId,
            aras,
            categoryId,
            statusId,
            body.tarikhTerakhirDiperiksa || null,
            kumpulan?.kunci ?? null,
            kumpulan?.nama ?? null
          )
          .run();
      }

      let perubahanPenjaga: PerubahanPenjaga | null = null;
      if (hasCustodianInput) {
        perubahanPenjaga = await syncCustodians(c.env.DB, id, departmentId, inputs);
      }

      const row = await c.env.DB.prepare('SELECT * FROM v_locations_full WHERE id = ?')
        .bind(id)
        .first<LocationRow>();
      const { results: custodianRows } = await c.env.DB.prepare(
        `${CUSTODIAN_SELECT} WHERE lc.location_id = ?`
      )
        .bind(id)
        .all<CustodianRow>();

      const ringkasanPenjaga =
        perubahanPenjaga && perubahanPenjaga.ditambah + perubahanPenjaga.dikemasKini + perubahanPenjaga.dipadam > 0
          ? ` Penjaga: ${perubahanPenjaga.ditambah} baharu, ${perubahanPenjaga.dikemasKini} berubah, ${perubahanPenjaga.dipadam} dipadam.`
          : '';

      return c.json(
        {
          success: true,
          replaced: Boolean(existing),
          message:
            (existing
              ? 'Lokasi sedia ada dikemaskini (data lama ditimpa).'
              : 'Lokasi berjaya didaftarkan ke Cloudflare D1') + ringkasanPenjaga,
          data: row ? mapLocation(row, (custodianRows ?? []).map(mapOfficer)) : { id },
          changes: perubahanPenjaga ?? undefined,
        },
        201
      );
    } catch (e: any) {
      // Hanya kekangan kod_ruang bermaksud pendua ruang; kekangan UNIQUE lain (cth. id
      // lantikan) tidak sepatutnya dilaporkan sebagai "Kod ruang telah wujud".
      const duplicate = /UNIQUE/i.test(e.message) && /kod_ruang/i.test(e.message);
      return c.json(
        {
          success: false,
          message: duplicate ? 'Kod lokasi telah wujud' : 'Gagal mendaftar lokasi: ' + e.message,
        },
        duplicate ? 409 : 500
      );
    }
  })

  // 3b. SENARAI ASET KEW.PA-7 BAGI RUANG (untuk CSV Daftar Pemeriksaan)
  .get('/:id/assets', async (c) => {
    const id = c.req.param('id');

    try {
      const location = await c.env.DB.prepare(
        'SELECT id, kod_ruang AS kodRuang, nama, department_id AS jabatan FROM locations WHERE id = ? OR kod_ruang = ? LIMIT 1'
      )
        .bind(id, id)
        .first<{ id: string; kodRuang: string; nama: string; jabatan: string }>();

      if (!location) {
        return c.json({ success: false, message: 'Lokasi tidak dijumpai' }, 404);
      }

      const { results } = await c.env.DB.prepare(
        `SELECT no_siri_pendaftaran AS noSiriPendaftaran, keterangan, status_fizikal AS statusFizikal
           FROM assets
          WHERE location_id = ?
          ORDER BY no_siri_pendaftaran ASC`
      )
        .bind(location.id)
        .all<{ noSiriPendaftaran: string; keterangan: string; statusFizikal: string }>();

      return c.json({
        success: true,
        location,
        total: (results ?? []).length,
        data: results ?? [],
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal mendapatkan aset: ' + e.message }, 500);
    }
  })

  // 4. UPDATE LOCATION
  .put('/:id', async (c) => {
    const id = c.req.param('id');

    try {
      const body = await c.req.json();

      const current = await c.env.DB.prepare('SELECT * FROM locations WHERE id = ?')
        .bind(id)
        .first<{
          id: string;
          department_id: string;
          kod_ruang: string;
          nama: string;
          aras: string;
          building_id: string;
        }>();

      if (!current) {
        return c.json({ success: false, message: 'Lokasi tidak dijumpai' }, 404);
      }

      // Semak skop jabatan sebelum sebarang perubahan.
      const auth = getAuthUser(c);
      if (!auth) {
        return c.json(
          { success: false, code: 'UNAUTHENTICATED', message: 'Sesi tidak sah. Sila log masuk semula.' },
          401
        );
      }

      const scope = await loadManageScope(c.env.DB, auth.id);
      if (!scope.canManage || !canManageLocation(scope, { id, departmentId: current.department_id })) {
        return c.json(
          {
            success: false,
            code: 'DEPARTMENT_FORBIDDEN',
            message:
              'Akses ditolak: anda hanya boleh mengemas kini lokasi yang anda selia atau jabatan/unit anda sendiri.',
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

      // Kawasan terbuka tiada blok/aras: kekalkan bangunan pseudo & aras kosong.
      const kodRujukan = body.kodRuang !== undefined ? body.kodRuang : current.kod_ruang;
      const kawasan = isKodKawasan(kodRujukan);

      if (body.kodRuang !== undefined) set('kod_ruang', body.kodRuang);
      if (body.nama !== undefined) set('nama', body.nama);
      if (body.aras !== undefined || kawasan) set('aras', kawasan ? '' : body.aras);
      if (body.tarikhTerakhirDiperiksa !== undefined) {
        set('tarikh_terakhir_diperiksa', body.tarikhTerakhirDiperiksa || null);
      }
      let departmentId = current.department_id;

      if (body.jabatan !== undefined) {
        const resolved = await resolveDepartmentId(c.env.DB, body.jabatan);
        if (!resolved) {
          return c.json({ success: false, message: `Jabatan '${body.jabatan}' tidak dijumpai` }, 400);
        }
        if (!canManageDepartment(scope, resolved)) {
          return c.json(
            {
              success: false,
              code: 'DEPARTMENT_FORBIDDEN',
              message: 'Akses ditolak: lokasi tidak boleh dipindahkan ke jabatan di luar skop anda.',
            },
            403
          );
        }
        departmentId = resolved;
        set('department_id', resolved);
      }

      let buildingId = current.building_id;
      if (body.bangunan !== undefined || kawasan) {
        buildingId = kawasan
          ? await ensureKawasanBuildingId(c.env.DB)
          : await ensureBuildingId(c.env.DB, body.bangunan);
        set('building_id', buildingId);
      }

      if (body.kategoriRuang !== undefined || kawasan) {
        set(
          'category_id',
          await resolveRoomCategoryId(
            c.env.DB,
            kawasan ? KAWASAN_ROOM_CATEGORY : body.kategoriRuang
          )
        );
      }

      if (body.statusPemeriksaan !== undefined) {
        set('status_id', await resolveStatusId(c.env.DB, body.statusPemeriksaan));
      }

      // Kumpulan asrama/kamsis dikira semula setiap kemas kini: nama, aras atau
      // bangunan boleh berubah (cth. bilik dinamakan semula kepada "Bilik 01").
      const namaRujukan = body.nama !== undefined ? String(body.nama) : current.nama;
      const arasRujukan = kawasan
        ? ''
        : body.aras !== undefined
          ? String(body.aras)
          : current.aras;
      const bangunanNamaRujukan =
        (
          await c.env.DB.prepare('SELECT nama FROM buildings WHERE id = ?')
            .bind(buildingId)
            .first<{ nama: string }>()
        )?.nama ?? '';
      const kumpulan = kumpulanArasDaripadaKod(
        kodRujukan,
        namaRujukan,
        bangunanNamaRujukan,
        arasRujukan,
        await bangunanKediaman(c.env.DB, buildingId)
      );
      set('kumpulan_aras', kumpulan?.kunci ?? null);
      set('kumpulan_nama', kumpulan?.nama ?? null);

      if (assignments.length > 0) {
        await c.env.DB.prepare(
          `UPDATE locations SET ${assignments.join(', ')}, updated_at = datetime('now') WHERE id = ?`
        )
          .bind(...params, id)
          .run();
      }

      let perubahanPenjagaPut: PerubahanPenjaga | null = null;
      if (body.pegawaiBertanggungjawabList !== undefined || body.penjaga !== undefined) {
        perubahanPenjagaPut = await syncCustodians(c.env.DB, id, departmentId, custodianInputs(body));
      }

      const row = await c.env.DB.prepare('SELECT * FROM v_locations_full WHERE id = ?')
        .bind(id)
        .first<LocationRow>();
      const { results: custodianRows } = await c.env.DB.prepare(
        `${CUSTODIAN_SELECT} WHERE lc.location_id = ?`
      )
        .bind(id)
        .all<CustodianRow>();

      return c.json({
        success: true,
        message: 'Maklumat lokasi berjaya dikemaskini di Cloudflare D1',
        data: row ? mapLocation(row, (custodianRows ?? []).map(mapOfficer)) : undefined,
        changes: perubahanPenjagaPut ?? undefined,
      });
    } catch (e: any) {
      // Lihat catatan pada POST: hanya kekangan `kod_ruang` bermaksud pendua ruang.
      const duplicate = /UNIQUE/i.test(e.message) && /kod_ruang/i.test(e.message);
      return c.json(
        {
          success: false,
          message: duplicate ? 'Kod lokasi telah wujud' : e.message,
        },
        duplicate ? 409 : 500
      );
    }
  })

  // 4b. PIN LOKASI PADA IMEJ PETA KAMPUS (Luar Bangunan tiada pin bangunan)
  .put('/:id/pin', async (c) => {
    const id = c.req.param('id');

    try {
      const auth = getAuthUser(c);
      if (!auth) {
        return c.json(
          { success: false, code: 'UNAUTHENTICATED', message: 'Sesi tidak sah. Sila log masuk semula.' },
          401
        );
      }

      const scope = await loadManageScope(c.env.DB, auth.id);
      if (!scope.canManage) {
        return c.json(
          {
            success: false,
            code: 'FORBIDDEN',
            message: 'Akses ditolak: hanya pegawai yang mengurus lokasi boleh menanda pin lokasi.',
          },
          403
        );
      }

      const body = await c.req.json();
      const mapX = Number(body?.mapX);
      const mapY = Number(body?.mapY);
      if (
        !Number.isFinite(mapX) ||
        !Number.isFinite(mapY) ||
        mapX < 0 ||
        mapX > 100 ||
        mapY < 0 ||
        mapY > 100
      ) {
        return c.json(
          { success: false, message: 'Kedudukan pin tidak sah (peratus 0–100 diperlukan).' },
          400
        );
      }

      const current = await c.env.DB.prepare(
        'SELECT id, department_id FROM locations WHERE id = ?'
      )
        .bind(id)
        .first<{ id: string; department_id: string }>();

      if (!current) {
        return c.json({ success: false, message: 'Lokasi tidak dijumpai' }, 404);
      }

      if (!canManageLocation(scope, { id: current.id, departmentId: current.department_id })) {
        return c.json(
          {
            success: false,
            code: 'DEPARTMENT_FORBIDDEN',
            message: 'Akses ditolak: anda hanya boleh menanda lokasi yang anda selia.',
          },
          403
        );
      }

      await c.env.DB.prepare(
        `UPDATE locations
            SET map_x = ?, map_y = ?, updated_at = datetime('now')
          WHERE id = ?`
      )
        .bind(mapX, mapY, id)
        .run();

      return c.json({
        success: true,
        message: 'Pin lokasi disimpan pada peta kampus',
        data: { id, mapX, mapY },
      });
    } catch (e: any) {
      return c.json({ success: false, message: e.message }, 500);
    }
  })

  // 5. REPLACE ASSET LIST FOR A LOCATION (hasil ekstrak KEW.PA-7)
  .put('/:id/assets', async (c) => {
    const id = c.req.param('id');

    try {
      const body = await c.req.json();
      const items: Array<Record<string, unknown>> = Array.isArray(body?.assets) ? body.assets : [];

      const existing = await c.env.DB.prepare('SELECT id FROM locations WHERE id = ?')
        .bind(id)
        .first<{ id: string }>();

      if (!existing) {
        return c.json({ success: false, message: 'Lokasi tidak dijumpai' }, 404);
      }

      // Senarai diingini (KEW.PA-7), dideduplikasi mengikut no. siri.
      const diingini = new Map<
        string,
        {
          noSiri: string;
          keterangan: string;
          kategoriId: string;
          tarikhPenempatan: string | null;
          statusFizikal: string;
        }
      >();

      // Label model/jenis bukan nombor pendaftaran (cth. `TV/SONY/BRAVIA`) — ditolak
      // dan tidak disimpan sebagai aset.
      const ditolak: string[] = [];

      for (const item of items) {
        const noSiri = normalisasiKodAset(item.noSiriPendaftaran);
        if (!noSiri) continue;
        if (!kodAsetSah(noSiri)) {
          ditolak.push(noSiri);
          continue;
        }
        const kunci = noSiri;
        if (diingini.has(kunci)) continue;

        diingini.set(kunci, {
          noSiri,
          keterangan: String(item.keteranganAset ?? 'Aset alih'),
          kategoriId: await resolveAssetCategoryId(c.env.DB, String(item.kategori ?? '')),
          tarikhPenempatan: item.tarikhPenempatan ? String(item.tarikhPenempatan) : null,
          statusFizikal: String(item.statusFizikal ?? 'Baik'),
        });
      }

      // Jangan kosongkan aset sedia ada jika keseluruhan senarai yang dihantar tidak sah.
      if (items.length > 0 && diingini.size === 0 && ditolak.length > 0) {
        return c.json(
          {
            success: false,
            code: 'NO_SIRI_SAH',
            message:
              'Tiada No. Siri Pendaftaran sah (format KPT/PKS/H|I|R) dalam senarai — aset sedia ada tidak diubah.',
            data: { ditolak: ditolak.length, contohDitolak: ditolak.slice(0, 5) },
          },
          400
        );
      }

      const { results: sediaAda } = await c.env.DB.prepare(
        `SELECT id, no_siri_pendaftaran, keterangan, kategori_id, tarikh_penempatan, status_fizikal
           FROM assets WHERE location_id = ?`
      )
        .bind(id)
        .all<{
          id: string;
          no_siri_pendaftaran: string;
          keterangan: string;
          kategori_id: string;
          tarikh_penempatan: string | null;
          status_fizikal: string;
        }>();

      // Diff: aset sama dilangkau, yang berubah dikemas kini, yang tiada dipadam.
      let ditambah = 0;
      let dikemasKini = 0;
      let sama = 0;
      let dipadam = 0;

      for (const row of sediaAda ?? []) {
        const kunci = normalisasiKodAset(row.no_siri_pendaftaran);
        const sasaran = diingini.get(kunci);

        if (!sasaran) {
          await c.env.DB.prepare('DELETE FROM assets WHERE id = ?').bind(row.id).run();
          dipadam += 1;
          continue;
        }

        diingini.delete(kunci);

        const berubah =
          row.keterangan !== sasaran.keterangan ||
          row.kategori_id !== sasaran.kategoriId ||
          (row.tarikh_penempatan ?? null) !== sasaran.tarikhPenempatan ||
          row.status_fizikal !== sasaran.statusFizikal;

        if (!berubah) {
          sama += 1;
          continue;
        }

        await c.env.DB.prepare(
          `UPDATE assets
              SET keterangan = ?, kategori_id = ?, tarikh_penempatan = ?, status_fizikal = ?
            WHERE id = ?`
        )
          .bind(
            sasaran.keterangan,
            sasaran.kategoriId,
            sasaran.tarikhPenempatan,
            sasaran.statusFizikal,
            row.id
          )
          .run();
        dikemasKini += 1;
      }

      for (const sasaran of diingini.values()) {
        ditambah += 1;
        await c.env.DB.prepare(
          `INSERT INTO assets
             (id, no_siri_pendaftaran, keterangan, kategori_id, location_id, tarikh_penempatan, status_fizikal)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            `AST-${id}-${idLantikanUnik()}`,
            sasaran.noSiri,
            sasaran.keterangan,
            sasaran.kategoriId,
            id,
            sasaran.tarikhPenempatan,
            sasaran.statusFizikal
          )
          .run();
      }

      const jumlah = sama + dikemasKini + ditambah;
      return c.json({
        success: true,
        message:
          `${jumlah} aset KEW.PA-7 diselaraskan bagi lokasi ${id} ` +
          `(${ditambah} baharu, ${dikemasKini} dikemas kini, ${sama} tidak berubah, ${dipadam} dipadam` +
          `${ditolak.length > 0 ? `, ${ditolak.length} ditolak kerana bukan format KPT/PKS/H|I|R` : ''})`,
        data: {
          count: jumlah,
          ditambah,
          dikemasKini,
          sama,
          dipadam,
          ditolak: ditolak.length,
          contohDitolak: ditolak.slice(0, 5),
        },
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal menyimpan aset: ' + e.message }, 500);
    }
  })

  // 6. DELETE LOCATION
  .delete('/:id', async (c) => {
    const id = c.req.param('id');

    try {
      const existing = await c.env.DB.prepare('SELECT id FROM locations WHERE id = ?')
        .bind(id)
        .first<{ id: string }>();

      if (!existing) {
        return c.json({ success: false, message: 'Lokasi tidak dijumpai' }, 404);
      }

      const auth = getAuthUser(c);
      if (!auth) {
        return c.json(
          { success: false, code: 'UNAUTHENTICATED', message: 'Sesi tidak sah. Sila log masuk semula.' },
          401
        );
      }

      // Pemadaman lokasi kekal hak Pentadbir Sistem sahaja (Penyelia Lokasi hanya boleh kemaskini).
      const scope = await loadManageScope(c.env.DB, auth.id);
      if (!scope.isAdmin) {
        return c.json(
          {
            success: false,
            code: 'DEPARTMENT_FORBIDDEN',
            message: 'Akses ditolak: hanya Pentadbir Sistem boleh memadam lokasi.',
          },
          403
        );
      }

      // Semak rujukan yang menghalang pemadaman SEBELUM memadam baris tanggungan,
      // supaya kegagalan tidak meninggalkan custodian/lantikan yang tergantung.
      const referenced = await c.env.DB.prepare(
        'SELECT COUNT(*) AS jumlah FROM inspection_schedules WHERE location_id = ?'
      )
        .bind(id)
        .first<{ jumlah: number }>();

      if (Number(referenced?.jumlah ?? 0) > 0) {
        return c.json(
          {
            success: false,
            message: 'Lokasi tidak boleh dipadam kerana masih dirujuk oleh jadual pemeriksaan',
          },
          409
        );
      }

      // Aset KEW.PA-7 kepunyaan ruang ini dipadam bersama lokasi.
      await c.env.DB.prepare('DELETE FROM assets WHERE location_id = ?').bind(id).run();
      await c.env.DB.prepare('UPDATE kewpa7_documents SET location_id = NULL WHERE location_id = ?')
        .bind(id)
        .run();
      await c.env.DB.prepare('DELETE FROM location_custodians WHERE location_id = ?').bind(id).run();
      // Lantikan Penyelia Lokasi tidak dipadam — ditamatkan supaya sejarah jawatan pegawai kekal.
      await c.env.DB.prepare(
        `UPDATE role_assignments
            SET status = 'DITAMATKAN',
                valid_to = COALESCE(valid_to, date('now')),
                notes = TRIM(COALESCE(notes, '') || ' [Lokasi dipadam]'),
                updated_at = datetime('now')
          WHERE scope_type = 'LOCATION' AND scope_id = ? AND status = 'AKTIF'`
      )
        .bind(id)
        .run();
      await c.env.DB.prepare('DELETE FROM locations WHERE id = ?').bind(id).run();

      return c.json({
        success: true,
        message: `Lokasi ${id} berjaya dipadam dari Cloudflare D1`,
      });
    } catch (e: any) {
      const referenced = /FOREIGN KEY/i.test(e.message);
      return c.json(
        {
          success: false,
          message: referenced
            ? 'Lokasi tidak boleh dipadam kerana masih dirujuk oleh aset atau jadual pemeriksaan'
            : e.message,
        },
        referenced ? 409 : 500
      );
    }
  });

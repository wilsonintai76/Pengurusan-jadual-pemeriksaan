import { Hono } from 'hono';
import { requireRole, type AppEnv } from '../middleware/auth';
import { getSecret, verifyToken } from '../lib/auth';
import { Bindings, SystemSettingsRecord } from '../types';

// Neutral baseline: no fabricated session dates. Year is resolved per request
// because Cloudflare Workers freezes Date at module evaluation time.
const defaultSettings = (): SystemSettingsRecord => ({
  sesiTahun: String(new Date().getFullYear()),
  tarikhMulaSesi: '',
  tarikhTamatSesi: '',
  tarikhPraJkpak: '',
  ambangAmaranHari: 14,
  sasaranLiputanPeratus: 100,
  minimumPegawaiPemeriksa: 2,
  enforceCrossInspection: true,
  enforceCustodianGuard: true,
  enforceMaintenanceJustification: true,
  namaInstitusi: 'Politeknik Kuching Sarawak',
  namaUnitAset: '',
  pegawaiAsetUtama: '',
  ketuaUnitAset: '',
  emelUnitAset: '',
  telefonUnitAset: '',
});

const KV_SETTINGS_KEY = 'system_settings';

/**
 * Nilai mandatori 1PP AM 2.4 — bukan konfigurasi boleh ubah:
 * liputan pemeriksaan fizikal 100% setahun, dan minimum dua (2) pegawai pemeriksa
 * bagi setiap lokasi (dikuatkuasakan melalui dua slot pemeriksa pada jadual).
 */
const MANDATORY_SASARAN_LIPUTAN_PERATUS = 100;
const MANDATORY_MINIMUM_PEGAWAI_PEMERIKSA = 2;

const PUBLIC_FIELDS = new Set([
  'namaInstitusi',
  'namaUnitAset',
  'emelUnitAset',
  'telefonUnitAset',
  'sesiTahun',
]);

/**
 * Menyelaraskan `inspection_sessions` D1 dengan tetapan KV: sesi tahun aktif
 * dikemas kini dan ditanda `Aktif`, manakala tahun lain dikekalkan sebagai
 * sejarah (`Tutup`) supaya pentadbir boleh merujuk sesi terdahulu.
 */
async function syncActiveSession(db: Bindings['DB'], settings: SystemSettingsRecord): Promise<void> {
  const tahun = Number(settings.sesiTahun);
  const tarikhMula = settings.tarikhMulaSesi || `${settings.sesiTahun}-01-01`;
  const tarikhTamat = settings.tarikhTamatSesi || `${settings.sesiTahun}-12-31`;
  const tarikhPraJkpak = settings.tarikhPraJkpak || `${settings.sesiTahun}-10-15`;

  const existing = await db
    .prepare('SELECT id FROM inspection_sessions WHERE tahun = ? LIMIT 1')
    .bind(tahun)
    .first<{ id: string }>();

  if (existing) {
    await db
      .prepare(
        `UPDATE inspection_sessions
            SET tarikh_mula = ?, tarikh_tamat = ?, tarikh_pra_jkpak = ?,
                sasaran_peratus = ?, status = 'Aktif'
          WHERE id = ?`
      )
      .bind(tarikhMula, tarikhTamat, tarikhPraJkpak, MANDATORY_SASARAN_LIPUTAN_PERATUS, existing.id)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO inspection_sessions
           (id, tahun, tarikh_mula, tarikh_tamat, tarikh_pra_jkpak, sasaran_peratus, status)
         VALUES (?, ?, ?, ?, ?, ?, 'Aktif')`
      )
      .bind(
        `SESI-${settings.sesiTahun}`,
        tahun,
        tarikhMula,
        tarikhTamat,
        tarikhPraJkpak,
        MANDATORY_SASARAN_LIPUTAN_PERATUS
      )
      .run();
  }

  await db.prepare(`UPDATE inspection_sessions SET status = 'Tutup' WHERE tahun <> ?`).bind(tahun).run();
}

export const settingsRoute = new Hono<AppEnv>()

  // 1. GET SETTINGS (From Cloudflare KV) — awam: sesi/tahun diperlukan sebelum log masuk.
  .get('/', async (c) => {
    try {
      const kvData = await c.env.KV.get(KV_SETTINGS_KEY, 'json');
      const baseline = defaultSettings();
      const full = (kvData ? { ...baseline, ...(kvData as object) } : baseline) as unknown as Record<string, unknown>;

      // Tanpa token sah: hanya medan paparan halaman landing.
      let authed = false;
      const secret = getSecret(c.env);
      const header = c.req.header('authorization') ?? '';
      if (secret && header.toLowerCase().startsWith('bearer ')) {
        authed = (await verifyToken(header.slice(7).trim(), secret)) !== null;
      }
      const settings = authed
        ? full
        : Object.fromEntries(Object.entries(full).filter(([k]) => PUBLIC_FIELDS.has(k)));

      return c.json({
        success: true,
        source: kvData ? 'Cloudflare KV (Edge Cache)' : 'System Defaults',
        data: settings,
      });
    } catch {
      return c.json({ success: true, source: 'Fallback', data: defaultSettings() });
    }
  })

  // 2. SENARAI SESI TAHUNAN — pilihan tahun aktif & rujukan sesi terdahulu dalam Tetapan.
  .get('/sessions', async (c) => {
    try {
      const kvData = (await c.env.KV.get(KV_SETTINGS_KEY, 'json')) as Record<string, unknown> | null;
      const activeYear = String(kvData?.sesiTahun ?? defaultSettings().sesiTahun);

      const { results } = await c.env.DB.prepare(
        `SELECT id, tahun, tarikh_mula, tarikh_tamat, tarikh_pra_jkpak, status
           FROM inspection_sessions
          ORDER BY tahun DESC`
      ).all<{
        id: string;
        tahun: number;
        tarikh_mula: string | null;
        tarikh_tamat: string | null;
        tarikh_pra_jkpak: string | null;
        status: string | null;
      }>();

      const data = (results ?? []).map((row) => ({
        id: row.id,
        tahun: Number(row.tahun),
        tarikhMula: row.tarikh_mula ?? '',
        tarikhTamat: row.tarikh_tamat ?? '',
        tarikhPraJkpak: row.tarikh_pra_jkpak ?? '',
        status: row.status || 'Tutup',
        aktif: String(row.tahun) === activeYear,
      }));

      return c.json({ success: true, data });
    } catch (e: any) {
      return c.json(
        { success: false, message: 'Ralat mendapatkan senarai sesi: ' + e.message },
        500
      );
    }
  })

  // 3. UPDATE SETTINGS (Into Cloudflare KV) — Pentadbir Sistem sahaja.
  .put('/', requireRole('PENTADBIR_SISTEM'), async (c) => {
    try {
      const body = await c.req.json();
      const baseline = defaultSettings();

      // Tahun sesi ialah kunci pemilihan sesi aktif: mesti 4 digit.
      const sesiTahun = String(body?.sesiTahun ?? baseline.sesiTahun).trim();
      if (!/^\d{4}$/.test(sesiTahun)) {
        return c.json(
          {
            success: false,
            code: 'INVALID_SESI_TAHUN',
            message: 'Tahun sesi mesti 4 digit (cth. 2026).',
          },
          400
        );
      }

      const tarikhMulaSesi = String(body?.tarikhMulaSesi ?? '').trim();
      const tarikhTamatSesi = String(body?.tarikhTamatSesi ?? '').trim();
      const tarikhPraJkpak = String(body?.tarikhPraJkpak ?? '').trim();
      if (tarikhMulaSesi && tarikhTamatSesi && tarikhMulaSesi > tarikhTamatSesi) {
        return c.json(
          {
            success: false,
            code: 'INVALID_TARIKH_SESI',
            message: 'Tarikh tamat sesi mesti selepas tarikh mula sesi.',
          },
          400
        );
      }

      const merged: SystemSettingsRecord = {
        ...baseline,
        ...body,
        sesiTahun,
        tarikhMulaSesi,
        tarikhTamatSesi,
        tarikhPraJkpak,
        // Nilai pekeliling tidak boleh ditimpa oleh klien.
        sasaranLiputanPeratus: MANDATORY_SASARAN_LIPUTAN_PERATUS,
        minimumPegawaiPemeriksa: MANDATORY_MINIMUM_PEGAWAI_PEMERIKSA,
      };

      // Store in Cloudflare KV
      await c.env.KV.put(KV_SETTINGS_KEY, JSON.stringify(merged));

      // Segerakkan jadual sesi D1 supaya sejarah tahun terdahulu kekal boleh dirujuk.
      await syncActiveSession(c.env.DB, merged);

      return c.json({
        success: true,
        message: 'Tetapan sistem berjaya disimpan ke Cloudflare KV',
        data: merged,
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal mengemaskini KV: ' + e.message }, 500);
    }
  })

  // 4. MUAT NAIK IMEJ PETA KAMPUS — imej rujukan untuk tanda pin/kotak bangunan.
  .post('/campus-map', requireRole('PENTADBIR_SISTEM'), async (c) => {
    try {
      const form = await c.req.formData();
      const file = form.get('file') as File | null;
      if (!file) {
        return c.json({ success: false, message: 'Tiada imej peta dimuat naik.' }, 400);
      }

      const contentType = file.type || '';
      if (!/^image\/(png|jpe?g|webp)$/i.test(contentType)) {
        return c.json(
          { success: false, message: 'Format imej mesti PNG, JPG atau WEBP.' },
          400
        );
      }
      if (file.size > 12 * 1024 * 1024) {
        return c.json({ success: false, message: 'Saiz imej peta mesti kurang daripada 12 MB.' }, 400);
      }

      const lebar = Number(form.get('lebar'));
      const tinggi = Number(form.get('tinggi'));
      if (!Number.isFinite(lebar) || !Number.isFinite(tinggi) || lebar <= 0 || tinggi <= 0) {
        return c.json({ success: false, message: 'Dimensi imej peta tidak sah.' }, 400);
      }

      const cleanName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_');
      const key = `campus-map/${Date.now()}_${cleanName}`;

      await c.env.R2_BUCKET.put(key, await file.arrayBuffer(), {
        httpMetadata: { contentType },
        customMetadata: { originalName: file.name, uploadedAt: new Date().toISOString() },
      });

      const kvData = ((await c.env.KV.get(KV_SETTINGS_KEY, 'json')) ?? {}) as Record<string, unknown>;
      const merged: SystemSettingsRecord = {
        ...defaultSettings(),
        ...kvData,
        petaKampusKey: key,
        petaKampusNama: file.name,
        petaKampusLebar: Math.round(lebar),
        petaKampusTinggi: Math.round(tinggi),
      };
      await c.env.KV.put(KV_SETTINGS_KEY, JSON.stringify(merged));

      const oldKey = typeof kvData.petaKampusKey === 'string' ? kvData.petaKampusKey : '';
      if (oldKey && oldKey !== key) {
        await c.env.R2_BUCKET.delete(oldKey).catch(() => undefined);
      }

      return c.json({
        success: true,
        message: 'Imej peta kampus disimpan ke Cloudflare R2',
        data: merged,
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal memuat naik imej peta: ' + e.message }, 500);
    }
  })

  // 5. BUANG IMEJ PETA KAMPUS
  .delete('/campus-map', requireRole('PENTADBIR_SISTEM'), async (c) => {
    try {
      const kvData = ((await c.env.KV.get(KV_SETTINGS_KEY, 'json')) ?? {}) as Record<string, unknown>;
      const oldKey = typeof kvData.petaKampusKey === 'string' ? kvData.petaKampusKey : '';

      const merged: SystemSettingsRecord = { ...defaultSettings(), ...kvData };
      delete merged.petaKampusKey;
      delete merged.petaKampusNama;
      delete merged.petaKampusLebar;
      delete merged.petaKampusTinggi;
      await c.env.KV.put(KV_SETTINGS_KEY, JSON.stringify(merged));

      if (oldKey) await c.env.R2_BUCKET.delete(oldKey).catch(() => undefined);

      return c.json({ success: true, message: 'Imej peta kampus dibuang.', data: merged });
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal membuang imej peta: ' + e.message }, 500);
    }
  });

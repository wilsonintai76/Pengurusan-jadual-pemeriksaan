import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { Bindings } from '../types';
import { getAuthUser, requireAuth, type AppEnv } from '../middleware/auth';
import { listAssignmentsForOfficer, primaryRoleSql, resolveDisplayRole } from '../lib/roles';
import { summarizeInspectorAppointment } from '../lib/policies';
import { mustChangePassword, readCredential, setMustChangePassword, writeCredential } from '../lib/credentials';
import {
  MIN_PASSWORD_LENGTH,
  getSecret,
  signToken,
  verifyPassword,
} from '../lib/auth';
import { ciptaPenghantar, emelDikonfigurasi, emelSetSemula, pautanPortal } from '../lib/email';
import {
  ciptaTokenSetSemula,
  gunakanToken,
  sahkanTokenSetSemula,
  TOKEN_SAH_MINIT,
} from '../lib/resetToken';

const PROFILE_SELECT = `
  SELECT
    o.id,
    o.nama,
    o.emel,
    o.gred,
    o.telefon,
    o.sambungan,
    o.department_id AS dept,
    COALESCE(${primaryRoleSql('o.id')}, '') AS role,
    o.status
  FROM officers o
  WHERE o.id = ?
  LIMIT 1
`;

interface OfficerRow {
  id: string;
  nama: string;
  emel: string;
  role: string;
  dept: string;
}

const notConfigured = () => ({
  success: false as const,
  code: 'AUTH_NOT_CONFIGURED',
  message:
    'Pengesahan belum dikonfigurasi pada Worker. Tetapkan JWT_SECRET melalui `wrangler secret put JWT_SECRET`.',
});

/** Cari pegawai melalui emel penuh atau bahagian sebelum `@`. */
async function findOfficerByUsername(db: D1Database, username: string): Promise<OfficerRow | null> {
  return db
    .prepare(
      `SELECT o.id, o.nama, o.emel, COALESCE(${primaryRoleSql('o.id')}, '') AS role, o.department_id AS dept
       FROM officers o
       WHERE o.emel = ? COLLATE NOCASE
          OR lower(substr(o.emel, 1, instr(o.emel, '@') - 1)) = lower(?)
       LIMIT 1`
    )
    .bind(username, username)
    .first<OfficerRow>();
}

async function loadProfile(db: D1Database, officerId: string) {
  const profile = await db.prepare(PROFILE_SELECT).bind(officerId).first<{ role?: string }>();
  if (!profile) return profile;

  // Label jawatan diterbitkan daripada lantikan aktif supaya tidak boleh menyimpang.
  const assignments = await listAssignmentsForOfficer(db as never, officerId);
  const today = new Date().toISOString().slice(0, 10);
  const active = assignments
    .filter((assignment) => assignment.status === 'AKTIF')
    .filter(
      (assignment) =>
        assignment.validFrom <= today && (!assignment.validTo || assignment.validTo >= today)
    )
    .map((assignment) => ({ roleId: assignment.roleId, roleName: assignment.roleName }));

  return { ...profile, role: resolveDisplayRole(active, profile.role) };
}

async function issueSession(env: Bindings, officer: OfficerRow) {
  const secret = getSecret(env);
  if (!secret) return null;

  // Sesi tunggal: id sesi baharu menggantikan sesi lama pada peranti lain serta-merta.
  const sid = crypto.randomUUID();
  await env.DB.prepare(
    `UPDATE officers
        SET current_session_id = ?, last_active_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?`
  )
    .bind(sid, officer.id)
    .run();

  const { token, expiresAt } = await signToken(
    { id: officer.id, emel: officer.emel, sid },
    secret
  );
  const user = await loadProfile(env.DB, officer.id);
  return { token, expiresAt, user };
}

export const authRoute = new Hono<AppEnv>()

  // 1. LOG MASUK (nama pengguna + kata laluan)
  .post('/login', async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const username = String(body?.username ?? '').trim();
      const password = String(body?.password ?? '');

      if (!username || !password) {
        return c.json(
          { success: false, code: 'INVALID_INPUT', message: 'Nama pengguna dan kata laluan wajib diisi.' },
          400
        );
      }

      const officer = await findOfficerByUsername(c.env.DB, username);
      if (!officer) {
        return c.json(
          {
            success: false,
            code: 'UNKNOWN_USER',
            message: 'Nama pengguna tidak ditemui dalam direktori pegawai.',
          },
          404
        );
      }

      const credential = await readCredential(c.env.DB, officer.id);
      if (!credential) {
        return c.json(
          {
            success: false,
            code: 'ACTIVATION_REQUIRED',
            message:
              'Akaun ini belum mempunyai kata laluan. Hubungi Pentadbir Sistem untuk menjana kata laluan sementara.',
            data: { email: officer.emel, name: officer.nama },
          },
          409
        );
      }

      const valid = await verifyPassword(
        password,
        credential.salt,
        credential.iterations,
        credential.password_hash
      );
      if (!valid) {
        return c.json(
          { success: false, code: 'INVALID_PASSWORD', message: 'Kata laluan tidak sah.' },
          401
        );
      }

      const session = await issueSession(c.env, officer);
      if (!session) return c.json(notConfigured(), 503);

      const mustChange = await mustChangePassword(c.env.DB, officer.id);
      return c.json({
        success: true,
        message: mustChange
          ? 'Log masuk berjaya. Sila tukar kata laluan sementara anda.'
          : 'Log masuk berjaya.',
        data: { ...session, mustChangePassword: mustChange },
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Ralat log masuk: ' + e.message }, 500);
    }
  })

  // 2. PENDAFTARAN DIRI DIMATIKAN (akaun hanya dicipta oleh Pentadbir Sistem)
  .post('/register', (c) =>
    c.json(
      {
        success: false,
        code: 'SELF_REGISTRATION_DISABLED',
        message:
          'Pendaftaran sendiri dimatikan. Akaun pegawai hanya didaftarkan oleh Pentadbir Sistem melalui Direktori Pegawai.',
      },
      403
    )
  )

  .post('/activate', (c) =>
    c.json(
      {
        success: false,
        code: 'SELF_REGISTRATION_DISABLED',
        message:
          'Pengaktifan sendiri dimatikan. Nama pengguna dan kata laluan dijana oleh Pentadbir Sistem semasa pendaftaran.',
      },
      403
    )
  )
  
  // 3. PROFIL SESI SEMASA
  .get('/me', requireAuth, async (c) => {
    const auth = getAuthUser(c);
    if (!auth) {
      return c.json({ success: false, code: 'UNAUTHENTICATED', message: 'Sesi tidak sah.' }, 401);
    }

    const user = await loadProfile(c.env.DB, auth.id);
    const assignments = await listAssignmentsForOfficer(c.env.DB, auth.id);

    return c.json({
      success: true,
      data: {
        user,
        assignments,
        appointment: summarizeInspectorAppointment(assignments),
        mustChangePassword: await mustChangePassword(c.env.DB, auth.id),
      },
    });
  })

  // 3b. LOG KELUAR — batalkan sesi aktif supaya token tidak boleh digunakan semula.
  .post('/logout', requireAuth, async (c) => {
    const auth = getAuthUser(c);
    if (auth?.sessionId) {
      await c.env.DB.prepare(
        'UPDATE officers SET current_session_id = NULL WHERE id = ? AND current_session_id = ?'
      )
        .bind(auth.id, auth.sessionId)
        .run();
    }
    return c.json({ success: true, message: 'Log keluar berjaya.' });
  })

  // 3c. DENYUT SESI — aktiviti UI merefresh `last_active_at` supaya had melahu adil.
  .post('/heartbeat', requireAuth, (c) => c.json({ success: true }))

  // 4. TUKAR KATA LALUAN (sesi sendiri)
  .post('/password', requireAuth, async (c) => {
    try {
      const auth = getAuthUser(c);
      if (!auth) {
        return c.json({ success: false, code: 'UNAUTHENTICATED', message: 'Sesi tidak sah.' }, 401);
      }

      const body = await c.req.json().catch(() => ({}));
      const currentPassword = String(body?.currentPassword ?? '');
      const newPassword = String(body?.newPassword ?? '');

      if (!currentPassword) {
        return c.json(
          { success: false, code: 'INVALID_INPUT', message: 'Sila masukkan kata laluan semasa.' },
          400
        );
      }
      if (newPassword.length < MIN_PASSWORD_LENGTH) {
        return c.json(
          {
            success: false,
            code: 'WEAK_PASSWORD',
            message: `Kata laluan baharu mestilah sekurang-kurangnya ${MIN_PASSWORD_LENGTH} aksara.`,
          },
          400
        );
      }

      const credential = await readCredential(c.env.DB, auth.id);
      if (!credential) {
        return c.json(
          { success: false, code: 'ACTIVATION_REQUIRED', message: 'Akaun belum diaktifkan.' },
          409
        );
      }

      const valid = await verifyPassword(
        currentPassword,
        credential.salt,
        credential.iterations,
        credential.password_hash
      );
      if (!valid) {
        return c.json(
          { success: false, code: 'INVALID_PASSWORD', message: 'Kata laluan semasa tidak sah.' },
          401
        );
      }

      await writeCredential(c.env, auth.id, auth.emel, newPassword);
      await setMustChangePassword(c.env.DB, auth.id, false, null);
      return c.json({ success: true, message: 'Kata laluan berjaya dikemaskini.' });
    } catch (e: any) {
      return c.json({ success: false, message: 'Ralat menukar kata laluan: ' + e.message }, 500);
    }
  })

  // 5. LUPA KATA LALUAN — hantar pautan set semula ke e-mel rasmi pegawai.
  //    Respons SENTIASA sama (200) supaya akaun yang wujud tidak boleh diteka.
  .post('/forgot-password', async (c) => {
    const responsGenerik = {
      success: true,
      message:
        'Jika e-mel itu berdaftar dalam direktori pegawai, pautan set semula telah dihantar. Sila semak peti masuk anda.',
    };

    try {
      const body = await c.req.json().catch(() => ({}));
      const emel = String(body?.emel ?? '').trim();

      if (!emel || !emel.includes('@')) {
        return c.json(
          { success: false, code: 'INVALID_INPUT', message: 'Sila masukkan e-mel rasmi anda.' },
          400
        );
      }

      if (!emelDikonfigurasi(c.env)) {
        return c.json(
          {
            success: false,
            code: 'EMAIL_NOT_CONFIGURED',
            message:
              'E-mel automatik belum dikonfigurasi. Hubungi Pentadbir Sistem untuk set semula kata laluan.',
          },
          503
        );
      }

      const officer = await findOfficerByUsername(c.env.DB, emel);
      // Tiada akaun / tiada kredensial → respons sama (elak pendedahan akaun).
      if (officer) {
        const { token } = await ciptaTokenSetSemula(c.env.DB, officer.id, TOKEN_SAH_MINIT);
        const pautan = pautanPortal(c.env, `/tetap-semula?token=${encodeURIComponent(token)}`);
        const mesej = emelSetSemula({ nama: officer.nama, pautan, minitSah: TOKEN_SAH_MINIT });
        const hasil = await ciptaPenghantar(c.env)({ kepada: officer.emel, ...mesej });
        if (!hasil.dihantar) {
          console.warn('E-mel set semula tidak dihantar:', hasil.sebab);
        }
      }

      return c.json(responsGenerik);
    } catch (e: any) {
      return c.json({ success: false, message: 'Ralat permintaan set semula: ' + e.message }, 500);
    }
  })

  // 6. TETAP SEMULA KATA LALUAN — token sekali guna daripada e-mel.
  .post('/reset-password', async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const token = String(body?.token ?? '').trim();
      const newPassword = String(body?.newPassword ?? '');

      if (!token) {
        return c.json(
          { success: false, code: 'INVALID_TOKEN', message: 'Pautan set semula tidak sah.' },
          400
        );
      }
      if (newPassword.length < MIN_PASSWORD_LENGTH) {
        return c.json(
          {
            success: false,
            code: 'WEAK_PASSWORD',
            message: `Kata laluan baharu mestilah sekurang-kurangnya ${MIN_PASSWORD_LENGTH} aksara.`,
          },
          400
        );
      }

      const sah = await sahkanTokenSetSemula(c.env.DB, token);
      if (!sah) {
        return c.json(
          {
            success: false,
            code: 'INVALID_TOKEN',
            message: 'Pautan set semula tidak sah atau telah luput. Sila minta pautan baharu.',
          },
          400
        );
      }

      const officer = await c.env.DB.prepare('SELECT id, emel FROM officers WHERE id = ? LIMIT 1')
        .bind(sah.officerId)
        .first<{ id: string; emel: string }>();
      if (!officer) {
        return c.json(
          { success: false, code: 'INVALID_TOKEN', message: 'Pautan set semula tidak sah.' },
          400
        );
      }

      await writeCredential(c.env, officer.id, officer.emel, newPassword);
      await setMustChangePassword(c.env.DB, officer.id, false, null);
      // Kata laluan baharu membatalkan semua sesi sedia ada.
      await c.env.DB.prepare('UPDATE officers SET current_session_id = NULL WHERE id = ?')
        .bind(officer.id)
        .run();
      await gunakanToken(c.env.DB, token);

      return c.json({ success: true, message: 'Kata laluan baharu telah disimpan. Sila log masuk.' });
    } catch (e: any) {
      return c.json({ success: false, message: 'Ralat set semula kata laluan: ' + e.message }, 500);
    }
  });

/**
 * Penghantaran e-mel transaksional melalui Resend (HTTP API).
 *
 * Workers tidak menyokong SMTP (tiada soket mentah), jadi API HTTP ialah satu-satunya
 * pilihan. Tiada SDK: satu `fetch` mudah, jadi tiada pakej baharu yang perlu dibundel.
 *
 * Reka bentuk penting:
 * - **Tidak pernah menggagalkan aliran utama.** Jika `RESEND_API_KEY` tiada atau Resend
 *   menolak permintaan, fungsi pulangkan `{ dihantar: false }` — penciptaan akaun /
 *   set semula kata laluan tetap berjaya (kredensial masih dipaparkan kepada pentadbir).
 * - **Tiada rahsia dalam log.** Kunci API dan kata laluan tidak ditulis ke console.
 */

export interface EmailEnv {
  RESEND_API_KEY?: string;
  /** Cth. `Portal POLIKU <noreply@mail.poliku.edu.my>` — domain MESTI disahkan di Resend. */
  RESEND_FROM?: string;
  /** Asas pautan dalam e-mel (cth. `https://portal-aset-poliku.wilson-b6f.workers.dev`). */
  PORTAL_URL?: string;
}

export interface MesejEmel {
  kepada: string;
  subjek: string;
  html: string;
  teks?: string;
}

export interface HasilEmel {
  dihantar: boolean;
  /** `true` apabila tiada kunci API dikonfigurasi (bukan ralat). */
  dilangkau?: boolean;
  id?: string;
  sebab?: string;
}

/** Penghantar HTTP boleh diganti — ujian menyuntik stub tanpa rangkaian. */
export type Penghantar = (mesej: MesejEmel) => Promise<HasilEmel>;

const URL_RESEND = 'https://api.resend.com/emails';

/** Alamat pengirim lalai apabila `RESEND_FROM` tidak ditetapkan. */
export const PENGIRIM_LALAI = 'Portal POLIKU <noreply@mail.poliku.edu.my>';

export function emelDikonfigurasi(env: EmailEnv): boolean {
  return Boolean(env.RESEND_API_KEY?.trim());
}

export function pengirimEmel(env: EmailEnv): string {
  return env.RESEND_FROM?.trim() || PENGIRIM_LALAI;
}

export function pautanPortal(env: EmailEnv, laluan = '/'): string {
  const asas = (env.PORTAL_URL || 'https://portal-aset-poliku.wilson-b6f.workers.dev').replace(/\/+$/, '');
  return `${asas}${laluan.startsWith('/') ? laluan : `/${laluan}`}`;
}

/**
 * Hantar satu e-mel. Semua kegagalan ditukar kepada `{ dihantar: false }` dengan `sebab`
 * ringkas (tanpa kunci API).
 */
export function ciptaPenghantar(
  env: EmailEnv,
  fetchImpl: typeof fetch = fetch
): Penghantar {
  return async (mesej) => {
    const kunci = env.RESEND_API_KEY?.trim();
    if (!kunci) return { dihantar: false, dilangkau: true, sebab: 'RESEND_API_KEY tidak ditetapkan' };

    try {
      const respons = await fetchImpl(URL_RESEND, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kunci}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: pengirimEmel(env),
          to: [mesej.kepada],
          subject: mesej.subjek,
          html: mesej.html,
          ...(mesej.teks ? { text: mesej.teks } : {}),
        }),
      });

      const data = (await respons.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!respons.ok) {
        return { dihantar: false, sebab: data?.message || `HTTP ${respons.status}` };
      }
      return { dihantar: true, id: data?.id };
    } catch (ralat) {
      return { dihantar: false, sebab: (ralat as Error)?.message ?? 'ralat rangkaian' };
    }
  };
}

/** Rangka HTML seragam untuk semua e-mel portal. */
export function templatEmel({ tajuk, isi }: { tajuk: string; isi: string }): string {
  return `<!doctype html>
<html lang="ms"><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Segoe UI,Arial,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden">
    <div style="background:#0f172a;color:#fbbf24;padding:16px 20px;font-weight:700;font-size:14px">
      Portal Pengurusan Pemeriksaan Aset Alih &middot; POLIKU
    </div>
    <div style="padding:20px">
      <h2 style="margin:0 0 12px;font-size:17px;color:#0f172a">${tajuk}</h2>
      ${isi}
      <p style="margin:20px 0 0;font-size:11px;color:#64748b">
        E-mel automatik daripada Portal Pengurusan Aset Alih POLIKU. Jangan balas e-mel ini.
      </p>
    </div>
  </div>
</body></html>`;
}

const barisMaklumat = (label: string, nilai: string) =>
  `<tr><td style="padding:4px 0;font-size:13px;color:#475569">${label}</td>
       <td style="padding:4px 0;font-size:13px;font-weight:700;color:#0f172a;font-family:ui-monospace,Consolas,monospace">${nilai}</td></tr>`;

/** E-mel akaun baharu: nama pengguna + kata laluan sementara (mesti ditukar selepas log masuk). */
export function emelAkaunBaru(input: {
  nama: string;
  namaPengguna: string;
  kataLaluanSementara: string;
  pautan: string;
}): { subjek: string; html: string; teks: string } {
  const isi = `
    <p style="font-size:13px;line-height:1.6;margin:0 0 12px">Salam ${input.nama},</p>
    <p style="font-size:13px;line-height:1.6;margin:0 0 12px">
      Akaun portal anda telah didaftarkan oleh Pentadbir Sistem. Berikut ialah butiran log masuk pertama:
    </p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 12px">
      ${barisMaklumat('Nama pengguna', input.namaPengguna)}
      ${barisMaklumat('Kata laluan sementara', input.kataLaluanSementara)}
    </table>
    <p style="font-size:13px;line-height:1.6;margin:0 0 16px">
      <strong>Anda WAJIB menukar kata laluan ini</strong> sejurus selepas log masuk pertama.
    </p>
    <p style="margin:0 0 8px">
      <a href="${input.pautan}" style="display:inline-block;background:#fbbf24;color:#0f172a;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:10px">
        Log Masuk Portal
      </a>
    </p>`;

  return {
    subjek: 'Akaun Portal POLIKU — Butiran Log Masuk',
    html: templatEmel({ tajuk: 'Akaun Portal Anda Telah Didaftarkan', isi }),
    teks: `Salam ${input.nama},\n\nNama pengguna: ${input.namaPengguna}\nKata laluan sementara: ${input.kataLaluanSementara}\n\nAnda WAJIB menukar kata laluan selepas log masuk pertama.\n${input.pautan}\n`,
  };
}

/** E-mel set semula kata laluan (pautan sekali guna). */
export function emelSetSemula(input: {
  nama: string;
  pautan: string;
  minitSah: number;
}): { subjek: string; html: string; teks: string } {
  const isi = `
    <p style="font-size:13px;line-height:1.6;margin:0 0 12px">Salam ${input.nama},</p>
    <p style="font-size:13px;line-height:1.6;margin:0 0 16px">
      Kami menerima permintaan untuk menetapkan semula kata laluan akaun portal anda.
      Pautan di bawah hanya sah selama <strong>${input.minitSah} minit</strong> dan boleh digunakan sekali sahaja.
    </p>
    <p style="margin:0 0 16px">
      <a href="${input.pautan}" style="display:inline-block;background:#fbbf24;color:#0f172a;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:10px">
        Tetapkan Semula Kata Laluan
      </a>
    </p>
    <p style="font-size:12px;line-height:1.6;color:#64748b;margin:0">
      Jika anda tidak membuat permintaan ini, abaikan e-mel ini — kata laluan anda tidak berubah.
    </p>`;

  return {
    subjek: 'Set Semula Kata Laluan — Portal POLIKU',
    html: templatEmel({ tajuk: 'Set Semula Kata Laluan', isi }),
    teks: `Salam ${input.nama},\n\nPautan set semula (sah ${input.minitSah} minit, sekali guna):\n${input.pautan}\n\nJika anda tidak membuat permintaan ini, abaikan e-mel ini.\n`,
  };
}

/** E-mel notifikasi jadual pemeriksaan kepada pegawai pemeriksa. */
export function emelNotifikasiJadual(input: {
  nama: string;
  kodJadual: string;
  lokasi: string;
  aras?: string;
  tarikhMula?: string;
  tarikhTamat?: string;
  pautan: string;
}): { subjek: string; html: string; teks: string } {
  const tempoh =
    input.tarikhMula && input.tarikhTamat
      ? `${input.tarikhMula} hingga ${input.tarikhTamat}`
      : input.tarikhMula
        ? `bermula ${input.tarikhMula}`
        : 'Belum ditetapkan';

  const isi = `
    <p style="font-size:13px;line-height:1.6;margin:0 0 12px">Salam ${input.nama},</p>
    <p style="font-size:13px;line-height:1.6;margin:0 0 12px">
      Anda telah dilantik sebagai <strong>Pemeriksa</strong> bagi jadual pemeriksaan aset alih berikut:
    </p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 16px">
      ${barisMaklumat('Kod jadual', input.kodJadual)}
      ${barisMaklumat('Lokasi', input.aras ? `${input.lokasi} (${input.aras})` : input.lokasi)}
      ${barisMaklumat('Tempoh', tempoh)}
    </table>
    <p style="margin:0 0 8px">
      <a href="${input.pautan}" style="display:inline-block;background:#fbbf24;color:#0f172a;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:10px">
        Buka Portal
      </a>
    </p>`;

  return {
    subjek: `Jadual Pemeriksaan ${input.kodJadual} — ${input.lokasi}`,
    html: templatEmel({ tajuk: 'Pelantikan Pemeriksa Jadual', isi }),
    teks: `Salam ${input.nama},\n\nAnda dilantik sebagai Pemeriksa bagi ${input.kodJadual} (${input.lokasi}).\nTempoh: ${tempoh}\n${input.pautan}\n`,
  };
}

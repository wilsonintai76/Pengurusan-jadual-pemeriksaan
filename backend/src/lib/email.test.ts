import { describe, expect, it, vi } from 'vitest';
import {
  ciptaPenghantar,
  emelAkaunBaru,
  emelNotifikasiJadual,
  emelSetSemula,
  emelDikonfigurasi,
  pautanPortal,
  PENGIRIM_LALAI,
  pengirimEmel,
} from './email';

const ENV = {
  RESEND_API_KEY: 're_ujian_123',
  RESEND_FROM: 'Portal POLIKU <noreply@mail.poliku.edu.my>',
  PORTAL_URL: 'https://portal.contoh.my/',
};

describe('ciptaPenghantar', () => {
  it('melangkau penghantaran apabila kunci API tiada (bukan ralat)', async () => {
    const fetchStub = vi.fn();
    const hantar = ciptaPenghantar({}, fetchStub as never);

    const hasil = await hantar({ kepada: 'a@b.my', subjek: 'Ujian', html: '<p>x</p>' });

    expect(hasil).toMatchObject({ dihantar: false, dilangkau: true });
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('menghantar melalui Resend dengan pengirim dan penerima yang betul', async () => {
    const fetchStub = vi.fn(async () => new Response(JSON.stringify({ id: 'em_1' }), { status: 200 }));
    const hantar = ciptaPenghantar(ENV, fetchStub as never);

    const hasil = await hantar({ kepada: 'pegawai@poliku.edu.my', subjek: 'Ujian', html: '<p>x</p>' });

    expect(hasil).toEqual({ dihantar: true, id: 'em_1' });
    const [url, init] = fetchStub.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_ujian_123');
    expect(JSON.parse(String(init.body))).toMatchObject({
      from: ENV.RESEND_FROM,
      to: ['pegawai@poliku.edu.my'],
      subject: 'Ujian',
    });
  });

  it('memulangkan sebab apabila Resend menolak (cth. domain belum disahkan)', async () => {
    const fetchStub = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: 'Domain is not verified' }), { status: 403 })
    );
    const hantar = ciptaPenghantar(ENV, fetchStub as never);

    const hasil = await hantar({ kepada: 'a@b.my', subjek: 'Ujian', html: '<p>x</p>' });

    expect(hasil).toMatchObject({ dihantar: false, sebab: 'Domain is not verified' });
  });

  it('menelan ralat rangkaian tanpa membaling', async () => {
    const fetchStub = vi.fn(async () => {
      throw new Error('network down');
    });
    const hantar = ciptaPenghantar(ENV, fetchStub as never);

    await expect(hantar({ kepada: 'a@b.my', subjek: 'Ujian', html: '<p>x</p>' })).resolves.toMatchObject({
      dihantar: false,
      sebab: 'network down',
    });
  });
});

describe('tetapan e-mel', () => {
  it('mengesan konfigurasi dan pengirim lalai', () => {
    expect(emelDikonfigurasi({})).toBe(false);
    expect(emelDikonfigurasi({ RESEND_API_KEY: '  ' })).toBe(false);
    expect(emelDikonfigurasi(ENV)).toBe(true);
    expect(pengirimEmel({})).toBe(PENGIRIM_LALAI);
    expect(pengirimEmel(ENV)).toBe(ENV.RESEND_FROM);
  });

  it('membentuk pautan portal tanpa garis condong berganda', () => {
    expect(pautanPortal(ENV)).toBe('https://portal.contoh.my/');
    expect(pautanPortal(ENV, 'lupa-kata-laluan')).toBe('https://portal.contoh.my/lupa-kata-laluan');
  });
});

describe('templat e-mel', () => {
  it('e-mel akaun baharu membawa butiran log masuk dan amaran tukar kata laluan', () => {
    const { subjek, html, teks } = emelAkaunBaru({
      nama: 'Ahmad bin Ali',
      namaPengguna: 'ahmad.ali',
      kataLaluanSementara: 'Ab3!xyzQ9',
      pautan: 'https://portal.contoh.my/',
    });

    expect(subjek).toContain('Akaun Portal');
    expect(html).toContain('ahmad.ali');
    expect(html).toContain('Ab3!xyzQ9');
    expect(html).toContain('WAJIB menukar kata laluan');
    expect(teks).toContain('Nama pengguna: ahmad.ali');
  });

  it('e-mel set semula menyatakan tempoh sah dan sifat sekali guna', () => {
    const { html, teks } = emelSetSemula({
      nama: 'Siti',
      pautan: 'https://portal.contoh.my/tetap-semula?token=abc',
      minitSah: 60,
    });

    expect(html).toContain('60 minit');
    expect(html).toContain('sekali sahaja');
    expect(teks).toContain('token=abc');
  });

  it('notifikasi jadual menyenaraikan kod, lokasi dan tempoh', () => {
    const { subjek, html } = emelNotifikasiJadual({
      nama: 'Ali',
      kodJadual: 'JAD/JTMK/2026/01',
      lokasi: 'Makmal Komputer 1',
      aras: 'Aras 2',
      tarikhMula: '2026-03-01',
      tarikhTamat: '2026-03-31',
      pautan: 'https://portal.contoh.my/',
    });

    expect(subjek).toContain('JAD/JTMK/2026/01');
    expect(html).toContain('Makmal Komputer 1 (Aras 2)');
    expect(html).toContain('2026-03-01 hingga 2026-03-31');
  });
});

import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { isKuotaD1, kuotaD1Middleware, MESEJ_KUOTA_D1, responsRalatD1 } from './ralatD1';

const RALAT_D1_SEBENAR =
  "D1_ERROR: Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";

describe('isKuotaD1', () => {
  it('mengesan had bacaan/tulisan D1 sebenar', () => {
    expect(isKuotaD1(RALAT_D1_SEBENAR)).toBe(true);
    expect(
      isKuotaD1("D1_ERROR: Your account has exceeded D1's free tier daily row write limit.")
    ).toBe(true);
    expect(isKuotaD1(new Error(RALAT_D1_SEBENAR))).toBe(true);
  });

  it('tidak menyalah anggap ralat SQL lain sebagai kuota', () => {
    expect(isKuotaD1('D1_ERROR: no such column: aras')).toBe(false);
    expect(isKuotaD1('UNIQUE constraint failed: locations.kod_ruang')).toBe(false);
    expect(isKuotaD1(undefined)).toBe(false);
  });
});

describe('responsRalatD1', () => {
  it('memulangkan 503 + kod D1_QUOTA dengan mesej yang boleh difahami', () => {
    const { status, body } = responsRalatD1('gagal', RALAT_D1_SEBENAR);

    expect(status).toBe(503);
    expect(body).toMatchObject({ success: false, code: 'D1_QUOTA', message: MESEJ_KUOTA_D1 });
  });

  it('mengekalkan 500 untuk ralat lain', () => {
    const { status, body } = responsRalatD1('Ralat mendapatkan direktori pegawai', 'boom');

    expect(status).toBe(500);
    expect(body).toMatchObject({ success: false, message: 'Ralat mendapatkan direktori pegawai' });
    expect(body.code).toBeUndefined();
  });
});

describe('kuotaD1Middleware', () => {
  const aplikasi = () => {
    const app = new Hono();
    app.use('/api/*', kuotaD1Middleware as never);
    app.get('/api/kuota', (c) =>
      c.json({ success: false, message: 'Ralat: ' + RALAT_D1_SEBENAR }, 500)
    );
    app.get('/api/lain', (c) => c.json({ success: false, message: 'no such column: aras' }, 500));
    app.get('/api/ok', (c) => c.json({ success: true }, 200));
    return app;
  };

  it('menukar 500 kuota D1 kepada 503 dengan kod D1_QUOTA', async () => {
    const respons = await aplikasi().request('/api/kuota');
    const body = (await respons.json()) as Record<string, unknown>;

    expect(respons.status).toBe(503);
    expect(body).toEqual({ success: false, code: 'D1_QUOTA', message: MESEJ_KUOTA_D1 });
  });

  it('tidak mengubah ralat lain atau respons berjaya', async () => {
    const ralat = await aplikasi().request('/api/lain');
    expect(ralat.status).toBe(500);
    expect((await ralat.json()) as Record<string, unknown>).toMatchObject({
      message: 'no such column: aras',
    });

    const ok = await aplikasi().request('/api/ok');
    expect(ok.status).toBe(200);
  });
});

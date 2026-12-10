import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { handleKewpa7Extract } from './kewpa7';

/**
 * Middleware `vite dev`/`preview` mesti memberi keputusan yang SAMA dengan Worker —
 * perbezaan antara dua laluan inilah yang pernah menyebabkan pegawai direka.
 */
async function hantar(laluan: string, env: Record<string, string | undefined> = {}) {
  const data = new FormData();
  data.append('file', new File([readFileSync(laluan)], 'borang.pdf', { type: 'application/pdf' }));
  const request = new Request('http://localhost/api/kewpa7/extract', {
    method: 'POST',
    body: data,
  });
  const respons = await handleKewpa7Extract(request, env as never);
  return { status: respons.status, body: (await respons.json()) as any };
}

describe('handleKewpa7Extract — pariti dengan Worker', () => {
  it('memulangkan status semakan tempatan untuk borang KAW', async () => {
    const { status, body } = await hantar('sample/pop_act_search_HI_Location_pa.pdf');

    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, status: 'yakin', issues: [] });
    expect(body.data.kodLokasi).toBe('130101 / KAW / 01');
    expect(body.data.senaraiAset).toHaveLength(8);
  }, 60000);

  it('memulangkan 400 apabila tiada fail', async () => {
    const request = new Request('http://localhost/api/kewpa7/extract', {
      method: 'POST',
      body: new FormData(),
    });
    const respons = await handleKewpa7Extract(request, {} as never);

    expect(respons.status).toBe(400);
  });
});

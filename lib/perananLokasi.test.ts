import { describe, expect, it } from 'vitest';
import { rancangPerubahanLokasi } from './perananLokasi';

describe('rancangPerubahanLokasi', () => {
  const sedia = [
    { id: 'L1', roleId: 'PENYELIA_LOKASI', scopeId: 'LOK-1' },
    { id: 'L2', roleId: 'PENYELIA_LOKASI', scopeId: 'LOK-2' },
    { id: 'L3', roleId: 'PEMANTAU', scopeId: 'LOK-9' },
  ];

  it('mengekalkan lantikan ruang yang tidak disentuh', () => {
    const hasil = rancangPerubahanLokasi(sedia, {
      PENYELIA_LOKASI: ['LOK-1', 'LOK-2'],
      PEMANTAU: ['LOK-9'],
    });
    expect(hasil.tamat).toEqual([]);
    expect(hasil.tambah).toEqual([]);
  });

  it('hanya menamatkan ruang yang dinyah-tanda', () => {
    const hasil = rancangPerubahanLokasi(sedia, {
      PENYELIA_LOKASI: ['LOK-2'],
      PEMANTAU: ['LOK-9'],
    });
    expect(hasil.tamat).toEqual(['L1']);
    expect(hasil.tambah).toEqual([]);
  });

  it('menambah ruang baharu tanpa menduplikasi yang sedia ada', () => {
    const hasil = rancangPerubahanLokasi(sedia, {
      PENYELIA_LOKASI: ['LOK-1', 'LOK-2', 'LOK-3'],
      PEMANTAU: ['LOK-9', 'LOK-10'],
    });
    expect(hasil.tamat).toEqual([]);
    expect(hasil.tambah).toEqual([
      { roleId: 'PENYELIA_LOKASI', scopeId: 'LOK-3' },
      { roleId: 'PEMANTAU', scopeId: 'LOK-10' },
    ]);
  });

  it('menamatkan semua ruang apabila peranan dinyah-tanda sepenuhnya', () => {
    const hasil = rancangPerubahanLokasi(sedia, { PEMANTAU: ['LOK-9'] });
    expect(hasil.tamat).toEqual(['L1', 'L2']);
    expect(hasil.tambah).toEqual([]);
  });

  it('mengabaikan lantikan tanpa ruang', () => {
    const hasil = rancangPerubahanLokasi(
      [{ id: 'X', roleId: 'PENYELIA_LOKASI', scopeId: null }],
      { PENYELIA_LOKASI: ['LOK-1'] }
    );
    expect(hasil.tamat).toEqual(['X']);
    expect(hasil.tambah).toEqual([{ roleId: 'PENYELIA_LOKASI', scopeId: 'LOK-1' }]);
  });
});

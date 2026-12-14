import { describe, expect, it } from 'vitest';
import { semakKewpa7 } from './kewpa7Semakan';
import type { Kewpa7Asset, Kewpa7Extracted } from './kewpa7Text';

const aset = (ubah: Partial<Kewpa7Asset> = {}): Kewpa7Asset => ({
  bil: 1,
  noSiriPendaftaran: 'KPT/PKS/H/14/17',
  keteranganAset: 'KERETA / MPV',
  tarikhPenempatan: '27/06/2024',
  statusFizikal: 'Baik',
  ...ubah,
});

const borang = (ubah: Partial<Kewpa7Extracted> = {}): Kewpa7Extracted => ({
  bahagian: 'UNIT PENTADBIRAN',
  lokasi: 'Tempat Parking Kenderaan Rasmi',
  kodLokasi: '130101 / KAW / 01',
  pegawaiBertanggungjawabList: [
    { id: 'OFF-1', nama: 'YAYAH BIN MOHAMAD OSMAN', jawatan: 'PEMANDU KENDERAAN' },
  ],
  senaraiAset: [aset()],
  ...ubah,
});

const kodIsu = (hasil: ReturnType<typeof semakKewpa7>) => hasil.isu.map((satu) => satu.kod);

describe('semakKewpa7 — borang bersih', () => {
  it('menandakan yakin apabila tiada isu', () => {
    const hasil = semakKewpa7(borang(), { hariIni: new Date('2026-12-10T00:00:00Z') });

    expect(hasil).toMatchObject({ status: 'yakin', jenisLokasi: 'KAW', jumlahAset: 1 });
    expect(hasil.isu).toEqual([]);
  });

  it('mengecam kod bangunan (BGN) dan luar bangunan (KAW)', () => {
    expect(semakKewpa7(borang({ kodLokasi: '130101 / BGN / ALA / 01 / B01' })).jenisLokasi).toBe(
      'BGN'
    );
    expect(semakKewpa7(borang()).jenisLokasi).toBe('KAW');
  });
});

describe('semakKewpa7 — no. siri pendaftaran', () => {
  it('menandakan label model sebagai No. Siri tidak sah', () => {
    const hasil = semakKewpa7(
      borang({ senaraiAset: [aset({ noSiriPendaftaran: 'TV/SONY/BRAVIA' })] })
    );
    expect(kodIsu(hasil)).toContain('NO_SIRI_TIDAK_SAH');
  });

  it('menerima format KPT/PKS/H|I|R', () => {
    for (const kod of ['KPT/PKS/H/07/13', 'KPT/PKS/I/13/38', 'KPT/PKS/R/80/33']) {
      const hasil = semakKewpa7(borang({ senaraiAset: [aset({ noSiriPendaftaran: kod })] }));
      expect(kodIsu(hasil)).not.toContain('NO_SIRI_TIDAK_SAH');
    }
  });
});

describe('semakKewpa7 — kuarantin', () => {
  it('menguarantin apabila Kod Lokasi tiada', () => {
    const hasil = semakKewpa7(borang({ kodLokasi: '' }));

    expect(hasil.status).toBe('kuarantin');
    expect(kodIsu(hasil)).toContain('KOD_LOKASI_TIADA');
  });

  it('menguarantin kod lokasi yang tidak sah', () => {
    // KAW tanpa kod tempat dan bentuk bukan KEW.PA-7.
    expect(semakKewpa7(borang({ kodLokasi: '130101 / KAW' })).status).toBe('kuarantin');
    expect(semakKewpa7(borang({ kodLokasi: 'JKM/BGN' })).status).toBe('kuarantin');
    expect(kodIsu(semakKewpa7(borang({ kodLokasi: 'JKM/BGN' })))).toContain(
      'KOD_LOKASI_TIDAK_SAH'
    );
  });

  it('menguarantin borang tanpa baris aset', () => {
    const hasil = semakKewpa7(borang({ senaraiAset: [] }));

    expect(hasil.status).toBe('kuarantin');
    expect(kodIsu(hasil)).toContain('TIADA_ASET');
  });
});

describe('semakKewpa7 — semakan medan', () => {
  const hariIni = new Date('2026-12-10T00:00:00Z');

  it('menandakan medan borang yang kosong', () => {
    const hasil = semakKewpa7(borang({ bahagian: '', lokasi: '' }), { hariIni });

    expect(hasil.status).toBe('semak');
    expect(kodIsu(hasil)).toEqual(['BAHAGIAN_TIADA', 'LOKASI_TIADA']);
  });

  it('menandakan kod lokasi yang perlu ditulis semula', () => {
    const hasil = semakKewpa7(borang({ kodLokasi: '130101/KAW/01' }), { hariIni });

    expect(kodIsu(hasil)).toContain('KOD_LOKASI_DINORMALKAN');
  });

  it('menandakan tarikh hilang, tidak sah dan masa depan', () => {
    const hasil = semakKewpa7(
      borang({
        senaraiAset: [
          aset({ bil: 1, tarikhPenempatan: '' }),
          aset({ bil: 2, noSiriPendaftaran: 'KPT/PKS/H/14/18', tarikhPenempatan: '32/13/2024' }),
          aset({ bil: 3, noSiriPendaftaran: 'KPT/PKS/H/14/19', tarikhPenempatan: '15/06/2027' }),
        ],
      }),
      { hariIni }
    );

    expect(kodIsu(hasil)).toEqual([
      'TARIKH_TIADA',
      'TARIKH_TIDAK_SAH',
      'TARIKH_MASA_DEPAN',
    ]);
    expect(hasil.isu.map((satu) => satu.medan)).toEqual([
      'senaraiAset[1].tarikhPenempatan',
      'senaraiAset[2].tarikhPenempatan',
      'senaraiAset[3].tarikhPenempatan',
    ]);
  });

  it('menandakan keterangan lalai sebagai keterangan hilang', () => {
    const hasil = semakKewpa7(borang({ senaraiAset: [aset({ keteranganAset: 'Aset alih' })] }), {
      hariIni,
    });

    expect(kodIsu(hasil)).toContain('KETERANGAN_HILANG');
  });

  it('menandakan no. siri tidak sah dan berulang', () => {
    const hasil = semakKewpa7(
      borang({
        senaraiAset: [
          aset({ bil: 1, noSiriPendaftaran: 'KPT/PKS/H/14/17' }),
          aset({ bil: 2, noSiriPendaftaran: 'KPT/PKS/H/14/17' }),
          aset({ bil: 3, noSiriPendaftaran: '12345' }),
        ],
      }),
      { hariIni }
    );

    expect(kodIsu(hasil)).toContain('NO_SIRI_BERULANG');
    expect(kodIsu(hasil)).toContain('NO_SIRI_TIDAK_SAH');
  });

  it('menandakan pegawai belum dilantik atau jawatan kosong', () => {
    expect(kodIsu(semakKewpa7(borang({ pegawaiBertanggungjawabList: [] }), { hariIni }))).toContain(
      'PEGAWAI_TIADA'
    );
    expect(
      kodIsu(
        semakKewpa7(
          borang({
            pegawaiBertanggungjawabList: [{ id: 'OFF-1', nama: 'Ahmad bin Ali', jawatan: '' }],
          }),
          { hariIni }
        )
      )
    ).toContain('JAWATAN_TIADA');
  });

  it('kekal semak (bukan kuarantin) apabila isu hanya pada aset', () => {
    const hasil = semakKewpa7(borang({ senaraiAset: [aset({ tarikhPenempatan: '' })] }), {
      hariIni,
    });

    expect(hasil.status).toBe('semak');
  });

  it('tidak pernah yakin apabila teks datang daripada OCR', () => {
    const hasil = semakKewpa7(borang(), {
      hariIni,
      sumberTeks: 'OCR tempatan (tesseract.js)',
    });

    expect(hasil.status).toBe('semak');
    expect(kodIsu(hasil)).toEqual(['TEKS_OCR']);
  });
});

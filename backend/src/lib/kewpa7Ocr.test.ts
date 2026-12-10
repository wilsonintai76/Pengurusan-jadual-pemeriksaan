import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ocrPdf, OCR_LALAI, ocrTersedia, type OcrEnjin } from './kewpa7Ocr';
import { parseKewpa7Text } from './kewpa7Text';

/** Enjin palsu: tiada WASM, tiada fail imej — hanya menguji orkestrasi. */
const enjinPalsu = (teks: string[], halamanDijana?: number): OcrEnjin => {
  const dipanggil: Array<{ dpi: number; maks: number; psm: number }> = [];
  return {
    async raster(_pdf, dpi, maksHalaman) {
      dipanggil.push({ dpi, maks: maksHalaman, psm: 0 });
      const jumlah = halamanDijana ?? teks.length;
      return Array.from({ length: Math.min(jumlah, maksHalaman) }, () => new Uint8Array([1]));
    },
    async kenal(_png, _bahasa, psm) {
      dipanggil[dipanggil.length - 1].psm = psm;
      return teks[dipanggil.length - 1] ?? '';
    },
  };
};

describe('ocrPdf — orkestrasi', () => {
  it('menggunakan tetapan lalai apabila tiada opsyen', async () => {
    const hasil = await ocrPdf(new Uint8Array([0]), {}, enjinPalsu(['Halaman satu']));

    expect(hasil).toMatchObject({
      bahasa: OCR_LALAI.bahasa,
      dpi: OCR_LALAI.dpi,
      halamanDiproses: 1,
      dipotong: false,
    });
    expect(hasil.halaman).toEqual(['Halaman satu']);
  });

  it('menghormati dpi, bahasa dan psm yang diberi', async () => {
    const dipanggil: number[] = [];
    const enjin: OcrEnjin = {
      raster: async (_pdf, dpi) => {
        dipanggil.push(dpi);
        return [new Uint8Array([1])];
      },
      kenal: async (_png, bahasa, psm) => {
        expect(bahasa).toBe('eng');
        expect(psm).toBe(6);
        return 'teks';
      },
    };

    await ocrPdf(new Uint8Array([0]), { bahasa: 'eng', dpi: 300, psm: 6 }, enjin);
    expect(dipanggil).toEqual([300]);
  });

  it('memotong dokumen melebihi maksHalaman dan menandakannya', async () => {
    const hasil = await ocrPdf(
      new Uint8Array([0]),
      { maksHalaman: 2 },
      enjinPalsu(['a', 'b', 'c'], 5)
    );

    expect(hasil.halamanDiproses).toBe(2);
    expect(hasil.dipotong).toBe(true);
  });

  it('memulangkan senarai kosong apabila tiada halaman dijana', async () => {
    const hasil = await ocrPdf(new Uint8Array([0]), {}, enjinPalsu([], 0));

    expect(hasil).toMatchObject({ halaman: [], halamanDiproses: 0, dipotong: false });
  });
});

describe('ocrPdf — enjin sebenar (pdfium + tesseract.js)', () => {
  it('kebergantungan OCR tersedia', async () => {
    await expect(ocrTersedia()).resolves.toEqual({ ada: true, hilang: [] });
  });

  it(
    'menukar PDF imbasan kepada teks yang boleh dihurai KEW.PA-7',
    async () => {
      const pdf = readFileSync('sample/kewpa7 imbasan.pdf');
      const hasil = await ocrPdf(new Uint8Array(pdf), { dpi: 200, psm: 6 });

      expect(hasil.halamanDiproses).toBe(1);

      const teks = hasil.halaman.join('\n');
      // Medan teras mesti muncul walaupun selepas OCR (ruang mungkin berbeza).
      expect(teks).toMatch(/Kod\s*Lokasi/i);
      expect(teks).toMatch(/130101\s*\/\s*BGN\s*\/\s*UJI\s*\/\s*02\s*\/\s*B07/i);
      expect(teks).toMatch(/KPT\/UJI\/H\/26\/101/i);

      const borang = parseKewpa7Text(teks);
      expect(borang?.kodLokasi).toBe('130101 / BGN / UJI / 02 / B07');
      expect(borang?.senaraiAset).toHaveLength(3);
    },
    180_000
  );
});

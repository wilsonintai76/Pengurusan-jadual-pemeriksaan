/**
 * OCR tempatan untuk KEW.PA-7 yang diimbas (tiada lapisan teks).
 *
 * Semua pemprosesan berlaku pada mesin pemanggil — tiada dokumen dihantar ke pihak ketiga.
 * Enjin boleh diganti (`OcrEnjin`) supaya logik boleh diuji tanpa memuatkan WASM.
 *
 *   PDF ──pdfium (pdf-to-img)──▶ PNG setiap halaman ──tesseract.js──▶ teks ──▶ penghurai KEW.PA-7
 */

export interface OcrOpsyen {
  /** Bahasa tesseract, cth. `msa+eng` (Melayu + Inggeris). */
  bahasa?: string;
  /** Resolusi raster. 200 dpi cukup untuk teks bertaip; naikkan untuk tulisan kecil. */
  dpi?: number;
  /** Had halaman untuk mengelakkan dokumen 100+ halaman mengambil masa berjam. */
  maksHalaman?: number;
  /** Page segmentation mode tesseract; 6 = satu blok teks seragam (sesuai untuk jadual borang). */
  psm?: number;
}

export interface OcrHasil {
  /** Teks setiap halaman, mengikut urutan. */
  halaman: string[];
  bahasa: string;
  dpi: number;
  halamanDiproses: number;
  /** Benar apabila PDF lebih panjang daripada `maksHalaman`. */
  dipotong: boolean;
  tempohMs: number;
}

/** Enjin OCR boleh diganti — ujian menyuntik versi palsu tanpa WASM. */
export interface OcrEnjin {
  /**
   * Tukar PDF kepada imej PNG (satu per halaman).
   * `maksHalaman` membolehkan enjin berhenti awal.
   */
  raster: (pdf: Uint8Array, dpi: number, maksHalaman: number) => Promise<Uint8Array[]>;
  /** Kenal teks daripada satu imej PNG. */
  kenal: (png: Uint8Array, bahasa: string, psm: number) => Promise<string>;
}

export const OCR_LALAI: Required<OcrOpsyen> = {
  bahasa: 'msa+eng',
  dpi: 200,
  maksHalaman: 25,
  psm: 6,
};

/**
 * tesseract.js memerlukan SEMUA data bahasa dalam satu folder, jadi fail bagi setiap
 * `@tesseract.js-data/<kod>` disalin ke satu cache tempatan. Dengan ini OCR berjalan
 * sepenuhnya luar talian (tiada muat turun dari CDN).
 *
 * Pulangkan `null` apabila pakej data bahasa tiada — tesseract.js akan cuba lalainya.
 */
async function sediakanFolderBahasa(kod: string[]): Promise<string | null> {
  const { createRequire } = await import('node:module');
  const { basename, dirname, join } = await import('node:path');
  const { copyFileSync, existsSync, mkdirSync, statSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');

  const perlu = createRequire(import.meta.url);
  const sumber: string[] = [];

  for (const satu of kod) {
    try {
      const pakej = perlu.resolve(`@tesseract.js-data/${satu}/package.json`);
      const fail = join(dirname(pakej), '4.0.0', `${satu}.traineddata.gz`);
      if (!existsSync(fail)) return null;
      sumber.push(fail);
    } catch {
      return null;
    }
  }

  const akarRepo = fileURLToPath(new URL('../../../', import.meta.url));
  const cache = join(akarRepo, 'node_modules', '.cache', 'kewpa7-ocr');
  mkdirSync(cache, { recursive: true });

  for (const asal of sumber) {
    const tujuan = join(cache, basename(asal));
    if (!existsSync(tujuan) || statSync(tujuan).size !== statSync(asal).size) {
      copyFileSync(asal, tujuan);
    }
  }
  return cache;
}

/** Enjin sebenar: pdfium (raster) + tesseract.js (OCR). */
export const enjinLalai: OcrEnjin = {
  async raster(pdf, dpi, maksHalaman) {
    const { pdf: bukaPdf } = await import('pdf-to-img');
    const dokumen = await bukaPdf(Buffer.from(pdf), { scale: Math.max(1, dpi / 72) });

    const imej: Uint8Array[] = [];
    for await (const halaman of dokumen) {
      imej.push(new Uint8Array(halaman));
      if (imej.length >= maksHalaman) break;
    }
    return imej;
  },

  async kenal(png, bahasa, psm) {
    const tess = await import('tesseract.js');
    const senaraiBahasa = bahasa.split('+').map((satu) => satu.trim()).filter(Boolean);
    const langPath = await sediakanFolderBahasa(senaraiBahasa);

    const pekerja = await tess.createWorker(senaraiBahasa.join('+'), 1, {
      ...(langPath ? { langPath, gzip: true, cachePath: langPath } : {}),
      logger: () => undefined,
    });

    try {
      // PSM ialah enum rentetan tesseract ('0'..'13'); '6' = satu blok teks seragam.
      await pekerja.setParameters({
        tessedit_pageseg_mode: String(psm) as (typeof tess.PSM)[keyof typeof tess.PSM],
      });
      const { data } = await pekerja.recognize(Buffer.from(png));
      return String(data?.text ?? '');
    } finally {
      await pekerja.terminate();
    }
  },
};

/** Adakah kebergantungan OCR boleh dimuatkan? Digunakan CLI untuk mesej yang jelas. */
export async function ocrTersedia(): Promise<{ ada: boolean; hilang: string[] }> {
  const hilang: string[] = [];
  for (const pakej of ['pdf-to-img', 'tesseract.js']) {
    try {
      await import(pakej);
    } catch {
      hilang.push(pakej);
    }
  }
  return { ada: hilang.length === 0, hilang };
}

/**
 * OCR satu PDF. Pulangkan teks setiap halaman; `halaman` boleh terus disalurkan kepada
 * `parseKewpa7Multi` / `parseKewpa7Text` kerana bentuknya sama seperti pdf.js.
 */
export async function ocrPdf(
  pdf: Uint8Array,
  opsyen: OcrOpsyen = {},
  enjin: OcrEnjin = enjinLalai
): Promise<OcrHasil> {
  const tetapan = { ...OCR_LALAI, ...hapusUndefined(opsyen) };
  const mula = Date.now();

  const imej = await enjin.raster(pdf, tetapan.dpi, tetapan.maksHalaman);
  if (!imej.length) {
    return {
      halaman: [],
      bahasa: tetapan.bahasa,
      dpi: tetapan.dpi,
      halamanDiproses: 0,
      dipotong: false,
      tempohMs: Date.now() - mula,
    };
  }

  // Halaman di-OCR secara berturutan: tesseract.js sudah menggunakan berbilang teras,
  // dan menjalankan beberapa pekerja serentak hanya membazirkan memori.
  const halaman: string[] = [];
  for (const satu of imej) {
    halaman.push(await enjin.kenal(satu, tetapan.bahasa, tetapan.psm));
  }

  return {
    halaman,
    bahasa: tetapan.bahasa,
    dpi: tetapan.dpi,
    halamanDiproses: halaman.length,
    dipotong: halaman.length >= tetapan.maksHalaman,
    tempohMs: Date.now() - mula,
  };
}

function hapusUndefined<T extends object>(nilai: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(nilai).filter(([, satu]) => satu !== undefined)
  ) as Partial<T>;
}

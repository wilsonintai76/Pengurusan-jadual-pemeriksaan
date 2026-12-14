/** Tiga lajur asas — cukup untuk Daftar Pemeriksaan Aset Alih. */
export interface AssetCsvRow {
  bil: number;
  noSiriPendaftaran: string;
  keterangan: string;
  /** Hanya untuk jadual kumpulan aras: kod + nama bilik asal aset. */
  lokasi?: string;
}

export const ASSET_CSV_HEADERS = ['Bil', 'No. Siri Pendaftaran', 'Keterangan Aset'] as const;
export const ASSET_CSV_HEADERS_KUMPULAN = [
  'Bil',
  'Lokasi',
  'No. Siri Pendaftaran',
  'Keterangan Aset',
] as const;

/** Escape satu sel CSV: petikan berganda jika mengandungi koma, petikan atau baris baharu. */
export function escapeCsvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Bina kandungan CSV (tanpa BOM) daripada baris aset.
 * `includeLokasi` menambah lajur Lokasi untuk jadual kumpulan aras supaya
 * pemeriksa tahu bilik asal setiap aset.
 */
export function buildAssetCsv(
  rows: AssetCsvRow[],
  options?: { includeLokasi?: boolean }
): string {
  const includeLokasi = Boolean(options?.includeLokasi);
  const headers = includeLokasi ? ASSET_CSV_HEADERS_KUMPULAN : ASSET_CSV_HEADERS;
  const lines = rows.map((row) =>
    (includeLokasi
      ? [row.bil, row.lokasi ?? '', row.noSiriPendaftaran, row.keterangan]
      : [row.bil, row.noSiriPendaftaran, row.keterangan]
    )
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...lines].join('\r\n');
}

/** Nama fail selamat: kod lokasi tanpa `/` dan ruang. */
export function assetCsvFileName(namaLokasi: string, kodLokasi: string): string {
  const slug = `${namaLokasi} ${kodLokasi}`
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `KEWPA7-${slug || 'ASET'}.csv`;
}

/** Muat turun CSV dalam pelayar (BOM supaya Excel membaca UTF-8 dengan betul). */
export function downloadCsv(fileName: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

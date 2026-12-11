import { normalisasiKodLokasi } from './kodLokasi.ts';

/**
 * Versi penghurai KEW.PA-7. Naikkan apabila peraturan pengekstrakan berubah supaya hasil
 * lama (disimpan dalam `kewpa7_documents`) boleh dibandingkan dan dijana semula.
 */
export const KEWPA7_PARSER_VERSION = '2.1.0';

/** Keterangan lalai apabila baris aset tiada keterangan yang boleh dibaca. */
export const KETERANGAN_LALAI = 'Aset alih';

export interface Kewpa7Officer {
  id: string;
  nama: string;
  jawatan: string;
  /**
   * Sumber nama dalam borang: `DISAHKAN` = blok (b) *Disahkan oleh* (Penyelia Lokasi —
   * penjaga ruang), `DISEDIAKAN` = blok (a) *Disediakan oleh* (KJ/KU — penyedia borang).
   * `undefined` apabila borang tidak mempunyai kedua-dua blok.
   */
  sumber?: 'DISAHKAN' | 'DISEDIAKAN';
}

export interface Kewpa7Asset {
  bil: number;
  noSiriPendaftaran: string;
  keteranganAset: string;
  tarikhPenempatan: string;
  statusFizikal: string;
}

export interface Kewpa7Extracted {
  bahagian: string;
  lokasi: string;
  kodLokasi: string;
  pegawaiBertanggungjawabList: Kewpa7Officer[];
  senaraiAset: Kewpa7Asset[];
}

/**
 * Buang penanda jadual/penegasan markdown dan normalkan semua jenis ruang (termasuk
 * ruang tak pecah `\u00A0` yang biasa muncul dalam PDF) kepada satu ruang biasa.
 */
function flattenLine(line: string): string {
  return line
    .replace(/\|/g, ' ')
    .replace(/\*/g, ' ')
    .replace(/^[#>]+\s*/, '')
    .replace(/[\s\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000\ufeff]+/g, ' ')
    .trim();
}

/** Label yang menandakan nama pegawai dalam borang KEW.PA-7 (bukan penanda seksyen). */
const OFFICER_LABELS = [
  'nama pegawai bertanggungjawab',
  'pegawai yang bertanggungjawab',
  'pegawai bertanggungjawab',
  'pegawai pengesah',
  'nama penyelia lokasi',
  'penyelia lokasi',
  'nama penjaga premis',
  'penjaga premis',
  'nama pegawai',
  'nama penjaga',
];

/**
 * Label mesti berada di awal baris (`Pegawai Bertanggungjawab: Ahmad`), bukan di tengah
 * nilai — jika tidak, jawatan seperti "Penyelia Lokasi" akan disalah anggap sebagai label.
 * Borang sebenar menomborkan blok tandatangan sebagai `(a)` dan `(b)`.
 */
const OFFICER_LABEL_RE = new RegExp(
  `^\\s*(?:\\(?[a-z0-9]{1,2}\\)?[.)]?\\s*)?(?:${OFFICER_LABELS.join('|')})\\s*[:.]?\\s*(.*)$`,
  'i'
);

/** Penanda blok tandatangan KEW.PA-7: `(a) Disediakan oleh` dan `(b) Disahkan oleh`. */
const SECTION_VERIFIED_RE = /\bdisahkan oleh\b/i;
const SECTION_PREPARED_RE = /\bdisediakan oleh\b/i;

/** Baris berlabel lain (`Nama:`, `Jawatan:`) — bukan nilai pegawai. */
const FIELD_LABEL_RE = /^\s*[a-zA-Z][a-zA-Z /&.]{0,40}\s*[:.]\s/;

/** Teks label/penanda yang tidak boleh menjadi nama pegawai. */
const NON_NAME_RE = /^(nama|jawatan|tandatangan|disediakan|disahkan|tarikh|bil)\b/i;

/** Baris yang bermula dengan medan lain — bukan nilai untuk medan semasa. */
const FIELD_START_RE =
  /^(bahagian|jabatan|unit|kod\s*lokasi|kod|bil|tarikh|nama|jawatan|tandatangan|no)\s*[:.|]/i;

/** Sempadan antara medan apabila PDF memadatkan beberapa medan dalam satu baris. */
const FIELD_SPLIT_RE = /\s+(?=(?:bahagian|jabatan\s*\/\s*unit|jabatan|unit|lokasi)\s*[:.|])/i;

/** Penanda sementara supaya "Kod Lokasi" tidak dipisah pada ruang antara "Kod" dan "Lokasi". */
const KOD_TOKEN = '\u0000KODLOKASI\u0000';

/** Awalan yang boleh mendahului label medan: `-`, `•`, `2.`, `(b)`. */
const FIELD_PREFIX_RE = /^\s*(?:[-•·*>]+\s*|\(?[a-z0-9]{1,2}\)?[.)]\s*)*/i;

/** Label medan yang menandakan nilai sebelumnya sudah tamat. */
const NEXT_FIELD_RE = /\s+(?:kod\s*lokasi|bahagian|jabatan|unit|lokasi)\s*[:.|]/i;

/** Bersihkan nilai medan: buang pemisah depan dan potong jika medan lain menyusul. */
function sanitizeFieldValue(raw: string): string {
  return raw
    .replace(/^[\s:.\-–—|]+/, '')
    .split(NEXT_FIELD_RE)[0]
    .replace(/\s+/g, ' ')
    .trim();
}

/** Buang penomboran & pemisah awal daripada nilai label. */
function cleanOfficerValue(value: string): string {
  return value
    .replace(/^[\s:.\-–—]+/, '')
    .replace(/^\d+[.)]\s*/, '')
    .trim();
}

/**
 * Pecahkan `Nama - Jawatan`, `Nama (Jawatan)` atau `Nama, Jawatan` kepada dua medan.
 * Nilai yang mengandungi kod pendaftaran aset ditolak (baris jadual, bukan pegawai).
 */
export function parseOfficerEntry(raw: string): Kewpa7Officer | null {
  const value = cleanOfficerValue(raw);
  if (!value || value.length > 120) return null;
  if (/[/:]/.test(value)) return null;
  if (/^\d/.test(value)) return null;
  if (NON_NAME_RE.test(value)) return null;
  if (!/[a-zA-Z]{3}/.test(value)) return null;
  // Baris berulang seperti "Tiada" / "-" bukan pegawai.
  if (/^(tiada|none|n\/a|-)\.?$/i.test(value)) return null;

  let nama = value;
  let jawatan = '';

  const parenthesis = value.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (parenthesis) {
    nama = parenthesis[1];
    jawatan = parenthesis[2];
  } else {
    const dash = value.split(/\s+[-–—]\s+|\s*[-–—]\s+/);
    if (dash.length >= 2) {
      nama = dash[0];
      jawatan = dash.slice(1).join(' - ');
    } else {
      const comma = value.split(/\s*,\s*/);
      if (comma.length >= 2 && comma[0].split(' ').length <= 6) {
        nama = comma[0];
        jawatan = comma.slice(1).join(', ');
      }
    }
  }

  const cleanNama = nama.replace(/\s+/g, ' ').trim();
  if (!cleanNama || !/[a-zA-Z]{3}/.test(cleanNama)) return null;

  return {
    id: '',
    nama: cleanNama,
    jawatan: jawatan.replace(/\s+/g, ' ').trim(),
  };
}

/**
 * Kesan pegawai daripada teks KEW.PA-7.
 *
 * Borang sebenar meletakkan dua blok tandatangan bersebelahan:
 * `(a) Disediakan oleh :` di kiri dan `(b) Disahkan oleh :` di kanan, dengan baris
 * `Nama : … Jawatan : …` berulang. Oleh itu satu baris boleh mengandungi **dua** pegawai.
 * Semua nama diekstrak; pengguna boleh memadam yang tidak berkaitan dalam borang.
 */
export function parseKewpa7Officers(lines: string[]): Kewpa7Officer[] {
  const found: Kewpa7Officer[] = [];
  const seen = new Set<string>();

  const push = (entry: Kewpa7Officer | null) => {
    if (!entry) return;
    const key = entry.nama.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    found.push(entry);
  };

  lines.forEach((line, index) => {
    const labelMatch = line.match(OFFICER_LABEL_RE);
    if (labelMatch) {
      const inline = cleanOfficerValue(labelMatch[1] ?? '');
      if (inline) {
        push(parseOfficerEntry(inline));
      } else {
        // Nilai pada baris berikutnya (blok tandatangan dua baris), selagi bukan label lain.
        const next = lines[index + 1];
        if (next && !OFFICER_LABEL_RE.test(next) && !FIELD_LABEL_RE.test(next)) {
          push(parseOfficerEntry(next));
        }
      }
      return;
    }

    // Satu atau lebih pasangan `Nama : X` (dan `Jawatan : Y`) dalam baris yang sama.
    const segments = line.split(/nama\s*[:.]\s*/i).slice(1);
    if (!segments.length) return;

    segments.forEach((segment, segmentIndex) => {
      const [namePart, jawatanPart] = segment.split(/jawatan\s*[:.]\s*/i);
      const entry = parseOfficerEntry(namePart);
      if (!entry) return;

      if (jawatanPart) {
        entry.jawatan = cleanOfficerValue(jawatanPart);
      } else {
        // Borang dua lajur mencetak `Nama : A Nama : B` lalu `Jawatan : X Jawatan : Y`.
        // Jawatan mesti diambil mengikut lajur (indeks) yang sama, bukan lajur pertama.
        const next = lines[index + 1] ?? '';
        const jawatanSegments = /^\s*jawatan\s*[:.]/i.test(next)
          ? next.split(/jawatan\s*[:.]\s*/i).slice(1)
          : [];
        const jawatan = jawatanSegments[segmentIndex] ?? '';
        if (jawatan) entry.jawatan = cleanOfficerValue(jawatan);
      }

      push(entry);
    });
  });

  const hasVerifiedBlock = lines.some((line) => SECTION_VERIFIED_RE.test(line));
  const hasPreparedBlock = lines.some((line) => SECTION_PREPARED_RE.test(line));

  // Dua blok tandatangan + dua nama: susunan lajur kiri→kanan ialah (a) Disediakan, (b) Disahkan.
  // "Disahkan oleh" dianggap penyelia lokasi, jadi didahulukan sebagai pegawai utama.
  const duaBlok = hasVerifiedBlock && hasPreparedBlock && found.length >= 2;
  const ordered = duaBlok ? [found[1], found[0], ...found.slice(2)] : found;

  return ordered.map((entry, index) => {
    const sumber: Kewpa7Officer['sumber'] = duaBlok
      ? index === 0
        ? 'DISAHKAN'
        : index === 1
          ? 'DISEDIAKAN'
          : undefined
      : undefined;

    return {
      id: `OFF-${index + 1}`,
      nama: entry.nama,
      jawatan: entry.jawatan,
      ...(sumber ? { sumber } : {}),
    };
  });
}

/**
 * Fallback heuristik: kenal pasti baris aset daripada teks KEW.PA-7 tanpa AI.
 * Kod pendaftaran biasanya berbentuk `KPT/PKS/H/07/13` atau `JKM/BGN/2026/0042`.
 */
export function parseKewpa7Text(text: string): Kewpa7Extracted | null {
  const lines = text
    .split(/\r?\n/)
    .map(flattenLine)
    // `AI.toMarkdown()` menambah blok `Metadata` (contoh: `- PDFFormatVersion=1.4`).
    .filter((line) => line && !/^[-•·*]?\s*[A-Za-z][\w.]*=/.test(line))
    .filter(Boolean);

  if (!lines.length) return null;

  /**
   * Nilai medan mesti bermula dengan label itu sendiri (`Lokasi : BENGKEL AUTOMOTIF`).
   * Pencarian subteks biasa akan menyebabkan `Kod Lokasi` mengisi medan `Lokasi`.
   *
   * PDF sebenar tidak konsisten: ada yang tiada titik bertindih (`Lokasi  BENGKEL`),
   * ada yang meletakkan nilai pada baris berikutnya, dan ada yang memadatkan beberapa
   * medan dalam satu baris. Ketiga-tiganya disokong melalui `segments`.
   */
  const segments = lines.flatMap((line) =>
    line
      // "Kod Lokasi" dilindungi dahulu supaya tidak dipisah pada ruang dalam labelnya.
      .replace(/kod\s+lokasi/gi, KOD_TOKEN)
      .split(FIELD_SPLIT_RE)
      .map((part) => part.split(KOD_TOKEN).join('Kod Lokasi'))
  );

  /**
   * Sambung nilai yang terpotong oleh baris baharu, cth.
   * `Kod Lokasi : 130101 / BGN / JKM1 / 01 /` + `B04`
   * `Kod Lokasi : 130101 / KAW` + `01`
   */
  const joinContinuation = (value: string, index: number): string => {
    let result = value;

    for (let look = index + 1; look <= index + 3 && look < segments.length; look += 1) {
      const next = segments[look].replace(FIELD_PREFIX_RE, '').trim();
      if (!next || next.length > 24 || /[:|=]/.test(next)) break;

      const parts = result.split('/').map((part) => part.trim());
      const kategori = (parts[1] ?? '').toUpperCase();

      const continuesCode =
        /[/|]$/.test(result) ||
        // KAW: kod kawasan ialah segmen ketiga (`130101 / KAW` + `01`).
        (kategori === 'KAW' && parts.length === 2) ||
        // BGN: 4 segmen + token bilik (`B04`) = terpotong.
        (parts.length === 4 && /^[A-Z]{1,3}\d{1,4}$/i.test(next));

      if (!continuesCode) break;
      // Pastikan segmen baharu dipisahkan dengan '/' (kod KEW.PA-7 sentiasa bertindih '/').
      result = /[/|]$/.test(result) ? `${result} ${next}` : `${result} / ${next}`;
    }

    return result.replace(/\s+/g, ' ').trim();
  };

  const findValue = (labels: string[]): string => {
    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index].replace(FIELD_PREFIX_RE, '');

      for (const label of labels) {
        // Label berbilang perkataan dibenarkan berbilang ruang (`Kod  Lokasi`).
        const escaped = label
          .trim()
          .split(/\s+/)
          .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('\\s+');
        // Label berbilang perkataan (cth. "Kod Lokasi") tidak kekeliruan, jadi boleh
        // dikesan juga di tengah segmen apabila PDF memadatkan medan.
        const anchor = /\s/.test(label.trim()) ? '(?:^|\\s)' : '^';
        const match = segment.match(
          new RegExp(`${anchor}\\s*${escaped}\\b\\s*[:.|]?\\s*(.*)$`, 'i')
        );
        if (!match) continue;

        const inline = sanitizeFieldValue(match[1]);
        if (inline) return joinContinuation(inline, index);

        // Nilai pada baris berikutnya. Langkau baris pemisah sahaja (`:`, `-`).
        for (let look = 1; look <= 3; look += 1) {
          const next = segments[index + look];
          if (!next) break;
          if (FIELD_START_RE.test(next)) break;

          const value = sanitizeFieldValue(next);
          if (value) return joinContinuation(value, index + look);
        }
      }
    }
    return '';
  };

  const codePattern = /\b[A-Z]{2,}(?:\/[A-Z0-9.-]{1,}){2,}\b/g;
  const REGISTRATION_CODE_RE = /\b[A-Z]{2,}(?:\/[A-Z0-9.-]{1,}){2,}\b/;
  const TARIKH_RE = /\b\d{2}\/\d{2}\/\d{4}\b/;
  const TARIKH_RE_G = /\b\d{2}\/\d{2}\/\d{4}\b/g;
  const statusPattern = /\b(Baik|Rosak|Usang|Hilang|Tidak Digunakan)\b/i;

  /** Baris tetap borang (tajuk medan, blok tandatangan, nota) — bukan keterangan aset. */
  const FORM_NOISE_RE =
    /^(?:i{1,3}|iv|[a-c])[).]\s|^(kew\.?\s?pa-?\s?\d+|politeknik\b|senarai aset alih|bahagian\b|lokasi\b|kod lokasi\b|bil\b|tarikh\b|tandatangan\b|nama\b|jawatan\b|nota\b|\(?[ab]\)?\s*(disediakan|disahkan)|\.{3,})/i;

  /** Baris yang telah dipakai sebagai sambungan keterangan — tidak dipakai dua kali. */
  const usedAsKeterangan = new Set<number>();

  /**
   * Borang sebenar mencetak baris aset dalam sel tinggi: pdf.js meletakkan keterangan panjang
   * dan tarikh penempatan pada baris berikutnya. Baris sambungan tidak mengandungi kod
   * pendaftaran dan bukan baris tetap borang.
   */
  const isKeteranganLine = (
    candidate: string | undefined,
    lineIndex: number,
    maxLength = 90
  ): boolean => {
    if (!candidate || usedAsKeterangan.has(lineIndex)) return false;
    if (candidate.length > maxLength) return false;
    if (REGISTRATION_CODE_RE.test(candidate)) return false;
    if (FORM_NOISE_RE.test(candidate)) return false;
    return /[a-zA-Z]{2}/.test(candidate);
  };

  const assets: Kewpa7Asset[] = [];

  lines.forEach((line, index) => {
    const codes = line.match(codePattern);
    if (!codes?.length) return;

    const noSiri = codes[0];
    const status = line.match(statusPattern)?.[0] ?? 'Baik';
    let date = line.match(TARIKH_RE)?.[0] ?? '';

    let keterangan = line
      .replace(noSiri, ' ')
      .replace(TARIKH_RE_G, ' ')
      .replace(statusPattern, ' ')
      .replace(/^\s*\d+[.)]?\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const adaKeteranganSendiri = Boolean(keterangan);

    // Bentuk baris bergantung pada pengekstrak PDF:
    //   pdf.js  : `1. KOD keterangan` + `sambungan tarikh`  (keterangan & tarikh berasingan)
    //   pdfplumber/teks rata: `keterangan` + `1. KOD tarikh` + `sambungan`
    // Baris di atas diambil hanya jika baris ini tiada keterangan sendiri.
    if (!keterangan) {
      const above = isKeteranganLine(lines[index - 1], index - 1) ? lines[index - 1] : '';
      if (above) keterangan = above;
    }

    // Baris sambungan di bawah: melengkapkan keterangan dan/atau tarikh penempatan.
    // Tarikh pada baris berikutnya sentiasa milik baris ini; jika tiada tarikh, baris
    // hanya disambung apabila baris ini belum mempunyai keterangan sendiri.
    const nextIndex = index + 1;
    const nextLine = lines[nextIndex];
    const tarikhBarisSeterusnya = nextLine?.match(TARIKH_RE)?.[0] ?? '';
    const sambungBarisSeterusnya = Boolean(tarikhBarisSeterusnya) || !adaKeteranganSendiri;

    if (sambungBarisSeterusnya && isKeteranganLine(nextLine, nextIndex, 120)) {
      usedAsKeterangan.add(nextIndex);
      if (!date) date = tarikhBarisSeterusnya;
      const nextText = nextLine.replace(TARIKH_RE_G, ' ').replace(/\s+/g, ' ').trim();
      if (nextText) keterangan = `${keterangan} ${nextText}`.replace(/\s+/g, ' ').trim();
    }

    assets.push({
      bil: assets.length + 1,
      noSiriPendaftaran: noSiri,
      keteranganAset: keterangan || KETERANGAN_LALAI,
      tarikhPenempatan: date,
      statusFizikal: status,
    });
  });

  if (!assets.length) return null;

  const extent = {
    // `Bahagian` pada borang = Jabatan/Unit pemilik aset.
    bahagian: findValue(['Bahagian', 'Jabatan / Unit', 'Jabatan/Unit', 'Jabatan', 'Unit']) || '',
    kodLokasi: normalisasiKodLokasi(findValue(['Kod Lokasi'])),
  };
  const lokasi = findValue(['Lokasi', 'Bangunan', 'Tempat']);

  return {
    bahagian: extent.bahagian,
    lokasi,
    kodLokasi: extent.kodLokasi,
    pegawaiBertanggungjawabList: parseKewpa7Officers(lines),
    senaraiAset: assets,
  };
}

const normalisasiKod = (kod: string) => kod.replace(/\s+/g, '').toUpperCase();

/**
 * Satu PDF boleh memuatkan beberapa borang KEW.PA-7 (satu lokasi setiap borang, cth. bilik asrama).
 * Halaman dikumpulkan mengikut Kod Lokasi: halaman tanpa kod (sambungan senarai aset) dicantum
 * kepada lokasi sebelumnya, dan kod yang sama berturutan kekal satu lokasi.
 */
export function parseKewpa7Multi(pages: string[]): Kewpa7Extracted[] {
  const chunks: Array<{ kod: string; text: string[] }> = [];

  pages.forEach((page) => {
    const kod = normalisasiKod(parseKewpa7Text(page)?.kodLokasi ?? '');
    const last = chunks[chunks.length - 1];

    if (!last || (kod && kod !== last.kod)) {
      chunks.push({ kod, text: [page] });
    } else {
      last.text.push(page);
    }
  });

  // Gabung kumpulan dengan kod yang sama (cth. lokasi yang sama muncul tidak berturutan).
  const merged = new Map<string, string[]>();
  chunks.forEach((chunk, index) => {
    const key = chunk.kod || `__${index}`;
    merged.set(key, [...(merged.get(key) ?? []), ...chunk.text]);
  });

  return [...merged.values()]
    .map((texts) => parseKewpa7Text(texts.join('\n')))
    .filter((entry): entry is Kewpa7Extracted => entry !== null);
}

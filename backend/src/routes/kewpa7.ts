import { Hono } from 'hono';
import { Bindings } from '../types';
import { parseKewpa7Multi, parseKewpa7Text, KEWPA7_PARSER_VERSION, type Kewpa7Extracted } from '../lib/kewpa7Text';
import { normalisasiKodLokasi } from '../lib/kodLokasi';
import { kodAsetSah, normalisasiKodAset } from '../lib/kodAset';
import { semakKewpa7 } from '../lib/kewpa7Semakan';

interface AsetDiabaikan {
  jumlah: number;
  contoh: string[];
}

/**
 * Buang baris aset yang No. Siri Pendaftaran bukan format POLIKU `KPT/PKS/H|I|R`.
 * Label model/jenis (cth. `TV/SONY/BRAVIA`) tidak boleh disimpan sebagai aset.
 * Baris tanpa No. Siri (cth. ditambah manual) dikekalkan untuk disemak manusia.
 */
function tapisAsetSah(rekod: Kewpa7Extracted): {
  rekod: Kewpa7Extracted;
  diabaikan: AsetDiabaikan;
} {
  const aset = Array.isArray(rekod?.senaraiAset) ? rekod.senaraiAset : [];
  const sah: typeof aset = [];
  const ditolak: string[] = [];

  for (const baris of aset) {
    const noSiri = normalisasiKodAset(baris?.noSiriPendaftaran);
    if (noSiri && !kodAsetSah(noSiri)) {
      ditolak.push(noSiri);
      continue;
    }
    sah.push({
      ...baris,
      ...(noSiri ? { noSiriPendaftaran: noSiri } : {}),
      bil: sah.length + 1,
    });
  }

  return {
    rekod: { ...rekod, senaraiAset: sah },
    diabaikan: { jumlah: ditolak.length, contoh: ditolak.slice(0, 5) },
  };
}

/** Ambil objek JSON pertama daripada output model (buang blok kod / teks tambahan). */
function parseStructuredJson(raw: unknown): any | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;

  const withoutFences = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  const first = withoutFences.indexOf('{');
  const last = withoutFences.lastIndexOf('}');
  if (first === -1 || last <= first) return null;

  try {
    const parsed = JSON.parse(withoutFences.slice(first, last + 1));
    // Bentuk minimum yang berguna untuk pratonton KEW.PA-7.
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.senaraiAset)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Hash SHA-256 (hex) bagi kandungan fail — kunci idempotensi dokumen KEW.PA-7. */
async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((bait) => bait.toString(16).padStart(2, '0')).join('');
}

export const kewpa7Route = new Hono<{ Bindings: Bindings }>()

  // 1. EXTRACT KEW.PA-7 USING WORKERS AI & SAVE TO R2 + D1
  .post('/extract', async (c) => {
    try {
      const formData = await c.req.formData();
      const file = formData.get('file') as File | null;

      if (!file) {
        return c.json({ success: false, message: 'Tiada fail KEW.PA-7 dimuat naik' }, 400);
      }

      const arrayBuffer = await file.arrayBuffer();

      // Step A: Save PDF into Cloudflare R2
      const r2Key = `kewpa7/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
      if (c.env.R2_BUCKET) {
        await c.env.R2_BUCKET.put(r2Key, arrayBuffer, {
          httpMetadata: { contentType: file.type || 'application/pdf' },
          customMetadata: { originalName: file.name, uploadedAt: new Date().toISOString() },
        });
      }

      let extractedData: any = null;
      let aiModelUsed = 'Tiada';
      let extractedText = '';
      let aiError = '';
      let textSource = '';
      let pageTexts: string[] = [];
      let lokasiSemua: Kewpa7Extracted[] = [];

      // Step B0: Ekstrak teks PDF secara TEMPATAN menggunakan pdf.js (unpdf).
      // Percuma, pantas, dan deterministik — tiada panggilan AI untuk PDF berteks.
      if (!extractedText) {
        try {
          const { extractText, getDocumentProxy } = await import('unpdf');
          const pdf = await getDocumentProxy(new Uint8Array(arrayBuffer));
          const { text } = await extractText(pdf, { mergePages: false });
          pageTexts = (Array.isArray(text) ? text : [String(text ?? '')]).map((page) => String(page));
          const localText = pageTexts.join('\n').trim();
          if (localText) {
            extractedText = localText;
            textSource = 'pdf.js (tempatan)';
          }
        } catch (localError) {
          aiError = 'pdf.js: ' + (localError as Error).message;
          console.warn('pdf.js gagal mengekstrak teks:', localError);
        }
      }

      // Step B1: Sandaran — tukar PDF kepada teks melalui Workers AI (document-to-markdown).
      // Digunakan apabila pdf.js gagal atau PDF tiada lapisan teks (imbasan/gambar).
      const ai = c.env.AI as unknown as {
        toMarkdown?: (docs: Array<{ name: string; blob: Blob }>) => Promise<
          Array<{ data?: string }>
        >;
        run?: (model: string, input: Record<string, unknown>) => Promise<any>;
      } | undefined;

      if (!extractedText && ai && typeof ai.toMarkdown === 'function') {
        try {
          const converted = await ai.toMarkdown([
            { name: file.name, blob: new Blob([arrayBuffer], { type: 'application/pdf' }) },
          ]);
          extractedText = (converted?.[0]?.data ?? '').trim();
          if (extractedText) textSource = 'Workers AI toMarkdown';
        } catch (convertError) {
          aiError = 'toMarkdown: ' + (convertError as Error).message;
          console.warn('Gagal menukar PDF kepada teks:', convertError);
        }
      }

      // Step B2: Heuristik teks diutamakan (deterministik, pantas, tanpa kos AI).
      // PDF dengan beberapa borang (satu lokasi setiap borang) dipisahkan mengikut Kod Lokasi.
      if (extractedText) {
        const multi = pageTexts.length > 1 ? parseKewpa7Multi(pageTexts) : [];
        const heuristic = multi.length > 0 ? multi[0] : parseKewpa7Text(extractedText);
        if (heuristic) {
          extractedData = heuristic;
          aiModelUsed = 'Heuristik teks';
          lokasiSemua = multi.length > 1 ? multi : [heuristic];
        }
      }

      // Step B3: Jika heuristik gagal, strukturkan teks dengan Workers AI.
      if (!extractedData && ai && typeof ai.run === 'function' && extractedText) {
        aiModelUsed = '@cf/meta/llama-3.1-8b-instruct';
        const prompt = `
Anda mengekstrak borang KEW.PA-7 (Senarai Aset Alih) Politeknik Kuching Sarawak.
Kembalikan JSON SAHAJA (tiada penjelasan, tiada blok kod) mengikut bentuk:
{"bahagian":"...","lokasi":"...","kodLokasi":"...","pegawaiBertanggungjawabList":[{"id":"OFF-1","nama":"...","jawatan":"...","sumber":"DISAHKAN"}],"senaraiAset":[{"bil":1,"noSiriPendaftaran":"...","keteranganAset":"...","tarikhPenempatan":"dd/mm/yyyy","statusFizikal":"Baik"}]}

BLOK TANDATANGAN (sumber pegawai):
- (b) Disahkan oleh → "sumber":"DISAHKAN"  (Penyelia Lokasi — penjaga ruang)
- (a) Disediakan oleh → "sumber":"DISEDIAKAN" (KJ/KU — penyedia borang)
Senaraikan pegawai (b) dahulu. Jika hanya satu blok ada, gunakan "sumber" yang berkenaan.

PERATURAN KOD LOKASI (salin tepat seperti tercetak, JANGAN tambah atau buang segmen):
- Bangunan: 130101 / BGN / ALA / 01 / B01  (kod / BGN / blok / aras / bilik)
- Luar bangunan: 130101 / KAW / 01       (kod / KAW / kod tempat) — TIADA blok dan TIADA aras.
Jika borang tertulis KAW, kekalkan KAW. Jangan tukar KAW kepada BGN atau sebaliknya.

PERATURAN NO. SIRI PENDAFTARAN: mesti bermula KPT/PKS/H, KPT/PKS/I atau KPT/PKS/R (cth. KPT/PKS/H/07/13).
JANGAN jadikan jenama/model/spesifikasi (cth. TV/SONY/BRAVIA, TYPE/YORK/24000, MOUNTED/ACSON/AWM15GN)
sebagai noSiriPendaftaran. Jika tiada no. siri pendaftaran, jangan cipta baris aset.

Kandungan borang:
${extractedText.slice(0, 12000)}
`;

        try {
          const aiResponse = await ai.run(aiModelUsed, { prompt, max_tokens: 2000 });
          extractedData = parseStructuredJson(aiResponse?.response);
          if (!extractedData) aiError = 'Model memulangkan teks yang bukan JSON sah.';
        } catch (aiErr) {
          aiError = 'AI: ' + (aiErr as Error).message;
          console.warn('Workers AI extraction gagal:', aiErr);
        }
      }

      // Kod lokasi daripada AI masih perlu disahkan: bentuk KAW/BGN sahaja diterima.
      // Baris aset yang No. Siri bukan KPT/PKS/H|I|R dibuang sebelum dipaparkan/disimpan.
      const diabaikanMengikutRekod = new WeakMap<object, AsetDiabaikan>();
      const tapisRekod = (rekod: Kewpa7Extracted): Kewpa7Extracted => {
        const denganKod = { ...rekod, kodLokasi: normalisasiKodLokasi(rekod.kodLokasi) };
        const { rekod: bersih, diabaikan } = tapisAsetSah(denganKod);
        diabaikanMengikutRekod.set(bersih, diabaikan);
        return bersih;
      };

      if (lokasiSemua.length > 0) {
        lokasiSemua = lokasiSemua.map(tapisRekod);
        extractedData = lokasiSemua[0];
      } else if (extractedData) {
        extractedData = tapisRekod(extractedData as Kewpa7Extracted);
      }
      const asetDiabaikan: AsetDiabaikan =
        (extractedData && diabaikanMengikutRekod.get(extractedData)) || { jumlah: 0, contoh: [] };

      if (!extractedData) {
        return c.json(
          {
            success: false,
            code: extractedText ? 'AI_STRUCTURE_FAILED' : 'NO_TEXT',
            message: extractedText
              ? 'Teks PDF berjaya dibaca tetapi struktur KEW.PA-7 tidak dapat dikenal pasti. Sila isi maklumat secara manual.'
              : 'PDF ini tidak mengandungi teks yang boleh dibaca (mungkin imbasan/gambar). Sila guna PDF berteks atau isi maklumat secara manual.',
            hint: 'Muat naik semula atau gunakan butang "Isi Manual".',
            textLength: extractedText.length,
            diagnostic: aiError || undefined,
          },
          422
        );
      }

      // Semakan kualiti (fail-safe): UI mesti tahu jika pengekstrakan ragu-ragu sebelum simpan.
      const semakan = semakKewpa7(extractedData);

      // Step C: Record in Cloudflare D1
      if (c.env.DB) {
        // Hash kandungan fail: kunci idempotensi & bukti dokumen yang sama tidak didaftar dua kali.
        const fileSha256 = await sha256Hex(arrayBuffer);
        const extractedJson = JSON.stringify({
          ...extractedData,
          _meta: {
            parserVersion: KEWPA7_PARSER_VERSION,
            status: semakan.status,
            isu: semakan.isu,
          },
          _textSample: extractedText.slice(0, 3000),
        });

        try {
          await c.env.DB.prepare(`
            INSERT INTO kewpa7_documents
              (id, r2_file_key, file_name, file_size, extracted_json, ai_model_used,
               file_sha256, parser_version, status, issues_json, sumber_teks)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).bind(
            `K7-${Date.now()}`,
            r2Key,
            file.name,
            file.size,
            extractedJson,
            aiModelUsed,
            fileSha256,
            KEWPA7_PARSER_VERSION,
            semakan.status,
            JSON.stringify(semakan.isu),
            textSource || 'tiada'
          ).run();
        } catch (dbErr) {
          // Pangkalan data yang belum dimigrasi tidak boleh menggagalkan pengekstrakan.
          console.warn('Could not record into D1 (skema lama?):', dbErr);
          try {
            await c.env.DB.prepare(`
              INSERT INTO kewpa7_documents (id, r2_file_key, file_name, file_size, extracted_json, ai_model_used)
              VALUES (?, ?, ?, ?, ?, ?)
            `).bind(`K7-${Date.now()}`, r2Key, file.name, file.size, extractedJson, aiModelUsed).run();
          } catch (fallbackErr) {
            console.warn('Could not record into D1:', fallbackErr);
          }
        }
      }

      // Medan teras yang gagal dihurai → sertakan cuplikan teks PDF untuk siasatan
      // supaya pentadbir boleh lihat susunan teks sebenar (bukan meneka).
      const missingFields = ['bahagian', 'lokasi', 'kodLokasi'].filter(
        (field) => !String((extractedData as Record<string, unknown>)?.[field] ?? '').trim()
      );

      // Kod lokasi ialah kunci unik — beritahu UI jika muat naik ini menimpa ruang sedia ada.
      const padanLokasi = async (kod: string) => {
        if (!kod) return undefined;
        const row = await c.env.DB.prepare(
          `SELECT id, kod_ruang AS kodRuang, nama, department_id AS jabatan
             FROM locations
            WHERE REPLACE(UPPER(kod_ruang), ' ', '') = REPLACE(UPPER(?), ' ', '')
            LIMIT 1`
        )
          .bind(kod)
          .first<{ id: string; kodRuang: string; nama: string; jabatan: string }>();
        return row ?? undefined;
      };

      const matchedLocation = await padanLokasi(String(extractedData?.kodLokasi ?? '').trim());

      // Beberapa lokasi dalam satu PDF: UI memproses satu demi satu (baris gilir).
      const lokasiList =
        lokasiSemua.length > 1
          ? await Promise.all(
              lokasiSemua.map(async (item) => {
                const semakanItem = semakKewpa7(item);
                return {
                  data: item,
                  matchedLocation: await padanLokasi(String(item.kodLokasi ?? '').trim()),
                  status: semakanItem.status,
                  issues: semakanItem.isu,
                  asetDiabaikan: diabaikanMengikutRekod.get(item) ?? { jumlah: 0, contoh: [] },
                };
              })
            )
          : undefined;

      return c.json({
        success: true,
        source: `${textSource || 'Tiada teks'} | ${aiModelUsed} | R2 Storage`,
        r2Key,
        data: extractedData,
        matchedLocation,
        lokasiList,
        missingFields,
        // Status & isu semakan — UI menyekat simpan bagi status `kuarantin`.
        status: semakan.status,
        issues: semakan.isu,
        // Baris aset yang diabaikan kerana No. Siri bukan format KPT/PKS/H|I|R.
        asetDiabaikan,
        parserVersion: KEWPA7_PARSER_VERSION,
        textPreview: missingFields.length ? extractedText.slice(0, 800) : undefined,
      });

    } catch (e: any) {
      return c.json({ success: false, message: 'Ralat memproses KEW.PA-7: ' + e.message }, 500);
    }
  })

  // 2b. PAUTKAN DOKUMEN KEW.PA-7 DENGAN LOKASI (sejarah versi per ruang)
  .put('/documents/link', async (c) => {
    try {
      const body = await c.req.json();
      const r2Key = String(body?.r2Key ?? '').trim();
      const locationId = String(body?.locationId ?? '').trim();

      if (!r2Key || !locationId) {
        return c.json({ success: false, message: 'r2Key dan locationId diperlukan.' }, 400);
      }

      const result = await c.env.DB.prepare(
        'UPDATE kewpa7_documents SET location_id = ? WHERE r2_file_key = ?'
      )
        .bind(locationId, r2Key)
        .run();

      return c.json({
        success: true,
        message: 'Dokumen KEW.PA-7 dipautkan kepada lokasi.',
        data: { linked: result.meta?.changes ?? 0 },
      });
    } catch (e: any) {
      return c.json({ success: false, message: 'Gagal memautkan dokumen: ' + e.message }, 500);
    }
  })

  // 2. LIST STORED KEW.PA-7 DOCUMENTS (FROM D1)
  .get('/documents', async (c) => {
    try {
      const { results } = await c.env.DB.prepare(
        'SELECT id, r2_file_key, file_name, file_size, ai_model_used, created_at FROM kewpa7_documents ORDER BY created_at DESC'
      ).all();

      return c.json({ success: true, data: results });
    } catch (e: any) {
      return c.json({ success: false, message: e.message }, 500);
    }
  });

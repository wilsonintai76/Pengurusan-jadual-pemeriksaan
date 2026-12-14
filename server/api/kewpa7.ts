import type { ApiEnv } from './env.ts';
import { normalisasiKodLokasi } from '../../backend/src/lib/kodLokasi.ts';
import { KEWPA7_PARSER_VERSION, parseKewpa7Multi, parseKewpa7Text } from '../../backend/src/lib/kewpa7Text.ts';
import { semakKewpa7 } from '../../backend/src/lib/kewpa7Semakan.ts';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

// Pengekstrakan teks melalui pdf.js + penghurai KEW.PA-7 yang dikongsi bersama Worker.
// Penghurai yang sama digunakan untuk produksi supaya pratonton tempatan tidak berbeza.
async function extractWithPdfJsAndRegex(buffer: Buffer) {
  try {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    const pageTexts = (Array.isArray(text) ? text : [String(text ?? '')]).map((page) =>
      String(page)
    );
    const localText = pageTexts.join('\n').trim();

    // PDF imbasan tiada lapisan teks — serahkan kepada AI (Tier 2).
    if (!localText) return null;

    if (pageTexts.length > 1) {
      const semua = parseKewpa7Multi(pageTexts);
      if (semua.length) return semua[0];
    }
    return parseKewpa7Text(localText);
  } catch (e) {
    console.warn('pdf.js regex extraction failed, falling back to Cloudflare AI:', e);
  }
  return null;
}

export async function handleKewpa7Extract(
  request: Request,
  env: ApiEnv
): Promise<Response> {
  try {
    const cfAccountId = env.CLOUDFLARE_ACCOUNT_ID;
    const cfApiToken = env.CLOUDFLARE_API_TOKEN;
    const backendUrl = env.BACKEND_URL;

    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return jsonResponse(
        { success: false, message: 'Tiada fail dimuat naik.' },
        400
      );
    }

    const fileName = file.name.toLowerCase();

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // TIER 1: Pengekstrakan deterministik (pdf.js + penghurai yang sama seperti Worker)
    if (file.type === 'application/pdf' || fileName.endsWith('.pdf')) {
      const regexData = await extractWithPdfJsAndRegex(buffer);
      if (regexData) {
        const semakan = semakKewpa7(regexData);
        return jsonResponse({
          success: true,
          source: 'PDF.js / Heuristik teks (Tier 1)',
          data: regexData,
          status: semakan.status,
          issues: semakan.isu,
          parserVersion: KEWPA7_PARSER_VERSION,
        });
      }
    }

    // TIER 2: Cloudflare Workers AI (Llama 3.2 Vision / Llama 3.1 8B Instruct)
    if (cfAccountId && cfApiToken) {
      try {
        const mimeType = file.type || 'application/pdf';

        const prompt = `Anda adalah sistem AI Pengekstrak Dokumen Rasmi Kerajaan Malaysia (KEW.PA-7 Senarai Aset Alih).
Sila ekstrak maklumat berikut daripada dokumen KEW.PA-7 dan pulangkan format JSON SAHAJA:
{
  "bahagian": "string (cth: JABATAN KEJURUTERAAN MEKANIKAL)",
  "lokasi": "string (cth: BENGKEL HI-TECH)",
  "kodLokasi": "string (cth: 130101 / BGN / JKM1 / 01 / B09 ATAU 130101 / KAW / 01)",
  "pegawaiBertanggungjawabList": [
    { "id": "OFF-1", "nama": "string (Nama Pegawai Bertanggungjawab / Pengesah)", "jawatan": "string (cth: PPPT / Pegawai Bengkel)" }
  ],
  "senaraiAset": [
    {
      "bil": 1,
      "noSiriPendaftaran": "string (cth: KPT/PKS/H/07/13)",
      "keteranganAset": "string (Deskripsi penuh aset)",
      "tarikhPenempatan": "string (dd/mm/yyyy)",
      "statusFizikal": "Baik",
      "kategori": "Harta Modal"
    }
  ]
}
PENTING: Pulangkan RAW JSON sahaja tanpa markdown formatting.
PERATURAN KOD LOKASI: salin tepat seperti tercetak. Bangunan (BGN) = 130101 / BGN / BLOK / ARAS / BILIK.
Luar Bangunan (KAW) = 130101 / KAW / KOD TEMPAT (tiada blok, tiada aras). Jangan tukar KAW menjadi BGN.
PERATURAN NO. SIRI PENDAFTARAN: mesti bermula dengan KPT/PKS/H, KPT/PKS/I atau KPT/PKS/R (cth. KPT/PKS/H/07/13).
JANGAN masukkan jenama/model/spesifikasi (cth. TV/SONY/BRAVIA, TYPE/YORK/24000, MOUNTED/ACSON/AWM15GN) sebagai noSiriPendaftaran.
Jika no. siri pendaftaran tiada pada baris itu, jangan cipta baris aset baharu.`;

        // Call Cloudflare Workers AI Vision / Text endpoint (Free Tier: 10,000 Neurons/day)
        const isImage = mimeType.startsWith('image/');
        const model = isImage 
          ? '@cf/meta/llama-3.2-11b-vision-instruct' 
          : '@cf/meta/llama-3.1-8b-instruct';

        const cfAiResponse = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/${model}`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${cfApiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(
              isImage
                ? {
                    image: [...new Uint8Array(buffer)],
                    prompt: prompt,
                  }
                : {
                    messages: [
                      { role: 'system', content: 'You are a Malaysian government KEW.PA-7 document parser that outputs raw JSON only.' },
                      { role: 'user', content: prompt }
                    ]
                  }
            ),
          }
        );

        if (cfAiResponse.ok) {
          const aiResult = await cfAiResponse.json();
          const rawResponseText = aiResult.result?.response || aiResult.result?.description || '';
          const cleanedJson = rawResponseText.replace(/```json/g, '').replace(/```/g, '').trim();
          const parsed = JSON.parse(cleanedJson);
          if (parsed && typeof parsed === 'object') {
            parsed.kodLokasi = normalisasiKodLokasi(parsed.kodLokasi);
          }

          const semakanAi = semakKewpa7(parsed as never);

          return jsonResponse({
            success: true,
            source: `Cloudflare Workers AI (${model}) (Tier 2)`,
            data: parsed,
            status: semakanAi.status,
            issues: semakanAi.isu,
            parserVersion: KEWPA7_PARSER_VERSION,
          });
        }
      } catch (cfAiError) {
        console.error('Cloudflare Workers AI Extraction Error:', cfAiError);
      }
    } else if (backendUrl) {
      // Delegate to Hono Cloudflare Worker backend
      try {
        const delegateForm = new FormData();
        delegateForm.append('file', file);
        const resp = await fetch(`${backendUrl}/api/kewpa7/extract`, {
          method: 'POST',
          body: delegateForm,
        });
        if (resp.ok) {
          const resJson = await resp.json();
          return jsonResponse(resJson);
        }
      } catch (delegateError) {
        console.error('Hono backend Kewpa7 delegation failed:', delegateError);
      }
    }

    return jsonResponse(
      {
        success: false,
        message:
          'Pengekstrakan automatik gagal. Sila pastikan fail KEW.PA-7 mengandungi teks yang boleh dibaca atau isi maklumat secara manual.',
      },
      422
    );

  } catch (err: any) {
    console.error('KEW.PA-7 Extraction Route Error:', err);
    return jsonResponse(
      { success: false, message: 'Ralat semasa memproses fail KEW.PA-7: ' + err.message },
      500
    );
  }
}

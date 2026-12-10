# Cloudflare Workers Backend: Portal Pengurusan Aset Alih POLIKU

Backend serverless berprestasi tinggi berasaskan **Cloudflare Edge (Free Tier)** menggunakan rangka kerja **Hono v4**.

---

## 🛠️ Seni Bina Teknologi (Cloudflare Free Tier)

| Komponen Cloudflare | Peranan & Spesifikasi | Had Pelan Percuma (Free Tier) |
| --- | --- | --- |
| **Cloudflare D1** | Pangkalan data SQL Serverless (SQLite) untuk rekod lokasi, jadual 1PP AM 2.4, pegawai & log audit PBAC. | 5M bacaan/hari, 100k tulisan/hari, 5GB simpanan |
| **Cloudflare KV** | Storan *Key-Value* berkecepatan ultra tinggi di pinggir (*edge*) untuk tetapan sesi dan amaran audit. | 100k bacaan/hari, 1k tulisan/hari, 1GB data |
| **Cloudflare R2** | Storan fail/objek serasi S3 untuk arkib borang KEW.PA-7, KEW.PA-10, & KEW.PA-11 bertandatangan ($0 bayaran egress!). | 10 GB simpanan, 1M muat naik (Class A), 10M muat turun (Class B) |
| **Workers AI** | Model LLM/Vision terbuka (`@cf/meta/llama-3.1-8b-instruct`) untuk pengekstrakan borang & justifikasi kerosakan aset. | 10,000 Neurons/hari percuma |
| **Hono** | Rangka kerja Web moden ultra-pantas untuk laluan REST `/api/*`. | Bebas lesen (Open Source) |

---

## 🚀 Panduan Persediaan & Pelaksanaan Cloudflare

### Langkah 1: Log Masuk Cloudflare
```bash
npx wrangler login
```

### Langkah 2: Cipta Sumber Cloudflare (Sekali Sahaja)

1. **Cipta Pangkalan Data D1**:
   ```bash
   npx wrangler d1 create poliku-aset-d1
   ```
   *Salin `database_id` yang tertera dan masukkan ke dalam `backend/wrangler.jsonc`.*

2. **Jalankan Skema SQL ke D1**:
   * Untuk persekitaran tempatan (Local):
     ```bash
     npm run d1:migrate:local
     ```
   * Untuk persekitaran awan Cloudflare (Production):
     ```bash
     npm run d1:migrate
     ```

3. **Cipta Ruang Nama Cloudflare KV**:
   ```bash
   npx wrangler kv namespace create poliku-settings-kv
   ```
   *Salin `id` ruang nama KV ke dalam `backend/wrangler.jsonc`.*

4. **Cipta Baldi Cloudflare R2**:
   ```bash
   npx wrangler r2 bucket create poliku-aset-documents
   ```

---

## 💻 Pembangunan Tempatan (Local Development)

Jalankan pelayan Cloudflare Worker secara tempatan:
```bash
npm run worker:dev
```
Pelayan tempatan akan aktif pada: `http://localhost:8787`

---

## 🔗 Klien API Frontend

Frontend memanggil semua laluan `/api/*` melalui klien tunggal
[`lib/dataApi.ts`](../../lib/dataApi.ts) (`API_BASE_URL` daripada `lib/apiConfig.ts`),
dengan token sesi dihantar melalui `lib/authClient.ts`:

```typescript
import { dataApi } from '@/lib/dataApi';

// Senarai lokasi (memerlukan sesi)
const locations = await dataApi.locations.list();

// Tambah lokasi ke Cloudflare D1 (tiada koordinat GPS — peta guna imej kampus):
await dataApi.locations.create({
  kodRuang: 'MAK-JTMK-03',
  nama: 'Makmal AI & Edge Computing',
  jabatan: 'JTMK',
  bangunan: 'JKM1',
  aras: 'Aras 1',
});
```

---

## 🚢 Penerbitan ke Cloudflare Production

Sumber Cloudflare (D1, KV, R2) telah dicipta di bawah akaun **wilson@poliku.edu.my** dan ID-nya sudah dikonfigurasikan dalam `backend/wrangler.jsonc`.

```bash
npm run worker:deploy   # bersamaan `npm run deploy:backend` (versioned)
```

Setiap deploy menaikkan nombor binaan dalam `version.json` dan menandakan versi Cloudflare sebagai `v<versi>-build.<N>`. Untuk deploy penuh (backend + frontend), gunakan `npm run deploy` daripada root projek.

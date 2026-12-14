# Portal Pengurusan & Pemeriksaan Aset Alih Politeknik Kuching Sarawak (POLIKU)

Sistem pengurusan dan audit fizikal aset alih kerajaan (KEW.PA) berpandukan Pekeliling Perbendaharaan Malaysia (Tatacara Pengurusan Aset Alih Kerajaan).

## Seni Bina Sistem (Architecture)

- **Frontend**: React 19 (Vite SPA) dengan Tailwind CSS, Leaflet & OpenStreetMap, Lucide Icons
- **Backend Framework**: [Hono](https://hono.dev) (laluan REST `/api/*`)
- **Database**: Cloudflare D1 (Serverless SQLite, schema normalized to **3NF**)
- **State & Session Cache**: Cloudflare KV (`KV`)
- **Document & Media Storage**: Cloudflare R2 (`R2_BUCKET`)
- **AI Engine (100% Cloudflare Workers AI)**:
  - Document OCR / Multimodal: `@cf/meta/llama-3.2-11b-vision-instruct`
  - Extraction & Text Parsing: `@cf/meta/llama-3.1-8b-instruct`
  - *Free Tier: 10,000 Neurons / day*

### Penghuraian KEW.PA-7 (`POST /api/kewpa7/extract`)

Saluran paip tiga lapis — AI hanya digunakan apabila perlu:

1. PDF disimpan ke R2 (`kewpa7/…`) dan didaftarkan dalam `kewpa7_documents`.
2. **Teks PDF dibaca secara tempatan dengan pdf.js** ([`unpdf`](https://github.com/unjs/unpdf), berjalan dalam Worker) — percuma, pantas, deterministik. Tiada panggilan AI untuk PDF berteks.
3. **Heuristik regex** ([`backend/src/lib/kewpa7Text.ts`](backend/src/lib/kewpa7Text.ts)) menghurai Bahagian/Lokasi/Kod Lokasi, pegawai bertanggungjawab dan senarai aset.
4. Jika pdf.js gagal atau PDF tiada lapisan teks (imbasan/gambar), teks diambil melalui `AI.toMarkdown()` (Workers AI).
5. Jika heuristik gagal, `@cf/meta/llama-3.1-8b-instruct` menstruktur teks tersebut kepada JSON.
6. Jika semua gagal, respons `422 AI_STRUCTURE_FAILED` / `NO_TEXT` memulangkan `textLength` dan `diagnostic`.

Medan `source` pada respons menunjukkan lapisan yang digunakan, contoh
`pdf.js (tempatan) | Heuristik teks | R2 Storage` atau `Workers AI toMarkdown | @cf/meta/llama-3.1-8b-instruct | R2 Storage`.

Respons turut membawa `status` (`yakin` / `semak` / `kuarantin`), `issues[]` (kod isu, medan,
mesej) dan `parserVersion` daripada [`backend/src/lib/kewpa7Semakan.ts`](backend/src/lib/kewpa7Semakan.ts).
Modal muat naik memaparkan isu tersebut; bagi `kuarantin`, butang simpan **disekat** sehingga
pentadbir menandakan pengesahan — data ragu tidak masuk ke D1 secara senyap.

**Pegawai Bertanggungjawab** bagi setiap lokasi dipilih daripada **Direktori Pegawai** (julat ikut jabatan, jawatan diisi automatik) dan boleh dibiarkan kosong sehingga lantikan Penyelia Lokasi bagi ruang tersebut ditetapkan dalam Direktori Pegawai. Lokasi tanpa pegawai dipaparkan sebagai *Belum Dilantik*.

#### Pengekstrakan kod lokasi (KAW vs BGN)

Kod lokasi mempunyai dua bentuk, jadi pengekstrakan **tidak mengandaikan lima segmen**.
[`backend/src/lib/kodLokasi.ts`](backend/src/lib/kodLokasi.ts) menormalkan & mengesahkan kod
sebelum ia sampai ke borang:

| Bentuk | Contoh | Peraturan pengesahan |
| --- | --- | --- |
| **BGN** (bangunan) | `130101 / BGN / ALA / 01 / B01` | perlu `blok / aras / bilik`; segmen tambahan (cth. blok `D3/1`) dikekalkan |
| **KAW** (Luar Bangunan) | `130101 / KAW / 01`, `130101 / KAW / RUMAH PENGARAH` | satu segmen kawasan; **tiada** blok/aras |

- Kod mesti bermula dengan kod negeri/daerah/cawangan **6 digit** diikuti `BGN` atau `KAW`.
- Kod yang terpotong pada baris baharu disambung (cth. `130101 / KAW` + `01`, dan
  `… / JKM1 / 01` + `B04` → `… / JKM1 / 01 / B04`).
- Medan lain yang tersambung selepas kod (`Bahagian:`, `Tarikh:`, …) dipotong.
- Kod tidak sah (cth. `JKM/BGN`, `130101 / KAW` tanpa kod tempat) dipulangkan sebagai `''`
  dan muncul dalam `missingFields` — pentadbir mengisi sendiri, bukan menyimpan kod yang diteka.
- Prompt AI menyatakan kedua-dua bentuk dan melarang menukar `KAW` menjadi `BGN` (atau sebaliknya).

#### No. Siri Pendaftaran aset (label mesti betul)

[`backend/src/lib/kodAset.ts`](backend/src/lib/kodAset.ts) mengesahkan setiap baris aset:
**No. Siri Pendaftaran mesti bermula `KPT/PKS/H`, `KPT/PKS/I` atau `KPT/PKS/R`** (cth.
`KPT/PKS/H/07/13`). Awalan lain (cth. `KPM/...`) dan label model ditolak.

- Label jenama/model/spesifikasi (cth. `TV/SONY/BRAVIA`, `TYPE/YORK/24000`,
  `MOUNTED/ACSON/AWM15GN`, `OSCILLOSCOPE/GWINSTEK/GDS-2062`) **bukan** nombor pendaftaran —
  ia ditolak daripada senarai aset dan dilaporkan sebagai `ditolak`/`NO_SIRI_TIDAK_SAH`
  semasa semakan KEW.PA-7.
- `PUT /api/locations/:id/assets` mengabaikan baris tidak sah dan memulangkan
  `data.ditolak` + `contohDitolak`; jika **semua** baris tidak sah, permintaan ditolak
  (`400 NO_SIRI_SAH`) supaya aset sedia ada tidak dikosongkan.
- Semasa muat naik (`POST /api/kewpa7/extract`), baris yang No. Siri-nya bukan format
  `KPT/PKS/H|I|R` ditapis keluar sebelum dipaparkan; UI memaparkan bilangan dan contoh
  (`asetDiabaikan`) yang diabaikan. Prompt AI turut melarang label model sebagai No. Siri.

#### Susun atur borang sebenar (baris aset & blok tandatangan)

pdf.js (Worker) dan teks rata/`pdfplumber` menyusun baris secara berbeza, jadi heuristik
mengendalikan kedua-dua susunan:

| Keadaan | Contoh daripada borang | Peraturan |
| --- | --- | --- |
| Baris aset berpecah dua | `1. KPT/PKS/H/14/17 KERETA / MPV` + `CR - V 2.0L … (S/N: …) 27/06/2024` | tarikh penempatan dan sambungan keterangan diambil daripada baris berikutnya |
| Keterangan di atas baris kod | `KELENGKAPAN TIDUR / KATIL` + `5. KPT/PKS/I/11/279 01/03/2024` | baris di atas dipakai hanya jika baris kod tiada keterangan sendiri |
| Blok tandatangan dua lajur | `Nama : A Nama : B` + `Jawatan : X Jawatan : Y` | jawatan dipadankan mengikut lajur (indeks), bukan lajur pertama |
| Blok tandatangan satu lajur | `Nama : A` / `Jawatan : X` (berulang untuk pegawai kedua) | setiap pasangan Nama/Jawatan dibaca berturutan |

Baris tetap borang (tajuk medan, `Tandatangan`, `Nota`, `(a) Disediakan oleh`, `(b) Disahkan oleh`,
titik-titik tandatangan) dikecualikan supaya ia tidak menjadi keterangan aset. Pegawai
**"Disahkan oleh"** (penyelia lokasi) didahulukan dalam `pegawaiBertanggungjawabList`.

#### Pengekstrakan pukal (CLI) — `npm run kewpa7:extract`

Untuk migrasi/audit beratus borang, gunakan CLI yang **berkongsi penghurai dan peraturan semakan
yang sama** dengan Worker ([`scripts/kewpa7-extract.mjs`](scripts/kewpa7-extract.mjs) mengimport
[`backend/src/lib/kewpa7Text.ts`](backend/src/lib/kewpa7Text.ts) dan
[`backend/src/lib/kewpa7Semakan.ts`](backend/src/lib/kewpa7Semakan.ts)) — tiada laluan kedua yang
boleh menyimpang.

```bash
# folder (rekursif)
npm run kewpa7:extract -- --in "D:\borang-kewpa7" --out hasil-kewpa7

# fail tertentu
npm run kewpa7:extract -- --in "borang/a.pdf" --in "borang/b.pdf"

# gagal (kod keluar 2) jika ada rekod dikuarantin — sesuai untuk CI
npm run kewpa7:extract -- --in sample --fail-on-kuarantin
```

Output: satu JSON per PDF (struktur folder dikekalkan), `laporan.json` (ringkasan) dan
`laporan.csv` (satu baris per lokasi, sedia dibuka dalam Excel).

Setiap JSON juga menyimpan `sha256`, `parserVersion` dan `diekstrakPada` supaya hasil boleh
diulang dan dibandingkan (idempotensi). Folder hasil (`kewpa7-hasil-*/`) diabaikan oleh git
kerana ia mengandungi nama pegawai sebenar.

#### PDF imbasan (tiada lapisan teks) — OCR tempatan

PDF yang diimbas tidak mengandungi teks, jadi pengekstrakan berhenti pada `TIADA_LAPISAN_TEKS`.
Tambah `--ocr` untuk membaca imej **pada mesin pemanggil** (tiada dokumen dihantar ke pihak ketiga):

```bash
npm run kewpa7:extract -- --in "D:\borang-imbasan" --ocr
npm run kewpa7:extract -- --in "D:\borang-imbasan" --ocr --ocr-dpi 300 --ocr-maks-halaman 10
```

Laluan OCR: PDF → imej (pdfium, `pdf-to-img`) → teks (tesseract.js) → **penghurai yang sama**.
Data bahasa Melayu + Inggeris dibaca daripada `node_modules` (`@tesseract.js-data/msa|eng`)
melalui cache `node_modules/.cache/kewpa7-ocr`, jadi ia berjalan **tanpa internet**.

Hasil OCR **tidak pernah** `yakin`: isu `TEKS_OCR` ditambah kerana OCR boleh menyalahtafsir
aksara (cth. nombor bil `3.` dibaca `~~`). Ini disengajakan — teks OCR mesti disemak manusia.

#### Import hasil ke D1 — `npm run kewpa7:import`

```bash
# semak dahulu (tiada perubahan pada D1)
npm run kewpa7:import -- --in hasil-kewpa7

# import dokumen berstatus yakin & semak sahaja
npm run kewpa7:import -- --in hasil-kewpa7 --apply --only yakin,semak
```

Yang didaftarkan ialah **dokumen** dalam `kewpa7_documents` (bukan menulis semula lokasi/aset):
pentadbir kemudian memadankan dokumen dengan ruang melalui UI sedia ada.

| Perkara | Perlakuan |
| --- | --- |
| Id baris | `K7-CLI-<sha256 12 aksara>-<indeks lokasi>` — import dua kali mengemas kini baris yang sama |
| Satu PDF, banyak lokasi | satu baris setiap lokasi |
| Ruang yang sudah wujud | `location_id` dipautkan automatik melalui padanan `kod_ruang` |
| `r2_file_key` | `cli/<sha256>_<nama fail>` — dokumen import tiada dalam R2 |
| Status & isu | disimpan dalam `status` dan `issues_json` untuk penapisan/laporan SQL |

Pilihan lain: `--local` (D1 tempatan), `--persist-to <dir>` (folder keadaan D1 untuk CI),
`--keep` (kekalkan fail SQL), `--emit-sql` (cetak SQL ke stdout).

#### Kolum audit `kewpa7_documents`

Migrasi [`backend/migrations/2026-12-10-kewpa7-audit.sql`](backend/migrations/2026-12-10-kewpa7-audit.sql)
menambah `file_sha256`, `parser_version`, `status`, `issues_json`, `sumber_teks` dan `imported_at`.
Muatan melalui portal mengisi kolum ini terus (dengan `file_sha256` dikira dalam Worker), jadi
hasil lama boleh dibandingkan dengan penghurai baharu:

```sql
SELECT status, parser_version, COUNT(*) AS n
  FROM kewpa7_documents GROUP BY status, parser_version ORDER BY n DESC;
```

Setiap lokasi diberi status:

| Status | Maksud | Contoh pencetus |
| --- | --- | --- |
| `yakin` | tiada isu; selamat disimpan | semua medan & aset lengkap |
| `semak` | boleh dipakai tetapi perlu pandangan manusia | tarikh/keterangan hilang, tarikh masa depan, No. Siri berulang, penyelia belum dilantik, kod lokasi ditulis semula |
| `kuarantin` | jangan simpan tanpa pembetulan | kod lokasi tiada/tidak sah, tiada baris aset, PDF tiada lapisan teks |

Folder hasil (`kewpa7-hasil-*/`) diabaikan oleh git kerana ia mengandungi nama pegawai sebenar.

### Borang & jadual lokasi (`Direktori Lokasi`)

Kod ruang sebenarnya ialah **kod lokasi KEW.PA-7** penuh (`130101 / BGN / JKM1 / 01 / B09`) dan disimpan sedemikian dalam `locations.kod_ruang` (kunci unik). [`lib/kodLokasi.ts`](lib/kodLokasi.ts) memecahkan segmennya: kod ruang / kategori / **bangunan** / **aras** / bilik.

Kod lokasi mempunyai **dua bentuk** — borang menyediakan pemilih **Jenis Lokasi**:

| Jenis | Bentuk kod | Segmen | Bangunan | Aras |
| --- | --- | --- | --- | --- |
| **BGN** (Bangunan) | `130101 / BGN / JKM1 / 01 / B09` | 5 | `JKM1` | `Aras 1` |
| **KAW** (Luar Bangunan) | `130101 / KAW / 01` | 3 | — (tiada) | — (tiada) |

Bagi `KAW`, segmen ketiga ialah **kod tempat** (lokasi), bukan blok atau aras — setiap kod
(`... / KAW / 01`, `... / KAW / JSKK`) ialah **satu lokasi berasingan**. Luar bangunan disimpan tanpa
bangunan/aras (medan **Bangunan dikosongkan** dalam Direktori Lokasi) dan dikumpulkan di bawah
bangunan pseudo `BGN-KAW` — **Luar Bangunan (KAW)** — supaya `locations.building_id` (NOT NULL) kekal
sah tanpa mencipta bangunan palsu seperti `01` atau `JSKK`. Bangunan pseudo ini tidak dipin, tetapi
setiap lokasi luar bangunan boleh ditanda **pin lokasi sendiri** pada Peta Bangunan
(`locations.map_x` / `map_y`); Peta Visual Interaktif memaparkan pin tersebut dan
memfokuskan lokasi apabila diklik. Kategori ruangnya `Luar Bangunan` (`LUAR_BANGUNAN`).

| Medan | Sumber |
| --- | --- |
| Jenis Lokasi | **BGN** atau **KAW**; dikesan automatik daripada kod, boleh ditukar (kod dikemas kini) |
| Kod Lokasi KEW.PA-7 | Teks penuh; menampal kod penuh mengisi Bangunan (`JKM1`) dan Aras (`01` → `Aras 1`) automatik |
| Nama Lokasi | Daripada KEW.PA-7 atau taip manual |
| Bangunan / Blok, Aras / Tingkat | Satu-satunya medan fizikal yang disunting — disembunyikan untuk `KAW`; kategori ruang **tidak** ditanya |
| Pegawai Penjaga | Dropdown **Direktori Pegawai**; jawatan/emel/telefon baca-sahaja. Menyimpan ruang turut mencipta/menyelaraskan lantikan `PENYELIA_LOKASI` (skop `LOCATION`) |
| Bilangan aset | Baca-sahaja — `COUNT(assets)` bagi lokasi |
| Status pemeriksaan | Baca-sahaja — ditetapkan oleh jadual pemeriksaan |

Senarai aset KEW.PA-7 menyimpan **No. Siri Pendaftaran, Keterangan, Tarikh Penempatan, Status Fizikal** (dan kategori jika dikesan); tarikh penempatan dikekalkan daripada borang KEW.PA-7 sebagai sumber rujukan.

### Pegawai Bertanggungjawab daripada KEW.PA-7

`parseKewpa7Officers()` membaca pegawai daripada blok tandatangan borang:

- `(a) Disediakan oleh :` dan `(b) Disahkan oleh :` — dua lajur bersebelahan, jadi **satu baris teks
  boleh mengandungi dua pegawai** (`Nama : X Jawatan : Y Nama : Z Jawatan : W`); kedua-duanya diambil.
- Label nama lain (`Pegawai Bertanggungjawab:`, `Penyelia Lokasi`, `Nama Pegawai`, …) turut disokong.
- Penanda `Tandatangan`, `Nama`, `Jawatan`, `Disahkan/Disediakan` tidak boleh menjadi nama.
- Apabila kedua-dua blok wujud dan dua nama dijumpai, **(b) Disahkan oleh** dianggap Penyelia Lokasi
  dan didahulukan; pengguna boleh memadam nama yang tidak berkaitan sebelum menyimpan.

Medan bahagian borang dipetakan secara berlabel (`Label : nilai`), jadi **`Kod Lokasi` tidak akan mengisi
medan `Lokasi`**. Empat bentuk teks PDF disokong: bertitik tindih (`Lokasi : X`), **tanpa titik bertindih**
(`Lokasi  X`), nilai pada baris berikutnya, dan beberapa medan dimampatkan dalam satu baris.
Jika label `Lokasi` tetap tidak dijumpai, nama ruang diambil daripada baris bukan-label dalam blok kepala
borang (dengan senarai hitam tajuk seperti *Senarai Aset*, *Metadata*, *Page*).

**Diagnostik kegagalan:** bila `bahagian`/`lokasi`/`kodLokasi` kosong, respons memulangkan `missingFields`
dan `textPreview` (800 aksara teks PDF), dan borang memaparkan kotak merah dengan teks itu. Teks penuh
(3000 aksara) disimpan dalam `kewpa7_documents.extracted_json` di bawah kunci `_textSample` untuk siasatan.
Struktur `AI.toMarkdown()` ialah `# nama.pdf` → `## Metadata` → `## Contents` → `### Page 1` → kandungan;
baris metadata (`- PDFFormatVersion=…`) ditapis sebelum penghuraian.

| Medan KEW.PA-7 | Medan borang |
| --- | --- |
| `Bahagian :` | Bahagian (Jabatan / Unit) |
| `Lokasi :` | Lokasi |
| `Kod Lokasi :` | Kod Lokasi KEW.PA-7 |

Di borang muat naik:

| Keadaan | Tingkah laku |
| --- | --- |
| Nama ada dalam Direktori Pegawai | Dipadankan automatik (id, jawatan, emel, telefon); boleh terus disimpan tanpa lantik manual |
| Nama tiada dalam direktori | Ditanda **`NEW:<nama>`** — dipaparkan sebagai *"akan didaftarkan & dilantik PL"* |
| Menyimpan borang | Pegawai `NEW:` **didaftarkan automatik** (`POST /api/officers`) dengan nama pengguna & kata laluan sementara, kemudian dijadikan **Penyelia Lokasi (PL)** ruang itu |
| Pegawai sedia ada yang memegang jawatan lain | Dilantik **Pemantau (PMT)** bagi ruang itu — akses baca-sahaja (PIC KEW.PA-7), bukan PL; pegawai yang sudah PL/PMT mengekalkan peranannya |
| Selepas simpan | Kredensial dipaparkan **sekali sahaja** dalam panel pengesahan sebelum modal ditutup |

Pendaftaran menggunakan jabatan yang dipilih dalam borang (`Jabatan Carta Organisasi`) dan jawatan
yang diekstrak (contoh `PPAJ` → `PENOLONG_PEGAWAI_ASET`); jawatan tidak dikenali jatuh kepada
`Pensyarah / Pegawai Akademik`.

Jadual direktori memaparkan **Kod Lokasi**, Nama & Bangunan/Aras, Jabatan, **Penyelia Lokasi**, **Bil. Aset**, Status dan Tindakan. Lajur Kategori Ruang dibuang (penapis kategori dikekalkan) kerana kategori sudah terwakili oleh kod lokasi.

Penapis baris: **carian** (kod, nama, semua penjaga, blok), **Jabatan**, **Jenis Lokasi** (`Bangunan (BGN)` / `Luar Bangunan (KAW)`), **Bangunan / Blok**, **Aras**, **Status**, dan **Penyelia Lokasi**. Bangunan & Aras dilumpuhkan apabila `Luar Bangunan (KAW)` dipilih kerana kod KAW tiada blok/aras; senarai Aras mengecil mengikut Jabatan dan Bangunan yang dipilih.

#### Semak ruang yang belum ada penyelia

Penapis **Penyelia Lokasi** mempunyai tiga keadaan: **Semua (n)**, **Ada Penyelia (n)** dan
**Tiada Penyelia (n)**. Butang **Tiada Penyelia** menyenaraikan ruang yang belum dilantik Pegawai
Penjaga / Penyelia Lokasi; baris tersebut memaparkan lencana merah **Belum Dilantik** dalam lajur
*Penyelia Lokasi*, dan **Muat turun CSV** mengeksport senarai itu (penapis ikut serta) untuk tindakan
susulan. Kad KPI **Penjaga Ruang** juga boleh diklik untuk membuka penapis yang sama.

`v_locations_full` mengisi ruang tanpa penjaga dengan teks `'Belum Dilantik'` (bukan `NULL`), jadi
kiraan liputan menggunakan [`lib/penjagaLokasi.ts`](lib/penjagaLokasi.ts) — selaras dengan pemetaan
Worker dalam `backend/src/routes/locations.ts` — supaya ruang tersebut tidak tersilap dikira sudah
mempunyai penyelia.

**Lihat lokasi pada peta** dibuat dengan menekan **nama lokasi / bangunan** (ikon pin) — ia terus membuka
peta imej kampus pada bangunan berkenaan. Tiada koordinat GPS disimpan atau dipaparkan.

### Peta Bangunan & Blok (imej kampus)

Pentadbir Sistem memuat naik **imej peta kampus** (tangkapan satelit PNG/JPG/WEBP, maksimum 12 MB) di
**Tetapan → 4. Peta Kampus & Penandaan Bangunan**. Imej disimpan dalam R2 melalui
`POST /api/settings/campus-map`; dimensi imej disimpan dalam tetapan KV supaya nisbah aspeknya kekal.

Di **Direktori Lokasi → Peta Bangunan**, bangunan/blok ditanda terus pada imej itu:

| Alat | Kegunaan |
| --- | --- |
| **Pin** | Klik pada imej untuk meletakkan pin bangunan |
| **Kotak** | Seret pada imej untuk melukis kotak sempadan bangunan |

Kedudukan disimpan sebagai peratus (0–100) dalam `buildings.map_x/map_y/map_w/map_h`, jadi pin/kotak kekal
tepat pada sebarang saiz skrin. Nama bangunan di sini menjadi sumber lajur **Bangunan** direktori lokasi,
dan medan **Bangunan / Blok** borang lokasi mencadangkan bangunan berdaftar melalui `datalist`.
Jika imej belum dimuat naik, peta memaparkan kad arahan ke Tetapan (tiada peta luar/GPS).

Ruang dipautkan kepada bangunan melalui `locations.building_id` (bukan nama paparan). `ensureBuildingId`
memadankan **kod** bangunan dahulu kerana segmen bangunan KEW.PA-7 (cth. `BSA1`) ialah kod. Jika rekod
pendua wujud (cth. satu bangunan bernama `BSA1` daripada muat naik KEW.PA-7 dan satu lagi berkod `BSA1`
dengan nama penuh seperti *Bangunan Staf Akademik 1*), pin mungkin ditanda pada satu rekod manakala ruang
terpaut pada rekod yang lain. Peta Bangunan mengesan keadaan ini dan memaparkan amaran **“N ruang … masih
terpaut pada bangunan lain”** beserta butang **Pautkan ruang ke bangunan ini**
(`POST /api/buildings/:id/rooms`); selepas ruang dipindahkan, rekod pendua yang kosong boleh dipadam.

**Peta Visual Interaktif** (tab di Direktori Lokasi) turut menggunakan imej kampus yang sama — **tiada GPS
atau kebenaran lokasi peranti**. Ruang dikumpul di bawah bangunan mengikut `building_id` yang sama dengan
kiraan **Peta Bangunan** (nama hanya sandaran untuk rekod lama): warna kotak/pin mengikut status agregat
ruang (hijau = semua selesai, kuning = ada ruang sedang diperiksa, kelabu = belum mula), klik bangunan
untuk menapis senarai ruang, dan klik ruang untuk zum ke bangunan berkaitan. Bangunan yang mempunyai
ruang tetapi belum ditanda dipaparkan sebagai amaran beserta senarai nama.

**Butang KEW.PA-7 (ikon sahaja)** berada dalam lajur **Bil. Aset** = muat turun **CSV** senarai aset ruang itu (bukan PDF):
`Bil, No. Siri Pendaftaran, Keterangan Aset` — tiga lajur sahaja, mencukupi untuk **Daftar Pemeriksaan**
dalam Sistem Pengurusan Aset Alih. Sumber
`GET /api/locations/:id/assets`; pembina CSV di [`lib/assetCsv.ts`](lib/assetCsv.ts) (BOM UTF-8 supaya Excel
membaca aksara dengan betul). Untuk **jadual kumpulan aras asrama/kamsis**, CSV diambil daripada
`GET /api/schedules/:id/assets` yang menggabungkan aset **semua bilik** dalam bangunan + aras dan menambah
lajur **Lokasi** (`Bil, Lokasi, No. Siri Pendaftaran, Keterangan Aset`) supaya bilik asal setiap aset jelas.
Mengemas kini ruang dibuat melalui butang pensel
(**Kemaskini Maklumat Lokasi** → muat naik KEW.PA-7), yang turut menyimpan semula senarai aset.

**Bilangan aset** menjadi nyata kerana senarai aset KEW.PA-7 disimpan ke jadual `assets` melalui `PUT /api/locations/:id/assets` setiap kali borang KEW.PA-7 disimpan.

**Pegawai dilantik** disegerakkan **dua hala** dengan Direktori Pegawai — pilih yang mana-mana dahulu, kedua-duanya akan konsisten:

| Tindakan | Kesan |
| --- | --- |
| Daftar/kemaskini lokasi → pilih Pegawai Penjaga | Lantikan `PENYELIA_LOKASI` (skop `LOCATION`) dicipta; penjaga lama yang diganti **ditamatkan** (`[Diganti]`) |
| Tambah lantikan `PENYELIA_LOKASI` di Peranan & Lantikan | `v_locations_full` memaparkan pegawai itu sebagai **Pegawai Penjaga Ruang** |
| Tukar penjaga berulang kali | Idempoten — tiada lantikan bertindih |
| Padam lokasi | Lantikan ruang itu **ditamatkan** (`[Lokasi dipadam]`), sejarah kekal |

Selepas setiap mutasi (lantikan, lokasi, muat naik KEW.PA-7) aplikasi memuat semula direktori pegawai **dan** lokasi (`reloadFromD1`), jadi kedua-dua skrin tidak boleh menunjukkan keadaan lapuk.

### Satu sumber kebenaran untuk peranan

`role_assignments` ialah satu-satunya sumber kebenaran. Lajur warisan `officers.peranan`
**telah dibuang** oleh migrasi `2026-11-03-buang-officers-jawatan-peranan`; sebarang SQL yang
masih merujuknya akan gagal dengan `D1_ERROR: no such column: peranan`. Gunakan
`primaryRoleSql()` ([`backend/src/lib/roles.ts`](backend/src/lib/roles.ts)) atau
`derivePrimaryRole()` untuk label peranan:

- `resolveDisplayRole(roles, preferred)` — label dipaparkan hanya jika lantikan aktif menyokongnya;
  jika tidak, `derivePrimaryRole()` memilih mengikut keutamaan tetap
  (`PENTADBIR_SISTEM` → `KETUA_JABATAN` → … → `PEMERIKSA`). Diuji dalam
  [`backend/src/lib/roles.test.ts`](backend/src/lib/roles.test.ts).
- Dipakai pada `GET /api/officers` dan profil sesi (`/api/auth/login`, `/api/auth/me`), jadi label lapuk
  (cth. *Penyelia Lokasi* bagi ruang yang telah dipadam) tidak boleh muncul semula.
- `GET /api/officers` sentiasa dimuat semula apabila borang dibuka (tiada cache modul), supaya perubahan
  lantikan tidak meninggalkan label lama pada dropdown.
- Lantikan skop `LOCATION` ditolak `400 UNKNOWN_LOCATION` jika ruang tidak wujud; borang lantikan
  memaparkan amaran apabila belum ada lokasi berdaftar.

### Peranan & skop jabatan

| Tindakan | Pentadbir Sistem | KJ/KU, PPAJ/PPAU | Penyelia Lokasi |
| --- | --- | --- | --- |
| Daftar lokasi baharu | Semua jabatan | Jabatan sendiri sahaja | Tidak (`403 DEPARTMENT_FORBIDDEN`) |
| Kemaskini lokasi (termasuk penjaga & aset KEW.PA-7) | Semua jabatan | Jabatan sendiri sahaja | **Ruang yang diselia sahaja** |
| Padam lokasi | Ya | Tidak | Tidak |
| Daftar pegawai baharu (akaun + kredensial) | Ya | **Jabatan sendiri sahaja** (`403 DEPARTMENT_FORBIDDEN`) | Tidak (`403`) |
| Kemaskini maklumat pegawai (termasuk no. telefon penyelia) | Ya | **Jabatan sendiri sahaja** | Tidak (`403`) |
| Padam pegawai | Ya | Tidak | Tidak |
| Daftar pegawai ke direktori sahaja (tanpa akaun) | Ya | **Jabatan sendiri sahaja** (`POST /api/officers/directory`) | Tidak |
| Lantikan (Peranan & Lantikan) | Ya | Tidak | Tidak |
| Menu **Kitaran Pemeriksaan**, **Jejak Audit PBAC**, **Tetapan** | Ya | Disembunyikan + panel *Akses Ditolak* | Sama |
| `GET /api/audit-logs` | Ya | `403` | `403` |

Skop ditentukan oleh lantikan aktif `role_assignments` melalui
[`backend/src/lib/permissions.ts`](backend/src/lib/permissions.ts) dan disemak di pelayan, bukan hanya di UI:
lantikan skop `DEPARTMENT` memberi `departmentIds`, lantikan `PENYELIA_LOKASI` skop `LOCATION` memberi
`locationIds`. Menyimpan lokasi sedia ada memerlukan **salah satu** skop tersebut; mendaftar lokasi baharu
memerlukan skop jabatan. Padam lokasi dikunci kepada `scope.isAdmin`.

UI menyembunyikan tindakan yang tidak dibenarkan menggunakan
[`lib/manageScope.ts`](lib/manageScope.ts) (logik sama, sisi pelanggan): butang **Daftar Lokasi Baru**
dinyahdayakan tanpa skop jabatan, ikon pensel hanya muncul bagi ruang yang boleh dikemaskini oleh pengguna,
dan ikon tong sampah hanya untuk Pentadbir Sistem.

Bila PPAJ/PPAU menyimpan KEW.PA-7, nama pegawai yang tiada dalam direktori didaftarkan **tanpa akaun**;
Pentadbir Sistem menjana kata laluan kemudian.

### Muat naik semula = timpa data ruang (upsert ikut kod lokasi)

PPAJ/PPAU mengemas kini ruang dengan memuat naik KEW.PA-7 baharu. `POST /api/locations` melakukan
**upsert** berdasarkan `kod_ruang` (dinormalkan: huruf besar, ruang diabaikan):

| Keadaan | Tingkah laku |
| --- | --- |
| Kod belum wujud | Cipta ruang baharu |
| Kod sudah wujud | **Kemaskini** ruang itu — `id` dikekalkan, nama/bangunan/aras/jabatan **ditimpa**. Status pemeriksaan & `tarikh_terakhir_diperiksa` **tidak** disentuh |
| Senarai aset | **Selaras diff** (`PUT /api/locations/:id/assets`): no. siri sama + medan sama → **dilangkau**; medan berubah → **dikemas kini** (id aset dikekalkan); tiada dalam D1 → **ditambah**; tiada dalam KEW.PA-7 → **dipadam** |
| Penyelia | Diselaraskan jika KEW.PA-7 mengandungi senarai pegawai; yang tiada dalam PDF baharu **ditamatkan** (`[Diganti]`). Jika tiada pegawai dikesan, penyelia sedia ada **dikekalkan** |
| Dokumen KEW.PA-7 | Setiap muat naik disimpan sebagai versi; `PUT /api/kewpa7/documents/link` memautkannya kepada lokasi |

KEW.PA-7 ialah **sumber benar** bagi data ruang, penyelia dan senarai aset. Bila pengguna menyunting ruang
tanpa memuat naik KEW.PA-7 baharu, senarai aset sedia ada **tidak** disentuh; sebaik KEW.PA-7 baharu
dimuat naik, senarai aset diselaraskan dengan PDF tersebut (aset yang tiada dalam PDF dipadam).

Respons simpanan memulangkan kiraan `{ ditambah, dikemasKini, sama, dipadam }` dan dipaparkan dalam toast
(*"12 aset (3 baharu, 2 dikemas kini, 7 tidak berubah, 0 dipadam)"*). Baris aset yang tidak berubah
**tidak ditulis semula**, jadi `assets.id` (dirujuk oleh `inspection_reports.asset_id`) kekal.

#### Ringkasan perubahan data

Sistem mengemas kini data mengikut perbezaan (bukan menyimpan semula semua). Selepas setiap simpanan,
respons membandingkan data baharu dengan D1 dan memulangkan ringkasan:

| Sumber | Dikira sebagai perubahan |
| --- | --- |
| Aset | `ditambah + dikemasKini + dipadam > 0` |
| Penyelia (`location_custodians` + lantikan `PENYELIA_LOKASI`) | `ditambah + dikemasKini + dipadam > 0` |

- Ada perubahan → toast **"… data dikemas kini — 12 aset (3 baharu, 2 dikemas kini, 7 sama, 0 dipadam);
  penyelia: 1 baharu, …"**, dan nota yang sama pada baris lokasi dalam panel status PDF berbilang lokasi.
- Tiada perubahan (`sama` sahaja) → **"tiada perubahan data …"**.
- Penjaga diselaraskan secara **diff**: pegawai sama tidak ditulis semula (`location_custodians.id` kekal),
  pertukaran Utama/Pembantu dikemas kini, pegawai baharu ditambah, pegawai yang tiada ditamatkan
  lantikannya (sejarah kekal).

API menyertakan `changes: { ditambah, dikemasKini, dipadam, sama }` pada respons `POST/PUT /api/locations`
untuk klien lain (cth. skrip) membuat semakan yang sama.

Borang memaparkan banner **"Ruang ini sudah wujud … data aset & penyelia akan ditimpa"** apabila kod
sepadan (respons `extract` memulangkan `matchedLocation`), dan butang simpan bertukar kepada
**Kemaskini Ruang (Timpa Data Lama)**.

Jadual Pemeriksaan tidak lagi menyimpan penjaga/bilangan aset sendiri: ruang dipilih daripada
Direktori Lokasi dan nilai tersebut dipaparkan baca-sahaja.

## Sumber Data (Tiada Data Contoh)

Sistem ini **tidak mengandungi data contoh/mock**. Semua rekod operasi (pegawai, lokasi, jadual pemeriksaan, aset, log audit, dokumen KEW.PA-7) dibaca dan disimpan melalui API Hono ke Cloudflare D1, dan bermula kosong sehingga pengguna mendaftarkannya melalui UI.

Yang kekal disemai dalam `backend/schema.sql` hanyalah **data rujukan sistem** yang diperlukan untuk integriti rujukan (foreign key):

- `departments` — carta organisasi & pasangan pemeriksaan silang PBAC
- `buildings`, `room_categories`, `inspection_statuses`, `asset_categories` — jadual rujukan 3NF

## Halaman Utama Awam & Log Masuk

Pengguna yang belum mempunyai sesi dibuka dengan halaman utama (`components/LandingPage.tsx`) yang mengandungi hero ringkasan portal, kad **log masuk nama pengguna + kata laluan**, ringkasan ciri, aliran kerja dan rujukan KEW.PA. Selepas log masuk, aplikasi memaparkan shell portal seperti biasa (sidebar + tab).

### Aliran log masuk

1. **Nama pengguna** ialah e-mel rasmi pegawai (`nama.pegawai@poliku.edu.my`) atau bahagian sebelum `@` (`nama.pegawai`).
2. Pengesahan berlaku pada **Worker** (`POST /api/auth/login`), bukan di pelayar. Kata laluan disimpan sebagai hash **PBKDF2-SHA256** bergaram dalam jadual `officer_credentials`; hanya hash dan garam disimpan.
3. Sesi menggunakan **token HS256 bertandatangan** (8 jam) yang dihantar sebagai `Authorization: Bearer <token>`. Token disimpan dalam `sessionStorage` (`ejas_auth_token`) — dikosongkan apabila tab ditutup — dan setiap permintaan API disahkan oleh middleware `requireAuth` (`backend/src/middleware/auth.ts`).
3b. **Sesi tunggal + log keluar automatik** (lihat di bawah): setiap log masuk menjana id sesi (`sid`) baharu dalam token dan menyimpannya pada `officers.current_session_id`. Permintaan daripada token lama ditolak (`401 SESSION_REVOKED`), dan sesi tamat selepas **30 minit tiada aktiviti** (`401 SESSION_IDLE`).
4. **Tiada pendaftaran sendiri.** `POST /api/auth/register` dan `/activate` memulangkan `403 SELF_REGISTRATION_DISABLED`. Akaun hanya dicipta oleh `PENTADBIR_SISTEM` melalui **Direktori Pegawai → Daftar Pegawai Baru** (`POST /api/officers`, `requireRole('PENTADBIR_SISTEM')`).
5. Semasa pendaftaran, Worker menjana **nama pengguna** daripada nama penuh (`lib/credentials.ts` → `mohd.fadzli`, `mohd.fadzli2`, …) dan **kata laluan sementara 14 aksara** (huruf besar/kecil, digit, simbol; tanpa aksara mengelirukan). Kredensial dipaparkan **sekali sahaja** kepada pentadbir untuk diserahkan kepada pegawai.
6. Kata laluan boleh dijana semula oleh pentadbir melalui **Kad Profil Pegawai → Jana Kata Laluan** (`POST /api/officers/:id/credentials`); kata laluan lama terus tidak sah.
7. **Tukar kata laluan wajib**: pendaftaran/pengesahan semula menetapkan `credential_flags.must_change = 1`. Semasa log masuk, Worker memulangkan `mustChangePassword: true`; UI memaparkan tetingkap **Tukar Kata Laluan Sementara** yang tidak boleh ditutup. Worker turut menyekat semua tulisan API (`403 PASSWORD_CHANGE_REQUIRED`) kecuali `POST /api/auth/password` sehingga kata laluan ditukar.
8. Kata laluan boleh ditukar bila-bila masa melalui **Profil → Tukar Kata Laluan** (`POST /api/auth/password`).
9. Butang **Teruskan sebagai pelawat** membenarkan akses baca-sahaja (`GET` kekal terbuka); sebarang tindakan yang menulis data akan membawa kembali ke halaman log masuk.

### Sesi tunggal & log keluar automatik

- **Satu peranti sahaja**: `POST /api/auth/login` menjana `sid` (UUID) dan menulis `officers.current_session_id`. `requireAuth` menolak token yang `sid`-nya tidak sepadan (`401 SESSION_REVOKED` — "akaun log masuk pada peranti lain"). Log masuk baharu pada peranti kedua menamatkan sesi peranti pertama pada permintaan/heartbeat berikutnya (≤ 5 minit).
- **Melahu 30 minit**: klien menetapkan semula pemasa pada interaksi pengguna (pointer/keys/scroll/touch/mousemove) dan menyemak `visibilitychange` apabila tab kembali aktif; Worker turut menolak sesi yang `last_active_at` lebih 30 minit (`401 SESSION_IDLE`).
- **Denyut sesi**: `POST /api/auth/heartbeat` (setiap 5 minit semasa tab aktif) mengemas kini `last_active_at` dan mengesan sesi yang diambil alih.
- **Log keluar**: `POST /api/auth/logout` membersihkan `current_session_id` supaya token yang disalin tidak boleh digunakan selepas log keluar. Jana semula/tetap semula kata laluan oleh pentadbir turut membatalkan sesi sedia ada.
- Mesej tamat sesi dipaparkan pada halaman log masuk: sesi diambil alih peranti lain, tamat kerana melahu, atau token tidak sah.

### Konfigurasi rahsia token (WAJIB)

Token ditandatangan menggunakan `JWT_SECRET` (minimum 16 aksara). Tanpa rahsia ini Worker memulangkan
`503 AUTH_NOT_CONFIGURED` untuk semua tulisan.

```bash
# Pengeluaran (Cloudflare)
npx wrangler secret put JWT_SECRET --config backend/wrangler.jsonc

# Pembangunan tempatan: buat fail backend/.dev.vars (tidak di-commit)
JWT_SECRET="<32 bait rawak>"
AUTH_ITERATIONS="25000"   # pilihan; lalai 25,000 demi had CPU Workers Free
```

`AUTH_ITERATIONS` boleh dinaikkan (cth. 100000) jika worker menggunakan had CPU yang lebih tinggi.

## PBAC: Peranan & Lantikan (Role Assignments)

Peranan **tidak** disimpan sebagai atribut tetap pengguna. Satu pegawai boleh memegang beberapa
peranan serentak, setiap satu dengan skop dan tempoh sendiri (`role_assignments`).

| Jadual | Kandungan |
| --- | --- |
| `roles` + `role_category` | Kamus peranan dua dimensi: **JAWATAN** — `KETUA_JABATAN`, `KETUA_PROGRAM`, `PEGAWAI_ASET`, `PENOLONG_PEGAWAI_ASET`, `PENYELIA_LOKASI`, `PENSYARAH`; **LANTIKAN** — `PEMERIKSA` (24 bulan), `PENTADBIR_SISTEM`, `PELAWAT` (pengurusan tertinggi, baca-sahaja global) |
| `role_assignments` | Satu baris per lantikan: `officer_id`, `role_id`, `scope_type` (`GLOBAL`/`DEPARTMENT`/`LOCATION`), `scope_id`, `valid_from`, `valid_to`, `status` |
| `inspection_cycles` | Kitaran pemeriksaan dengan `mode` (`SEHALA` / `TIMBAL_BALIK`) dan `snapshot_at` |
| `inspection_assignments` | Kolam lokasi layak bagi setiap kitaran; `inspector_id` diisi apabila slot dituntut |

### Peraturan lantikan

- **PELAWAT** (Pengarah / Timbalan Pengarah) ialah peranan baca-sahaja global: dashboard (gauge
  pemeriksaan A–F + ringkasan daftar aset) dan kompilasi Pra-JKPAK sahaja. Akaun kekal individu
  untuk jejak audit; menu operasi (jadual, kitaran, audit, tetapan) disembunyikan.
- **Tempoh (tenure):** `PEMERIKSA` lalai **24 bulan** (`valid_to = valid_from + 24 bulan`); peranan lain
  `NULL` (sehingga ditamatkan).
- **Semakan aktif** menggunakan tarikh rujukan, bukan `now()`:
  `valid_from <= :date AND (valid_to IS NULL OR valid_to >= :date) AND status = 'AKTIF'`.
- **Pembaharuan = baris baharu.** Menamatkan lantikan tidak memadam rekod (`status = 'DITAMATKAN'`),
  jadi sejarah kekal untuk audit.
- **Migrasi automatik:** semasa migrasi, `officers.peranan` disalin ke `role_assignments` dengan id
  deterministik (`RA-MIG-<officer>-<role>`), termasuk Penyelia yang diskop ke ruang daripada `location_custodians`.

### Endpoint

| Laluan | Kebenaran |
| --- | --- |
| `GET /api/roles` | Awam |
| `GET /api/role-assignments?officerId=\|email=\|roleId=\|status=` | Awam |
| `POST /api/role-assignments` | Perlu token + peranan `PENTADBIR_SISTEM` |
| `PUT /api/role-assignments/:id` (`{"action":"end"}` / `{"action":"renew"}`) | Perlu token + peranan `PENTADBIR_SISTEM` |

> Lantikan baharu bagi pegawai yang didaftarkan melalui UI dicipta secara automatik
> (`assignDefaultRoleForOfficer`). Peranan berskop `LOCATION` bermula dengan skop jabatan sehingga
> pentadbir menetapkan ruang sebenar.

### Capaian berkesan (enjin kebenaran)

`backend/src/lib/access.ts` memetakan **(peranan × skop × tempoh)** kepada senarai kebenaran yang
boleh diaudit — satu sumber untuk UI dan semakan pada Worker:

- `PERMISSION_CATALOG` — 16 kebenaran bernama (`lokasi.urus`, `jadual.tuntut`, `pemeriksaan.sah`, …)
  dikelompokkan mengikut modul: Lokasi, Jadual, Pemeriksaan, Pegawai, Pentadbiran, Laporan.
- `ROLE_PERMISSIONS` — pemetaan peranan → kebenaran, selaras dengan semakan sebenar
  (`LOCATION_MANAGER_ROLES`, `bolehUrusPegawaiJabatan`, `evaluateVerification`, `requireRole(...)`).
- `BASE_PERMISSIONS` — kebenaran asas semua pengguna log masuk (lihat direktori lokasi, jadual, laporan).
- `resolvePermissions(roles)` — fungsi tulen, diuji tanpa pangkalan data (`access.test.ts`).
- `resolveAccess(db, officerId)` — membaca pegawai + lantikan aktif, memulangkan peranan, skop
  (GLOBAL / JABATAN / LOKASI) dan kebenaran berserta peranan punca (`melalui`).

| Laluan | Kebenaran |
| --- | --- |
| `GET /api/officers/:id/access` | Perlu token; Pentadbir Sistem, PPAJ/PPAU jabatan berkenaan, atau pegawai itu sendiri |

UI: **Direktori Pegawai → Lihat Profil Lengkap → Capaian Berkesan (PBAC)** memaparkan skop dan
kebenaran (hijau = diberi lantikan, kelabu = kebenaran asas). Barisan penapis **Capaian PBAC** pada
jadual utama menapis mengikut Pentadbir Sistem / Pegawai Pemeriksa / Penyelia Lokasi / Tiada lantikan /
lantikan bakal luput (≤ 60 hari).

## Pelaksanaan Tugasan Pemeriksaan (PBAC Enforcement)

### Pendaftaran jadual: ruang + siri sahaja (3 sukuan)

PPAJ/PPAU hanya memilih **ruang jabatan sendiri** dan **Siri 1/2/3**. Medan lain diurus oleh pihak lain:

| Perkara | Siapa yang isi | Nota |
| --- | --- | --- |
| Ruang + Siri | PPAJ/PPAU (atau Pentadbir Sistem) | `POST /api/schedules` menerima `{ lokasiId, siri, catatan? }` sahaja |
| Tarikh mula/tamat | **Penyelia Lokasi** ruang itu (atau pentadbir) | Lalai = bulan siri dalam takwim; `PUT /api/schedules/:id` disekat `403 DATE_FORBIDDEN` bagi peranan lain dan `400 OUT_OF_SIRI_WINDOW` jika tarikh keluar julat siri |
| Pegawai pemeriksa | **Pemeriksa sendiri** (self-assign) | Slot `pemeriksa1_id`/`pemeriksa2_id` kekal `NULL` sehingga `POST /api/schedules/:id/claim`. Status jadual bertukar ke **Sedang Dijalankan** hanya apabila **kedua-dua** slot dituntut. |
| KEW.PA-11 | Pemeriksa | Dimuat naik ke **Cloudflare R2** (`POST /api/storage/upload`, `kewpa11_r2_key`); status jadual bertukar ke **Selesai** secara automatik pada pelayan |

**Paparan laporan:** mengisi/mengubah laporan KEW.PA-11 hanya untuk **Pegawai Pemeriksa yang ditugaskan**
(atau Pentadbir Sistem, disemak di Worker melalui `POL_INSPECTION_TASK_ASSIGNMENT`). Pengguna lain yang
menekan butang KEW.PA-11 mendapat paparan **baca-sahaja** — pecahan status A–F, rekod dokumen Ada/Tiada
beserta no. rujukan, cadangan pemeriksa, tarikh hantar, dan pautan **PDF di R2** (jika sudah dimuat naik).
| Kategori aset | Sistem | sentiasa `Semua (Harta Modal & Aset Bernilai Rendah)` |

Paparan senarai jadual turut membantu pemeriksa:

- **Lokasi pada peta** — ruang dipetakan melalui bangunan pada imej peta kampus (tiada koordinat GPS).
- **Senarai pegawai bertanggungjawab** — semua pegawai dalam `location_custodians` ruang itu dipaparkan
  bertindan (nama + telefon) selaras Direktori Lokasi; jika tiada custodian, Penyelia Lokasi daripada
  lantikan `PENYELIA_LOKASI` digunakan sebagai sandaran.
- **CSV Aset** di lajur *Kategori & Kuantiti* — memuat turun senarai aset jadual
  (`Bil, No. Siri Pendaftaran, Keterangan Aset`) daripada `GET /api/schedules/:id/assets`, supaya
  pemeriksa boleh memilih aset untuk **Daftar Pemeriksaan** tanpa membuka Direktori Lokasi.
  Bagi jadual kumpulan aras asrama/kamsis, endpoint itu menggabungkan aset **semua bilik** dalam
  bangunan + aras dan menambah lajur **Lokasi** supaya bilik asal setiap aset diketahui.
- **Cetak Jadual** — membuka **pratonton dalam SPA** (bukan tab baharu) bagi dokumen KEW.PA-10
  (Bil, No. Rujukan, Jabatan & Lokasi, **Siri**, Kategori & Unit, Tarikh Rancangan, Pemeriksa, Status)
  dengan butang **Cetak**; CSS cetakan menyembunyikan chrome modal supaya dokumen tidak terpotong.
  Butang *Cetak Kertas Pembentangan* dalam Kompilasi Pra-JKPAK menggunakan pratonton yang sama.
- **Tugasan Saya** — penapis gabungan: satu angka bagi jadual yang saya menjadi **Pemeriksa 1/2**
  *atau* ruang yang saya selia sebagai **Penyelia Lokasi** (jadual yang saya pemeriksa bagi ruang sendiri
  dikira sekali sahaja). Penyeliaan merangkumi **mana-mana** pegawai dalam `location_custodians` ruang itu,
  bukan hanya penyelia utama. Padanan menggunakan **e-mel** (nama hanya sandaran apabila medan e-mel pada
  jadual kosong). Logik di [`lib/tugasanSaya.ts`](lib/tugasanSaya.ts) (diuji); `penjagaSenarai` pada
  `v_schedules_full` membawa `nama||telefon||emel` untuk tujuan ini.

Kekangan yang dikuatkuasakan:

- **Satu ruang = satu jadual per sesi** — indeks unik `(session_id, location_id)`; cubaan kedua
  dipulangkan `409 ALREADY_SCHEDULED` bersama siri/kod sedia ada. UI hanya menyenaraikan ruang yang
  belum dijadualkan.
- **Tarikh mesti dalam siri**: julat siri = sebulan penuh bulan takwim
  (`Tempoh Pemeriksaan Sukuan N` → bulan dalam catatan/tarikh), lalai Mac/Jun/September. Semasa daftar,
  `tarikh_mula`/`tarikh_tamat` diisi dengan julat penuh bulan itu; Penyelia Lokasi boleh
  melaraskannya **dalam julat yang sama sahaja** (`400 OUT_OF_SIRI_WINDOW` jika keluar).
  Logik dikongsi: [`backend/src/lib/takwimSiri.ts`](backend/src/lib/takwimSiri.ts) dan
  [`lib/siriPemeriksaan.ts`](lib/siriPemeriksaan.ts) (kedua-duanya diuji).
- `siri` mesti 1, 2 atau 3 (`400 INVALID_SIRI`); bulan setiap siri dibaca daripada takwim
  (`Tempoh Pemeriksaan Sukuan N`), dengan lalai Mac/Jun/September.
- Borang memaparkan **anggaran sasaran**: bilangan ruang jabatan, ruang siri semasa yang sudah
  dijadualkan, baki ruang dan sasaran akhir **100%**; siri yang paling sedikit ruang dicadangkan
  secara lalai ([`lib/siriPemeriksaan.ts`](lib/siriPemeriksaan.ts)).
- Skop jabatan disemak: PPAJ/KJ hanya untuk ruang jabatannya (`403 DEPARTMENT_FORBIDDEN`).

Migrasi `backend/migrations/2026-10-30-schedule-siri.sql` (dijalankan automatik oleh
`scripts/deploy.mjs` apabila lajur `siri` belum wujud) membina semula jadual dengan
`tarikh_mula`, `tarikh_tamat`, `pemeriksa1_id` dan `pemeriksa2_id` boleh `NULL`.

### Peraturan pelaksanaan

| Tindakan | Syarat (disemak pada Worker) |
| --- | --- |
| Tuntut slot pemeriksa (`POST /api/schedules/:id/claim`) | Lantikan `PEMERIKSA` aktif hari ini **dan** meliputi tempoh pemeriksaan |
| | Bukan Penyelia Lokasi ruang/jabatan itu, bukan Penolong Pegawai Aset jabatan itu, bukan penjaga ruang (KEW.PA-7) |
| | Mod silang (`enforceCrossInspection`) → jabatan pemeriksa mesti berbeza |
| | Slot belum dipegang pemeriksa bertauliah lain; pegawai belum memegang slot lain |
| Kemas kini laporan / KEW.PA-11 (`PUT /api/schedules/:id`) | Mesti pemeriksa yang ditugaskan bagi jadual itu **dan** lantikan masih aktif || Tukar nama pemeriksa pada jadual | Hanya melalui tuntutan slot atau oleh `PENTADBIR_SISTEM` |

### Jawatan vs Lantikan (dua dimensi)

| Dimensi | Maksud | Kardinaliti | Tempoh | Disimpan di |
| --- | --- | --- | --- | --- |
| **Jawatan** | Jawatan hakiki mengikut carta organisasi (HR) | 1 pegawai = **1** | Kekal (`valid_to = NULL`) sehingga ditukar | `role_assignments` (skop `DEPARTMENT`) |
| **Lantikan** | Kuasa bertempoh yang diberi oleh Pengelola | 1 pegawai = **0…n** | Ada `valid_from`/`valid_to` | `role_assignments` |

**Jawatan:** `Ketua Jabatan / Unit (KJ/KU)`, `Ketua Program (KP)`, `Pegawai Aset (PA)`,
`Penolong Pegawai Aset Jabatan/Unit (PPAJ/PPAU)`, `Penyelia Lokasi (PL)`,
`Pensyarah / Pegawai Akademik` (lalai bagi staf akademik tanpa jawatan pentadbiran).

**Lantikan:** `Pegawai Pemeriksa (PP)` — 24 bulan; `Pentadbir Sistem` — global.

Tiga invarian yang menghalang kekeliruan:

1. **Jawatan bukan akses.** Jawatan hanya *input* kepada polisi konflik
   (`ASSET_OFFICER_CONFLICT`, `SUPERVISES_LOCATION`).
2. **Hanya lantikan memberi akses.** Semua gerbang tindakan menyemak `role_assignments`
   yang sah pada tarikh berkenaan — bukan lajur `officers.peranan` (sudah dibuang).
3. **PP ialah lantikan, bukan jawatan.** `POST /api/officers` menolak `PEMERIKSA` dengan
   `400 APPOINTMENT_REQUIRED`; lantikan dibuat melalui *Peranan & Lantikan*.

### Pegawai berbilang peranan (contoh PPAJ + Penyelia Lokasi + Pemeriksa)

Satu pegawai boleh memegang **lebih daripada satu** peranan serentak. Kesemuanya disimpan sebagai baris
berasingan dalam `role_assignments`; tiada lajur ringkasan pada `officers` (sudah dibuang), jadi label
paparan diterbitkan melalui `primaryRoleSql()` / `derivePrimaryRole()`.

| # | Peranan | Kategori | Skop | Tempoh |
| --- | --- | --- | --- | --- |
| 1 | `PENOLONG_PEGAWAI_ASET` | JAWATAN (utama) | `DEPARTMENT` = JTMK | kekal |
| 2 | `PENYELIA_LOKASI` | JAWATAN | `LOCATION` = MK-01 (satu baris per ruang) | kekal |
| 3 | `PENYELIA_LOKASI` | JAWATAN | `LOCATION` = MK-02 | kekal |
| 4 | `PEMERIKSA` | LANTIKAN | `GLOBAL` | 24 bulan |

Cara menetapkan:

1. **Peranan & Lantikan → Tambah Peranan** — pilih peranan (berkumpulan Jawatan / Lantikan), skop
   (`DEPARTMENT` atau `LOCATION`), dan tempoh. Untuk peranan jawatan, tandakan
   *"Jadikan jawatan utama"* untuk menandakan jawatan utama bagi paparan.
2. **Direktori Pegawai** — lajur jawatan memaparkan lencana `+ N` bagi peranan tambahan
   (contoh `+ PL MK-01`, `+ PP`); kad profil menyenaraikan semua peranan dengan skop & tarikh luput.
3. **Jadikan Utama** — butang pada kad profil (atau `PUT /api/officers/:id/primary-role`) menukar
   jawatan utama; ia memerlukan lantikan aktif bagi peranan itu (`409 ASSIGNMENT_REQUIRED`).

Kesan kepada pemeriksaan (dikira oleh `lib/conflicts.ts`, merentas **semua** peranan aktif):

- PPAJ bagi JTMK → `ASSET_OFFICER_CONFLICT` untuk semua ruang JTMK.
- Penyelia Lokasi MK-01/MK-02 → `SUPERVISOR_CONFLICT` untuk ruang tersebut sahaja.
- Penjaga ruang KEW.PA-7 → `CUSTODIAN_CONFLICT`.
- Ruang jabatan pasangan yang tidak diselia → dibenarkan.
Contoh gabungan: `Pensyarah + PP` → boleh memeriksa; `PPAJ/PPAU + PP` → boleh memeriksa tetapi
tersekat pada jabatan sendiri; `Penyelia Lokasi + PP` → tersekat pada lokasi sendiri;
`Ketua Jabatan` tanpa PP → tidak memeriksa tetapi boleh mengesahkan laporan.

### Tarikh luput lantikan

- Lantikan `PEMERIKSA` lalai **24 bulan**. Selepas tamat, tuntutan slot dan penghantaran laporan
  ditolak dengan mesej yang menyatakan tarikh tamat, cth.
  `Lantikan Pegawai Pemeriksa anda telah tamat pada 2028-10-29. Sila mohon pembaharuan lantikan…`
- Pembaharuan dibuat oleh pentadbir melalui `PUT /api/role-assignments/:id` (`{"action":"renew"}`) —
  baris baharu dicipta, baris lama ditutup (sejarah kekal).
- `GET /api/auth/me` memulangkan `appointment` (`validTo`, `daysRemaining`, `activeToday`) untuk
  amaran awal dalam UI (modal tuntutan memaparkan baki hari dan menyahdayakan butang jika tamat).

### Kod penolakan

`NO_APPOINTMENT`, `APPOINTMENT_EXPIRED`, `PERIOD_NOT_COVERED`, `SUPERVISOR_CONFLICT`,
`ASSET_OFFICER_CONFLICT`, `CUSTODIAN_CONFLICT`, `CROSS_DEPARTMENT_REQUIRED`, `SLOT_TAKEN`,
`ALREADY_ASSIGNED` — dipulangkan dalam `codes[]` bersama `reasons[]`, dan direkodkan ke
`pbac_audit_logs` (PERMIT/DENY + `actedAsRole` + `reason`).

### Status Pemeriksaan Lokasi (4 keadaan)

Direktori Lokasi memaparkan satu lajur **Status Pemeriksaan** dengan empat keadaan
(`lib/statusLokasi.ts`):

| Keadaan | Maksud | Diterbitkan daripada |
| --- | --- | --- |
| **Belum Daftar** | Ruang wujud dalam direktori tetapi **belum didaftarkan** dalam mana-mana jadual pemeriksaan | tiada `jadualId` |
| **Belum Mula** | Sudah berjadual, pemeriksaan fizikal belum bermula | `inspection_statuses` = Belum Mula |
| **Sedang Dijalankan** | Sebahagian aset ruang sudah diperiksa | `inspection_statuses` = Sedang Dijalankan |
| **Selesai Pemeriksaan** | Semua aset ruang selesai diperiksa | `inspection_statuses` = Selesai |

Peratus KPI (Selesai / Sedang / Belum Mula) dikira **hanya ke atas lokasi berjadual**; lokasi
**Belum Daftar** dipaparkan sebagai kad berasingan (merah) dan tidak menjejaskan peratus. Penapis
status, kad KPI dan eksport CSV semuanya menggunakan keadaan yang sama.

## Skrin Pentadbir: Direktori Pegawai (termasuk Peranan & Lantikan)

**Semua pengurusan pengguna dan lantikan berada dalam satu skrin: *Direktori Pegawai*** — satu jadual
CRUD, tanpa sub-tab berasingan.

### Pendaftaran sebagai staf, peranan ditanda kemudian

`POST /api/officers` menerima permintaan **tanpa** `role`: pegawai disimpan sebagai staf dan **tiada
lantikan automatik**. Paparan direktori menunjukkan **“Belum Dilantik”** (bukan lagi
“Pensyarah / Pegawai Akademik” sebagai lalai) supaya staf pentadbiran juga terwakili.

Jadual `officers` **tidak lagi mempunyai lajur `jawatan` mahupun `peranan`** — kedua-duanya dibuang
daripada D1 (migrasi `2026-11-03-buang-officers-jawatan-peranan.sql`). Peranan hanya dalam
`role_assignments`, dan label paparan diterbitkan oleh `primaryRoleSql()` di
`backend/src/lib/roles.ts`:

| Tempat | Cara peranan dibaca |
| --- | --- |
| `GET /api/officers`, `GET /api/auth/me`, log masuk | subkueri `primaryRoleSql('o.id')` → `role` |
| `requireAuth` | `primaryRoleSql('officers.id')` |
| Penjaga ruang (`location_custodians`, `v_locations_full.penjagaJawatan`) | nama peranan aktif daripada `roles` |

Migrasi itu **backfill** label lama menjadi lantikan sebenar sebelum lajur dibuang (PEMERIKSA →
GLOBAL 24 bulan; KJ/KP/PA/PPAJ → DEPARTMENT; PL → LOCATION jika ada penjaga ruang; Pentadbir →
GLOBAL), mencipta semula `v_locations_full`, kemudian `ALTER TABLE officers DROP COLUMN jawatan /
peranan` (dijaga semakan `PRAGMA table_info(officers)` dalam `scripts/deploy.mjs`).

Peranan diberi melalui **kotak tanda** dalam dialog pegawai — tab **Peranan & Lantikan**
(selari tab **Maklumat**), bukan lagi sub-tab di halaman:

| Peranan | Skop automatik | Syarat tambahan |
| --- | --- | --- |
| KJ/KU · KP · PA · PPAJ/PPAU | Jabatan/unit pegawai | — |
| Penyelia Lokasi (PL) | Ruang (LOCATION) | wajib pilih ≥1 ruang; **boleh berbilang ruang** |
| Pemantau / Penyelia Lokasi (Atas Nama) (PMT) | Ruang (LOCATION) | wajib pilih ≥1 ruang; **baca-sahaja** |
| Pegawai Pemeriksa (PP) | Global (rakan silang) | wajib tarikh lantikan; tamat lalai 24 bulan |

Menyimpan dialog akan **menyelaraskan** `role_assignments`: lantikan yang tidak ditanda atau berubah
ditamatkan, yang baharu dicipta (termasuk pembaharuan PP apabila tarikh diubah). Polisi skop turut
dikuatkuasakan pada Worker — `POST /api/role-assignments` memulangkan `400 SCOPE_NOT_ALLOWED` bagi
kombinasi peranan/skop yang tidak dibenarkan.

**Peranan ber-skop ruang diselaraskan per ruang** (`lib/perananLokasi.ts`): hanya ruang yang
dinyah-tanda ditamatkan, ruang baharu ditambah. Ini perlu kerana seorang penyelia boleh memegang
beratus ruang (cth. penyelia kolej kediaman UPKK: 318 ruang) — menyimpan dialog tidak lagi
menamatkan lantikan ruang lain yang tidak disentuh.

#### Pengarah / TPA / TPSA — PIC "atas nama"

Pengarah, Timbalan Pengarah Akademik (TPA) dan Timbalan Pengarah Sokongan Akademik (TPSA) lazimnya
**dinamakan** sebagai Penyelia Lokasi (PIC) pada KEW.PA-7 tetapi tugas pengurusan aset dibuat oleh
PPAJ/PPAU unit berkenaan. Untuk kes ini gunakan peranan **PMT (Pemantau / Penyelia Lokasi Atas
Nama)**:

| Langkah | Tindakan |
| --- | --- |
| 1 | **Direktori Pegawai → Daftar Pegawai Baru**; jabatan/unit: `PENGARAH` (*Pejabat Pengarah*), `TPA` (*Pejabat Timbalan Pengarah Akademik*) atau `TPSA` (*Pejabat Timbalan Pengarah Sokongan Akademik*) |
| 2 | Tab **Peranan** → tanda **PMT** dan pilih ruang yang dipertanggungjawabkan (boleh berbilang; cari mengikut kod/nama/jabatan) |
| 3 | Simpan — nama pegawai kini boleh dipilih sebagai *Pegawai Bertanggungjawab / Pengesah* dalam KEW.PA-7, tetapi **tiada** kebenaran `lokasi.urus`, `kewpa7.muatnaik` atau `jadual.urus` |

Akses navigasi PMT terhad kepada **Utama** dan **Laporan Pemeriksaan** (Kompilasi untuk JKPAK)
sahaja (`TAB_PEMANTAU` dalam `src/App.tsx`).
Pegawai yang turut memegang peranan pengurusan (PL/KJ-KU/PPAJ/Pentadbir) **tidak** disekat — cth.
Pengarah yang benar-benar mengurus ruang Pejabat Pengarah boleh ditanda **PL** (bukan PMT) supaya
boleh mengemas kini aset dan memuat naik KEW.PA-7.

Selepas **Daftar & Jana Kredensial** berjaya, data borang **dikekalkan** (nama, jabatan, tanda
peranan) dan panel kredensial kekal terbuka supaya pentadbir boleh menyalin nama pengguna/kata
laluan tanpa menaip semula. Butang **Daftar Pegawai Lain** mengosongkan borang untuk pendaftaran
seterusnya, manakala **Selesai** menutup dialog. Jika nama/e-mel sudah ada dalam direktori, tiada
akaun pendua dicipta — rekod sedia ada digunakan dan tanda peranan tetap disimpan (nota amber).
Lantikan yang ditanda (cth. KJ/KU) turut **menyegarkan Direktori Jabatan serta-merta**
(`onRolesChanged` → `reloadFromD1()`), jadi Ketua Jabatan/Unit baharu kelihatan tanpa muat semula
halaman.

Matriks gandingan silang (⇄) kini berada di **Kitaran Pemeriksaan → Mod Pemeriksaan (⇄)**
(`components/CrossPairMatrix.tsx`), dibaca daripada `departments.crossPartnerId` — bukan senarai
berkod keras. Kitaran Pemeriksaan mempunyai dua sub-tab: *Kitaran & Pelan* (operasi kitaran) dan
*Mod Pemeriksaan (⇄)* (rujukan gandingan jabatan).

`components/DirektoriSection.tsx` (sub-tab **Peranan & Lantikan**) ialah satu-satunya UI pengurusan
lantikan; pilihan skopnya dijana daripada polisi peranan.


## Kitaran Pemeriksaan (Cycles)

Tab **Kitaran Pemeriksaan** (`components/KitaranSection.tsx`) mengurus kitaran dan kolam penugasan.

| Jadual | Kegunaan |
| --- | --- |
| `inspection_cycles` | Kitaran per sesi: `mode` (`SEHALA`/`TIMBAL_BALIK`), tempoh, status (`DRAF`/`AKTIF`/`SELESAI`), `snapshot_at` |
| `inspection_assignments` | Kolam: satu baris per `(cycle, location, slot)`; `inspector_id` diisi apabila dituntut |
| `inspection_cycle_snapshots` | Payload JSON pasangan timbal balik yang dikunci semasa kitaran dimulakan |
| `inspection_reassignments` | Jejak penugasan semula eksplisit (pegawai asal → baharu, sebab) |

### Aliran kerja

1. **Cipta kitaran** — kod, mod, tarikh mula/tamat (status `DRAF`).
2. **Jana Kolam** — 2 slot (P1/P2) bagi setiap jadual yang bertindih dengan tempoh kitaran. Satu pasangan
   slot per lokasi: dua jadual bagi ruang yang sama dalam kitaran yang sama berkongsi slot (indeks unik
   `ux_assign_slot`).
3. **Tuntutan** — pegawai bertauliah menuntut slot melalui butang *Tuntut Lokasi* di bar atas; kejayaan menyegerakkan
   `inspector_id`, `status = DITUNTUT`, `claimed_at`, `schedule_id` ke kolam kitaran aktif.
4. **Mulakan** — mengunci snapshot (termasuk pasangan timbal balik bagi mod `TIMBAL_BALIK`).
5. **Tugas Semula** — pentadbir memilih pegawai layak + sebab; rekod disimpan ke
   `inspection_reassignments` dan jejak audit (`cycle:reassign`). Jika pegawai tidak layak, respons
   memulangkan `codes[]` dan kitaran menandakan flag kritikal (tiada perubahan senyap).
6. **Tutup** — status `SELESAI`; penjanaan dan penugasan semula disekat.

### Flag automatik

`evaluateCycleFlags` menyemak setiap slot yang dituntut dengan peraturan sama seperti tuntutan slot:

- `NOT_CLAIMED` (info) — slot belum dituntut
- `APPOINTMENT_EXPIRED` / `NO_APPOINTMENT` (critical) — lantikan tamat atau tiada
- `SUPERVISOR_CONFLICT`, `ASSET_OFFICER_CONFLICT`, `CUSTODIAN_CONFLICT`, `CROSS_DEPARTMENT_REQUIRED` (warning)

### Idempotensi migrasi

Backfill `officers.peranan → role_assignments`:

- melangkau pegawai yang sudah mempunyai lantikan **AKTIF** bagi peranan yang sama (tiada pendua walaupun
  migrasi dijalankan berulang kali);
- mengecualikan pegawai pemegang tempat beremel auto (`peg-…@poliku.edu.my`) dan menutup lantikan
  sedia ada milik pegawai tersebut.

### Status fizikal aset A–F (KEW.PA-11)

| Kod | Status | Rekod sokongan bila > 0 |
| --- | --- | --- |
| A | Sedang Digunakan | **Dikira automatik** = `kuantiti aset ruang − (B+C+D+E+F)`; medan baca-sahaja |
| B | Tidak Digunakan | Cip sebab piawai (tiada dalam silibus, aset lapuk, melebihi keperluan, ralat perolehan, tidak ekonomik dibaiki) - tiada dokumen |
| C | Perlu Pembaikan | Toggle **Ada / Tiada laporan kerosakan** (+ no. rujukan jika ada) |
| D | Sedang Diselenggara | Toggle **Ada / Tiada LPO / pesanan kerja** (+ no. rujukan) |
| E | Pinjaman | Toggle **Ada / Tiada borang pinjaman** (+ no. rujukan) |
| F | Hilang | Toggle **Ada / Tiada laporan polis** (+ no. rujukan) |

Bilangan A sentiasa diselaraskan: klien mengira semula pada setiap perubahan dan Worker mengira semula
daripada `COUNT(assets)` ruang itu sebelum menyimpan (`pecahan.A` yang dihantar pelanggan diabaikan).
Pecahan penuh disimpan sebagai JSON dalam `inspection_reports.pecahan_status` / `justifikasi_status`
(migrasi `backend/migrations/2026-10-30-kewpa11-pecahan.sql`), manakala lajur warisan untuk kompilasi
Pra-JKPAK dipetakan: `baik = A + E`, `rosak = C + D`, `usang = B`, `hilang = F`.

**Penjanaan Kompilasi Pra-JKPAK** membaca `pecahan` + `justifikasi` daripada laporan yang sama (bukan
medan warisan 4 kategori) melalui [`lib/praJkpak.ts`](lib/praJkpak.ts) (diuji):

- KPI & rumusan jabatan memaparkan **enam status A–F** (Pinjaman/E tidak lagi dilebur ke "Aset Baik").
- Dokumen sokongan C–F dipaparkan dengan **Ada/Tiada + no. rujukan**; status B dengan **sebab piawai**.
- Penemuan tiga elemen PP AM 2.4 (`pematuhan_elemen`) dipaparkan sebagai KPI agregat
  (PATUH/SEBAHAGIAN/TIDAK PATUH) dan jadual **"Penemuan Elemen"** per jabatan; tahap pematuhan
  turut dimasukkan dalam Kertas Pembentangan dan eksport CSV.
- Digunakan serentak oleh halaman Pra-JKPAK, **Kertas Pembentangan** (cetakan) dan **Eksport CSV** —
  ketiga-tiganya kini selaras dengan KEW.PA-11.
- Rekod lama tanpa `pecahan` dipetakan `baik→A`, `usang→B`, `rosak→C`, `hilang→F` (ditandakan warisan).

**Gauge Utama (tab Utama)** menggunakan pecahan A–F sesi aktif melalui `agregatStatusAset`
(`lib/praJkpak.ts`) — lajur warisan 4 kategori tidak lagi digunakan, dan jadual sesi lain tidak
dijumlahkan supaya aset yang sama tidak dikira berulang. Panel kecil **Status Daftar Aset** pula
membaca `GET /api/asset-health` (berautentikasi) daripada `assets.status_fizikal`; tiada akses
tanpa log masuk — butang "Teruskan sebagai pelawat" telah dibuang.

**Penjana Laporan Pemeriksaan (PP AM 2.4)** menjana satu dokumen A4 bagi setiap jadual melalui
butang *Laporan* pada baris jadual (atau pratonton boleh lipat dalam modal KEW.PA-11). Maklumat am
(jabatan, lokasi, tarikh, pemeriksa + gred, pengesah) dan rumusan tidak diisi secara manual —
kedua-duanya diekstrak daripada `inspection_schedules` / `inspection_reports`. Hanya penemuan tiga
elemen (fizikal, rekod daftar, penyimpanan) dan syor diisi oleh pemeriksa, disimpan sebagai JSON
dalam `inspection_reports.pematuhan_elemen` bersama `tahap_pematuhan`. Worker menolak muat naik
borang bertandatangan tanpa laporan (`LAPORAN_REQUIRED`) dan menolak laporan tidak lengkap
(`INVALID_PEMATUHAN_ELEMEN`), jadi status jadual hanya bertukar *Selesai* selepas kedua-duanya sah.

## Pemisahan Tugas & Notifikasi Luput

### Pengesahan dapatan (separation of duties)

`POST /api/schedules/:id/verify` mengesahkan dapatan pemeriksaan dan menyimpan `disahkan_oleh_id` +
`tarikh_pengesahan`. `evaluateVerification` (`backend/src/lib/verification.ts`) menolak pengesahan jika:

| Kod | Maksud |
| --- | --- |
| `NOT_VERIFIER_APPOINTED` | Tiada lantikan aktif `KETUA_JABATAN`, `PENTADBIR_SISTEM` atau `PEMERIKSA` |
| `SELF_VERIFICATION` | Pegawai ialah Pemeriksa 1/2 bagi jadual itu |
| `SUPERVISES_LOCATION` | Penyelia Lokasi bagi ruang/jabatan tersebut |
| `ASSET_OFFICER_SAME_DEPT` | Penolong Pegawai Aset jabatan pemilik aset |
| `CUSTODIAN_OF_LOCATION` | Penjaga ruang (KEW.PA-7) |
| `NOT_COMPLETED` | Jadual belum berstatus *Selesai* |

Penolakan direkod sebagai `DENY` dalam jejak audit dengan `POL_SEPARATION_OF_DUTIES` dan kod sebabnya.

### Notifikasi luput lantikan

| Komponen | Peranan |
| --- | --- |
| `tenure_notices` | Notifikasi `LUPUT_60_HARI` / `TAMAT`; unik pada `(assignment_id, jenis)` supaya tidak berulang |
| Cron Trigger `0 1 * * *` | Handler `scheduled` dalam `backend/src/index.ts` menjalankan `scanTenureNotices` setiap hari (01:00 UTC) |
| `POST /api/notices/scan` | Imbasan manual oleh pentadbir (butang *Imbas Semula (60 hari)*) |
| `GET /api/notices?scope=all` | Pegawai melihat notifikasi sendiri; `scope=all` hanya untuk `PENTADBIR_SISTEM` |
| `POST /api/notices/:id/read` | Tanda dibaca (hanya notifikasi sendiri, atau pentadbir) |

Skrin **Peranan & Lantikan** memaparkan sepanduk notifikasi belum dibaca dengan butang imbasan semula dan
tanda dibaca.

## Penjana Mod Pemeriksaan (Zon + Pairing + Agihan LPT)

Mod pemeriksaan **dikira per zon**, bukan ditetapkan untuk seluruh kitaran. `inspection_cycles.mode`
kekal sebagai nilai lalai/fallback. Logik tulen berada dalam
[backend/src/lib/pairing.ts](backend/src/lib/pairing.ts) (tiada I/O, tiada `Date.now()`, tiada rawak) dengan
38 ujian unit dalam `pairing.test.ts`.

### Dua faktor

| Ukuran | Formula | Maksud |
| --- | --- | --- |
| Aset unit | `A_u` | jumlah aset KEW.PA-7 semua ruang unit |
| Kumpulan | `G_u = floor(P_u / 2)` | P = pemeriksa aktif (lantikan `PEMERIKSA`); baki ikut polisi `SIMPANAN`/`TIGA` |
| Beban per kumpulan | `r_u = A_u / G_u` | aset yang perlu diperiksa satu kumpulan (2 pegawai) |
| Beban arah | `W(u→v) = A_v / G_u` | kumpulan u memeriksa aset v |

Sasaran **Q = 375** aset/kumpulan dengan **τ = 15%**, jadi jalur sasaran **318.75–431.25** dan had keras
**468.75** (Q × 1.25).

### Aliran

1. **Bentuk zon** — unit dengan `r` dalam jalur dipasangkan timbal balik; unit melebihi jalur menjadi zon
   sendiri (perlu bantuan); unit di bawah jalur dan unit tanpa pemeriksa **digabung** ke zon yang sesuai
   (keutamaan: rakan silang → bangunan sama → beban). Pasangan timbal balik tidak pernah dipecahkan.
2. **Ujian keseimbangan dua hala** — lulus hanya jika `G>0` kedua-dua pihak, kedua-dua `r` dalam jalur,
   `W` kedua-dua arah ≤ had, dan `|W(u→v) − W(v→u)| / max(W) ≤ τ`.
3. **Kumpulan** — pasangan dalam unit sendiri dahulu; **baki unit berbeza dalam zon gabungan dipasangkan
   bersama** (gabungan merentas jabatan).
4. **Agihan LPT** — lokasi terbesar dahulu kepada kumpulan layak dengan beban terendah; lokasi melebihi
   `1.5 × Q` dipecah. Konflik disemak **peringkat kumpulan** (penyelia lokasi/jabatan, PPA jabatan, penjaga ruang).
   Timbal balik = kolam **tertutup** (kumpulan rakan sahaja); sehala = kolam **terbuka** (unit lain diutamakan).
5. **Penghalang & amaran** — pratonton sentiasa boleh dijana. **Penghalang** menyekat Kunci Pelan
   (`POST /api/cycles/:id/lock` → `422 PLAN_BLOCKED`, direkod audit `DENY`; butang *Kunci Pelan* dilumpuhkan):
   tiada kumpulan pemeriksa langsung, `ΣA > ΣG × had` (kekurangan kumpulan, dengan bilangan pemeriksa
   yang perlu ditambah), zon/kumpulan melebihi had **468.75**, dan lokasi tidak dapat diagihkan.
   **Amaran** (tidak menyekat): beban zon di bawah jalur sasaran.
### Endpoint

| Laluan | Kegunaan |
| --- | --- |
| `GET /api/cycles/:id/params` · `PUT` | Baca/kemas kini `Q`, `τ`, `1.25`, `1.5`, polisi unit ganjil (audit `cycle:params`) |
| `GET /api/cycles/:id/plan` | Pratonton penuh — **tiada penulisan**: unit, kumpulan, keputusan `W`, agihan, liputan, senarai tidak teragih, cadangan `Q` |
| `POST /api/cycles/:id/lock` | Kunci pelan berversi: `inspector_groups`, `group_members`, `unit_pairings`, `group_targets`, jadual + slot `DITETAPKAN`, snapshot. Gagal → gulung balik penuh |

### Jadual

`cycle_parameters`, `cycle_unit_stats`, `inspector_groups`, `group_members`, `unit_pairings`, `group_targets`
(semua `IF NOT EXISTS`; parameter disimpan per kitaran supaya admin boleh melaras tanpa ubah kod).

### Peraturan tambahan

- **Slot ditetapkan kumpulan tidak boleh dituntut**: `POST /api/schedules/:id/claim` memulangkan
  `409 SLOT_RESERVED_BY_GROUP` jika slot itu milik kumpulan lain (semakan merentas semua kitaran
  `DRAF`/`AKTIF` yang meliputi tarikh jadual).
- **Kitaran bertindih disekat** (`409 CYCLE_OVERLAP`) kerana ia menjadikan penugasan slot kabur.
- **Kunci semula** menaikkan `plan_version` dan **mengekalkan** lokasi yang jadualnya sudah `Selesai`
  (`preservedTargets`), selaras dengan keperluan jana semula separa.
- Jika `assets` kosong bagi sesuatu unit, `A_u` jatuh kepada jumlah `inspection_schedules` bagi unit itu.

### Ujian

`npm test` — 23 kes: keseimbangan, beban berlebihan, ketidakseimbangan, unit ganjil (SIMPANAN/TIGA),
`G=0`, pemecahan lokasi besar, agihan LPT seimbang, dan determinisme (dua larian dengan susunan input
berbeza menghasilkan output identik).

## Pengurusan Jabatan / Unit (Direktori Organisasi)
Direktori jabatan mengikut carta organisasi Politeknik. Hanya pemegang `PENTADBIR_SISTEM` boleh mengubahnya;
`GET /api/departments` kekal terbuka untuk pelawat.

**Direktori awal** (28 jabatan/unit operasi + unit `SISTEM` bukan operasi) diisi sekali sahaja oleh
[`backend/migrations/2026-12-10-direktori-jabatan-unit.sql`](backend/migrations/2026-12-10-direktori-jabatan-unit.sql)
dengan `INSERT OR IGNORE` — baris sedia ada tidak ditimpa, dan jabatan yang dipadam selepas itu tidak
ditambah semula (guard dalam [`scripts/deploy.mjs`](scripts/deploy.mjs)).

Tiga unit pejabat pengurusan tertinggi ditambah kemudian (migrasi berasingan, idempotent):

| Unit | Nama | Migrasi |
| --- | --- | --- |
| `PENGARAH` | Pejabat Pengarah | `2026-12-11-peranan-pemantau.sql` |
| `TPA` | Pejabat Timbalan Pengarah Akademik | `2026-12-11-pejabat-timbalan-pengarah.sql` |
| `TPSA` | Pejabat Timbalan Pengarah Sokongan Akademik | `2026-12-11-pejabat-timbalan-pengarah.sql` |

| Kumpulan | Jabatan / Unit |
| --- | --- |
| Akademik | `JKA`, `JKM`, `JKPK`, `JKE`, `JTMK`, `JP`, `JMSK`, `JPA` |
| Unit sokongan | `JHEP`, `JSKK`, `UKP`, `UKK`, `UJK`, `UPIK`, `UPPSI`, `ULPL`, `CISEC` |
| Unit pentadbiran / perkhidmatan | `UPLI`, `UK`, `UIDM`, `UPEP`, `UP`, `UPKK`, `UPS`, `UICT`, `CTGEO`, `UPSK`, `UPA` |

Hanya `UJK` (Unit Jaminan Kualiti) diterbitkan daripada nama kerana carta organisasi tiada akronim;
`UK` (Unit Keusahawanan) dan `UPSK` (Unit Pengurusan Keselamatan dan Kesihatan) ialah kod pilihan sekolah
(lihat [`backend/migrations/2026-12-10-tukar-kod-unit.sql`](backend/migrations/2026-12-10-tukar-kod-unit.sql)).
Kod jabatan tidak boleh diubah selepas dicipta — migrasi pertukaran memindahkan semua rujukan
(pegawai, lokasi, jadual, audit, `role_assignments`, `department_settings`) sebelum memadam kod lama.

| Laluan | Kebenaran | Nota |
| --- | --- | --- |
| `GET /api/departments` | Awam | Senarai + `totalLokasi` + `totalAset` (jumlah aset KEW.PA-7 semua ruang jabatan) |
| `GET /api/departments/:id/usage` | `PENTADBIR_SISTEM` | Kiraan rujukan (pegawai, lokasi, aset, jadual, statistik kitaran, rekod audit) + `canDelete` — digunakan UI sebelum amaran padam |
| `POST /api/departments` | `PENTADBIR_SISTEM` | Kod jabatan (2–16 aksara, huruf besar/nombor/sengkang), nama, pasangan silang, KJ, PPA |
| `PUT /api/departments/:id` | `PENTADBIR_SISTEM` | Kod **tidak boleh diubah** (kunci rujukan); nama/pasangan/KJ/PPA boleh |
| `DELETE /api/departments/:id` | `PENTADBIR_SISTEM` | Disekat `409 IN_USE` jika masih dirujuk (pegawai, lokasi, jadual, statistik kitaran, rekod audit) |

**Kesan padam vs edit jabatan** (tiada `CASCADE` ke pegawai/lokasi/jadual):

| Tindakan | Kesan kepada pegawai / lokasi / jadual |
| --- | --- |
| **Padam** (semua rujukan = 0) | Pasangan silang jabatan lain dilepaskan (`cross_partner_id = NULL`), kemudian baris `departments` dipadam. Tiada rekod lain disentuh kerana ia sudah tiada rujukan. |
| **Padam** (ada rujukan) | Ditolak `409` — mesej menyenaraikan kiraan. UI menyemak `GET /:id/usage` dahulu dan memaparkan amaran penuh. Tiada data berubah. |
| **Edit nama** | Hanya paparan. `department_id` pada pegawai/lokasi/jadual tidak berubah → semua kekal terikat. |
| **Edit kod** | Tidak dibenarkan — kod ialah kunci rujukan (FK) bagi pegawai, lokasi, jadual, statistik kitaran dan audit. |
| **Edit pasangan silang** | Mempengaruhi penjanaan kitaran/pasangan pemeriksaan silang **akan datang**; jadual sedia ada kekal. |
| **Edit KJ / PPAJ** | Hanya nilai sandaran paparan — lantikan aktif dalam `role_assignments` mengatasinya. |

Peraturan:

- **Pasangan silang** mesti jabatan sedia ada dan bukan jabatan sendiri. Jika jabatan pasangan belum
  mempunyai pasangan, ia diisi automatik (gandingan dua hala).
- **Unit `SISTEM`** ialah unit bukan operasi (`department_settings.is_operational = 0`) untuk akaun pentadbir:
  ia tidak muncul dalam pilihan pasangan silang, dikecualikan daripada penjanaan kitaran/pasangan, tidak
  boleh dipadam, dan **disembunyikan daripada Direktori Jabatan** (API masih memulangkannya dengan
  `isOperational: 0` untuk tujuan pentadbiran). `PENTADBIRAN` kekal sebagai unit operasi sebenar (pemilik aset).
- **Pendaftaran pegawai disahkan di Worker** (`lib/departments.ts`): peranan `Pentadbir Sistem` sentiasa
  diletakkan dalam unit `SISTEM` walaupun klien menghantar jabatan lain, dan unit bukan operasi menolak
  pendaftaran pegawai operasi (`400 NON_OPERATIONAL_UNIT`).
- **Pemadaman** melepaskan `cross_partner_id` jabatan lain terlebih dahulu; jika masih dirujuk, operasi
  dibatalkan dan senarai penyekat dipulangkan dalam mesej.
- **Jejak audit** bagi create/update/delete direkod di bawah jabatan *pelaku* (`resourceId` = jabatan sasaran),
  supaya jabatan baharu boleh dipadam semula jika tersilap cipta tanpa melanggar FK audit.
- **Benih jabatan adalah bootstrap sahaja**: `schema.sql` hanya mengisi 11 jabatan rujukan apabila jadual
  `departments` kosong. Selepas direktori diuruskan pentadbir, deploy berikutnya **tidak** menambah semula
  baris yang telah dipadam.
- UI: butang **Tambah Jabatan**, **Edit** dan **Padam** pada tab *Direktori Jabatan* hanya kelihatan kepada
  pentadbir (`components/DirektoriJabatanSection.tsx`, borang dalam `components/modals/DepartmentModal.tsx`).

## Mengosongkan Data Ujian (Sebelum Go-Live)

Sebelum memasukkan data sebenar, buang data operasi ujian sambil mengekalkan akaun pentadbir dan jadual
rujukan. **Buat sandaran dahulu** — operasi ini tidak boleh dibatalkan:

```bash
# 1. Sandaran penuh D1 (fail SQL tempatan)
npx wrangler d1 export poliku-aset-d1 --remote --config backend/wrangler.jsonc --output backup-d1.sql

# 2. Padam data operasi (contoh: ikut turutan FK)
npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backend/cleanup.sql
```

Turutan padam yang selamat:

1. `tenure_notices` → `inspection_reassignments` → `inspection_cycle_snapshots`
2. `group_targets` → `group_members` → `inspector_groups` → `unit_pairings` → `cycle_unit_stats` → `cycle_parameters`
3. `inspection_assignments` → `inspection_cycles`
4. `inspection_reports` → `inspection_schedules` → `inspection_sessions`
5. `location_custodians` → `assets` → `kewpa7_documents` → `locations`
6. `pbac_audit_logs` → `officer_credentials` → `role_assignments` → `officers` (kecuali superadmin)
7. `UPDATE departments SET cross_partner_id = NULL` → `DELETE FROM departments WHERE id <> 'PENTADBIRAN'`

**Kekalkan:**
- `departments` baris `PENTADBIRAN` — akaun `superadmin` merujuknya (FK); jabatan lain boleh ditambah semula.
- Jadual rujukan: `roles`, `buildings`, `room_categories`, `inspection_statuses`, `asset_categories`.
- Akaun permit: pegawai `superadmin@poliku.edu.my` + lantikan `PENTADBIR_SISTEM`.

> Selepas pembersihan, `npm run d1:migrate:local` / `--remote` boleh dijalankan semula bila-bila masa —
> skema adalah idempotent dan hanya akan menyemai semula jadual rujukan, bukan data operasi.











## Menjalankan Sistem Secara Tempatan (Local Development)

### 1. Pemasangan Pakej
```bash
npm install
```

### 2. Konfigurasi Fail `.env.local`
Salin fail `.env.example` ke `.env.local` dan masukkan kredensial Cloudflare jika ingin menggunakan Workers AI secara terus:
```bash
CLOUDFLARE_ACCOUNT_ID="your_cloudflare_account_id"
CLOUDFLARE_API_TOKEN="your_cloudflare_api_token"
VITE_API_URL="http://localhost:8787"
```

### 3. Jalankan Pengkalan Data Tempatan D1 (3NF Schema Migration)
```bash
npm run d1:migrate:local
```

### 4. Jalankan Pelayan Cloudflare Worker (Hono Backend)
```bash
npm run worker:dev
```

### 5. Jalankan Frontend
```bash
npm run dev
```
Buka [http://localhost:3000](http://localhost:3000) di pelayar anda.

### 6. Bina untuk Pengeluaran (Production Build)
```bash
npm run build
npm run preview
```
Hasil binaan statik dijana di dalam folder `dist/`, manakala `npm run preview` menyediakan semakan tempatan.

> Laluan API tempatan (`/api/schedules`, `/api/kewpa7/extract`) disediakan oleh middleware pelayan Vite semasa `npm run dev` dan `npm run preview`. Untuk pengeluaran, gunakan backend Hono Cloudflare Worker melalui `VITE_API_URL`.

## Penerbitan ke Cloudflare (Versioned Deploy)

Setiap penerbitan menaikkan nombor binaan secara automatik dan ditandakan sebagai *version* Cloudflare, supaya setiap deploy boleh dikenal pasti dan dipulihkan.

| Perkara | Nilai |
| --- | --- |
| Akaun Cloudflare | `wilsonintai76@gmail.com` (`0a95bd1dec2ca90909a8a41fe077dce5`) |
| Frontend (Workers Static Assets) | https://www.inspect-able.com |
| Backend (Hono Worker) | https://api.inspect-able.com |
| Sandaran workers.dev | https://portal-aset-poliku.wilsonintai76.workers.dev · https://portal-aset-poliku-backend.wilsonintai76.workers.dev |
| D1 | `poliku-aset-d1` (`2b19f990-83de-4b9d-9e35-e401bbbb41a5`) |
| KV | `poliku-settings-kv` (`c5f8cffd102d4ec8b22552bb560a306e`) |
| R2 | `poliku-aset-documents` |

### Arahan
```bash
npm run deploy           # migrasi D1 + deploy backend + build & deploy frontend
npm run deploy:backend   # migrasi D1 + deploy backend sahaja
npm run deploy:frontend  # build & deploy frontend sahaja
```
Flag tambahan: `node scripts/deploy.mjs --skip-migrate` untuk melangkau migrasi skema.

### Domain pengeluar (`inspect-able.com`)

Portal boleh dihoskan pada domain berjenama. `workers_dev: true` dikekalkan dalam kedua-dua
`wrangler.jsonc` supaya kegagalan langkah custom domain **tidak mematikan laman**.

| Peranan | Domain sasaran | Worker |
| --- | --- | --- |
| Portal (SPA) | `www.inspect-able.com` (utama) · `portal.inspect-able.com` (alias) | `portal-aset-poliku` |
| API | `api.inspect-able.com` | `portal-aset-poliku-backend` |
| E-mel (Resend) | `inspect-able.com` (disahkan) | — (rekod DKIM/SPF di Resend) |

> `www.inspect-able.com` **diambil alih** daripada Worker `inspect-able` (versi 1.10.955) pada
> 2026-12-10 dengan melepaskan *custom domain* melalui API
> (`DELETE /accounts/<id>/workers/domains/<domain_id>`); aplikasi lama masih boleh diakses pada
> `inspect-able.com`, `kiosk.`, `auth.` dan `mobile.`.

**Prasyarat:** zon `inspect-able.com` mesti dalam akaun Cloudflare yang sama dengan Worker, dan
token yang menjalankan `wrangler deploy` memerlukan **Zone:Read + DNS:Edit + Workers Routes:Edit**.
Token OAuth lalai wrangler (workers/d1/pages sahaja) **tidak mencukupi**: percubaan `routes` gagal
pada API `domains/records` dan boleh meninggalkan Worker tanpa laluan `workers.dev`.

Cara selamat:

1. Tambah custom domain melalui dashboard: **Workers & Pages → pilih Worker → Settings →
   Domains & Routes → Add → Custom domain** (untuk kedua-dua Worker).
2. Sahkan `curl https://api.inspect-able.com/health` → `ok`, kemudian tetapkan `VITE_API_URL`
   dalam `.env.production` kepada `https://api.inspect-able.com` dan deploy semula frontend.
3. Selepas itu barulah tambah blok `routes` dalam `wrangler.jsonc` supaya deploy seterusnya
   mengekalkan domain tersebut.

`.env.production` ialah sumber URL API awam: `scripts/deploy.mjs` mengutamakan `VITE_API_URL`
eksplisit → nilai `.env.production` → URL `workers.dev` yang baru di-deploy.

### Pindah akaun Cloudflare (runbook)

Sebab biasa: zon `inspect-able.com` milik akaun lain, jadi custom domain tidak boleh dipasang.
Pindahkan **infrastruktur** ke akaun pemilik zon.

Saiz semasa (rujukan): dump D1 ≈ 2.1 MB (421 lokasi, 3,730 aset, 45 dokumen KEW.PA-7),
R2 = 45 objek, KV = 1 kunci.

**Prasyarat**

- API token akaun baharu: Workers Scripts/Routes, D1, KV, R2, **Zone:Read + DNS:Edit**
- `CLOUDFLARE_API_TOKEN` dan `CLOUDFLARE_ACCOUNT_ID` ditetapkan sebagai pemboleh ubah
  persekitaran (jangan commit)
- Jeda penulisan semasa migrasi (portal boleh dibaca, tetapi jangan muat naik KEW.PA-7)

**Langkah**

```bash
# 1. Sandaran data lama (boleh dibuat walaupun kuota bacaan D1 habis — guna saluran eksport)
npx wrangler d1 export poliku-aset-d1 --remote --config backend/wrangler.jsonc --output=backup.sql

# 2. Dalam akaun baharu: cipta resource dan catat ID baharu
npx wrangler d1 create poliku-aset-d1
npx wrangler kv namespace create poliku-settings-kv
npx wrangler r2 bucket create poliku-aset-documents

# 3. Kemas kini ID dalam backend/wrangler.jsonc (database_id, KV id) kemudian:
npx wrangler d1 execute poliku-aset-d1 --remote --config backend/wrangler.jsonc --file=backup.sql

# 4. KV (1 kunci): salin nilai daripada akaun lama
npx wrangler kv key get system_settings --namespace-id=<ID_LAMA> --remote > kv.json
npx wrangler kv key put system_settings --path=kv.json --namespace-id=<ID_BAHARU> --remote

# 5. R2 — senarai kunci daripada `kewpa7_documents.r2_file_key` (45 objek)
npx wrangler r2 object get "poliku-aset-documents/<kunci>" --file=obj --remote     # akaun lama
npx wrangler r2 object put "poliku-aset-documents/<kunci>" --file=obj --remote     # akaun baharu

# 6. Rahsia TIDAK boleh disalin — set semula dalam akaun baharu
npx wrangler secret put JWT_SECRET --config backend/wrangler.jsonc   # sesi lama tamat, pengguna log masuk semula
npx wrangler secret put RESEND_API_KEY --config backend/wrangler.jsonc

# 7. Deploy di akaun baharu, kemudian pasang custom domain
npm run deploy -- --skip-migrate
```

Selepas itu tetapkan `VITE_API_URL` (`.env.production`) kepada domain API baharu, tambah blok
`routes` dalam kedua-dua `wrangler.jsonc`, dan deploy semula. **Pastikan `workers_dev: true`
kekal** sepanjang proses supaya kegagalan custom domain tidak mematikan laman.

**Status migrasi (akaun `wilsonintai76@gmail.com`):** selesai — D1 (421 lokasi, 3,730 aset,
27 pegawai, 45 dokumen), R2 45 objek dan KV dipindahkan; Worker baharu berjalan pada
`api.inspect-able.com`, `www.inspect-able.com` (utama) dan `portal.inspect-able.com` (alias).
`JWT_SECRET` baharu telah ditetapkan
(semua sesi lama tamat, pengguna log masuk semula).

Semakan pantas selepas pemindahan:

```powershell
curl.exe -s https://api.inspect-able.com/health
curl.exe -s https://api.inspect-able.com/api/public/stats
curl.exe -s https://www.inspect-able.com/version.json
```

> **E-mel aktif:** `RESEND_API_KEY` telah ditetapkan dalam akaun baharu dan domain
> `inspect-able.com` disahkan di Resend (pengirim `noreply@inspect-able.com`). Ujian pantas:
> `POST /api/auth/forgot-password` dengan e-mel pegawai berdaftar → pautan `/tetap-semula?token=…`.

### E-mel automatik & pemulihan kata laluan

E-mel transaksi dihantar melalui Resend (`https://api.resend.com/emails`) menggunakan `fetch`, jadi
tiada SDK tambahan dalam Worker. Jika `RESEND_API_KEY` / `RESEND_FROM` tiada, penghantaran dilangkau
dan API menjawab `503 EMAIL_NOT_CONFIGURED` — pendaftaran pegawai masih berjaya.

| Aliran | Laluan API | Halaman |
| --- | --- | --- |
| Lupa kata laluan | `POST /api/auth/forgot-password` (`{ emel }`) | `/lupa-kata-laluan` |
| Tetap semula kata laluan | `POST /api/auth/reset-password` (`{ token, newPassword }`) | `/tetap-semula?token=…` |
| Kata laluan sementara pegawai baharu | dihantar automatik semasa `POST /api/officers` | — |

- Token set semula disimpan sebagai **hash SHA-256** (`password_reset_tokens`), sah **60 minit**,
  sekali guna, dan satu token aktif bagi setiap pegawai.
- Respons `forgot-password` sentiasa sama supaya akaun berdaftar tidak boleh diteka.
- Kedua-dua laluan dikecualikan daripada gerbang PBAC dalam [`backend/src/lib/laluanAwam.ts`](backend/src/lib/laluanAwam.ts);
  halaman `/lupa-kata-laluan` dan `/tetap-semula` dipilih dalam [`src/main.tsx`](src/main.tsx) sebelum
  aplikasi utama dimuatkan.

### Takwim Perancangan Tahunan (Tetapan)

#### Tarikh sesi & nilai mandatori pekeliling

- **Tahun Sesi Aktif** ialah pemilih tahun yang disenaraikan daripada jadual D1 `inspection_sessions`
  (`GET /api/settings/sessions`). Pentadbir boleh memilih tahun sedia ada untuk merujuk takwim sesi
  terdahulu, atau memilih **＋ Cipta sesi tahun baharu…** untuk mendaftarkan sesi baharu (tarikh lalai
  1 Jan – 31 Dis). Menyimpan tetapan menandakan tahun terpilih sebagai `Aktif` dalam
  `inspection_sessions` dan menanda tahun lain `Tutup` sebagai sejarah. Butang **Aktifkan** pada senarai
  **Sejarah Sesi Tahunan** menukar sesi aktif serta-merta tanpa menunggu butang Simpan.
- **Tarikh Mula / Tamat Sesi** disimpan ke Cloudflare KV melalui `PUT /api/settings` (Pentadbir Sistem).
  Seksyen 1 Tetapan ada butang **Simpan** sendiri, dan bar terapung **“Perubahan belum disimpan”**
  (Simpan · Set Semula) muncul sebaik sahaja ada medan diubah; amaran `beforeunload` menghalang
  perubahan hilang tanpa disedari. Tarikh tamat mesti selepas tarikh mula.
- **Sasaran Liputan Pemeriksaan (100%)** dan **Bilangan Minimum Pegawai Pemeriksa (2 orang/lokasi)**
  ialah nilai mandatori 1PP AM 2.4 — dipaparkan sebagai rujukan sahaja (tiada medan isian) dan
  dikunci pada Worker: `PUT /api/settings` sentiasa menulis `100` dan `2` walaupun klien menghantar
  nilai lain. Kewajipan dua pegawai dikuatkuasakan secara struktur melalui dua slot pemeriksa
  (`pemeriksa1_id` / `pemeriksa2_id`) pada setiap jadual.

`annual_calendar` menyimpan **banyak tarikh bagi satu sesi** — menggantikan medan tunggal
*"Tarikh Sasaran Mesyuarat Pra-JKPAK Bil. 1/{tahun}"*:

| Laluan | Kebenaran | Nota |
| --- | --- | --- |
| `GET /api/calendar?tahun=2026` | Awam | Senarai perkara takwim bagi tahun tersebut, tersusun mengikut tarikh |
| `POST /api/calendar` | `PENTADBIR_SISTEM` | `{ tahun, tarikh, tajuk, kategori, catatan }` |
| `PUT /api/calendar/:id` | `PENTADBIR_SISTEM` | Kemas kini mana-mana medan |
| `DELETE /api/calendar/:id` | `PENTADBIR_SISTEM` | Padam perkara |

Kategori: `MESYUARAT_PRA_JKPAK`, `MESYUARAT_JKPAK`, `PEMERIKSAAN`, `LAIN`. Lencana **Seterusnya** mengambil
kedua-dua kategori mesyuarat.

Setiap baris mempunyai dua tindakan: **pensel** (kemaskini — borang diisi semula, butang bertukar kepada
**Simpan**, ada **Batal suntingan**) dan **tong sampah** (padam, dengan pengesahan). Kedua-duanya menggunakan
`PUT`/`DELETE /api/calendar/:id` yang berasingan daripada pendaftaran baharu.

**Tempoh pemeriksaan = 3 sukuan.** Bila kategori `PEMERIKSAAN` dipilih, borang memaparkan panel hijau
**Jana 3 Sukuan** dengan pemilih bulan bagi setiap sukuan (lalai Mac, Jun, September). Satu entri dijana
bagi setiap sukuan pada hari pertama bulan itu, bertajuk `Tempoh Pemeriksaan Sukuan N/<tahun>` dengan
catatan `Sepanjang <bulan> <tahun>` — pembina di [`lib/takwimSukuan.ts`](lib/takwimSukuan.ts) dan diuji.
UI dalam **Tetapan → 1. Konfigurasi Sesi &
Takwim** ([AnnualCalendarEditor.tsx](./components/AnnualCalendarEditor.tsx)) memaparkan jadual
tahun semasa, lencana **Seterusnya** (mesyuarat akan datang), dan borang tambah/padam.
Medan `tarikhMulaSesi`, `tarikhTamatSesi` dan `tarikhPraJkpak` dikekalkan sebagai rujukan.

Borang tambah/padam **hanya dipaparkan** kepada pemegang lantikan aktif `PENTADBIR_SISTEM`; pengguna lain
tidak boleh membuka menu **Tetapan** sama sekali (item nav disembunyikan, dan laluan `tetapan` memaparkan
kad *Akses Ditolak*). `PUT /api/settings` juga dikunci `requireRole('PENTADBIR_SISTEM')`, manakala
`GET /api/settings` kekal awam kerana tahun sesi diperlukan sebelum log masuk. Pengesanan di UI
menggunakan lantikan (`lib/manageScope.ts`), bukan teks label peranan, supaya tidak tersasar apabila label
jawatan berubah.

Takwim yang sama dipaparkan **baca-sahaja untuk semua pengguna** (termasuk pelawat) pada tab **Utama**
melalui [`components/TakwimSesiCard.tsx`](components/TakwimSesiCard.tsx) — jadual Tarikh / Perkara /
Kategori / Catatan, lencana **Seterusnya**, dan nota kosong yang menyatakan Pentadbir Sistem akan
mengumumkan tarikh. Sumbernya `GET /api/calendar?tahun=<sesiTahun>`.

### Cara Versioning Berfungsi
1. `version.json` menyimpan pembilang binaan (`{ "build": 1 }`) dan dinaikkan pada setiap `npm run deploy`.
2. Versi penuh = `<versi package.json>+build.<N>` — cth. `0.1.0+build.1`.
3. Versi yang sama digunakan sebagai **tag version Cloudflare** (`v0.1.0-build.1`) pada kedua-dua worker:
   ```bash
   npx wrangler versions list --config wrangler.jsonc
   npx wrangler deployments list --config backend/wrangler.jsonc
   ```
4. Versi dipaparkan pada *footer* aplikasi dan boleh disemak tanpa membuka UI:
   `https://www.inspect-able.com/version.json`

> `npm run build` (tanpa deploy) menggunakan `VITE_API_URL` daripada `.env.production`. Jika backend dialihkan ke akaun/subdomain lain, kemas kini fail tersebut (atau tetapkan `VITE_API_URL` sebelum deploy).

> **Selepas deploy pertama:** tetapkan rahsia token sekali sahaja —
> `npx wrangler secret put JWT_SECRET --config backend/wrangler.jsonc`. Tanpa `JWT_SECRET`, Worker menolak
> semua tulisan API dengan `503 AUTH_NOT_CONFIGURED` dan pengguna tidak boleh log masuk.




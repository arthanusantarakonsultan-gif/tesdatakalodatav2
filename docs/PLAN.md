# PLAN: Rombak Pipeline Impor & Pengecekan Otomatis

Dokumen ini menjadi checklist eksekusi end-to-end untuk memperbaiki seluruh alur impor dan pengecekan otomatis **Konten Trending**, **Produk Trending**, dan **Keyword Volume** (React + Vite + TypeScript, Express `server.ts`, Firestore, mirror Cloud SQL).

## Ringkasan Verifikasi Diagnosis (100% Terkonfirmasi di Kode)

### P0 — Pengecekan otomatis gagal / hilang
- **P0.1 Produk baru dari video ditolak Firestore** — *Terkonfirmasi* di `src/lib/firestore-service.ts` (`upsertCatalogRecordsBatchFirestore`) dan `firestore.rules` (`catalog_products`/`catalog_content` mewajibkan `createdAt == request.time` saat `create`). `set(..., { merge: true })` tanpa `createdAt` menggagalkan seluruh batch, dan error ditelan `catch {}` kosong di `EnrichQueueBar.tsx` serta `KontenTrendingPage.tsx`.
- **P0.2 Pemotongan diam-diam (silent truncation)** — *Terkonfirmasi*:
  - `server.ts`: `/api/admin/enrich-queue/enqueue` memotong `rawItems.slice(0, 300)`.
  - `src/lib/firestore-service.ts`: `updateCatalogMediaBatchFirestore` & `upsertCatalogRecordsBatchFirestore` memotong `items.slice(0, 100)`, sementara `EnrichQueueBar.tsx` tetap memajukan `lastSeqRef`.
  - `server/enrich-queue.ts`: `MAX_PATCH_BUFFER = 300`.
- **P0.3 Timeout terlalu pendek & batas `maxEnrich = 60`** — *Terkonfirmasi* di `server/live-fetch.ts`: `enrichImportRecords` membungkus `fetchProductViewLive`/`fetchTikTokVideoLive` dalam `withItemTimeout(..., 9_500)` padahal `fetchProductViewLive` memakai ladder direct + SSR PoW (>60s). `maxEnrich = Math.min(records.length, 60)` memotong chunk > 60 item.
- **P0.4 Tidak ada status pengecekan per item** — *Terkonfirmasi*: `server/live-fetch.ts` mengisi `enrichedAt: nowIso` meski fetch gagal/timeout, tanpa `checkStatus`, `checkError`, atau retry scheduling.
- **P0.5 Cek hanya jika thumbnail kosong / judul placeholder** — *Terkonfirmasi* di `server/live-fetch.ts` dan `KontenTrendingPage.tsx`.
- **P0.6 Antrean in-memory & bar hanya hidup di tab tertentu** — *Terkonfirmasi*: `server/enrich-queue.ts` murni di memori server, dan `EnrichQueueBar` hanya terpasang di `BulkImportPanel.tsx` & `GeneratorPromptPanel.tsx`.

### P1 — Parser, Integritas Data & Dedup
- **P1.1 `findBestObjectArray` hanya ambil satu array** — *Terkonfirmasi* di `src/lib/import-engine.ts`; gagal untuk multi-section (`{konten_trending:[...], produk_trending:[...]}`) dan grouped-by-category (`{Kecantikan:[...], Elektronik:[...]}`).
- **P1.2 Urutan alias & salah ambil `author_id`** — *Terkonfirmasi*: `'id'` mendahului `'video_id'`/`'aweme_id'`; `'author_id'` masuk alias `handle`; belum mengumpulkan semua `productIds[]` dari `product_ids`, `products[]`, `anchors[]`, `goods_list[]`.
- **P1.3 Format belum lengkap** — *Terkonfirmasi*: belum ada `{headers, rows}`, tabel Markdown, string array polos, JSON-di-dalam-string, serta validasi ID notasi ilmiah (`7.71E+18`).
- **P1.4 Data palsu/karang (fake defaults)** — *Terkonfirmasi* di `import-engine.ts` (`priceIdr: 49000/45000`, `views: 15000`, `commPct: 10`, `likes: 120`, `vol: 12000`, `sales: 450`, `growth: 18.5`, `peak: 'Des 2026'`, `bars: [...]`, `durationSec: 32`, `@kreator_id`) dan `GeneratorPromptPanel.tsx` (`views`, `likes`, `comments`, `shares`, `durationSec`, `engagementRate`, `bars`, random ID `kw_ai_${Date.now()}_${idx}`). `BulkImportPanel.tsx` default `dateMode = '7d'` yang menyebar tanggal palsu.
- **P1.5 Cek duplikat berbasis limit 500 klien** — *Terkonfirmasi*: `firestore-service.ts` `limit(500)` dipakai `AdminDashboardPage.tsx` membangun `existingIds`. Dokumen lama di luar 500 teratas dianggap baru dan ditolak `firestore.rules`.
- **P1.6 `saveCatalogRecordsToFirestore` menimpa field terverifikasi** — *Terkonfirmasi*: tidak melindungi field hasil cek & record `terkunci`/`manual`.
- **P1.7 ID acak (`vid_imp_...`, `prod_imp_...`, `kw_imp_...`)** — *Terkonfirmasi*: menyebabkan duplikat saat impor ulang.
- **P1.8 Empty `catch {}` pada write background** — *Terkonfirmasi* di `AdminDashboardPage.tsx`, `BulkImportPanel.tsx`, `EnrichQueueBar.tsx`, `KontenTrendingPage.tsx`, `GeneratorPromptPanel.tsx`.

### Catatan Tambahan
- `server/live-fetch.ts` oEmbed fallback juga memasang `durationSec: 38` tetap; perlu dibersihkan menjadi `0` jika tidak ada durasi asli dari sumber.
- `firestore.rules` mewajibkan `isValidId(id)` berpola `^[a-zA-Z0-9_\-]+$` (panjang 1–128) dan `isValidStringList` yang memeriksa elemen pertama array string. Semua ID deterministik baru (`kw_...`, `check_jobs`, `catalog_snapshots`, `import_batches`) harus mengikuti pola ini.

---

## Checklist Fase Eksekusi

### Fase 1: Perbaiki bug tulis & batas data P0
- [x] `src/lib/firestore-service.ts`: hapus pemotongan `.slice(0, 100)`, cek eksistensi dokumen di Firestore secara chunked (`documentId()` in batches of 30) agar `createdAt` selalu ada saat `create` dan dipertahankan saat `update`.
- [x] `server.ts`: hapus pemotongan `.slice(0, 300)` pada `/api/admin/enrich-queue/enqueue`.
- [x] `server/enrich-queue.ts`: naikkan `MAX_PATCH_BUFFER` (kompatibilitas transisi ke `check_jobs`).
- [x] `server/live-fetch.ts`: naikkan timeout `enrichImportRecords` (70s), hapus batas `maxEnrich = 60`, jangan stempel `enrichedAt` / `verified` kalau tidak `source === 'live'`, hapus fallback `durationSec: 38` pada oEmbed.
- [x] Hapus `catch {}` kosong pada write di `EnrichQueueBar.tsx` dan `KontenTrendingPage.tsx`.

### Fase 2: Rombak parser universal & tes unit
- [x] `src/lib/import-engine.ts`:
  - [x] Telusuri seluruh tree JSON untuk mengumpulkan semua koleksi record beserta `sourcePath` dan pewarisan kategori induk.
  - [x] Klasifikasi section per grup/per baris (`content` / `products` / `keywords`) sehingga 1 file bisa mengisi 3 section sekaligus.
  - [x] Dukung semua format: array datar, objek tunggal, wrapper API nested, map keyed by ID, grouped-by-section, grouped-by-category, `{headers/columns, rows}`, tabel Markdown, string array polos, baris URL polos, JSON-dalam-string, NDJSON, komentar, trailing comma, quoting 19-digit ID, CSV/TSV.
  - [x] Prioritas alias ketat tanpa bergantung urutan key (`video_id`/`aweme_id` > URL video > `id`; `product_id` > URL produk > `id`).
  - [x] Hapus `'author_id'` dari alias `handle`; abaikan `author.id`, `shop.id`, `music.id`, `category.id`.
  - [x] Kumpulkan semua `productIds[]` dari `product_id`, `product_ids`, `products[]`, `anchors[]`, `goods_list[]`, comma-separated string, dan URL.
  - [x] Deteksi ID korup notasi ilmiah (`7.71E+18`) → tandai `invalid_id` dengan alasan jelas.
  - [x] Izinkan judul kosong bila ada videoId / productId / URL valid.
  - [x] Deduplikasi video dalam 1 batch dan gabungkan `productIds[]` (`merged_links`).
  - [x] Hapus semua default palsu; gunakan `0` / string kosong + `missingFields: string[]`.
  - [x] ID deterministik untuk keyword (`kw_<hash>` dari normalisasi `keyword|country|cat`).
  - [x] Sertakan outcome per baris (`inserted | updated | duplicate_video | merged_links | invalid`) dan hitungan per section.
- [x] `src/lib/logic.test.ts`: tambahkan tes komprehensif untuk semua format parser, multi-section, multi-category, merge `productIds`, ID notasi ilmiah, tanpa fake defaults, dan batch 1.000 baris. Jalankan `npm test`.

### Fase 3: Skema, `firestore.rules`, Blueprint, Dedup & Snapshot
- [x] `src/types.ts`: tambah `CheckStatus`, field baru pada `ContentItem` (`productIds`, `checkStatus`, `checkedAt`, `checkError`, `missingFields`), `ProductItem` (`checkStatus`, `checkedAt`, `checkError`, `missingFields`, `linkedVideoCount`), `KeywordItem` (`productIds`, `missingFields`), serta tipe `ImportBatch`, `ImportRow`, `CheckJob`, `CatalogSnapshot`.
- [x] `src/lib/firestore-service.ts`:
  - [x] Kompatibel mundur saat membaca dokumen lama tanpa field baru.
  - [x] Sinkronkan `toFirestoreContentDoc`, `toFirestoreProductDoc`, `toFirestoreKeywordDoc`.
  - [x] Implementasikan `checkDocumentExistsMap` chunked dari Firestore (bukan cache 500 klien).
  - [x] Proteksi `createdAt`, field hasil cek (`verified`/`partial`), dan record `terkunci`/`manual` agar tidak tertimpa data kosong.
  - [x] Simpan `catalog_snapshots/{section}_{entityId}_{capturedOn}` saat produk/keyword yang sudah ada diperbarui (cek eksistensi harian terlebih dahulu karena `update: if false`).
  - [x] CRUD batch `import_batches`, `import_batches/{batchId}/rows/{n}`, dan antrean durable `check_jobs` (transaksi lease `lockedAt`, pause/resume/retry).
- [x] `firestore.rules`: tambah aturan admin-only ketat untuk `import_batches` (+ `rows`), `check_jobs`, `catalog_snapshots`, dan izinkan field baru pada `catalog_content`/`catalog_products`/`catalog_keywords` tanpa melonggarkan aturan yang ada.
- [x] `firebase-blueprint.json` & `firestore.rules.test.ts`: perbarui agar sinkron dengan seluruh koleksi dan field baru.
- [x] Jalankan ESLint rules (`npx eslint firestore.rules`) & `npx tsx --test firestore.rules.test.ts`.

### Fase 4: Endpoint cek & worker antrean global
- [x] `server.ts`: tambah endpoint admin-only `POST /api/admin/check/video` dan `POST /api/admin/check/product` (timeout 70s, 1 item per request, status ketat: hanya `source === 'live'` → `verified`, catalog fallback max `partial`).
- [x] `src/lib/api.ts`: tambah wrapper `checkVideoAdmin` dan `checkProductAdmin`.
- [x] `src/lib/check-worker.ts`: worker global berbasis Firestore `check_jobs` dengan lease transaksi (`lockedAt`, rilis lease kadaluarsa > 2 menit), concurrency video `3` & product `2`, client timeout `90s`, retry backoff (1m, 5m, 15m, maks 3x) untuk `blocked`/timeout/network, auto-enqueue job `product` untuk `productIds` baru yang ditemukan dari video, update `linkedVideoCount` & `productName`, dukung pause/resume/retry failed.
- [x] `src/pages/AdminDashboardPage.tsx`: pasang worker global agar tetap berjalan lintas tab dan melanjutkan job yang belum selesai saat halaman di-refresh; perbarui `handleImport` memakai pipeline baru (tanpa limit 500 klien, tanpa `catch {}` kosong, tulis `import_batches` + `check_jobs`).
- [x] `src/components/admin/GeneratorPromptPanel.tsx`: hapus fake defaults (`views`, `likes`, `comments`, `shares`, `durationSec`, `engagementRate`, `bars`, random keyword ID), hapus loop blocking `enrichMediaBatch`, sambungkan ke writer aman & `check_jobs`.
- [x] `src/pages/KontenTrendingPage.tsx`: pastikan auto-enrich hanya menargetkan dokumen yang belum dicek, melalui jalur aman, dan tidak menelan error diam-diam.

### Fase 5: Perbarui UI admin & tampilan data kosong (`"—"`)
- [x] `src/components/admin/BulkImportPanel.tsx`:
  - [x] Preview menampilkan hitungan per section (multi-section!), `inserted` / `updated` / `duplicate_video` / `merged_links` / `invalid`, mapping kolom, dan sampel baris.
  - [x] Ubah default `dateMode` dari `'7d'` ke `'auto'`.
  - [x] Tombol unduh laporan baris gagal/invalid (CSV & JSON).
- [x] `src/components/admin/EnrichQueueBar.tsx`:
  - [x] Panel progres global berbasis `check_jobs` (antre, diproses, verified, partial, gagal, produk terhubung).
  - [x] Tombol Pause, Resume, Retry Failed, dan daftar status/error per item.
- [x] `src/pages/KontenTrendingPage.tsx`, `src/pages/ProdukTrendingPage.tsx`, `src/pages/KeywordVolumePage.tsx`: tampilkan `"—"` untuk metrik angka yang kosong atau tercatat di `missingFields`.

### Fase 6: Verifikasi akhir & laporan jujur
- [x] Jalankan `npm test`, `npx tsx --test firestore.rules.test.ts`, `npx eslint firestore.rules`, `compile_applet`, dan `lint_applet`.
- [x] `restart_dev_server` & smoke test Playwright (`http://localhost:3000`, nol console error).
- [x] Centang seluruh item yang selesai di `docs/PLAN.md`.
- [x] Deploy `firestore.rules` ke Firebase produksi (`Firestore rules deploy completed`).

---

## Risiko & Mitigasi
| Risiko | Mitigasi |
|---|---|
| `firestore.rules` belum ter-deploy saat aplikasi diuji live | Beri pesan error Firestore yang jelas (tidak ditelan `catch {}`), jalankan `DeployRules` jika tersedia atau cantumkan langkah deploy manual dengan tegas. |
| Dua tab admin terbuka bersamaan mengambil job yang sama | Lease berbasis Firestore transaction (`lockedAt` + `lockedBy`) dengan masa kadaluarsa 2 menit. |
| Rate-limit / blokir dari TikTok Shop / TikTok saat pengecekan massal | Concurrency rendah (video `3`, product `2`), status `blocked` dengan retry backoff (1m, 5m, 15m, maks 3x), dan status jujur `partial`/`blocked`/`failed`. |
| Dokumen lama di Firestore belum memiliki field baru | Normalisasi defensif saat membaca dokumen agar UI dan update tetap kompatibel mundur. |
| Batch impor besar (> 100 atau 1.000 baris) melebihi batas writeBatch Firestore (500 operasi) | Chunking semua writeBatch maksimal `300` operasi dan `documentId()` query maksimal `30` ID per request. |
| Perubahan `firestore.rules` memicu bug keamanan | Ikuti workflow ESLint `@firebase/eslint-plugin-security-rules`, tidak melonggarkan aturan yang ada, dan uji lewat `firestore.rules.test.ts`. |

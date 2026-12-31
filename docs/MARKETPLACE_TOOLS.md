# Dokumentasi Teknis: Product View & TikTok Tools

Dokumen ini menjelaskan arsitektur, kontrak API, mekanisme ketahanan pengambilan data, batas keamanan, dan contoh payload untuk dua fitur utama di **LarisData** (berjalan di atas Express `server.ts` + React Vite):

1. **Product View** (`POST /api/product-view`, `GET /api/product-view/download-image`)
2. **TikTok Tools** (`POST /api/tiktok-tools/resolve`, `GET /api/tiktok-tools/download`)

---

## 1. Keamanan & Kontrol Akses

- **Autentikasi wajib**: Seluruh endpoint tool membutuhkan sesi login yang valid melalui header `Authorization: Bearer <token>`. Untuk endpoint download browser (`<img>`, `<video>`, atau tautan unduh langsung), token juga dapat dikirim melalui query parameter `?token=<token>`.
- **Daftar domain resmi**: Server hanya menerima dan mengikuti redirect ke host TikTok Shop, Tokopedia Shop, dan CDN media yang masuk daftar resmi. URL yang menyertakan kredensial (`user:pass@`) langsung ditolak.
- **Validasi alamat tujuan sebelum koneksi**: Setiap hop DNS diperiksa terlebih dahulu; alamat privat, lokal, link-local, CGNAT, atau IPv4-mapped IPv6 langsung ditolak. Redirect diikuti manual maksimal **6 hop** dengan validasi ulang di setiap hop.
- **Pengamanan file lokal**: Endpoint download gambar hanya mengizinkan path lokal yang benar-benar berada di dalam direktori `/images/` (path traversal ditolak).
- **Batas ukuran payload**:
  - Proxy gambar: maks **25 MB**
  - Proxy video/audio: maks **300 MB**

---

## 2. Alur Pengambilan Data (Fetch Ladder)

### A. Product View (`POST /api/product-view`)
1. Validasi input (`parseProductInput`): mendukung ID numerik murni (`10-24` digit), URL penuh (`shop-id.tokopedia.com/pdp/...`, `shop-id.tiktok.com/view/product/...`, query `product_id`/`item_id`/`pdp_id`), shortlink (`vt.tiktok.com`, `tokopedia.link`), atau teks share.
2. Normalisasi kandidat URL: `shop-id.tiktok.com/view/product/{id}` diprioritaskan ke `shop-id.tokopedia.com/pdp/{id}` karena rute kanonis tersebut mengembalikan struktur `loaderData` lengkap.
3. **Cache segar (memory + disk)**: Jika cache berusia `< 10 menit`, langsung dikembalikan (`fromCache: true`).
4. **Pengambilan langsung** dengan User-Agent standar (`Discordbot`, `Slackbot`).
5. **Challenge ladder (maks 4 percobaan)** untuk halaman verifikasi sementara, dengan jeda eksponensial (`1.5s -> 3s -> 6s`) dan manajemen cookie sesi non-destruktif.
6. **Fallback**:
   - Cache lama (hingga `7 hari`) jika akses live sedang dibatasi sementara.
   - Katalog internal / showcase produk jika tersedia.
   - Jika benar-benar tidak ditemukan atau dibatasi tanpa snapshot, kembalikan error terstruktur (`ok: false`, `code`, `error`).

### B. TikTok Tools (`POST /api/tiktok-tools/resolve`)
1. Validasi input (`parseTikTokVideoInput`): menerima URL video TikTok, shortlink `vt.tiktok.com`/`vm.tiktok.com`, pola `@handle/video/{id}`, atau Video ID numerik.
2. Resolusi shortlink ke URL kanonis (manual redirect, maks 6 hop).
3. Ekstraksi metadata dari HTML (`__UNIVERSAL_DATA_FOR_REHYDRATION__`, fallback `SIGI_STATE`) melalui `server/tiktok-video-service.ts`:
   - Prioritas varian: **Tanpa Watermark (HD)** (`playAddr`) -> **Tanpa Watermark (SD)** (bitrate terendah `bitrateInfo`) -> **Dengan Watermark** (`downloadAddr`) -> **Thumbnail Cover (HD)**.
   - Metadata tambahan: avatar kreator, resolusi (`width × height`), statistik (`views`, `likes`, `comments`, `shares`, `collects`), dan track audio (hanya URL dari CDN resmi).
4. **Fallback `oEmbed` resmi TikTok** untuk mengambil thumbnail, judul, dan informasi kreator saat HTML tidak memuat payload video.
5. **Fallback katalog studio** jika video ada di dataset internal.

---

## 3. Variabel Lingkungan

| Nama | Fungsi | Default |
|---|---|---|
| `LARISDATA_PV_CACHE_PATH` | Lokasi file cache disk Product View | `.data/product-view-cache.json` |
| `LARISDATA_COOKIE_CACHE_PATH` | Lokasi penyimpanan cookie sesi challenge | `.data/ssr-cookies.json` |
| `KATALIS_COOKIE_CACHE_PATH` | Alias kompatibilitas untuk cookie sesi | — |

---

## 4. Kode Error Terstandar

Semua respons gagal menggunakan format:
```json
{
  "ok": false,
  "code": "ERROR_CODE",
  "error": "Pesan bahasa Indonesia yang jelas untuk pengguna."
}
```

| Kode | HTTP Status | Arti |
|---|---|---|
| `INVALID_INPUT` | 400 | Input kosong, format salah, atau path gambar lokal tidak valid |
| `DISALLOWED_DOMAIN` | 400 | Domain bukan marketplace atau CDN resmi yang diizinkan |
| `SESSION_INVALID` | 401 | Sesi login kosong atau sudah kedaluwarsa |
| `NOT_FOUND` | 404 | Produk atau video tidak ditemukan / telah dihapus |
| `PRODUCT_INACTIVE` | 410 | Produk sudah tidak aktif atau tidak dijual |
| `PAYLOAD_TOO_LARGE` | 413 | Ukuran media melebihi batas (25 MB gambar / 300 MB video) |
| `NO_STRUCTURED_DATA` | 422 | Halaman terbuka tetapi data terstruktur tidak tersedia |
| `ACCESS_RESTRICTED` | 429 / 403 | Akses langsung dibatasi sementara oleh verifikasi marketplace |
| `TIMEOUT` | 504 | Permintaan melebihi batas waktu |
| `FETCH_FAILED` | 502 | Gagal menghubungi server sumber |

---

## 5. Contoh Request & Response

### `POST /api/product-view`
Request:
```json
{ "query": "https://shop-id.tiktok.com/view/product/1737780698304775298" }
```
Response (`200 OK`):
```json
{
  "ok": true,
  "data": {
    "productId": "1737780698304775298",
    "canonicalUrl": "https://shop-id.tokopedia.com/pdp/1737780698304775298",
    "source": "live",
    "fromCache": false,
    "title": "Nama Produk...",
    "shopName": "Nama Toko",
    "rating": 4.9,
    "reviewCount": 120,
    "soldCount": 450,
    "totalStock": 320,
    "images": ["https://p16-oec-sg.ibyteimg.com/..."],
    "skus": [
      {
        "id": "1737780698304775299",
        "name": "Warna / Ukuran",
        "priceIdr": 129000,
        "origPriceIdr": 199000,
        "discountLabel": "-35%",
        "stock": 40
      }
    ],
    "fetchedAt": "2026-12-29T01:00:00.000Z"
  }
}
```

### `GET /api/product-view/download-image`
```
GET /api/product-view/download-image?url=https%3A%2F%2Fp16-oec-sg.ibyteimg.com%2F...&filename=produk-1.jpg&format=jpeg&token=<TOKEN>
```
Mengembalikan stream gambar dengan header `Content-Type` sesuai format dan `Content-Disposition: attachment`.

### `POST /api/tiktok-tools/resolve`
Request (menerima field `query` atau alias `url`):
```json
{ "query": "https://www.tiktok.com/@kreator/video/7704991935164878087" }
```
Response (`200 OK`):
```json
{
  "ok": true,
  "data": {
    "videoId": "7704991935164878087",
    "canonicalUrl": "https://www.tiktok.com/@kreator/video/7704991935164878087",
    "source": "live",
    "sourceKind": "rehydration",
    "author": "Nama Kreator",
    "handle": "@kreator",
    "width": 1080,
    "height": 1920,
    "stats": { "views": 120000, "likes": 8500, "comments": 320, "shares": 410, "collects": 900 },
    "variants": [
      { "label": "Tanpa Watermark (HD)", "url": "https://...", "quality": "1080×1920", "sizeLabel": "4.2 MB", "watermark": false, "proxied": true },
      { "label": "Tanpa Watermark (SD)", "url": "https://...", "quality": "lower_540_0", "sizeLabel": "1.8 MB", "watermark": false, "proxied": true },
      { "label": "Dengan Watermark", "url": "https://...", "quality": "1080×1920", "sizeLabel": "Resmi TikTok", "watermark": true, "proxied": true },
      { "label": "Thumbnail Cover (HD)", "url": "https://...", "quality": "1080×1920", "sizeLabel": "JPG Original", "watermark": false, "proxied": true }
    ]
  }
}
```

### `GET /api/tiktok-tools/download`
```
GET /api/tiktok-tools/download?url=https%3A%2F%2Fv16-webapp-prime.tiktok.com%2F...&filename=video.mp4&download=1&token=<TOKEN>
```
Mendukung header `Range` / `206 Partial Content` untuk pemutaran inline (`download=0` atau `inline=1`) serta unduhan langsung (`download=1`).

---

## 6. Peluang Pengembangan Berikutnya (Opsional)

- **Rate limit & cache terdistribusi (Redis)** per pengguna untuk skenario multi-instance.
- **Antrean background job** untuk proses enrichment / impor massal ratusan produk tanpa menahan request HTTP.
- **Browser rendering opsional (feature-flagged)** sebagai lapis terakhir hanya jika diperlukan di lingkungan khusus.
- **Monitoring tingkat keberhasilan parsing** per host marketplace untuk deteksi dini perubahan struktur HTML.

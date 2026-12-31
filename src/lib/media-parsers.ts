/**
 * Pure URL parsing, host allowlist, and HD image URL upgrade helpers.
 * Mirrors Katalis's product-view-service and tiktok-video-service guards.
 */

export const ALLOWED_MARKETPLACE_HOSTS = new Set<string>([
  'shop-id.tokopedia.com',
  'www.tokopedia.com',
  'tokopedia.com',
  'tokopedia.link',
  'vt.tokopedia.com',
  'shop.tiktok.com',
  'shop-id.tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vt.tiktok.com',
  'vm.tiktok.com',
]);

export const SHORTLINK_HOSTS = new Set<string>([
  'vt.tiktok.com',
  'vm.tiktok.com',
  'tokopedia.link',
  'vt.tokopedia.com',
]);

const ALLOWED_CDN_SUFFIXES = [
  '.tiktokcdn.com',
  '.tiktokcdn-us.com',
  '.tiktokcdn-eu.com',
  '.tiktokcdn-id.com',
  '.tiktokv.com',
  '.tiktokv.us',
  '.byteoversea.com',
  '.byteimg.com',
  '.ibyteimg.com',
  '.muscdn.com',
  '.musical.ly',
  '.tokopedia.net',
  '.tokopedia.com',
  '.unsplash.com',
  '.googleusercontent.com',
];

export const TIKTOK_VIDEO_HOSTS = new Set<string>([
  'www.tiktok.com',
  'm.tiktok.com',
  'vt.tiktok.com',
  'vm.tiktok.com',
  'tiktok.com',
]);

export function isAllowedMarketplaceUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    return ALLOWED_MARKETPLACE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isAllowedTikTokVideoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    return TIKTOK_VIDEO_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function buildCanonicalTikTokVideoUrl(videoId: string, uniqueId?: string | null): string {
  const cleanId = videoId.trim();
  const cleanHandle = (uniqueId || '').replace(/^@+/, '').trim();
  if (cleanHandle && cleanHandle !== '_' && cleanHandle.toLowerCase() !== 'kreator') {
    return `https://www.tiktok.com/@${cleanHandle}/video/${cleanId}`;
  }
  return `https://www.tiktok.com/@_/video/${cleanId}`;
}

export function isShortlinkHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (SHORTLINK_HOSTS.has(host)) return true;
    if ((host === 'www.tiktok.com' || host === 'tiktok.com') && /^\/t\/[a-zA-Z0-9]+/.test(parsed.pathname)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isAllowedMediaCdnUrl(rawUrl: string | undefined | null): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if ((host === 'www.tiktok.com' || host === 'm.tiktok.com') && parsed.pathname.startsWith('/aweme/')) {
      return true;
    }
    return ALLOWED_CDN_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix));
  } catch {
    return false;
  }
}

export function upgradeToOriginalImageUrl(
  rawUrl: string,
  format: 'jpeg' | 'png' = 'jpeg'
): string {
  if (!rawUrl || rawUrl.startsWith('/')) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    const tplvMatch = parsed.pathname.match(/~tplv-([a-z0-9]+)-[^/?]+/i);
    if (tplvMatch?.[1]) {
      const ns = tplvMatch[1];
      const replacement =
        format === 'png'
          ? `~tplv-${ns}-origin-png.png`
          : `~tplv-${ns}-origin-jpeg.jpeg`;
      parsed.pathname = parsed.pathname.replace(/~tplv-[a-z0-9]+-[^/?]+/i, replacement);
      return parsed.toString();
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

export function isAllowedLocalImagePath(rawPath: string | undefined | null): rawPath is string {
  if (!rawPath || typeof rawPath !== 'string') return false;
  if (!rawPath.startsWith('/images/')) return false;
  if (rawPath.includes('\0') || rawPath.includes('..') || rawPath.includes('\\')) return false;
  return /^\/images\/[a-zA-Z0-9._\-\/]+$/.test(rawPath);
}

export function extractProductIdFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    for (const key of ['product_id', 'item_id', 'pdp_id']) {
      const qv = parsed.searchParams.get(key);
      if (qv && /^\d{10,24}$/.test(qv)) return qv;
    }
    const patterns = [
      /\/pdp\/product\/(\d{10,24})/,
      /\/pdp\/(?:[^/]+\/)?(\d{10,24})/,
      /\/view\/product\/(\d{10,24})/,
      /\/product\/(\d{10,24})/,
      /\/(\d{10,24})\/?$/,
      /(\d{15,24})/,
    ];
    for (const re of patterns) {
      const m = `${parsed.pathname}${parsed.search}`.match(re);
      if (m?.[1]) return m[1];
    }
    return null;
  } catch {
    return null;
  }
}

export function extractProductIdFromRecord(rec: {
  productId?: unknown;
  shopUrl?: unknown;
  productUrl?: unknown;
  videoUrl?: unknown;
}): string | null {
  const direct = String(rec.productId ?? '').trim();
  if (/^\d{10,24}$/.test(direct)) return direct;

  const videoUrlStr = String(rec.videoUrl ?? '').trim();
  const videoId = videoUrlStr ? extractTikTokVideoIdFromUrl(videoUrlStr) : null;

  for (const raw of [rec.productUrl, rec.shopUrl]) {
    const s = String(raw ?? '').trim();
    if (!s) continue;
    const explicitProductMatch = s.match(
      /(?:product_id|goods_id|pdp_id|sku_id)[=/](\d{10,24})|\/(?:pdp\/(?:product\/)?|view\/product\/|product\/)(\d{10,24})/i
    );
    const explicitId = explicitProductMatch?.[1] || explicitProductMatch?.[2];
    if (explicitId) return explicitId;
    const fromUrl = extractProductIdFromUrl(s);
    if (fromUrl && fromUrl !== videoId && !/\/(?:video|photo)\/\d+/i.test(s)) {
      return fromUrl;
    }
  }

  if (videoUrlStr) {
    const embeddedProductMatch = videoUrlStr.match(
      /(?:product_id|goods_id|pdp_id|sku_id)[=/](\d{10,24})|\/(?:pdp\/(?:product\/)?|view\/product\/|product\/)(\d{10,24})/i
    );
    const embeddedId = embeddedProductMatch?.[1] || embeddedProductMatch?.[2];
    if (embeddedId && embeddedId !== videoId) return embeddedId;
  }

  return null;
}

export function parseProductInput(rawInput: string): {
  kind: 'id' | 'url' | 'shortlink' | 'invalid';
  productId: string | null;
  extractedUrl: string | null;
  error?: string;
} {
  const cleaned = rawInput.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return {
      kind: 'invalid',
      productId: null,
      extractedUrl: null,
      error: 'Masukkan Product ID atau URL produk TikTok Shop / Tokopedia Shop.',
    };
  }
  if (/^\d{10,24}$/.test(cleaned)) {
    return { kind: 'id', productId: cleaned, extractedUrl: null };
  }
  const urlMatch = cleaned.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) {
    const candidate = urlMatch[0].replace(/[),.;!?]+$/, '');
    if (!isAllowedMarketplaceUrl(candidate)) {
      return {
        kind: 'invalid',
        productId: null,
        extractedUrl: candidate,
        error: 'Gunakan tautan TikTok Shop atau Tokopedia Shop yang valid.',
      };
    }
    const id = extractProductIdFromUrl(candidate);
    if (isShortlinkHost(candidate) && !id) {
      return { kind: 'shortlink', productId: null, extractedUrl: candidate };
    }
    return { kind: 'url', productId: id, extractedUrl: candidate };
  }
  const embeddedId = cleaned.match(/\b(\d{14,24})\b/);
  if (embeddedId?.[1]) {
    return { kind: 'id', productId: embeddedId[1], extractedUrl: null };
  }
  return {
    kind: 'invalid',
    productId: null,
    extractedUrl: null,
    error: 'Format tidak dikenali. Contoh: 1733562465263911995 atau https://shop-id.tokopedia.com/pdp/...',
  };
}

export function extractTikTokVideoIdFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    for (const key of ['item_id', 'share_item_id', 'aweme_id', 'video_id']) {
      const qv = parsed.searchParams.get(key);
      if (qv && /^\d{10,24}$/.test(qv)) return qv;
    }
    const path = parsed.pathname;
    const patterns = [
      /\/video\/(\d{10,24})/,
      /\/photo\/(\d{10,24})/,
      /\/v\/(\d{10,24})/,
      /\/player\/v1\/(\d{10,24})/,
      /\/embed\/v\d+\/(\d{10,24})/,
    ];
    for (const re of patterns) {
      const m = path.match(re);
      if (m?.[1]) return m[1];
    }
    return null;
  } catch {
    return null;
  }
}

export function parseTikTokVideoInput(rawInput: string): {
  url: string | null;
  videoId: string | null;
  kind: 'url' | 'id' | 'invalid';
} {
  const input = rawInput.replace(/\s+/g, ' ').trim();
  if (!input) return { url: null, videoId: null, kind: 'invalid' };

  // Pure numeric Video ID (10-24 digits)
  if (/^[1-9][0-9]{9,23}$/.test(input)) {
    return { url: null, videoId: input, kind: 'id' };
  }

  // URL with protocol or bare domain (e.g. vt.tiktok.com/..., www.tiktok.com/@.../video/...)
  const explicitUrlMatch = input.match(/https?:\/\/[^\s"'<>]+/i);
  const bareDomainMatch = !explicitUrlMatch
    ? input.match(/\b((?:www\.|m\.|vt\.|vm\.)?tiktok\.com\/[^\s"'<>]+)/i)
    : null;
  const candidateRaw = explicitUrlMatch?.[0] ?? (bareDomainMatch ? `https://${bareDomainMatch[1]}` : null);

  if (candidateRaw) {
    const url = candidateRaw.replace(/[),.;!?]+$/, '');
    if (!isAllowedTikTokVideoUrl(url)) {
      return { url: null, videoId: null, kind: 'invalid' };
    }
    const id = extractTikTokVideoIdFromUrl(url);
    return { url, videoId: id, kind: 'url' };
  }

  // Shorthand @username/video/ID or @_/video/ID
  const atPattern = input.match(/@([\w.\-]+)\/(?:video|photo)\/(\d{10,24})/);
  if (atPattern) {
    return {
      url: buildCanonicalTikTokVideoUrl(atPattern[2], atPattern[1]),
      videoId: atPattern[2],
      kind: 'url',
    };
  }

  // Embedded bare Video ID inside share text
  const bareId = input.match(/\b([1-9][0-9]{14,23})\b/) ?? input.match(/\b([1-9][0-9]{9,23})\b/);
  if (bareId) return { url: null, videoId: bareId[1], kind: 'id' };
  return { url: null, videoId: null, kind: 'invalid' };
}

export function buildCandidateProductUrls(productId: string | null, originalUrl?: string | null): string[] {
  const out: string[] = [];
  if (productId) {
    out.push(`https://shop-id.tokopedia.com/pdp/${productId}`);
    out.push(`https://shop-id.tokopedia.com/pdp/product/${productId}`);
    out.push(`https://shop.tiktok.com/view/product/${productId}`);
  }
  if (originalUrl && isAllowedMarketplaceUrl(originalUrl) && !/shop-id\.tiktok\.com/i.test(originalUrl)) {
    out.push(originalUrl);
  }
  return Array.from(new Set(out));
}

export function sanitizeDownloadFilename(raw: string, fallback = 'larisdata-media'): string {
  const cleaned = raw
    .replace(/[\r\n]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 120);
  return cleaned || fallback;
}

export function isMarketplaceChallengeHtml(html: string): boolean {
  if (!html) return true;
  const head = html.slice(0, 5000).toLowerCase();
  if (
    head.includes('ssr-challenge-config') ||
    head.includes('ssr_challenge') ||
    head.includes('__promise_lucifer') ||
    head.includes('unisec/ssr') ||
    head.includes('<title>security check</title>') ||
    head.includes('oec-ttweb-captcha') ||
    head.includes('verify to continue') ||
    head.includes('access denied') ||
    head.includes('captcha-verify')
  ) {
    return true;
  }
  return html.length < 1200 && /challenge|captcha|robot/i.test(head);
}

export function isProductNotFoundHtml(html: string, status: number): 'NOT_FOUND' | 'PRODUCT_INACTIVE' | null {
  if (status === 404 || status === 410) return 'NOT_FOUND';
  if (!html) return null;
  const lower = html.slice(0, 12_000).toLowerCase();
  if (
    lower.includes('product is no longer available') ||
    lower.includes('produk tidak tersedia') ||
    lower.includes('produk sudah tidak dijual') ||
    lower.includes('produk sedang tidak aktif') ||
    lower.includes('item_sold_out_removed')
  ) {
    return 'PRODUCT_INACTIVE';
  }
  if (
    lower.includes('page not found') ||
    lower.includes('halaman tidak ditemukan') ||
    lower.includes('product not found') ||
    lower.includes('produk tidak ditemukan')
  ) {
    return 'NOT_FOUND';
  }
  return null;
}

export function getApiErrorHint(code?: string): string | null {
  switch (code) {
    case 'ACCESS_RESTRICTED':
      return 'Akses langsung dibatasi sementara oleh verifikasi keamanan marketplace. Tunggu sebentar lalu klik Coba Lagi.';
    case 'NOT_FOUND':
      return 'Produk atau video tidak ditemukan atau sudah dihapus oleh pemilik.';
    case 'PRODUCT_INACTIVE':
      return 'Produk saat ini tidak aktif atau sudah tidak dijual.';
    case 'TIMEOUT':
      return 'Permintaan melebihi batas waktu. Periksa koneksi atau coba ulang.';
    case 'DISALLOWED_DOMAIN':
      return 'Domain tidak termasuk dalam daftar marketplace resmi yang diizinkan.';
    case 'NO_STRUCTURED_DATA':
      return 'Halaman berhasil dibuka tetapi struktur data produk/video tidak ditemukan.';
    case 'PAYLOAD_TOO_LARGE':
      return 'Ukuran file media melebihi batas maksimum yang diizinkan.';
    default:
      return null;
  }
}

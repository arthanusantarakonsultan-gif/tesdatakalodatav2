import type {
  CheckStatus,
  ColumnMappingEntry,
  ContentItem,
  ImportPreviewResult,
  ImportRowIssue,
  ImportRowOutcome,
  ImportSection,
  KeywordItem,
  ProductItem,
} from '../types.ts';
import { formatDuration } from './format.ts';
import {
  extractProductIdFromUrl,
  extractTikTokVideoIdFromUrl,
  parseProductInput,
  parseTikTokVideoInput,
} from './media-parsers.ts';

/**
 * Universal Smart Bulk Import Engine (v3).
 * - Walks the entire JSON tree to collect ALL sections & category groups in one file.
 * - Supports flat arrays, single objects, nested API wrappers, ID-keyed maps,
 *   grouped-by-section, grouped-by-category, {headers, rows}, Markdown tables,
 *   bare string arrays, plain URL/ID lines, JSON-in-string, NDJSON, comments,
 *   single quotes, unquoted keys, trailing commas, CSV, and TSV.
 * - Preserves 15-24 digit IDs and flags scientific-notation corrupted IDs (e.g. 7.71E+18).
 * - Collects ALL linked productIds[] per video from product_id, product_ids, products[],
 *   anchors[], goods_list[], comma-separated strings, and URLs.
 * - NEVER fabricates fake metrics, prices, dates, handles, durations, or trend bars.
 */

const FIELD_ALIASES: Record<ImportSection, Record<string, string[]>> = {
  content: {
    id: [
      'video_id',
      'videoid',
      'aweme_id',
      'awemeid',
      'content_id',
      'contentid',
      'tiktok_id',
      'tiktokid',
      'post_id',
      'postid',
      'vid',
      'item_id',
      'id',
      'kode',
      '__map_key',
    ],
    title: [
      'title',
      'judul',
      'caption',
      'hook',
      'deskripsi',
      'desc',
      'video_title',
      'text',
      'content',
      'video_desc',
      'description',
      'name',
    ],
    productName: [
      'productname',
      'product_name',
      'produk',
      'nama_produk',
      'product',
      'product_title',
      'goods_name',
      'item_name',
      'spu_name',
    ],
    creator: [
      'creator',
      'kreator',
      'author',
      'nama_kreator',
      'creator_name',
      'creatorname',
      'author_nickname',
      'author_name',
      'nickname',
      'account_name',
    ],
    handle: [
      'author_unique_id',
      'author_uniqueid',
      'unique_id',
      'uniqueid',
      'creator_username',
      'creator_handle',
      'handle',
      'username',
      'akun',
    ],
    cat: ['cat', 'category', 'kategori', 'product_category', 'main_category', 'niche', 'category_name'],
    subcat: ['subcat', 'subcategory', 'sub_kategori', 'subkategori', 'product_subcategory', 'sub_category', 'level2'],
    subsubcat: ['subsubcat', 'sub_sub_category', 'sub_subkategori', 'subsubkategori', 'leaf_category', 'level3', 'category_l3'],
    country: ['country', 'negara', 'region', 'country_code', 'market'],
    priceIdr: [
      'price_idr',
      'priceidr',
      'harga_idr',
      'product_price_idr',
      'product_priceidr',
      'product_price',
      'price_value',
      'unit_price',
      'price',
      'harga',
    ],
    sold: [
      'total_sales',
      'units_sold',
      'sold_count',
      'product_totalsold',
      'total_sold',
      'order_count',
      'orders',
      'sold',
      'terjual',
      'sales',
      'penjualan',
    ],
    gmvIdr: ['gmv_idr', 'gmv_id', 'total_gmv', 'sales_amount', 'gmv_value', 'gmv', 'omzet', 'revenue'],
    productId: [
      'product_id',
      'productid',
      'anchor_product_id',
      'ec_product_id',
      'item_product_id',
      'goods_id',
      'spu_id',
      'pdp_id',
      'sku_id',
      'product_info_product_id',
      'products_0_product_id',
      'products_0_id',
      'anchors_0_id',
      'goods_list_0_id',
      'item_list_0_product_id',
    ],
    views: [
      'stats_playcount',
      'statistics_play_count',
      'video_views',
      'view_count',
      'play_count',
      'playcount',
      'views',
      'tayangan',
      'view',
    ],
    likes: [
      'stats_diggcount',
      'statistics_digg_count',
      'like_count',
      'digg_count',
      'diggcount',
      'likes',
      'suka',
    ],
    comments: [
      'stats_commentcount',
      'statistics_comment_count',
      'comment_count',
      'commentcount',
      'comments',
      'komentar',
    ],
    shares: [
      'stats_sharecount',
      'statistics_share_count',
      'share_count',
      'sharecount',
      'shares',
      'bagikan',
    ],
    durationSec: [
      'duration_sec',
      'durationsec',
      'duration_seconds',
      'video_duration_sec',
      'video_duration',
      'length_sec',
      'durasi',
      'duration',
    ],
    publishedAt: [
      'published_at',
      'publishedat',
      'publish_date',
      'posted_at',
      'captured_on',
      'create_time',
      'createtime',
      'created_at',
      'tanggal',
      'date',
    ],
    thumb: [
      'thumb',
      'thumbnail_url',
      'thumbnailurl',
      'thumbnail',
      'origin_cover',
      'video_origin_cover',
      'video_origin_cover_url_list_0',
      'video_cover_url_list_0',
      'cover_url_list_0',
      'video_cover_url',
      'video_cover',
      'video_dynamic_cover_0',
      'cover_url',
      'cover',
      'product_imageurl',
      'product_image',
      'image_url',
      'image',
      'gambar',
      'poster',
      'pic',
      'img',
    ],
    thumbCandidates: ['thumbcandidates', 'thumb_candidates', 'images', 'covers', 'thumbnails', 'image_urls'],
    videoUrl: [
      'video_url',
      'videourl',
      'web_video_url',
      'tiktok_url',
      'link_video',
      'share_url',
      'permalink',
      'url',
    ],
    shopUrl: ['shop_url', 'shopurl', 'tiktok_shop_url', 'link_produk', 'product_url', 'pdp_url'],
    productUrl: ['product_url', 'producturl', 'pdp_url', 'goods_url'],
    musicTitle: ['music_title', 'musictitle', 'sound_title', 'music_name', 'audio_title'],
    tags: ['tags', 'hashtags', 'keywords', 'tag_list'],
    badge: ['badge', 'label', 'status_tag', 'tag'],
  },
  products: {
    id: [
      'product_id',
      'productid',
      'spu_id',
      'goods_id',
      'pdp_id',
      'sku_id',
      'item_id',
      'id',
      'kode',
      'sku',
      '__map_key',
    ],
    name: [
      'nama_produk',
      'product_name',
      'productname',
      'goods_name',
      'item_name',
      'spu_name',
      'name',
      'nama',
      'title',
      'judul',
    ],
    shop: [
      'shop_name',
      'nama_toko',
      'store_name',
      'seller_name',
      'merchant_name',
      'shop_title',
      'shop',
      'toko',
      'seller',
      'merchant',
    ],
    cat: ['cat', 'category', 'kategori', 'main_category', 'product_category', 'category_name', 'niche'],
    subcat: ['subcat', 'subcategory', 'sub_kategori', 'subkategori', 'product_subcategory', 'sub_category', 'level2'],
    subsubcat: ['subsubcat', 'sub_sub_category', 'sub_subkategori', 'subsubkategori', 'leaf_category', 'level3', 'category_l3'],
    country: ['country', 'negara', 'region', 'country_code', 'market'],
    priceIdr: [
      'price_idr',
      'priceidr',
      'harga_produk_idr',
      'product_price_idr',
      'harga_idr',
      'harga_produk',
      'product_price',
      'sale_price',
      'min_price',
      'price_value',
      'price_amount',
      'original_price',
      'price',
      'harga',
    ],
    commPct: [
      'comm_pct',
      'commpct',
      'komisi_persen',
      'commission_rate',
      'commission_pct',
      'comm_rate',
      'affiliate_commission',
      'commission',
      'komisi',
    ],
    estCommissionIdr: [
      'est_commission_idr',
      'estcommissionidr',
      'komisi_idr',
      'estimasi_komisi',
      'commission_idr',
      'commission_amount',
    ],
    sold7d: [
      'sold_7d',
      'sold7d',
      'sales_7d',
      'terjual_7h',
      'total_sales',
      'total_sold',
      'total_terjual',
      'sales_count',
      'sold_count',
      'unit_sold',
      'units_sold',
      'orders',
      'sold',
      'sales',
      'terjual',
      'penjualan',
    ],
    gmvIdr: ['gmv_idr', 'gmv_id', 'total_gmv', 'gmv_value', 'sales_amount', 'gmv', 'omzet', 'revenue'],
    likes: ['likes', 'suka', 'favorit', 'like_count', 'wishlist'],
    rating: ['product_rating', 'review_score', 'rating', 'score', 'stars'],
    reviewCount: ['review_count', 'reviewcount', 'rating_count', 'reviews', 'ulasan', 'comment_count'],
    conversionRate: ['conversion_rate', 'conversionrate', 'cvr', 'conv_rate'],
    shopLocation: ['shop_location', 'shoplocation', 'location', 'lokasi', 'city', 'kota'],
    publishedAt: ['published_at', 'publishedat', 'captured_on', 'created_at', 'updated_at', 'tanggal', 'date'],
    thumb: [
      'thumb',
      'thumbnail_url',
      'thumbnail',
      'image_url',
      'main_image',
      'product_image',
      'images_0',
      'cover_url',
      'cover',
      'img_url',
      'pic_url',
      'pic',
      'image',
      'gambar',
    ],
    thumbCandidates: ['thumbcandidates', 'thumb_candidates', 'images', 'image_urls', 'gallery', 'photos'],
    shopUrl: [
      'shop_url',
      'shopurl',
      'tiktok_shop_url',
      'pdp_url',
      'product_url',
      'detail_url',
      'link_produk',
      'link',
      'url',
    ],
    productUrl: ['product_url', 'producturl', 'pdp_url', 'detail_url'],
    tags: ['tags', 'keywords', 'hashtags', 'tag_list'],
    badge: ['badge', 'label', 'tag'],
  },
  keywords: {
    id: ['kw_id', 'id', 'kode', '__map_key'],
    kw: ['keyword', 'kata_kunci', 'search_term', 'kw', 'query', 'term', 'title', 'name'],
    cat: ['cat', 'category', 'kategori', 'niche', 'category_name'],
    subcat: ['subcat', 'subcategory', 'sub_kategori', 'subkategori', 'sub_category', 'level2'],
    subsubcat: ['subsubcat', 'sub_sub_category', 'sub_subkategori', 'subsubkategori', 'leaf_category', 'level3', 'category_l3'],
    country: ['country', 'negara', 'region', 'country_code', 'market'],
    vol: [
      'search_volume',
      'est_search_volume',
      'estimated_volume',
      'est_volume',
      'monthly_volume',
      'volume',
      'vol',
      'pencarian',
    ],
    sales: ['sales_volume', 'order_count', 'content_count', 'sales', 'penjualan', 'orders', 'terjual'],
    growth: ['growth_rate', 'growth_persen', 'trend_pct', 'growth', 'pertumbuhan', 'trend', 'kenaikan'],
    comp: ['competition_level', 'competition', 'kompetisi', 'persaingan', 'difficulty', 'comp'],
    searchIntent: ['search_intent', 'searchintent', 'intent', 'niat'],
    cpcIdr: ['cpc_idr', 'cpcidr', 'bid_idr', 'cpc'],
    peak: ['peak_month', 'peak_time', 'peak', 'puncak'],
    windowLabel: ['window_label', 'windowlabel', 'timeframe', 'period', 'periode', 'window'],
    publishedAt: ['published_at', 'publishedat', 'captured_on', 'created_at', 'tanggal', 'date'],
    thumb: ['thumb', 'thumbnail', 'image_url', 'image', 'gambar'],
    related: ['related_keywords', 'related', 'terkait', 'suggestions'],
    bars: ['bars', 'trend_bars', 'series', 'sparkline'],
    tags: ['tags', 'hashtags', 'tag_list'],
  },
};

const SECTION_KEY_HINTS: Record<string, ImportSection> = {
  konten_trending: 'content',
  konten: 'content',
  content: 'content',
  contents: 'content',
  videos: 'content',
  video: 'content',
  video_list: 'content',
  aweme_list: 'content',
  trending_videos: 'content',
  produk_trending: 'products',
  produk: 'products',
  product: 'products',
  products: 'products',
  product_list: 'products',
  goods_list: 'products',
  trending_products: 'products',
  keyword_volume: 'keywords',
  keywords: 'keywords',
  keyword: 'keywords',
  keyword_list: 'keywords',
  search_terms: 'keywords',
  kata_kunci: 'keywords',
};

const ENVELOPE_WRAPPER_KEYS = new Set([
  'data',
  'items',
  'list',
  'records',
  'rows',
  'results',
  'result',
  'payload',
  'response',
  'body',
  'entries',
  'item_list',
]);

const SKIP_CONTAINER_KEYS = new Set([
  'meta',
  'metadata',
  'pagination',
  'paging',
  'page_info',
  'pageinfo',
  'headers',
  'columns',
  'schema',
  'debug',
  'errors',
  'warnings',
]);

const NESTED_IDENTITY_TRAP_RE = /^(author|creator|owner|user|shop|seller|merchant|store|music|audio|category|brand)\.(id|uid|code)$/i;

const SCIENTIFIC_ID_RE = /^-?\d+(?:\.\d+)?e[+-]?\d+$/i;

function normalizeHeader(header: string): string {
  return header
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Deterministic FNV-1a 32-bit hex hash matching Firestore `isValidId` (`^[a-zA-Z0-9_\-]+$`). */
export function deterministicHashHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function computeDeterministicKeywordId(kw: string, country = 'Indonesia', cat = ''): string {
  const norm = [kw, country, cat]
    .map((s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' '))
    .join('|');
  const h1 = deterministicHashHex(norm);
  const h2 = deterministicHashHex(`v2:${norm}`);
  return `kw_${h1}${h2}`;
}

export function isScientificNotationId(val: unknown): boolean {
  if (typeof val === 'number') {
    const s = String(val);
    return SCIENTIFIC_ID_RE.test(s);
  }
  const s = String(val ?? '').trim();
  return SCIENTIFIC_ID_RE.test(s);
}

export function parseIndonesianNumber(raw: unknown, fallback = 0): number {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim().toLowerCase();
  if (!s || s === '-' || s === '—' || s === 'n/a' || s === 'null') return fallback;

  const multMatch = s.match(/(-?[\d.,]+)\s*(jt|juta|m|miliar|rb|ribu|k|t)?/i);
  if (!multMatch) return fallback;

  let numStr = multMatch[1].replace(/\s+/g, '');
  const unit = (multMatch[2] || '').toLowerCase();

  if (unit) {
    numStr = numStr.replace(/\./g, '').replace(',', '.');
    const base = parseFloat(numStr);
    if (!Number.isFinite(base)) return fallback;
    if (unit === 'rb' || unit === 'ribu' || unit === 'k') return Math.round(base * 1_000);
    if (unit === 'jt' || unit === 'juta') return Math.round(base * 1_000_000);
    if (unit === 'm' || unit === 'miliar') return Math.round(base * 1_000_000_000);
    if (unit === 't') return Math.round(base * 1_000_000_000_000);
    return base;
  }

  const cleaned = numStr.replace(/[^\d.,-]/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, '').replace(',', '.'));
  }
  const normalized = cleaned.replace(/,/g, '.');
  const parsed = parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseDelimitedText(raw: string, delimiter: ',' | '\t'): Array<Record<string, unknown>> {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const obj: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      if (h) obj[h] = cols[i] ?? '';
    });
    return obj;
  });
}

function parseMarkdownTable(raw: string): Array<Record<string, unknown>> | null {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) return null;
  if (!lines[0].includes('|') || !/^\|?[\s:\-|]+\|?$/.test(lines[1]) || !lines[1].includes('-')) {
    return null;
  }
  const splitMdRow = (line: string): string[] => {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    return s.split('|').map((c) => c.trim());
  };
  const headers = splitMdRow(lines[0]);
  if (headers.length < 2 || headers.every((h) => !h)) return null;
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 2; i < lines.length; i++) {
    if (!lines[i].includes('|')) break;
    const cols = splitMdRow(lines[i]);
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows.length > 0 ? rows : null;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function stripJsonDecorators(raw: string): string {
  let s = raw.replace(/^\uFEFF/, '').trim();
  const fenced = s.match(/```(?:json|json5|jsonl|ndjson|js|ts|md|markdown|csv|tsv|txt)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    s = fenced[1].trim();
  }
  return s;
}

function stripCommentsOutsideStrings(raw: string): string {
  let out = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < raw.length) {
        out += raw[i + 1];
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < raw.length && raw[i] !== '\n') i++;
      if (i < raw.length) out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function quoteLargeIdsOutsideStrings(raw: string): string {
  return raw.replace(
    /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([:\[,]\s*)([1-9][0-9]{14,23})(?=\s*[,\]}])/g,
    (m, strLit, prefix, num) => {
      if (strLit) return strLit;
      return `${prefix}"${num}"`;
    }
  );
}

function normalizeRelaxedJsonToStrict(raw: string): string {
  const cleaned = stripCommentsOutsideStrings(raw)
    .replace(/,\s*([\]}])/g, '$1')
    .replace(/\bNone\b/g, 'null')
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false');

  let out = '';
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (ch === '"') {
      out += '"';
      i++;
      while (i < cleaned.length) {
        const c = cleaned[i];
        out += c;
        if (c === '\\' && i + 1 < cleaned.length) {
          out += cleaned[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === '"') break;
      }
      continue;
    }
    if (ch === "'") {
      out += '"';
      i++;
      while (i < cleaned.length) {
        const c = cleaned[i];
        if (c === '\\' && i + 1 < cleaned.length) {
          const next = cleaned[i + 1];
          out += next === "'" ? "'" : `\\${next}`;
          i += 2;
          continue;
        }
        if (c === '"') {
          out += '\\"';
          i++;
          continue;
        }
        if (c === "'") {
          i++;
          break;
        }
        if (c === '\n') out += '\\n';
        else if (c === '\r') out += '\\r';
        else if (c === '\t') out += '\\t';
        else out += c;
        i++;
      }
      out += '"';
      continue;
    }
    if (ch === '{' || ch === ',') {
      out += ch;
      i++;
      let ws = '';
      while (i < cleaned.length && /\s/.test(cleaned[i])) {
        ws += cleaned[i];
        i++;
      }
      out += ws;
      const keyMatch = cleaned.slice(i).match(/^([a-zA-Z_$][a-zA-Z0-9_$-]*)(\s*):/);
      if (keyMatch) {
        out += `"${keyMatch[1]}"${keyMatch[2]}:`;
        i += keyMatch[0].length;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return quoteLargeIdsOutsideStrings(out).replace(/,\s*([\]}])/g, '$1');
}

function unwrapStringifiedJsonDeep(val: unknown, depth = 0): unknown {
  if (depth > 4) return val;
  if (typeof val === 'string') {
    const t = val.trim();
    if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
      try {
        const parsed = JSON.parse(quoteLargeIdsOutsideStrings(t));
        return unwrapStringifiedJsonDeep(parsed, depth + 1);
      } catch {
        return val;
      }
    }
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => unwrapStringifiedJsonDeep(item, depth + 1));
  }
  if (isPlainObject(val)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = unwrapStringifiedJsonDeep(v, depth + 1);
    }
    return out;
  }
  return val;
}

function extractBalancedJsonCandidate(text: string): string | null {
  const firstArr = text.indexOf('[');
  const firstObj = text.indexOf('{');
  const starts = [firstArr, firstObj].filter((n) => n >= 0).sort((a, b) => a - b);
  if (starts.length === 0) return null;
  const start = starts[0];
  const openChar = text[start];
  const closeChar = openChar === '[' ? ']' : '}';
  let depth = 0;
  let quote: '"' | "'" | null = null;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        const tail = text.slice(i + 1).trim();
        if (tail.startsWith('{') || tail.startsWith('[')) {
          return null;
        }
        return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

function splitConcatenatedJsonObjects(text: string): string[] {
  const chunks: string[] = [];
  let depth = 0;
  let quote: '"' | "'" | null = null;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        chunks.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return chunks;
}

function tryParseJsonFlexible(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const attempts: string[] = [
    quoteLargeIdsOutsideStrings(text),
    quoteLargeIdsOutsideStrings(stripCommentsOutsideStrings(text)).replace(/,\s*([\]}])/g, '$1'),
    normalizeRelaxedJsonToStrict(text),
  ];

  const balanced = extractBalancedJsonCandidate(text);
  if (balanced && balanced !== text) {
    attempts.push(quoteLargeIdsOutsideStrings(balanced));
    attempts.push(normalizeRelaxedJsonToStrict(balanced));
  }

  let lastError = 'Format JSON tidak valid';
  for (const candidate of attempts) {
    try {
      const parsed = JSON.parse(candidate);
      return { ok: true, value: unwrapStringifiedJsonDeep(parsed) };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'parse error';
    }
  }
  return { ok: false, error: lastError };
}

function stringToStubRecord(rawItem: string, sectionHint?: ImportSection): Record<string, unknown> | null {
  const s = rawItem.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s) || /^vt\.tiktok\.com\//i.test(s) || /^@[\w.-]+\/video\/\d+/i.test(s)) {
    const vid = parseTikTokVideoInput(s);
    if (vid.kind === 'url' || vid.videoId) {
      return {
        video_url: vid.url || s,
        ...(vid.videoId ? { video_id: vid.videoId } : {}),
        __sectionHint: 'content',
      };
    }
    const prod = parseProductInput(s);
    if (prod.kind === 'url' || prod.productId) {
      return {
        shop_url: prod.extractedUrl || s,
        ...(prod.productId ? { product_id: prod.productId } : {}),
        __sectionHint: 'products',
      };
    }
    return null;
  }
  if (/^[1-9][0-9]{10,23}$/.test(s)) {
    if (sectionHint === 'content' || s.startsWith('7')) {
      return { video_id: s, __sectionHint: sectionHint || 'content' };
    }
    if (sectionHint === 'products' || s.startsWith('17')) {
      return { product_id: s, __sectionHint: sectionHint || 'products' };
    }
    return sectionHint === 'keywords'
      ? { kw: s, __sectionHint: 'keywords' }
      : { id: s, ...(sectionHint ? { __sectionHint: sectionHint } : {}) };
  }
  if (isScientificNotationId(s)) {
    return { id: s, ...(sectionHint ? { __sectionHint: sectionHint } : {}) };
  }
  return { kw: s, __sectionHint: sectionHint || 'keywords' };
}

function looksLikeTabularMatrix(obj: Record<string, unknown>): Array<Record<string, unknown>> | null {
  const headersRaw = obj.headers ?? obj.columns ?? obj.fields;
  const rowsRaw = obj.rows ?? obj.values ?? obj.data;
  if (!Array.isArray(headersRaw) || !Array.isArray(rowsRaw)) return null;
  if (headersRaw.length === 0 || !headersRaw.every((h) => typeof h === 'string' && h.trim().length > 0)) {
    return null;
  }
  const headers = headersRaw.map((h) => String(h).trim());
  const out: Array<Record<string, unknown>> = [];
  for (const r of rowsRaw) {
    if (!Array.isArray(r)) return null;
    const rec: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      rec[h] = r[i] ?? '';
    });
    out.push(rec);
  }
  return out;
}

function looksLikeRecordObject(obj: Record<string, unknown>): boolean {
  const keys = Object.keys(obj);
  if (keys.length === 0) return false;
  const recordKeyRe =
    /^(id|video_?id|aweme_?id|product_?id|goods_?id|spu_?id|kw|keyword|kata_?kunci|title|judul|name|nama|nama_?produk|desc|caption|video_?url|shop_?url|product_?url|price|harga|price_?idr|sold|total_?sales|sold_?7d|gmv|gmv_?idr|vol|volume|search_?volume|views|play_?count|comm_?pct|komisi|creator|author|stats|video|product|products|anchors)$/i;
  return keys.some((k) => recordKeyRe.test(k));
}

function isCategoryLikeKey(key: string): boolean {
  const norm = normalizeHeader(key);
  if (!norm || norm in SECTION_KEY_HINTS || ENVELOPE_WRAPPER_KEYS.has(norm) || SKIP_CONTAINER_KEYS.has(norm)) {
    return false;
  }
  if (/^\d{6,24}$/.test(key) || /^(vid|prd|prod|kw|item|row)_/i.test(key)) {
    return false;
  }
  return /[a-z]/i.test(key) && key.length <= 64;
}

interface WalkContext {
  path: string;
  sectionHint?: ImportSection;
  inheritedCat?: string;
  inheritedSubcat?: string;
}

function collectAllRawRecords(
  value: unknown,
  out: Array<Record<string, unknown>>,
  ctx: WalkContext = { path: 'root' },
  depth = 0
): void {
  if (depth > 6) return;

  if (Array.isArray(value)) {
    if (value.length === 0) return;
    const objCount = value.filter(isPlainObject).length;
    const strCount = value.filter((x) => typeof x === 'string' && x.trim().length > 0).length;
    const numIdCount = value.filter((x) => typeof x === 'number' && Number.isFinite(x)).length;

    if (objCount > 0) {
      value.forEach((entry, idx) => {
        if (isPlainObject(entry)) {
          out.push({
            ...entry,
            __sourcePath: `${ctx.path}[${idx}]`,
            ...(ctx.sectionHint ? { __sectionHint: ctx.sectionHint } : {}),
            ...(ctx.inheritedCat ? { __inheritedCat: ctx.inheritedCat } : {}),
            ...(ctx.inheritedSubcat ? { __inheritedSubcat: ctx.inheritedSubcat } : {}),
          });
        }
      });
      return;
    }

    if (strCount > 0 || numIdCount > 0) {
      value.forEach((entry, idx) => {
        if (typeof entry === 'string' || typeof entry === 'number') {
          const stub = stringToStubRecord(String(entry), ctx.sectionHint);
          if (stub) {
            out.push({
              ...stub,
              __sourcePath: `${ctx.path}[${idx}]`,
              ...(ctx.inheritedCat ? { __inheritedCat: ctx.inheritedCat } : {}),
              ...(ctx.inheritedSubcat ? { __inheritedSubcat: ctx.inheritedSubcat } : {}),
            });
          }
        }
      });
      return;
    }

    // Nested arrays
    value.forEach((entry, idx) => {
      collectAllRawRecords(entry, out, { ...ctx, path: `${ctx.path}[${idx}]` }, depth + 1);
    });
    return;
  }

  if (!isPlainObject(value)) return;

  // 1) Tabular matrix { headers: [...], rows: [[...]] }
  const matrixRows = looksLikeTabularMatrix(value);
  if (matrixRows) {
    matrixRows.forEach((row, idx) => {
      out.push({
        ...row,
        __sourcePath: `${ctx.path}[${idx}]`,
        ...(ctx.sectionHint ? { __sectionHint: ctx.sectionHint } : {}),
        ...(ctx.inheritedCat ? { __inheritedCat: ctx.inheritedCat } : {}),
        ...(ctx.inheritedSubcat ? { __inheritedSubcat: ctx.inheritedSubcat } : {}),
      });
    });
    return;
  }

  const entries = Object.entries(value);
  if (entries.length === 0) return;

  // 2) Check if object contains named sections or wrapper collections (walk ALL of them!)
  const hasChildContainers = entries.some(([k, v]) => {
    const norm = normalizeHeader(k);
    if (SKIP_CONTAINER_KEYS.has(norm)) return false;
    return Array.isArray(v) || isPlainObject(v);
  });

  const isSingleRecordObject =
    looksLikeRecordObject(value) &&
    !entries.some(([k, v]) => {
      const norm = normalizeHeader(k);
      return norm in SECTION_KEY_HINTS && Array.isArray(v);
    }) &&
    !entries.some(([k, v]) => {
      const norm = normalizeHeader(k);
      return ENVELOPE_WRAPPER_KEYS.has(norm) && Array.isArray(v);
    }) &&
    !entries.every(([, v]) => isPlainObject(v) && looksLikeRecordObject(v));

  if (isSingleRecordObject || !hasChildContainers) {
    out.push({
      ...value,
      __sourcePath: ctx.path,
      ...(ctx.sectionHint ? { __sectionHint: ctx.sectionHint } : {}),
      ...(ctx.inheritedCat ? { __inheritedCat: ctx.inheritedCat } : {}),
      ...(ctx.inheritedSubcat ? { __inheritedSubcat: ctx.inheritedSubcat } : {}),
    });
    return;
  }

  // 3) Check if this object is an ID-keyed map: { "17388...": {...}, "17389...": {...} }
  const objectEntries = entries.filter(([k, v]) => !SKIP_CONTAINER_KEYS.has(normalizeHeader(k)) && isPlainObject(v)) as Array<
    [string, Record<string, unknown>]
  >;
  const allKeysLookLikeIds =
    objectEntries.length > 0 &&
    objectEntries.every(([k]) => /^\d{6,24}$/.test(k) || /^(vid|prd|prod|kw|item|row)_/i.test(k));
  if (allKeysLookLikeIds) {
    for (const [mapKey, obj] of objectEntries) {
      out.push({
        __map_key: mapKey,
        ...obj,
        __sourcePath: `${ctx.path}.${mapKey}`,
        ...(ctx.sectionHint ? { __sectionHint: ctx.sectionHint } : {}),
        ...(ctx.inheritedCat ? { __inheritedCat: ctx.inheritedCat } : {}),
        ...(ctx.inheritedSubcat ? { __inheritedSubcat: ctx.inheritedSubcat } : {}),
      });
    }
    return;
  }

  // 4) Walk ALL non-metadata keys (multi-section & multi-category support!)
  for (const [k, v] of entries) {
    const norm = normalizeHeader(k);
    if (SKIP_CONTAINER_KEYS.has(norm)) continue;
    if (!Array.isArray(v) && !isPlainObject(v)) continue;

    const sectionFromKey = SECTION_KEY_HINTS[norm];
    const nextSection = sectionFromKey || ctx.sectionHint;
    const isWrapper = ENVELOPE_WRAPPER_KEYS.has(norm) || Boolean(sectionFromKey);

    let nextCat = ctx.inheritedCat;
    let nextSubcat = ctx.inheritedSubcat;
    if (!isWrapper && isCategoryLikeKey(k)) {
      if (!nextCat) nextCat = k.trim();
      else if (!nextSubcat) nextSubcat = k.trim();
    }

    collectAllRawRecords(
      v,
      out,
      {
        path: ctx.path === 'root' ? k : `${ctx.path}.${k}`,
        sectionHint: nextSection,
        inheritedCat: nextCat,
        inheritedSubcat: nextSubcat,
      },
      depth + 1
    );
  }
}

const IMAGE_KEY_HINTS = /(thumb|cover|image|img|pic|poster|photo|gallery)/i;
const NON_THUMB_KEY_HINTS = /(avatar|profile|portrait|play_addr|playaddr|download_addr|downloadaddr|bitrate|video_url|shop_url|product_url|share_url|music|audio)/i;

function extractMediaUrlsFromAny(val: unknown, out: string[], keyHint = '', depth = 0): void {
  if (depth > 5 || out.length >= 12) return;
  if (typeof val === 'string') {
    const s = val.trim();
    const isMediaExt = /\.(jpg|jpeg|png|webp|avif|gif)(\?|$)/i.test(s);
    const isNonImageMedia = /\.(mp4|mov|webm|m3u8|mp3|wav)(\?|$)/i.test(s);
    if (
      (s.startsWith('https://') || s.startsWith('http://')) &&
      !isNonImageMedia &&
      !NON_THUMB_KEY_HINTS.test(keyHint) &&
      (IMAGE_KEY_HINTS.test(keyHint) || isMediaExt)
    ) {
      if (!out.includes(s)) out.push(s);
    }
    return;
  }
  if (Array.isArray(val)) {
    for (const entry of val.slice(0, 10)) {
      extractMediaUrlsFromAny(entry, out, keyHint, depth + 1);
    }
    return;
  }
  if (isPlainObject(val)) {
    for (const [k, v] of Object.entries(val)) {
      if (NON_THUMB_KEY_HINTS.test(k)) continue;
      extractMediaUrlsFromAny(v, out, keyHint ? `${keyHint}.${k}` : k, depth + 1);
    }
  }
}

function pushUniqueProductId(candidate: unknown, out: string[], invalidIds: string[]): void {
  if (candidate === null || candidate === undefined) return;
  if (Array.isArray(candidate)) {
    for (const entry of candidate) pushUniqueProductId(entry, out, invalidIds);
    return;
  }
  if (isPlainObject(candidate)) {
    pushUniqueProductId(candidate.product_id ?? candidate.productId ?? candidate.goods_id ?? candidate.spu_id ?? candidate.id, out, invalidIds);
    pushUniqueProductId(candidate.product_url ?? candidate.productUrl ?? candidate.shop_url ?? candidate.shopUrl ?? candidate.url, out, invalidIds);
    return;
  }
  const raw = String(candidate).trim();
  if (!raw) return;

  if (isScientificNotationId(raw)) {
    if (!invalidIds.includes(raw)) invalidIds.push(raw);
    return;
  }

  // Comma / semicolon / whitespace separated IDs
  if (/[,\s;|]/.test(raw) && !/^https?:\/\//i.test(raw)) {
    for (const part of raw.split(/[,\s;|]+/)) {
      pushUniqueProductId(part, out, invalidIds);
    }
    return;
  }

  if (/^https?:\/\//i.test(raw)) {
    const extracted = extractProductIdFromUrl(raw);
    if (extracted && /^\d{10,24}$/.test(extracted) && !out.includes(extracted)) {
      out.push(extracted);
    }
    return;
  }

  if (/^[1-9][0-9]{9,23}$/.test(raw) && !out.includes(raw)) {
    out.push(raw);
  }
}

function extractAllProductIdsFromRawRow(rawRow: Record<string, unknown>): {
  productIds: string[];
  invalidProductIds: string[];
} {
  const out: string[] = [];
  const invalidIds: string[] = [];
  const keys = [
    'product_id',
    'productId',
    'product_ids',
    'productIds',
    'goods_id',
    'spu_id',
    'sku_id',
    'pdp_id',
    'anchor_product_id',
    'ec_product_id',
    'item_product_id',
    'products',
    'anchors',
    'goods_list',
    'item_list',
    'product_info',
    'product',
    'shop_url',
    'shopUrl',
    'product_url',
    'productUrl',
    'pdp_url',
  ];
  for (const k of keys) {
    if (k in rawRow) pushUniqueProductId(rawRow[k], out, invalidIds);
  }
  // Check flattened keys like products_0_product_id / anchors_0_id
  for (const [k, v] of Object.entries(rawRow)) {
    if (/(^|[._])(product_?id|product_?ids|goods_?id|spu_?id|anchor_?product_?id|pdp_?id)$/i.test(k)) {
      pushUniqueProductId(v, out, invalidIds);
    }
    if (/(^|[._])(products|anchors|goods_list)(_\d+)?$/i.test(k) && (Array.isArray(v) || isPlainObject(v))) {
      pushUniqueProductId(v, out, invalidIds);
    }
    if (/(^|[._])(shop_?url|product_?url|pdp_?url)$/i.test(k)) {
      pushUniqueProductId(v, out, invalidIds);
    }
  }
  return { productIds: out, invalidProductIds: invalidIds };
}

export function flattenRowObject(
  row: Record<string, unknown>,
  prefix = '',
  depth = 0,
  out: Record<string, unknown> = {}
): Record<string, unknown> {
  if (depth === 0) {
    const candidates: string[] = [];
    extractMediaUrlsFromAny(row, candidates, '', 0);
    if (candidates.length > 0) {
      out.__mediaCandidates = candidates;
      if (!out.thumb && !row.thumb) out.__autoThumb = candidates[0];
    }
    const prodExtract = extractAllProductIdsFromRawRow(row);
    if (prodExtract.productIds.length > 0) {
      out.__productIds = prodExtract.productIds;
    }
    if (prodExtract.invalidProductIds.length > 0) {
      out.__invalidProductIds = prodExtract.invalidProductIds;
    }
  }

  for (const [key, val] of Object.entries(row)) {
    if (depth === 0 && key.startsWith('__')) {
      out[key] = val;
      continue;
    }
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (val === null || val === undefined) continue;

    if (Array.isArray(val)) {
      if (!(fullKey in out)) out[fullKey] = val;
      if (val.length > 0 && typeof val[0] === 'string' && !(`${fullKey}_0` in out)) {
        out[`${fullKey}_0`] = val[0];
      } else if (val.length > 0 && isPlainObject(val[0]) && depth < 3) {
        flattenRowObject(val[0], `${fullKey}_0`, depth + 1, out);
      }
      continue;
    }

    if (isPlainObject(val) && depth < 4) {
      flattenRowObject(val, fullKey, depth + 1, out);
      continue;
    }

    if (!(fullKey in out)) {
      out[fullKey] = val;
    }
  }
  return out;
}

export function detectAndParseRawInput(raw: string): {
  ok: boolean;
  format: 'json' | 'csv' | 'tsv';
  rows: Array<Record<string, unknown>>;
  error?: string;
} {
  const trimmed = stripJsonDecorators(raw);
  if (!trimmed) {
    return { ok: false, format: 'json', rows: [], error: 'Input data masih kosong.' };
  }

  // 1) Markdown table
  const mdRows = parseMarkdownTable(trimmed);
  if (mdRows && mdRows.length > 0) {
    return { ok: true, format: 'tsv', rows: mdRows.map((r, i) => flattenRowObject({ ...r, __sourcePath: `table[${i}]` })) };
  }

  // 2) JSON / relaxed JSON / NDJSON / concatenated objects
  const looksLikeJson =
    trimmed.startsWith('[') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('"') ||
    /^\s*(?:\/\/|\/\*)/.test(trimmed) ||
    /(?:\n|\r)\s*\{[\s\S]*\}/.test(trimmed);

  if (looksLikeJson) {
    const single = tryParseJsonFlexible(trimmed);
    if (single.ok) {
      const collected: Array<Record<string, unknown>> = [];
      collectAllRawRecords(single.value, collected);
      if (collected.length > 0) {
        return {
          ok: true,
          format: 'json',
          rows: collected.map((r) => flattenRowObject(r)),
        };
      }
    }

    const objChunks = splitConcatenatedJsonObjects(stripCommentsOutsideStrings(trimmed));
    if (objChunks.length >= 1) {
      const concatRows: Array<Record<string, unknown>> = [];
      for (let i = 0; i < objChunks.length; i++) {
        const parsedChunk = tryParseJsonFlexible(objChunks[i]);
        if (parsedChunk.ok && isPlainObject(parsedChunk.value)) {
          concatRows.push(flattenRowObject({ ...parsedChunk.value, __sourcePath: `chunk[${i}]` }));
        }
      }
      if (concatRows.length > 0) {
        return { ok: true, format: 'json', rows: concatRows };
      }
    }

    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('//'));
    if (lines.length >= 1 && lines.every((l) => l.startsWith('{') || l.startsWith('['))) {
      const ndRows: Array<Record<string, unknown>> = [];
      let allValid = true;
      for (let i = 0; i < lines.length; i++) {
        const parsedLine = tryParseJsonFlexible(lines[i]);
        if (!parsedLine.ok) {
          allValid = false;
          break;
        }
        collectAllRawRecords(parsedLine.value, ndRows, { path: `line[${i}]` });
      }
      if (allValid && ndRows.length > 0) {
        return { ok: true, format: 'json', rows: ndRows.map((r) => flattenRowObject(r)) };
      }
    }

    if (!single.ok) {
      return {
        ok: false,
        format: 'json',
        rows: [],
        error: `Format JSON tidak valid: ${single.error}`,
      };
    }
  }

  // 3) CSV / TSV
  const firstLine = trimmed.split(/\r?\n/)[0] || '';
  if (firstLine.includes('\t') || firstLine.includes(',')) {
    const format: 'csv' | 'tsv' = firstLine.includes('\t') ? 'tsv' : 'csv';
    const rows = parseDelimitedText(trimmed, format === 'tsv' ? '\t' : ',');
    if (rows.length > 0) {
      return {
        ok: true,
        format,
        rows: rows.map((r, i) => flattenRowObject({ ...r, __sourcePath: `row[${i}]` })),
      };
    }
  }

  // 4) Plain lines of URLs or numeric IDs (e.g. paste 10 TikTok/Tokopedia links)
  const rawLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length > 0) {
    const urlOrIdRows: Array<Record<string, unknown>> = [];
    let matchedCount = 0;
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (/^(https?:\/\/|vt\.tiktok\.com\/|@[\w.-]+\/video\/\d+|[1-9][0-9]{10,23}$)/i.test(line)) {
        const stub = stringToStubRecord(line);
        if (stub) {
          urlOrIdRows.push(flattenRowObject({ ...stub, __sourcePath: `line[${i}]` }));
          matchedCount++;
        }
      }
    }
    if (matchedCount > 0 && matchedCount >= rawLines.length * 0.5) {
      return { ok: true, format: 'json', rows: urlOrIdRows };
    }
  }

  return {
    ok: false,
    format: 'json',
    rows: [],
    error: 'Format tidak dikenali. Gunakan JSON (array, objek, multi-section, map ID, {headers,rows}, JSON5/NDJSON), tabel Markdown, daftar URL/ID, CSV, atau TSV.',
  };
}

function classifySingleRowSection(row: Record<string, unknown>, fallbackSection?: ImportSection): ImportSection {
  const hint = row.__sectionHint;
  if (hint === 'content' || hint === 'products' || hint === 'keywords') {
    return hint;
  }
  const keys = Object.keys(row).filter((k) => !k.startsWith('__'));
  const hasVideo = keys.some((k) =>
    /(^|[._])(video_?id|aweme_?id|video_?url|web_?video_?url|play_?count|playcount|duration_?sec|digg_?count|comment_?count|share_?count)$/i.test(k)
  );
  if (hasVideo) return 'content';

  const hasKeyword = keys.some((k) =>
    /(^|[._])(kw|keyword|kata_?kunci|search_?volume|est_?search_?volume|growth_?rate|search_?intent|cpc_?idr|related_?keywords)$/i.test(k)
  );
  if (hasKeyword) return 'keywords';

  const hasProduct = keys.some((k) =>
    /(^|[._])(product_?id|shop_?url|comm_?pct|komisi|sold_?7d|terjual_?7h|shop_?name|nama_?toko|rating|review_?count)$/i.test(k)
  );
  if (hasProduct) return 'products';

  if (row.video_url && !row.shop_url) return 'content';
  if (fallbackSection) return fallbackSection;
  return 'products';
}

export function buildColumnMappings(
  section: ImportSection,
  rows: Array<Record<string, unknown>>
): { mappings: ColumnMappingEntry[]; headerToField: Record<string, string> } {
  const headers = Array.from(
    new Set(rows.flatMap((r) => Object.keys(r).filter((k) => !k.startsWith('__') || k === '__map_key')))
  );
  const aliasMap = FIELD_ALIASES[section];
  const mappings: ColumnMappingEntry[] = [];
  const headerToField: Record<string, string> = {};

  for (const h of headers) {
    if (NESTED_IDENTITY_TRAP_RE.test(h)) {
      mappings.push({ sourceHeader: h, targetField: null, confidence: 'unmapped' });
      continue;
    }
    const norm = normalizeHeader(h);
    const compactNorm = norm.replace(/_/g, '');
    let matched: { field: string; confidence: 'exact' | 'alias' } | null = null;
    for (const [field, aliases] of Object.entries(aliasMap)) {
      const fieldNorm = normalizeHeader(field);
      if (field.toLowerCase() === norm || fieldNorm === norm || field.toLowerCase() === compactNorm) {
        matched = { field, confidence: 'exact' };
        break;
      }
      if (
        aliases.includes(norm) ||
        aliases.includes(compactNorm) ||
        aliases.some((a) => a.replace(/_/g, '') === compactNorm)
      ) {
        matched = { field, confidence: 'alias' };
        break;
      }
    }
    if (matched) {
      headerToField[h] = matched.field;
      mappings.push({ sourceHeader: h, targetField: matched.field, confidence: matched.confidence });
    } else {
      mappings.push({ sourceHeader: h, targetField: null, confidence: 'unmapped' });
    }
  }

  return { mappings, headerToField };
}

/**
 * Picks values strictly by alias priority order (independent of JSON key order).
 */
function pickMappedByPriority(
  section: ImportSection,
  rawRow: Record<string, unknown>,
  headerToField: Record<string, string>
): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};
  const aliasMap = FIELD_ALIASES[section];
  const rowEntries = Object.entries(rawRow).filter(([k]) => !k.startsWith('__') || k === '__map_key');

  const keyByCompactNorm = new Map<string, Array<[string, unknown]>>();
  for (const [src, val] of rowEntries) {
    if (NESTED_IDENTITY_TRAP_RE.test(src)) continue;
    const compact = normalizeHeader(src).replace(/_/g, '');
    if (!keyByCompactNorm.has(compact)) keyByCompactNorm.set(compact, []);
    keyByCompactNorm.get(compact)!.push([src, val]);
  }

  // First honor strict priority order defined in FIELD_ALIASES[section]
  for (const [field, aliases] of Object.entries(aliasMap)) {
    for (const alias of aliases) {
      const matches = keyByCompactNorm.get(normalizeHeader(alias).replace(/_/g, ''));
      if (!matches) continue;
      const valid = matches.find(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
      if (valid) {
        mapped[field] = valid[1];
        break;
      }
    }
    // Fallback to exact header match if alias list didn't catch it
    if (mapped[field] === undefined) {
      for (const [src, val] of rowEntries) {
        if (headerToField[src] === field && val !== undefined && val !== null && String(val).trim() !== '') {
          mapped[field] = val;
          break;
        }
      }
    }
  }

  return mapped;
}

export function analyzeRawImportInput(raw: string): {
  ok: boolean;
  format: 'json' | 'csv' | 'tsv';
  rowCount: number;
  suggestedSection: ImportSection;
  sectionCounts: Record<ImportSection, number>;
  confidence: number;
  detectedFields: string[];
} {
  const parsed = detectAndParseRawInput(raw);
  const emptyCounts: Record<ImportSection, number> = { content: 0, products: 0, keywords: 0 };
  if (!parsed.ok || parsed.rows.length === 0) {
    return {
      ok: false,
      format: parsed.format,
      rowCount: 0,
      suggestedSection: 'products',
      sectionCounts: emptyCounts,
      confidence: 0,
      detectedFields: [],
    };
  }

  for (const r of parsed.rows) {
    const sec = classifySingleRowSection(r);
    emptyCounts[sec]++;
  }

  let bestSection: ImportSection = 'products';
  if (emptyCounts.content >= emptyCounts.products && emptyCounts.content >= emptyCounts.keywords) {
    bestSection = 'content';
  } else if (emptyCounts.keywords >= emptyCounts.products && emptyCounts.keywords >= emptyCounts.content) {
    bestSection = 'keywords';
  }

  const { mappings } = buildColumnMappings(bestSection, parsed.rows);
  const detectedFields = Array.from(new Set(mappings.filter((m) => m.targetField !== null).map((m) => m.targetField!)));

  return {
    ok: true,
    format: parsed.format,
    rowCount: parsed.rows.length,
    suggestedSection: bestSection,
    sectionCounts: emptyCounts,
    confidence: Math.min(100, detectedFields.length * 15),
    detectedFields,
  };
}

function safeUrl(value: unknown, fallback: string): string {
  if (Array.isArray(value)) {
    const firstValid = value.map((v) => safeUrl(v, '')).find(Boolean);
    return firstValid || fallback;
  }
  const s = String(value ?? '').trim();
  if (!s) return fallback;
  if (s.startsWith('/') || s.startsWith('https://') || s.startsWith('http://')) return s;
  return fallback;
}

function collectThumbCandidates(mapped: Record<string, unknown>, rawRow: Record<string, unknown>): {
  primary: string;
  candidates: string[];
} {
  const pool: string[] = [];
  const pushIfValid = (u: unknown) => {
    if (typeof u !== 'string') return;
    const s = u.trim();
    if ((s.startsWith('https://') || s.startsWith('http://') || s.startsWith('/')) && !pool.includes(s)) {
      pool.push(s);
    }
  };
  pushIfValid(mapped.thumb);
  if (Array.isArray(mapped.thumbCandidates)) {
    for (const c of mapped.thumbCandidates) pushIfValid(c);
  }
  if (Array.isArray(rawRow.__mediaCandidates)) {
    for (const c of rawRow.__mediaCandidates) pushIfValid(c);
  }
  pushIfValid(rawRow.__autoThumb);
  const uniq = pool.slice(0, 8);
  return { primary: uniq[0] || '', candidates: uniq };
}

function parseTagsList(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) {
    const list = raw.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 12);
    return list.length > 0 ? list : undefined;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const list = raw
      .split(/[,;|]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    return list.length > 0 ? list : undefined;
  }
  return undefined;
}

/** Returns ISO YYYY-MM-DD ONLY if a real date is present; otherwise returns empty string (NO fake date). */
function parseOptionalDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value > 1e9 ? value * 1000 : 0;
    if (ms > 0) return new Date(ms).toISOString().slice(0, 10);
    return '';
  }
  const s = String(value).trim();
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    const ms = n > 1e12 ? n : n * 1000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return '';
}

function hasProvidedValue(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === 'string') return val.trim().length > 0 && val.trim() !== '—' && val.trim() !== '-';
  return true;
}

function mergeStringArrays(a: string[] | undefined, b: string[]): string[] {
  const out = new Set<string>();
  if (a) a.forEach((x) => { if (x) out.add(x); });
  b.forEach((x) => { if (x) out.add(x); });
  return Array.from(out);
}

export interface MultiSectionImportResult {
  ok: boolean;
  error?: string;
  format: 'json' | 'csv' | 'tsv';
  totalRows: number;
  sectionCounts: Record<ImportSection, number>;
  content: ContentItem[];
  products: ProductItem[];
  keywords: KeywordItem[];
  outcomes: Array<{
    rowIndex: number;
    section: ImportSection;
    entityId?: string;
    outcome: ImportRowOutcome;
    sourcePath?: string;
    reason?: string;
    missingFields?: string[];
  }>;
  issues: ImportRowIssue[];
  mappingsBySection: Record<ImportSection, ColumnMappingEntry[]>;
  stats: {
    inserted: number;
    updated: number;
    duplicateVideo: number;
    mergedLinks: number;
    invalid: number;
    warnings: number;
  };
}

export function normalizeAndValidateMultiSectionImport(
  raw: string,
  options: {
    defaultSection?: ImportSection;
    forceSection?: boolean;
    existingIds?: Partial<Record<ImportSection, Set<string>>>;
    defaultThumb?: string;
    allowMissingTitleForEnrich?: boolean;
  } = {}
): MultiSectionImportResult {
  const parsed = detectAndParseRawInput(raw);
  const emptyCounts: Record<ImportSection, number> = { content: 0, products: 0, keywords: 0 };
  const emptyMappings: Record<ImportSection, ColumnMappingEntry[]> = { content: [], products: [], keywords: [] };
  if (!parsed.ok) {
    return {
      ok: false,
      error: parsed.error,
      format: parsed.format,
      totalRows: 0,
      sectionCounts: emptyCounts,
      content: [],
      products: [],
      keywords: [],
      outcomes: [],
      issues: [],
      mappingsBySection: emptyMappings,
      stats: { inserted: 0, updated: 0, duplicateVideo: 0, mergedLinks: 0, invalid: 0, warnings: 0 },
    };
  }

  const allowEmptyTitle = options.allowMissingTitleForEnrich ?? false;
  const defaultThumb = options.defaultThumb ?? '';

  const groupedRows: Record<ImportSection, Array<{ rowIndex: number; rawRow: Record<string, unknown> }>> = {
    content: [],
    products: [],
    keywords: [],
  };
  parsed.rows.forEach((rawRow, idx) => {
    const sec = options.forceSection && options.defaultSection
      ? options.defaultSection
      : classifySingleRowSection(rawRow, options.defaultSection);
    groupedRows[sec].push({ rowIndex: idx + 1, rawRow });
  });

  const mappingsBySection: Record<ImportSection, ColumnMappingEntry[]> = {
    content: groupedRows.content.length > 0 ? buildColumnMappings('content', groupedRows.content.map((g) => g.rawRow)).mappings : [],
    products: groupedRows.products.length > 0 ? buildColumnMappings('products', groupedRows.products.map((g) => g.rawRow)).mappings : [],
    keywords: groupedRows.keywords.length > 0 ? buildColumnMappings('keywords', groupedRows.keywords.map((g) => g.rawRow)).mappings : [],
  };

  const headerToFieldBySec: Record<ImportSection, Record<string, string>> = {
    content: groupedRows.content.length > 0 ? buildColumnMappings('content', groupedRows.content.map((g) => g.rawRow)).headerToField : {},
    products: groupedRows.products.length > 0 ? buildColumnMappings('products', groupedRows.products.map((g) => g.rawRow)).headerToField : {},
    keywords: groupedRows.keywords.length > 0 ? buildColumnMappings('keywords', groupedRows.keywords.map((g) => g.rawRow)).headerToField : {},
  };

  const contentMap = new Map<string, ContentItem>();
  const productMap = new Map<string, ProductItem>();
  const keywordMap = new Map<string, KeywordItem>();
  const issues: ImportRowIssue[] = [];
  const outcomes: MultiSectionImportResult['outcomes'] = [];

  let inserted = 0;
  let updated = 0;
  let duplicateVideo = 0;
  let mergedLinks = 0;
  let invalid = 0;

  const existingContent = options.existingIds?.content ?? new Set<string>();
  const existingProducts = options.existingIds?.products ?? new Set<string>();
  const existingKeywords = options.existingIds?.keywords ?? new Set<string>();

  for (const sec of ['content', 'products', 'keywords'] as ImportSection[]) {
    for (const { rowIndex, rawRow } of groupedRows[sec]) {
      const sourcePath = String(rawRow.__sourcePath || `row[${rowIndex - 1}]`);
      const mapped = pickMappedByPriority(sec, rawRow, headerToFieldBySec[sec]);
      const inheritedCat = typeof rawRow.__inheritedCat === 'string' ? rawRow.__inheritedCat.trim() : '';
      const inheritedSubcat = typeof rawRow.__inheritedSubcat === 'string' ? rawRow.__inheritedSubcat.trim() : '';
      const rawCat = String(mapped.cat ?? '').trim() || inheritedCat;
      const rawSubcat = String(mapped.subcat ?? '').trim() || inheritedSubcat;
      const rawSubsubcat = String(mapped.subsubcat ?? '').trim();

      if (sec === 'content') {
        const rawIdInput = mapped.id;
        if (isScientificNotationId(rawIdInput)) {
          const reason = `video_id korup (notasi ilmiah "${String(rawIdInput)}"). Simpan ID sebagai string di JSON/Excel.`;
          issues.push({ rowIndex, field: 'id', severity: 'error', message: reason });
          outcomes.push({ rowIndex, section: sec, entityId: String(rawIdInput), outcome: 'invalid', sourcePath, reason });
          invalid++;
          continue;
        }

        const rawVideoUrl = String(mapped.videoUrl ?? '').trim();
        const rawShopUrl = String(mapped.shopUrl ?? '').trim();
        const rawProductUrl = String(mapped.productUrl ?? '').trim();
        const extractedVideoId = rawVideoUrl ? extractTikTokVideoIdFromUrl(rawVideoUrl) : null;
        const explicitId = rawIdInput !== undefined ? String(rawIdInput).trim() : '';
        const candidateId = explicitId || extractedVideoId || '';
        const isNumericVideoId = /^[1-9][0-9]{9,23}$/.test(candidateId);
        const title = String(mapped.title ?? '').trim();

        if (!title && !(allowEmptyTitle && (rawVideoUrl || isNumericVideoId))) {
          const reason = 'Judul/caption video wajib diisi (atau sertakan video_id / video_url valid untuk pengecekan otomatis).';
          issues.push({ rowIndex, field: 'title', severity: 'error', message: reason });
          outcomes.push({ rowIndex, section: sec, entityId: candidateId || undefined, outcome: 'invalid', sourcePath, reason });
          invalid++;
          continue;
        }

        const id = candidateId || `vid_${deterministicHashHex(`${rawVideoUrl}|${title}|${rawCat}`)}`;
        const productIdsRaw = Array.isArray(rawRow.__productIds) ? (rawRow.__productIds as string[]) : [];
        const invalidProdIds = Array.isArray(rawRow.__invalidProductIds) ? (rawRow.__invalidProductIds as string[]) : [];
        const productIds: string[] = [...productIdsRaw];
        const directProdId = mapped.productId !== undefined ? String(mapped.productId).trim() : '';
        if (directProdId && !isScientificNotationId(directProdId) && /^[1-9][0-9]{9,23}$/.test(directProdId)) {
          if (!productIds.includes(directProdId)) productIds.unshift(directProdId);
        } else if (isScientificNotationId(directProdId)) {
          invalidProdIds.push(directProdId);
        }
        for (const u of [rawProductUrl, rawShopUrl]) {
          const pid = u ? extractProductIdFromUrl(u) : null;
          if (pid && !productIds.includes(pid)) productIds.push(pid);
        }
        if (invalidProdIds.length > 0) {
          issues.push({
            rowIndex,
            field: 'productId',
            severity: 'warning',
            message: `product_id notasi ilmiah diabaikan: ${invalidProdIds.join(', ')}`,
          });
        }

        // Batch-level video deduplication & productIds[] merging
        const prevInBatch = contentMap.get(id);
        if (prevInBatch) {
          const beforeCount = (prevInBatch.productIds ?? (prevInBatch.productId ? [prevInBatch.productId] : [])).length;
          const merged = mergeStringArrays(
            prevInBatch.productIds ?? (prevInBatch.productId ? [prevInBatch.productId] : []),
            productIds
          );
          prevInBatch.productIds = merged;
          if (!prevInBatch.productId && merged[0]) prevInBatch.productId = merged[0];
          if (!prevInBatch.title && title) prevInBatch.title = title;
          if (!prevInBatch.videoUrl && rawVideoUrl) prevInBatch.videoUrl = safeUrl(rawVideoUrl, '');
          if (merged.length > beforeCount) {
            mergedLinks++;
            outcomes.push({
              rowIndex,
              section: sec,
              entityId: id,
              outcome: 'merged_links',
              sourcePath,
              reason: `Video duplikat dalam batch — menambahkan ${merged.length - beforeCount} tautan produk baru.`,
            });
          } else {
            duplicateVideo++;
            outcomes.push({
              rowIndex,
              section: sec,
              entityId: id,
              outcome: 'duplicate_video',
              sourcePath,
              reason: 'Video duplikat dalam batch yang sama (tidak membuat baris ganda).',
            });
          }
          continue;
        }

        const missingFields: string[] = [];
        if (!title) missingFields.push('title');

        const hasSold = hasProvidedValue(mapped.sold);
        const sold = hasSold ? Math.max(0, Math.round(parseIndonesianNumber(mapped.sold, 0))) : 0;
        if (!hasSold) missingFields.push('sold');

        const hasGmv = hasProvidedValue(mapped.gmvIdr);
        const rawGmv = hasGmv ? Math.max(0, Math.round(parseIndonesianNumber(mapped.gmvIdr, 0))) : -1;

        const hasPrice = hasProvidedValue(mapped.priceIdr);
        const rawPrice = hasPrice ? Math.max(0, Math.round(parseIndonesianNumber(mapped.priceIdr, 0))) : -1;

        const priceIdr =
          rawPrice >= 0
            ? rawPrice
            : rawGmv > 0 && sold > 0
            ? Math.round(rawGmv / sold)
            : 0;
        if (priceIdr === 0 && !hasPrice) missingFields.push('priceIdr');

        const gmvIdr =
          rawGmv >= 0
            ? rawGmv
            : priceIdr > 0 && sold > 0
            ? priceIdr * sold
            : undefined;
        if (!hasGmv && gmvIdr === undefined) missingFields.push('gmvIdr');

        const hasViews = hasProvidedValue(mapped.views);
        const views = hasViews ? Math.max(0, Math.round(parseIndonesianNumber(mapped.views, 0))) : 0;
        if (!hasViews) missingFields.push('views');

        const hasLikes = hasProvidedValue(mapped.likes);
        const likes = hasLikes ? Math.max(0, Math.round(parseIndonesianNumber(mapped.likes, 0))) : 0;
        if (!hasLikes) missingFields.push('likes');

        const hasComments = hasProvidedValue(mapped.comments);
        const comments = hasComments ? Math.max(0, Math.round(parseIndonesianNumber(mapped.comments, 0))) : 0;
        if (!hasComments) missingFields.push('comments');

        const hasShares = hasProvidedValue(mapped.shares);
        const shares = hasShares ? Math.max(0, Math.round(parseIndonesianNumber(mapped.shares, 0))) : 0;
        if (!hasShares) missingFields.push('shares');

        const hasDuration = hasProvidedValue(mapped.durationSec);
        const durationSec = hasDuration ? Math.max(0, Math.round(parseIndonesianNumber(mapped.durationSec, 0))) : 0;
        if (!hasDuration) missingFields.push('durationSec');

        const eng =
          views > 0 && (hasLikes || hasComments || hasShares)
            ? Number((((likes + comments + shares) / views) * 100).toFixed(1))
            : 0;

        const rawHandle = String(mapped.handle ?? '').trim();
        const handle = rawHandle ? (rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`) : '';
        if (!handle) missingFields.push('handle');

        const creator = String(mapped.creator ?? '').trim();
        if (!creator) missingFields.push('creator');

        const productName = String(mapped.productName ?? '').trim();
        if (!productName) missingFields.push('productName');

        const publishedAt = parseOptionalDate(mapped.publishedAt);
        if (!publishedAt) missingFields.push('publishedAt');

        const media = collectThumbCandidates(mapped, rawRow);
        const resolvedThumb = media.primary || defaultThumb;
        if (!resolvedThumb) missingFields.push('thumb');

        const primaryProductId = productIds[0] || '';
        const defaultShopUrl = primaryProductId ? `https://shop-id.tokopedia.com/pdp/${primaryProductId}` : '';
        const defaultVideoUrl = isNumericVideoId ? `https://www.tiktok.com/@_/video/${id}` : '';
        const checkStatus: CheckStatus = isNumericVideoId || rawVideoUrl ? 'pending' : 'invalid_id';

        const item: ContentItem = {
          id,
          title,
          productName,
          creator,
          handle,
          cat: rawCat || 'Lainnya',
          subcat: rawSubcat || 'Umum',
          subsubcat: rawSubsubcat || undefined,
          country: String(mapped.country ?? 'Indonesia').trim() || 'Indonesia',
          priceIdr,
          sold,
          views,
          likes,
          comments,
          shares,
          durationSec,
          durationLabel: durationSec > 0 ? formatDuration(durationSec) : '—',
          publishedAt,
          thumb: resolvedThumb,
          thumbCandidates: media.candidates.length > 0 ? media.candidates : undefined,
          mediaStatus: resolvedThumb ? 'resolved' : 'pending',
          checkStatus,
          missingFields,
          schemaVersion: 3,
          gmvIdr,
          productUrl: rawProductUrl ? safeUrl(rawProductUrl, defaultShopUrl) : defaultShopUrl || undefined,
          musicTitle: mapped.musicTitle ? String(mapped.musicTitle).trim() : undefined,
          tags: parseTagsList(mapped.tags),
          videoUrl: safeUrl(rawVideoUrl, defaultVideoUrl),
          shopUrl: safeUrl(rawShopUrl || rawProductUrl, defaultShopUrl),
          engagementRate: eng,
          badge: mapped.badge ? String(mapped.badge).trim() : undefined,
          productId: primaryProductId || undefined,
          productIds: productIds.length > 0 ? productIds : undefined,
        };
        contentMap.set(id, item);
        if (existingContent.has(id)) {
          updated++;
          issues.push({ rowIndex, field: 'id', severity: 'warning', message: `Video "${id}" sudah ada (akan digabung/diperbarui).` });
          outcomes.push({ rowIndex, section: sec, entityId: id, outcome: 'updated', sourcePath, missingFields });
        } else {
          inserted++;
          outcomes.push({ rowIndex, section: sec, entityId: id, outcome: 'inserted', sourcePath, missingFields });
        }
        continue;
      }

      if (sec === 'products') {
        const rawIdInput = mapped.id;
        if (isScientificNotationId(rawIdInput)) {
          const reason = `product_id korup (notasi ilmiah "${String(rawIdInput)}"). Simpan ID sebagai string di JSON/Excel.`;
          issues.push({ rowIndex, field: 'id', severity: 'error', message: reason });
          outcomes.push({ rowIndex, section: sec, entityId: String(rawIdInput), outcome: 'invalid', sourcePath, reason });
          invalid++;
          continue;
        }

        const rawShopUrl = String(mapped.shopUrl ?? mapped.productUrl ?? '').trim();
        const extractedProdId = rawShopUrl ? extractProductIdFromUrl(rawShopUrl) : null;
        const explicitId = rawIdInput !== undefined ? String(rawIdInput).trim() : '';
        const candidateId = explicitId || extractedProdId || '';
        const isNumericProdId = /^[1-9][0-9]{9,23}$/.test(candidateId);
        const name = String(mapped.name ?? '').trim();

        if (!name && !(allowEmptyTitle && (rawShopUrl || isNumericProdId))) {
          const reason = 'Nama produk wajib diisi (atau sertakan product_id / shop_url valid untuk pengecekan otomatis).';
          issues.push({ rowIndex, field: 'name', severity: 'error', message: reason });
          outcomes.push({ rowIndex, section: sec, entityId: candidateId || undefined, outcome: 'invalid', sourcePath, reason });
          invalid++;
          continue;
        }

        const id = candidateId || `prd_${deterministicHashHex(`${rawShopUrl}|${name}|${rawCat}`)}`;
        const missingFields: string[] = [];
        if (!name) missingFields.push('name');

        const hasPrice = hasProvidedValue(mapped.priceIdr);
        const priceIdr = hasPrice ? Math.max(0, Math.round(parseIndonesianNumber(mapped.priceIdr, 0))) : 0;
        if (!hasPrice) missingFields.push('priceIdr');

        const hasGmv = hasProvidedValue(mapped.gmvIdr);
        const rawGmv = hasGmv ? Math.max(0, Math.round(parseIndonesianNumber(mapped.gmvIdr, 0))) : -1;

        const hasSold = hasProvidedValue(mapped.sold7d);
        const rawSold = hasSold ? Math.max(0, Math.round(parseIndonesianNumber(mapped.sold7d, 0))) : -1;

        const sold7d =
          rawSold >= 0
            ? rawSold
            : rawGmv > 0 && priceIdr > 0
            ? Math.round(rawGmv / priceIdr)
            : 0;
        if (!hasSold && sold7d === 0) missingFields.push('sold7d');

        const hasComm = hasProvidedValue(mapped.commPct);
        const commPct = hasComm ? Math.min(80, Math.max(0, parseIndonesianNumber(mapped.commPct, 0))) : 0;
        if (!hasComm) missingFields.push('commPct');

        const gmvIdr =
          rawGmv >= 0
            ? rawGmv
            : priceIdr > 0 && sold7d > 0
            ? Math.round(priceIdr * sold7d)
            : 0;
        if (!hasGmv && gmvIdr === 0) missingFields.push('gmvIdr');

        const hasEstComm = hasProvidedValue(mapped.estCommissionIdr);
        const estCommRaw = hasEstComm ? Math.max(0, Math.round(parseIndonesianNumber(mapped.estCommissionIdr, 0))) : -1;
        const estCommissionIdr =
          estCommRaw >= 0
            ? estCommRaw
            : priceIdr > 0 && commPct > 0
            ? Math.round((priceIdr * commPct) / 100)
            : undefined;

        const hasLikes = hasProvidedValue(mapped.likes);
        const likes = hasLikes ? Math.max(0, Math.round(parseIndonesianNumber(mapped.likes, 0))) : 0;
        if (!hasLikes) missingFields.push('likes');

        const ratingRaw = hasProvidedValue(mapped.rating) ? parseIndonesianNumber(mapped.rating, -1) : -1;
        const reviewRaw = hasProvidedValue(mapped.reviewCount) ? parseIndonesianNumber(mapped.reviewCount, -1) : -1;
        const cvrRaw = hasProvidedValue(mapped.conversionRate) ? parseIndonesianNumber(mapped.conversionRate, -1) : -1;

        const shop = String(mapped.shop ?? '').trim();
        if (!shop) missingFields.push('shop');

        const publishedAt = parseOptionalDate(mapped.publishedAt);
        if (!publishedAt) missingFields.push('publishedAt');

        const media = collectThumbCandidates(mapped, rawRow);
        const resolvedThumb = media.primary || defaultThumb;
        if (!resolvedThumb) missingFields.push('thumb');

        const pdpFallback = isNumericProdId ? `https://shop-id.tokopedia.com/pdp/${id}` : undefined;
        const finalShopUrl = rawShopUrl ? safeUrl(rawShopUrl, pdpFallback || '') || pdpFallback : pdpFallback;
        const checkStatus: CheckStatus = isNumericProdId || finalShopUrl ? 'pending' : 'invalid_id';

        const item: ProductItem = {
          id,
          name,
          shop,
          cat: rawCat || 'Lainnya',
          subcat: rawSubcat || 'Umum',
          subsubcat: rawSubsubcat || undefined,
          publishedAt,
          country: String(mapped.country ?? 'Indonesia').trim() || 'Indonesia',
          priceIdr,
          commPct,
          sold7d,
          gmvIdr,
          likes,
          thumb: resolvedThumb,
          thumbCandidates: media.candidates.length > 0 ? media.candidates : undefined,
          mediaStatus: resolvedThumb ? 'resolved' : 'pending',
          checkStatus,
          missingFields,
          schemaVersion: 3,
          shopUrl: finalShopUrl,
          productUrl: mapped.productUrl ? safeUrl(mapped.productUrl, '') || undefined : finalShopUrl,
          shopLocation: mapped.shopLocation ? String(mapped.shopLocation).trim() : undefined,
          rating: ratingRaw > 0 && ratingRaw <= 5 ? Number(ratingRaw.toFixed(2)) : undefined,
          reviewCount: reviewRaw >= 0 ? Math.round(reviewRaw) : undefined,
          estCommissionIdr,
          conversionRate: cvrRaw >= 0 && cvrRaw <= 100 ? Number(cvrRaw.toFixed(2)) : undefined,
          tags: parseTagsList(mapped.tags),
          badge: mapped.badge ? String(mapped.badge).trim() : undefined,
        };

        const alreadyInBatch = productMap.has(id);
        productMap.set(id, item);
        if (alreadyInBatch || existingProducts.has(id)) {
          updated++;
          if (existingProducts.has(id)) {
            issues.push({ rowIndex, field: 'id', severity: 'warning', message: `Produk "${id}" sudah ada (akan diperbarui & dibuat snapshot).` });
          }
          outcomes.push({ rowIndex, section: sec, entityId: id, outcome: 'updated', sourcePath, missingFields });
        } else {
          inserted++;
          outcomes.push({ rowIndex, section: sec, entityId: id, outcome: 'inserted', sourcePath, missingFields });
        }
        continue;
      }

      // keywords
      const kw = String(mapped.kw ?? '').trim();
      if (!kw) {
        const reason = 'Kata kunci (kw) wajib diisi.';
        issues.push({ rowIndex, field: 'kw', severity: 'error', message: reason });
        outcomes.push({ rowIndex, section: sec, outcome: 'invalid', sourcePath, reason });
        invalid++;
        continue;
      }

      const country = String(mapped.country ?? 'Indonesia').trim() || 'Indonesia';
      const cat = rawCat || 'Lainnya';
      const explicitId = mapped.id !== undefined ? String(mapped.id).trim() : '';
      const id = explicitId && /^[a-zA-Z0-9_\-]+$/.test(explicitId)
        ? explicitId
        : computeDeterministicKeywordId(kw, country, cat);

      const missingFields: string[] = [];
      const hasVol = hasProvidedValue(mapped.vol);
      const vol = hasVol ? Math.max(0, Math.round(parseIndonesianNumber(mapped.vol, 0))) : 0;
      if (!hasVol) missingFields.push('vol');

      const hasSales = hasProvidedValue(mapped.sales);
      const sales = hasSales ? Math.max(0, Math.round(parseIndonesianNumber(mapped.sales, 0))) : 0;
      if (!hasSales) missingFields.push('sales');

      const hasGrowth = hasProvidedValue(mapped.growth);
      const growth = hasGrowth ? Number(parseIndonesianNumber(mapped.growth, 0).toFixed(1)) : 0;
      if (!hasGrowth) missingFields.push('growth');

      const compRaw = String(mapped.comp ?? 'Medium').toLowerCase();
      const comp: KeywordItem['comp'] = compRaw.includes('low') || compRaw.includes('rendah')
        ? 'Low'
        : compRaw.includes('high') || compRaw.includes('tinggi')
        ? 'High'
        : 'Medium';

      const relatedRaw = mapped.related;
      const related = Array.isArray(relatedRaw)
        ? relatedRaw.map((x) => String(x || '').trim()).filter(Boolean)
        : typeof relatedRaw === 'string' && relatedRaw.trim()
        ? relatedRaw.split(/[,;|]/).map((s) => s.trim()).filter(Boolean)
        : [];

      const barsRaw = mapped.bars;
      const bars = Array.isArray(barsRaw)
        ? barsRaw.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 0).slice(0, 31)
        : [];
      if (bars.length === 0) missingFields.push('bars');

      const intentRaw = String(mapped.searchIntent ?? '').toLowerCase();
      const searchIntent: KeywordItem['searchIntent'] = intentRaw.includes('trans')
        ? 'transactional'
        : intentRaw.includes('info')
        ? 'informational'
        : intentRaw.includes('comm')
        ? 'commercial'
        : undefined;
      const cpcRaw = hasProvidedValue(mapped.cpcIdr) ? parseIndonesianNumber(mapped.cpcIdr, -1) : -1;
      const publishedAt = parseOptionalDate(mapped.publishedAt);
      if (!publishedAt) missingFields.push('publishedAt');
      const peak = String(mapped.peak ?? '').trim();
      if (!peak) missingFields.push('peak');
      const windowLabel = String(mapped.windowLabel ?? '').trim();
      const media = collectThumbCandidates(mapped, rawRow);
      const resolvedThumb = media.primary || defaultThumb;
      const prodIds = Array.isArray(rawRow.__productIds) ? (rawRow.__productIds as string[]) : undefined;

      const item: KeywordItem = {
        id,
        kw,
        cat,
        subcat: rawSubcat || 'Umum',
        subsubcat: rawSubsubcat || undefined,
        vol,
        sales,
        growth,
        comp,
        publishedAt,
        peak,
        windowLabel,
        thumb: resolvedThumb,
        thumbCandidates: media.candidates.length > 0 ? media.candidates : undefined,
        mediaStatus: resolvedThumb ? 'resolved' : undefined,
        missingFields,
        productIds: prodIds && prodIds.length > 0 ? prodIds : undefined,
        schemaVersion: 3,
        searchIntent,
        cpcIdr: cpcRaw >= 0 ? Math.round(cpcRaw) : undefined,
        tags: parseTagsList(mapped.tags),
        likes: 0,
        bars,
        related,
      };
      const alreadyInBatch = keywordMap.has(id);
      keywordMap.set(id, item);
      if (alreadyInBatch || existingKeywords.has(id)) {
        updated++;
        if (existingKeywords.has(id)) {
          issues.push({ rowIndex, field: 'id', severity: 'warning', message: `Keyword "${kw}" sudah ada (akan diperbarui & dibuat snapshot).` });
        }
        outcomes.push({ rowIndex, section: sec, entityId: id, outcome: 'updated', sourcePath, missingFields });
      } else {
        inserted++;
        outcomes.push({ rowIndex, section: sec, entityId: id, outcome: 'inserted', sourcePath, missingFields });
      }
    }
  }

  const content = Array.from(contentMap.values());
  const products = Array.from(productMap.values());
  const keywords = Array.from(keywordMap.values());
  const sectionCounts: Record<ImportSection, number> = {
    content: content.length,
    products: products.length,
    keywords: keywords.length,
  };

  return {
    ok: true,
    format: parsed.format,
    totalRows: parsed.rows.length,
    sectionCounts,
    content,
    products,
    keywords,
    outcomes,
    issues,
    mappingsBySection,
    stats: {
      inserted,
      updated,
      duplicateVideo,
      mergedLinks,
      invalid,
      warnings: issues.filter((i) => i.severity === 'warning').length,
    },
  };
}

/**
 * Backward-compatible single-section wrapper around normalizeAndValidateMultiSectionImport.
 */
export function normalizeAndValidateImport<T = ContentItem | ProductItem | KeywordItem>(
  section: ImportSection,
  raw: string,
  existingIds: Set<string>,
  defaultThumb = '',
  allowMissingTitleForEnrich = false
): { ok: boolean; error?: string; preview?: ImportPreviewResult<T>; records: T[] } {
  const res = normalizeAndValidateMultiSectionImport(raw, {
    defaultSection: section,
    forceSection: true,
    existingIds: { [section]: existingIds },
    defaultThumb,
    allowMissingTitleForEnrich,
  });
  if (!res.ok) {
    return { ok: false, error: res.error, records: [] };
  }
  const records = (
    section === 'content' ? res.content : section === 'products' ? res.products : res.keywords
  ) as unknown as T[];

  return {
    ok: true,
    records,
    preview: {
      section,
      format: res.format,
      totalRows: res.totalRows,
      validCount: records.length,
      duplicateCount: res.stats.updated + res.stats.duplicateVideo + res.stats.mergedLinks,
      errorCount: res.stats.invalid,
      warningCount: res.stats.warnings,
      insertedCount: res.stats.inserted,
      updatedCount: res.stats.updated,
      duplicateVideoCount: res.stats.duplicateVideo,
      mergedLinksCount: res.stats.mergedLinks,
      sectionCounts: res.sectionCounts,
      mappings: res.mappingsBySection[section],
      issues: res.issues,
      previewRows: records.slice(0, 8),
      rowOutcomes: res.outcomes,
    },
  };
}

export const IMPORT_TEMPLATES: Record<ImportSection, { json: string; csv: string }> = {
  content: {
    json: JSON.stringify(
      [
        {
          video_id: '7713195567999913236',
          video_url: 'https://www.tiktok.com/@kreator/video/7713195567999913236',
          product_ids: ['1737780698304775298'],
          sold: 4250,
          gmv_idr: 192350000,
          cat: 'Beauty & Personal Care',
          subcat: 'Skincare',
        },
      ],
      null,
      2
    ),
    csv: [
      'video_id,video_url,product_id,kategori,harga,terjual,views,durasi,tanggal',
      '7713195567999913236,https://www.tiktok.com/@kreator/video/7713195567999913236,1737780698304775298,Electronics,129000,1850,420000,45,2026-12-22',
    ].join('\n'),
  },
  products: {
    json: JSON.stringify(
      [
        {
          product_id: '1737780698304775298',
          shop_url: 'https://shop-id.tokopedia.com/pdp/1737780698304775298',
          price_idr: 139000,
          comm_pct: 14,
          sold_7d: 3120,
          cat: 'Electronics',
        },
      ],
      null,
      2
    ),
    csv: [
      'product_id,nama_produk,toko,kategori,subkategori,harga,komisi,terjual_7h,tanggal',
      '1737780698304775298,"Sunscreen Gel SPF 50+ PA++++ 50ml",GlowLab Official,Beauty & Personal Care,Skincare,69000,15,4800,2026-12-22',
    ].join('\n'),
  },
  keywords: {
    json: JSON.stringify(
      [
        {
          kw: 'serum niacinamide lokal',
          cat: 'Beauty & Personal Care',
          subcat: 'Skincare',
          vol: 185000,
          sales: 12400,
          growth: 42.5,
          comp: 'Medium',
          related: ['serum mencerahkan', 'skincare bekas jerawat'],
        },
      ],
      null,
      2
    ),
    csv: [
      'keyword,kategori,subkategori,volume,penjualan,growth,kompetisi,terkait',
      '"tws gaming murah",Electronics,Audio,98000,5200,31.2,Low,"earphone bluetooth;headset gaming"',
    ].join('\n'),
  },
};

import { formatDuration } from '../src/lib/format.ts';
import { buildCanonicalTikTokVideoUrl, isAllowedMediaCdnUrl } from '../src/lib/media-parsers.ts';
import type { TikTokVideoLiveResult, TikTokVideoVariant } from '../src/types.ts';

/**
 * Pure extractor for TikTok video HTML pages containing
 * `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">`,
 * `<script id="api-data">` (Mobile Safari / Android SSR),
 * or `<script id="SIGI_STATE">`.
 * Kept side-effect free so it can be unit tested directly with HTML fixtures.
 */

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asNumber(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v.replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function pickUrlFromPlayField(field: unknown): string | null {
  if (typeof field === 'string' && /^https?:\/\//i.test(field)) return field;
  const obj = asRecord(field);
  if (!obj) return null;
  const list = obj.UrlList ?? obj.urlList ?? obj.url_list;
  if (Array.isArray(list)) {
    const found = list.find((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u));
    if (found) return found;
  }
  return null;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'MP4';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function locateVideoDetailNode(root: Record<string, unknown>): Record<string, unknown> | null {
  const defaultScope = asRecord(root.__DEFAULT_SCOPE__);
  if (defaultScope) {
    const vd = asRecord(defaultScope['webapp.video-detail']);
    if (vd) return vd;
  }
  const apiVideoDetail = asRecord(root.videoDetail);
  if (apiVideoDetail) return apiVideoDetail;
  if (asRecord(root.itemInfo)) return root;
  return null;
}

function locateItemStruct(root: Record<string, unknown>): Record<string, unknown> | null {
  // 1) __UNIVERSAL_DATA_FOR_REHYDRATION__ or api-data videoDetail shape
  const videoDetail = locateVideoDetailNode(root);
  if (videoDetail) {
    const itemInfo = asRecord(videoDetail.itemInfo);
    const itemStruct = asRecord(itemInfo?.itemStruct);
    if (itemStruct) return itemStruct;
  }

  // 2) Direct itemInfo.itemStruct shape
  const directInfo = asRecord(root.itemInfo);
  if (asRecord(directInfo?.itemStruct)) return asRecord(directInfo?.itemStruct);

  // 3) Legacy SIGI_STATE ItemModule shape
  const itemModule = asRecord(root.ItemModule);
  if (itemModule) {
    const firstKey = Object.keys(itemModule)[0];
    if (firstKey) return asRecord(itemModule[firstKey]);
  }

  return null;
}

function extractScriptJsonById(html: string, scriptId: string): Record<string, unknown> | null {
  const re = new RegExp(`<script[^>]+id=["']${scriptId}["'][^>]*>([\\s\\S]*?)<\\/script>`, 'i');
  const match = html.match(re);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(match[1].trim());
    return asRecord(parsed);
  } catch {
    return null;
  }
}

export function inspectTikTokPageStatus(html: string): {
  statusCode: number | null;
  statusMsg: string;
  mappedError: 'NOT_FOUND' | 'ACCESS_RESTRICTED' | null;
} {
  if (!html) return { statusCode: null, statusMsg: '', mappedError: null };
  const payloads = [
    extractScriptJsonById(html, '__UNIVERSAL_DATA_FOR_REHYDRATION__'),
    extractScriptJsonById(html, 'api-data'),
    extractScriptJsonById(html, 'SIGI_STATE'),
  ].filter((x): x is Record<string, unknown> => Boolean(x));

  for (const payload of payloads) {
    const node = locateVideoDetailNode(payload);
    if (!node) continue;
    const rawCode = node.statusCode;
    const statusCode = typeof rawCode === 'number' && Number.isFinite(rawCode) ? rawCode : null;
    const statusMsg = asString(node.statusMsg);
    const lowerMsg = statusMsg.toLowerCase();

    if (
      statusCode === 10204 ||
      statusCode === 10216 ||
      statusCode === 10217 ||
      statusCode === 10221 ||
      lowerMsg.includes("doesn't exist") ||
      lowerMsg.includes('not found') ||
      lowerMsg.includes('removed') ||
      lowerMsg.includes('private')
    ) {
      return { statusCode, statusMsg, mappedError: 'NOT_FOUND' };
    }

    if (
      statusCode === 10231 ||
      lowerMsg.includes('cross_border') ||
      lowerMsg.includes('region') ||
      lowerMsg.includes('verify')
    ) {
      return { statusCode, statusMsg, mappedError: 'ACCESS_RESTRICTED' };
    }

    if (statusCode === 0) {
      return { statusCode, statusMsg, mappedError: null };
    }
  }

  return { statusCode: null, statusMsg: '', mappedError: null };
}

export function extractTikTokFromUniversalDataHtml(
  html: string,
  fallbackUrl: string,
  fallbackVideoId?: string | null
): TikTokVideoLiveResult | null {
  if (!html) return null;

  const candidatePayloads = [
    extractScriptJsonById(html, '__UNIVERSAL_DATA_FOR_REHYDRATION__'),
    extractScriptJsonById(html, 'api-data'),
    extractScriptJsonById(html, 'SIGI_STATE'),
  ].filter((x): x is Record<string, unknown> => Boolean(x));

  let item: Record<string, unknown> | null = null;
  for (const payload of candidatePayloads) {
    const found = locateItemStruct(payload);
    if (found) {
      item = found;
      break;
    }
  }
  if (!item) return null;

  const videoId = asString(item.id) || fallbackVideoId || '';
  if (!videoId) return null;

  const authorObj = asRecord(item.author) ?? {};
  const rawUniqueId = asString(authorObj.uniqueId);
  const uniqueId = rawUniqueId && rawUniqueId !== '_' ? rawUniqueId : 'kreator';
  const nickname = asString(authorObj.nickname) || uniqueId;
  const avatarUrl =
    asString(authorObj.avatarLarger) ||
    asString(authorObj.avatarMedium) ||
    asString(authorObj.avatarThumb) ||
    null;

  const statsObj = asRecord(item.stats) ?? asRecord(item.statsV2) ?? {};
  const stats = {
    views: Math.max(0, Math.round(asNumber(statsObj.playCount))),
    likes: Math.max(0, Math.round(asNumber(statsObj.diggCount ?? statsObj.likeCount))),
    comments: Math.max(0, Math.round(asNumber(statsObj.commentCount))),
    shares: Math.max(0, Math.round(asNumber(statsObj.shareCount))),
    collects: Math.max(0, Math.round(asNumber(statsObj.collectCount))),
  };

  const videoObj = asRecord(item.video) ?? {};
  const durationSec = Math.max(0, Math.round(asNumber(videoObj.duration)));
  const width = asNumber(videoObj.width) || null;
  const height = asNumber(videoObj.height) || null;
  const coverUrl =
    asString(videoObj.originCover) ||
    asString(videoObj.dynamicCover) ||
    asString(videoObj.cover) ||
    '';

  const variants: TikTokVideoVariant[] = [];
  const seenUrls = new Set<string>();
  const pushVariant = (v: TikTokVideoVariant) => {
    if (!v.url || seenUrls.has(v.url)) return;
    seenUrls.add(v.url);
    variants.push(v);
  };

  // Priority 1: video.playAddr -> Tanpa Watermark (HD)
  const playAddr = pickUrlFromPlayField(videoObj.playAddr);
  if (playAddr) {
    const hdBytes = asNumber(asRecord(videoObj.playAddr)?.DataSize ?? videoObj.size) || null;
    pushVariant({
      label: 'Tanpa Watermark (HD)',
      url: playAddr,
      quality: width && height ? `${width}×${height}` : asString(videoObj.ratio) || 'HD',
      sizeLabel: formatBytes(hdBytes),
      sizeBytes: hdBytes,
      watermark: false,
      proxied: isAllowedMediaCdnUrl(playAddr),
    });
  }

  // Priority 2: lowest bitrate from bitrateInfo -> Tanpa Watermark (SD)
  const bitrateInfo = Array.isArray(videoObj.bitrateInfo) ? videoObj.bitrateInfo : [];
  if (bitrateInfo.length > 0) {
    const parsedBitrates = bitrateInfo
      .map((entry) => {
        const b = asRecord(entry);
        if (!b) return null;
        const url = pickUrlFromPlayField(b.PlayAddr ?? b.playAddr);
        if (!url) return null;
        const playMeta = asRecord(b.PlayAddr ?? b.playAddr) ?? {};
        const bitrate = asNumber(b.Bitrate ?? b.bitrate) || Number.MAX_SAFE_INTEGER;
        const sizeBytes = asNumber(playMeta.DataSize ?? playMeta.dataSize) || null;
        const quality = asString(b.GearName ?? b.gearName) || 'SD';
        return { url, bitrate, sizeBytes, quality };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => a.bitrate - b.bitrate);

    const lowest = parsedBitrates.find((b) => b.url !== playAddr);
    if (lowest) {
      pushVariant({
        label: 'Tanpa Watermark (SD)',
        url: lowest.url,
        quality: lowest.quality,
        sizeLabel: formatBytes(lowest.sizeBytes),
        sizeBytes: lowest.sizeBytes,
        watermark: false,
        proxied: isAllowedMediaCdnUrl(lowest.url),
      });
    }
  }

  // Priority 3: video.downloadAddr -> Dengan Watermark
  const downloadAddr = pickUrlFromPlayField(videoObj.downloadAddr);
  if (downloadAddr) {
    pushVariant({
      label: 'Dengan Watermark',
      url: downloadAddr,
      quality: width && height ? `${width}×${height}` : 'MP4',
      sizeLabel: 'Resmi TikTok',
      sizeBytes: null,
      watermark: true,
      proxied: isAllowedMediaCdnUrl(downloadAddr),
    });
  }

  // Cover thumbnail variant (always useful for creators)
  if (coverUrl) {
    pushVariant({
      label: 'Thumbnail Cover (HD)',
      url: coverUrl,
      quality: width && height ? `${width}×${height}` : 'Origin JPG',
      sizeLabel: 'JPG Original',
      sizeBytes: null,
      watermark: false,
      proxied: isAllowedMediaCdnUrl(coverUrl),
    });
  }

  const musicObj = asRecord(item.music);
  const musicTitle = asString(musicObj?.title) || `Original Sound — ${nickname}`;
  const musicAuthor = asString(musicObj?.authorName) || nickname;
  const musicUrlRaw = musicObj ? pickUrlFromPlayField(musicObj.playUrl) : null;
  const musicUrl = musicUrlRaw && isAllowedMediaCdnUrl(musicUrlRaw) ? musicUrlRaw : null;

  const caption = asString(item.desc) || `Video TikTok @${uniqueId}`;
  const hasNamedHandleInFallback = /\/@[^/_][^/]*\/video\//i.test(fallbackUrl);
  const canonicalUrl = hasNamedHandleInFallback
    ? fallbackUrl
    : buildCanonicalTikTokVideoUrl(videoId, rawUniqueId || null);

  const mp4Count = variants.filter((v) => !v.label.toLowerCase().includes('thumbnail')).length;
  const sourceNote =
    mp4Count > 0
      ? `Live dari halaman TikTok (${mp4Count} varian video MP4 + thumbnail tersedia).`
      : musicUrl
        ? 'Metadata, statistik, thumbnail HD & audio MP3 berhasil diambil live dari TikTok (klik Player TikTok untuk memutar video).'
        : 'Metadata, statistik & thumbnail HD berhasil diambil live dari TikTok (klik Player TikTok untuk memutar video).';

  return {
    videoId,
    canonicalUrl,
    source: 'live',
    sourceKind: 'rehydration',
    sourceNote,
    author: nickname,
    handle: uniqueId.startsWith('@') ? uniqueId : `@${uniqueId}`,
    avatarUrl,
    caption,
    durationSec: durationSec || 30,
    durationLabel: formatDuration(durationSec || 30),
    width,
    height,
    stats,
    coverUrl,
    musicTitle,
    musicAuthor,
    musicUrl,
    variants,
    segments: [
      { time: '00:00', sec: 0, text: `Hook pembuka: ${caption.slice(0, 88)}` },
      {
        time: formatDuration(Math.max(5, Math.round((durationSec || 30) * 0.35))),
        sec: Math.max(5, Math.round((durationSec || 30) * 0.35)),
        text: `Bagian isi utama oleh ${nickname} (${musicTitle}).`,
      },
      {
        time: formatDuration(Math.max(10, Math.round((durationSec || 30) * 0.8))),
        sec: Math.max(10, Math.round((durationSec || 30) * 0.8)),
        text: 'Penutup / ajakan interaksi atau keranjang kuning.',
      },
    ],
    fetchedAt: new Date().toISOString(),
  };
}

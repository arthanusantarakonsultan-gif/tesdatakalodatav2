import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  ClipboardPaste,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Mic,
  Music,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import { SmartImage } from '../components/ui/SmartImage';
import { useWorkspace } from '../context/WorkspaceContext';
import { api, ApiError } from '../lib/api';
import { formatCompactNumber } from '../lib/format';
import {
  getApiErrorHint,
  isAllowedMediaCdnUrl,
  parseTikTokVideoInput,
  sanitizeDownloadFilename,
} from '../lib/media-parsers';
import type { TikTokVideoLiveResult } from '../types';

interface TikTokToolsPageProps {
  onNotify: (text: string, tone?: 'default' | 'success' | 'warning' | 'error') => void;
}

interface CapturedFrame {
  id: string;
  timeLabel: string;
  sec: number;
  fmt: 'PNG' | 'JPG';
  dataUrl: string;
}

function isImageVariantLabel(label: string): boolean {
  const lower = label.toLowerCase();
  return lower.includes('thumbnail') || lower.includes('cover');
}

function formatTimecode(totalSec: number): string {
  const clamped = Math.max(0, totalSec);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped - Math.floor(clamped)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function TikTokToolsPage({ onNotify }: TikTokToolsPageProps) {
  const { content, logAnalysisHistory } = useWorkspace();

  const [urlInput, setUrlInput] = useState('');
  const [data, setData] = useState<TikTokVideoLiveResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<'unduh' | 'frame' | 'transkrip'>('unduh');
  const [frameFmt, setFrameFmt] = useState<'PNG' | 'JPG'>('PNG');
  const [scrubSec, setScrubSec] = useState(0);
  const [frames, setFrames] = useState<CapturedFrame[]>([]);
  const [voiceActive, setVoiceActive] = useState(true);
  const [musicActive, setMusicActive] = useState(true);
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [showEmbedPlayer, setShowEmbedPlayer] = useState(false);
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const detectedInfo = useMemo(() => {
    const trimmed = urlInput.trim();
    if (!trimmed) return null;
    try {
      const parsed = parseTikTokVideoInput(trimmed);
      if (parsed.videoId) return { label: `Terdeteksi Video ID: ${parsed.videoId}` };
      if (parsed.url) return { label: 'Tautan TikTok terdeteksi — siap diproses' };
      return null;
    } catch {
      return null;
    }
  }, [urlInput]);

  const resolveVideo = useCallback(
    async (query: string, silent = false) => {
      const cleaned = query.trim();
      if (!cleaned) {
        setError('Masukkan tautan video TikTok, shortlink vt.tiktok.com, atau Video ID.');
        setErrorCode('INVALID_INPUT');
        return;
      }
      setLoading(true);
      setError('');
      setErrorCode(undefined);
      try {
        const res = await api.resolveTikTokVideo(cleaned);
        const hasMp4 = res.data.variants.some((v) => !isImageVariantLabel(v.label));
        setData(res.data);
        setFrames([]);
        setVideoLoadFailed(false);
        setShowEmbedPlayer(!hasMp4 && /^\d{10,24}$/.test(res.data.videoId));
        setScrubSec(0);
        if (!silent) {
          onNotify(
            res.data.source === 'live'
              ? hasMp4
                ? 'Video MP4 & metadata berhasil diambil live dari TikTok'
                : 'Metadata, audio, thumbnail HD & player TikTok siap diputar'
              : `Video ${res.data.author} dimuat dari katalog studio`,
            'success'
          );
          void logAnalysisHistory({
            type: 'analysis',
            code: res.data.videoId.slice(-8),
            status: 'done',
            statusLabel: res.data.source === 'live' ? 'Live' : 'Katalog',
            title: res.data.caption.slice(0, 72),
            subtitle: `${res.data.author} (${res.data.handle})`,
            steps: ['Input', 'Resolve', 'Render Media', 'Selesai'],
            activeStep: 3,
            ctaLabel: 'Buka TikTok Tools',
            ctaRoute: 'tiktok-tools',
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memproses link atau Video ID TikTok.';
        setError(msg);
        setErrorCode(err instanceof ApiError ? err.code : undefined);
        if (!silent) onNotify(msg, 'error');
      } finally {
        setLoading(false);
      }
    },
    [logAnalysisHistory, onNotify]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void resolveVideo(urlInput);
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrlInput(text.trim());
        setError('');
        setErrorCode(undefined);
        onNotify('Tautan ditempel dari clipboard', 'success');
      }
    } catch {
      onNotify('Tekan Ctrl+V untuk menempel tautan', 'warning');
    }
  };

  const handleReset = () => {
    setUrlInput('');
    setData(null);
    setFrames([]);
    setTranscriptQuery('');
    setError('');
    setErrorCode(undefined);
    setShowEmbedPlayer(false);
    setVideoLoadFailed(false);
    setScrubSec(0);
  };

  // Prefer H.264-compatible SD/WM stream for in-browser playback (TikTok HD is often HEVC/hvc1 which Chrome cannot decode)
  const playableVariant =
    data?.variants.find((v) => v.label.toLowerCase().includes('(sd)')) ??
    data?.variants.find((v) => !isImageVariantLabel(v.label) && !v.label.toLowerCase().includes('(hd)')) ??
    data?.variants.find((v) => !isImageVariantLabel(v.label) && !v.watermark) ??
    data?.variants.find((v) => !isImageVariantLabel(v.label));
  const playableSrc = playableVariant
    ? playableVariant.proxied && isAllowedMediaCdnUrl(playableVariant.url)
      ? api.buildVideoDownloadUrl(playableVariant.url, 'preview.mp4', true)
      : playableVariant.url
    : null;

  const canEmbedTikTok = Boolean(data && /^\d{10,24}$/.test(data.videoId));

  const sourceBadgeLabel = (() => {
    if (!data) return '';
    if (data.source === 'live') {
      if (playableVariant) return 'Live Video MP4';
      return data.sourceKind === 'rehydration' ? 'Live TikTok' : 'Live oEmbed';
    }
    return 'Data Katalog';
  })();

  const captureFrame = () => {
    if (!data) return;
    const label = formatTimecode(scrubSec);
    const mime = frameFmt === 'PNG' ? 'image/png' : 'image/jpeg';

    const videoEl = videoRef.current;
    if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = videoEl.videoWidth;
        canvas.height = videoEl.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL(mime, 0.92);
          setFrames((prev) => [
            { id: `${Date.now()}`, timeLabel: label, sec: scrubSec, fmt: frameFmt, dataUrl },
            ...prev,
          ]);
          onNotify(`Frame video berhasil ditangkap di ${label} (${frameFmt})`, 'success');
          return;
        }
      } catch {
        // fall through to cover snapshot fallback
      }
    }

    setFrames((prev) => [
      { id: `${Date.now()}`, timeLabel: label, sec: scrubSec, fmt: frameFmt, dataUrl: data.coverUrl },
      ...prev,
    ]);
    onNotify(`Snapshot cover HD disimpan untuk ${label} (${frameFmt})`, 'success');
  };

  const triggerDownload = (url: string, label: string, ext: string, isImage: boolean, proxied: boolean) => {
    if (!data) return;
    const filename = sanitizeDownloadFilename(`${data.videoId}-${label}.${ext}`, `tiktok-media.${ext}`);
    const href =
      proxied && isAllowedMediaCdnUrl(url)
        ? isImage
          ? api.buildImageDownloadUrl(url, filename, ext === 'png' ? 'png' : 'jpeg')
          : api.buildVideoDownloadUrl(url, filename, false)
        : url;
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onNotify(`Mengunduh ${label}`, 'success');
  };

  const downloadAllFrames = () => {
    frames.forEach((f, idx) => {
      window.setTimeout(() => {
        const ext = f.fmt === 'PNG' ? 'png' : 'jpg';
        triggerDownload(
          f.dataUrl,
          `frame-${idx + 1}`,
          ext,
          true,
          !f.dataUrl.startsWith('data:') && isAllowedMediaCdnUrl(f.dataUrl)
        );
      }, idx * 250);
    });
  };

  const filteredSegments = (data?.segments || []).filter((seg) =>
    transcriptQuery.trim()
      ? seg.text.toLowerCase().includes(transcriptQuery.trim().toLowerCase())
      : true
  );

  const copyAllTranscript = () => {
    if (!data) return;
    const full = data.segments.map((s) => `[${s.time}] ${s.text}`).join('\n');
    navigator.clipboard?.writeText(full).catch(() => {});
    onNotify('Transkrip lengkap berhasil disalin', 'success');
  };

  const quickPresets = content.slice(0, 4).map((c) => ({
    id: c.id,
    label: c.creator && c.creator !== 'Kreator' ? c.creator : `Video ${c.id.slice(-6)}`,
    url: c.videoUrl || `https://www.tiktok.com/${c.handle}/video/${c.id}`,
  }));

  const primaryVariant = data?.variants[0] || null;
  const secondaryVariants = data?.variants.slice(1) || [];
  const maxDuration = Math.max(10, data?.durationSec || 10);

  return (
    <div className="flex flex-col gap-5 max-w-[1160px] w-full mx-auto">
      {/* Studio Heading */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-bold tracking-[-0.5px] text-on-canvas">
            TikTok &amp; TikTok Shop Studio
          </h1>
          <p className="text-[13px] text-on-surface-muted mt-1 max-w-2xl">
            Putar video TikTok langsung, unduh media &amp; thumbnail HD, ekstrak frame PNG/JPG per detik, dan salin audio atau transkrip kreator.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          {data && (
            <span
              className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1.5 border ${
                data.source === 'live'
                  ? 'bg-success-bg/50 border-success/30 text-success'
                  : 'bg-promo-container/40 border-promo/30 text-promo'
              }`}
            >
              {data.source === 'live' ? <Radio className="w-3 h-3" /> : <Database className="w-3 h-3" />}
              <span>{sourceBadgeLabel}</span>
            </span>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="h-9 px-3 rounded-[8px] bg-surface border border-border-subtle hover:bg-surface-elevated text-[12px] font-medium text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset / Cari Baru</span>
          </button>
        </div>
      </div>

      {/* Unified Studio Card */}
      <div className="bg-surface border border-border-subtle rounded-[10px] p-4 sm:p-5 flex flex-col gap-5">
        {/* Input Bar */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
          <label htmlFor="tiktok-url-input" className="text-[12px] font-medium text-on-surface">
            Tautan atau Video ID TikTok / TikTok Shop
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 flex items-center">
              <input
                id="tiktok-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (error) {
                    setError('');
                    setErrorCode(undefined);
                  }
                }}
                placeholder="Tempel link tiktok.com, vt.tiktok.com, TikTok Shop, atau Video ID (mis. 7713195567999913236)..."
                aria-label="Input link video atau Video ID TikTok"
                className="w-full h-11 pl-3.5 pr-20 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] text-on-surface placeholder:text-on-surface-muted/70 focus:outline-none focus:border-promo"
              />
              <div className="absolute right-2 flex items-center gap-1">
                {urlInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setUrlInput('');
                      setError('');
                      setErrorCode(undefined);
                    }}
                    title="Bersihkan"
                    aria-label="Bersihkan input"
                    className="w-7 h-7 rounded-[6px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handlePaste()}
                  title="Tempel dari Clipboard"
                  aria-label="Tempel dari clipboard"
                  className="w-7 h-7 rounded-[6px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated flex items-center justify-center cursor-pointer"
                >
                  <ClipboardPaste className="w-4 h-4" />
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="h-11 px-5 rounded-[8px] bg-promo text-on-primary text-[12px] font-semibold whitespace-nowrap cursor-pointer hover:opacity-90 disabled:opacity-60 inline-flex items-center justify-center gap-2 shrink-0"
            >
              {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>{loading ? 'Memproses...' : 'Ambil Video'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {detectedInfo ? (
              <span className="text-success font-medium tabular-nums">{detectedInfo.label}</span>
            ) : (
              <span className="text-on-surface-muted">
                Mendukung link lengkap, shortlink <span className="font-mono">vt.tiktok.com</span>, atau cukup Video ID TikTok saja.
              </span>
            )}
            {quickPresets[0] && (
              <button
                type="button"
                onClick={() => {
                  setUrlInput(quickPresets[0].url);
                  void resolveVideo(quickPresets[0].url);
                }}
                className="text-promo hover:underline font-medium cursor-pointer"
              >
                Coba Video Katalog
              </button>
            )}
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-[8px] bg-error-bg text-error text-[12px] flex flex-wrap items-start justify-between gap-2.5">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium">{error}</span>
                  {getApiErrorHint(errorCode) && (
                    <span className="text-[11px] opacity-90">{getApiErrorHint(errorCode)}</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void resolveVideo(urlInput)}
                disabled={loading}
                className="px-2.5 py-1 rounded-[6px] bg-surface/90 border border-error/30 text-[11px] font-semibold text-on-surface hover:bg-surface cursor-pointer disabled:opacity-50 shrink-0"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {quickPresets.length > 0 && (
            <div className="pt-2 border-t border-border-subtle flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-on-surface-muted mr-1">Video Contoh Katalog:</span>
              {quickPresets.map((p, idx) => (
                <button
                  key={`${p.id}-${idx}`}
                  type="button"
                  onClick={() => {
                    setUrlInput(p.url);
                    void resolveVideo(p.url);
                  }}
                  className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-medium cursor-pointer transition-colors ${
                    data?.videoId === p.id
                      ? 'bg-promo-container text-promo border-promo/30'
                      : 'bg-canvas text-on-surface-muted border-border-subtle hover:text-on-surface'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Idle State */}
        {!data && !loading && (
          <div className="pt-4 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] text-on-surface-muted">
            <span>Contoh: tiktok.com/@user/video/.., vt.tiktok.com/.., atau Video ID 7713195567999913236</span>
            <span className="inline-flex items-center gap-1.5">
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Proxy streaming &amp; player resmi TikTok</span>
            </span>
          </div>
        )}

        {/* Loading State */}
        {!data && loading && (
          <div className="py-12 rounded-[10px] border border-dashed border-border-subtle bg-canvas/50 flex flex-col items-center justify-center gap-2 text-[13px] text-on-surface-muted">
            <RefreshCw className="w-5 h-5 animate-spin text-promo" />
            <span>Mengambil metadata video, audio, dan thumbnail HD dari TikTok...</span>
          </div>
        )}

        {/* Loaded Studio Content */}
        {data && (
          <div className="flex flex-col gap-5 pt-2 border-t border-border-subtle">
            {/* Player + Metadata Header (Stitch 2-col: 230px 9:16 + info) */}
            <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5 items-start">
              {/* 9:16 Player */}
              <div className="flex flex-col gap-2 max-w-[260px] w-full mx-auto md:mx-0">
                <div className="relative rounded-[10px] overflow-hidden bg-black border border-border-subtle aspect-[9/16]">
                  {playableSrc && !videoLoadFailed && !showEmbedPlayer ? (
                    <video
                      key={playableSrc}
                      ref={videoRef}
                      src={playableSrc}
                      poster={data.coverUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover bg-black"
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        if (Number.isFinite(v.duration) && v.duration > 0) {
                          setScrubSec((prev) => Math.min(prev, v.duration));
                        }
                      }}
                      onTimeUpdate={(e) => setScrubSec(e.currentTarget.currentTime)}
                      onError={() => {
                        setVideoLoadFailed(true);
                        if (canEmbedTikTok) setShowEmbedPlayer(true);
                      }}
                    />
                  ) : showEmbedPlayer && canEmbedTikTok ? (
                    <iframe
                      key={data.videoId}
                      src={`https://www.tiktok.com/player/v1/${data.videoId}?rel=0&music_info=1&description=1`}
                      title={`Player TikTok ${data.videoId}`}
                      allow="fullscreen; encrypted-media; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0 bg-black"
                    />
                  ) : (
                    <>
                      <SmartImage
                        src={data.coverUrl}
                        alt={data.caption}
                        fallbackLabel={data.author}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                      {canEmbedTikTok && (
                        <button
                          type="button"
                          onClick={() => setShowEmbedPlayer(true)}
                          aria-label="Putar video TikTok"
                          className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-black/70 hover:bg-promo text-white flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Play className="w-6 h-6 fill-current ml-0.5" />
                        </button>
                      )}
                      {data.width && data.height && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-[6px] bg-black/65 text-white text-[10px] font-mono tabular-nums">
                          {data.width}×{data.height}
                        </span>
                      )}
                      <div className="absolute bottom-3 left-3 right-3 text-white pointer-events-none">
                        <div className="font-semibold text-[13px] truncate">{data.author}</div>
                        <div className="text-[10px] text-white/80 font-mono">
                          {data.handle} · {data.durationLabel}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Switch between TikTok Player and Cover HD */}
                {canEmbedTikTok && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowEmbedPlayer(true)}
                      className={`h-8 px-2 rounded-[8px] border text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        showEmbedPlayer
                          ? 'bg-promo-container border-promo/40 text-promo'
                          : 'bg-canvas border-border-subtle text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Player TikTok</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEmbedPlayer(false)}
                      className={`h-8 px-2 rounded-[8px] border text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        !showEmbedPlayer
                          ? 'bg-surface-elevated border-border-subtle text-on-surface'
                          : 'bg-canvas border-border-subtle text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      <ImageIcon className="w-3 h-3" />
                      <span>Cover HD</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Metadata Column */}
              <div className="flex flex-col gap-3 min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {data.avatarUrl && (
                      <SmartImage
                        src={data.avatarUrl}
                        alt={data.author}
                        className="w-10 h-10 rounded-full object-cover border border-border-subtle shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h2 className="font-headline text-[18px] font-bold text-on-surface truncate">
                        {data.author}
                      </h2>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-on-surface-muted font-mono tabular-nums">
                        <span>{data.handle}</span>
                        <span>·</span>
                        <span>ID {data.videoId}</span>
                        <span>·</span>
                        <span>{data.durationLabel}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(data.caption).catch(() => {});
                        onNotify('Caption disalin', 'success');
                      }}
                      className="h-8 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[11px] font-medium text-on-surface hover:border-promo/50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Caption</span>
                    </button>
                    <a
                      href={data.canonicalUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="h-8 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[11px] font-medium text-promo hover:border-promo/50 inline-flex items-center gap-1.5"
                    >
                      <span>TikTok</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <p className="text-[13px] text-on-surface leading-relaxed">{data.caption}</p>

                {data.stats.views > 0 && (
                  <div className="flex flex-wrap items-center gap-3 text-[12px] text-on-surface-muted tabular-nums">
                    <span><strong className="text-on-surface">{formatCompactNumber(data.stats.views)}</strong> tayangan</span>
                    <span>·</span>
                    <span><strong className="text-on-surface">{formatCompactNumber(data.stats.likes)}</strong> suka</span>
                    <span>·</span>
                    <span><strong className="text-on-surface">{formatCompactNumber(data.stats.comments ?? 0)}</strong> komentar</span>
                    <span>·</span>
                    <span><strong className="text-on-surface">{formatCompactNumber(data.stats.shares)}</strong> dibagikan</span>
                    {(data.stats.collects ?? 0) > 0 && (
                      <>
                        <span>·</span>
                        <span><strong className="text-on-surface">{formatCompactNumber(data.stats.collects!)}</strong> disimpan</span>
                      </>
                    )}
                  </div>
                )}

                <div className="px-3 py-2 rounded-[8px] bg-canvas border border-border-subtle text-[11px] text-on-surface-muted flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Music className="w-3.5 h-3.5 text-promo shrink-0" />
                    <span className="truncate">
                      {data.musicTitle}
                      {data.musicAuthor && !data.musicTitle.includes(data.musicAuthor)
                        ? ` — ${data.musicAuthor}`
                        : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(data.videoId).catch(() => {});
                      onNotify('Video ID disalin', 'success');
                    }}
                    className="text-promo hover:underline font-medium shrink-0 cursor-pointer"
                  >
                    Salin ID
                  </button>
                </div>

                {data.sourceNote && (
                  <p className="text-[11px] text-on-surface-muted/85">{data.sourceNote}</p>
                )}
              </div>
            </div>

            {/* Studio Mode Tabs (Stitch underline style) */}
            <div className="border-b border-border-subtle flex items-center gap-6 overflow-x-auto no-scrollbar" role="tablist">
              {[
                { id: 'unduh' as const, label: 'Unduh', icon: Download },
                { id: 'frame' as const, label: 'Ekstrak Frame', icon: Scissors },
                { id: 'transkrip' as const, label: 'Transkrip & Audio', icon: FileText },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === t.id}
                    onClick={() => setActiveTab(t.id)}
                    className={`pb-3 px-0.5 border-b-2 text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                      activeTab === t.id
                        ? 'border-promo text-promo'
                        : 'border-transparent text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TAB 1: UNDUH */}
            {activeTab === 'unduh' && (
              <div className="flex flex-col gap-3">
                {primaryVariant && (() => {
                  const isImg = isImageVariantLabel(primaryVariant.label);
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          primaryVariant.url,
                          primaryVariant.label,
                          isImg ? 'jpg' : 'mp4',
                          isImg,
                          Boolean(primaryVariant.proxied)
                        )
                      }
                      className="w-full min-h-12 px-4 py-3 rounded-[8px] bg-promo text-on-primary font-semibold text-[13px] flex items-center justify-between hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Download className="w-4 h-4" />
                        <span>Unduh {primaryVariant.label}</span>
                      </span>
                      <span className="font-mono text-[12px] tabular-nums">
                        {primaryVariant.quality} · {primaryVariant.sizeLabel}
                      </span>
                    </button>
                  );
                })()}

                {secondaryVariants.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {secondaryVariants.map((opt) => {
                      const isImg = isImageVariantLabel(opt.label);
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() =>
                            triggerDownload(
                              opt.url,
                              opt.label,
                              isImg ? 'jpg' : 'mp4',
                              isImg,
                              Boolean(opt.proxied)
                            )
                          }
                          className="min-h-11 px-4 py-2.5 rounded-[8px] bg-canvas border border-border-subtle text-on-surface hover:border-promo/50 text-[12px] font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <span className="truncate">{opt.label}</span>
                          <span className="font-mono text-[11px] text-on-surface-muted tabular-nums shrink-0">
                            {opt.sizeLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {data.musicUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownload(
                        data.musicUrl!,
                        'audio-track',
                        'mp3',
                        false,
                        isAllowedMediaCdnUrl(data.musicUrl)
                      )
                    }
                    className="w-full min-h-11 px-4 py-2.5 rounded-[8px] bg-canvas border border-border-subtle text-on-surface hover:border-promo/50 text-[12px] font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Music className="w-4 h-4 text-promo shrink-0" />
                      <span className="truncate">Unduh Musik Asli MP3 — {data.musicTitle}</span>
                    </span>
                    <span className="text-[11px] text-on-surface-muted font-mono shrink-0">MP3</span>
                  </button>
                )}

                <div className="p-3.5 rounded-[8px] bg-canvas border border-border-subtle flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-[12px] text-on-surface-muted">
                    Salin tautan kanonis atau caption untuk referensi konten Anda:
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(data.canonicalUrl).catch(() => {});
                        onNotify('Link video disalin', 'success');
                      }}
                      className="h-8 px-3 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Salin Link Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(data.caption).catch(() => {});
                        onNotify('Caption disalin', 'success');
                      }}
                      className="h-8 px-3 rounded-[8px] bg-primary text-on-primary text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Salin Caption</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: EKSTRAK FRAME */}
            {activeTab === 'frame' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-headline text-[15px] font-semibold text-on-surface">
                      Ambil Frame di Durasi Pilihan
                    </h3>
                    <p className="text-[12px] text-on-surface-muted mt-0.5">
                      {playableSrc && !videoLoadFailed
                        ? 'Geser slider timeline atau atur detik lalu tangkap frame langsung dari video.'
                        : 'Stream MP4 langsung dibatasi CDN; klik Ambil Frame untuk menyimpan snapshot cover HD.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-on-surface-muted">Format Foto:</span>
                    <div className="inline-flex p-1 rounded-[8px] bg-canvas border border-border-subtle">
                      {(['PNG', 'JPG'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setFrameFmt(fmt)}
                          className={`px-2.5 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-colors ${
                            frameFmt === fmt
                              ? 'bg-surface-elevated text-on-surface'
                              : 'text-on-surface-muted hover:text-on-surface'
                          }`}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-[10px] bg-canvas border border-border-subtle flex flex-col gap-3">
                  <input
                    type="range"
                    min={0}
                    max={maxDuration}
                    step={0.1}
                    value={scrubSec}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setScrubSec(next);
                      if (videoRef.current) videoRef.current.currentTime = next;
                    }}
                    className="w-full accent-[#F4A261] cursor-pointer"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    {playableSrc && !videoLoadFailed && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowEmbedPlayer(false);
                          const v = videoRef.current;
                          if (!v) return;
                          if (v.paused) {
                            v.play().catch(() => {});
                          } else {
                            v.pause();
                          }
                        }}
                        className="h-8 px-3 rounded-[8px] bg-surface border border-border-subtle text-[11px] font-medium text-on-surface hover:border-promo/50 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Putar / Jeda</span>
                      </button>
                    )}
                    {[-1, -0.1, 0.1, 1].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => {
                          const next = Math.min(maxDuration, Math.max(0, Number((scrubSec + delta).toFixed(1))));
                          setScrubSec(next);
                          if (videoRef.current) videoRef.current.currentTime = next;
                        }}
                        className="h-8 px-2.5 rounded-[8px] bg-surface border border-border-subtle text-[11px] font-mono text-on-surface hover:border-promo/50 cursor-pointer tabular-nums"
                      >
                        {delta > 0 ? `+${delta}` : delta} dtk
                      </button>
                    ))}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <label htmlFor="frame-sec-input" className="text-[11px] text-on-surface-muted">Detik:</label>
                      <input
                        id="frame-sec-input"
                        type="number"
                        min={0}
                        max={maxDuration}
                        step={0.1}
                        value={Number(scrubSec.toFixed(1))}
                        onChange={(e) => {
                          const next = Math.min(maxDuration, Math.max(0, Number(e.target.value) || 0));
                          setScrubSec(next);
                          if (videoRef.current) videoRef.current.currentTime = next;
                        }}
                        className="w-20 h-8 px-2 rounded-[8px] bg-surface border border-border-subtle text-[12px] font-mono text-on-surface tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={captureFrame}
                      className="h-10 px-4 rounded-[8px] bg-promo text-on-primary text-[12px] font-semibold inline-flex items-center gap-2 cursor-pointer hover:opacity-90"
                    >
                      <Camera className="w-4 h-4" />
                      <span className="tabular-nums">Ambil Frame ({formatTimecode(scrubSec)} · {frameFmt})</span>
                    </button>
                  </div>
                </div>

                {/* Frames Grid Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-subtle">
                  <h4 className="font-headline text-[15px] font-semibold text-on-surface">
                    Hasil Frame ({frames.length})
                  </h4>
                  {frames.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={downloadAllFrames}
                        className="px-3 py-1.5 rounded-[8px] bg-promo-container text-promo border border-promo/30 text-[11px] font-semibold cursor-pointer hover:opacity-90"
                      >
                        Unduh Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setFrames([])}
                        className="px-3 py-1.5 rounded-[8px] bg-canvas border border-border-subtle text-[11px] text-on-surface-muted hover:text-on-surface cursor-pointer"
                      >
                        Hapus Semua
                      </button>
                    </div>
                  )}
                </div>

                {frames.length === 0 ? (
                  <div className="p-8 rounded-[10px] border border-dashed border-border-subtle bg-canvas/50 text-center text-[12px] text-on-surface-muted">
                    Belum ada frame yang diekstrak. Klik tombol &ldquo;Ambil Frame&rdquo; untuk menyimpan snapshot.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {frames.map((f) => (
                      <div key={f.id} className="rounded-[8px] overflow-hidden border border-border-subtle bg-canvas">
                        <div className="aspect-[3/4] relative">
                          <SmartImage src={f.dataUrl} alt={`Frame ${f.timeLabel}`} className="w-full h-full object-cover" />
                          <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white font-mono text-[10px]">
                            {f.timeLabel}
                          </span>
                        </div>
                        <div className="p-2 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() =>
                              triggerDownload(
                                f.dataUrl,
                                `frame-${Math.round(f.sec)}s`,
                                f.fmt === 'PNG' ? 'png' : 'jpg',
                                true,
                                !f.dataUrl.startsWith('data:') && isAllowedMediaCdnUrl(f.dataUrl)
                              )
                            }
                            className="text-[11px] font-medium text-promo hover:underline cursor-pointer"
                          >
                            Simpan {f.fmt}
                          </button>
                          <button
                            type="button"
                            onClick={() => setFrames((prev) => prev.filter((x) => x.id !== f.id))}
                            aria-label="Hapus frame"
                            className="text-on-surface-muted hover:text-error cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: TRANSKRIP & AUDIO */}
            {activeTab === 'transkrip' && (
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-3">
                  <h3 className="font-headline text-[15px] font-semibold text-on-surface">
                    Audio &amp; Referensi Vokal
                  </h3>

                  {data.musicUrl && isAllowedMediaCdnUrl(data.musicUrl) && (
                    <div className="p-3.5 rounded-[10px] bg-canvas border border-border-subtle flex flex-col gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-9 h-9 rounded-[8px] bg-surface border border-border-subtle flex items-center justify-center text-promo shrink-0">
                            <Music className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[12px] font-semibold text-on-surface truncate">
                              Track Musik Asli Platform (MP3)
                            </p>
                            <p className="text-[11px] text-on-surface-muted truncate">
                              {data.musicTitle}{data.musicAuthor ? ` · ${data.musicAuthor}` : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerDownload(data.musicUrl!, 'audio-track', 'mp3', false, true)}
                          className="h-8 px-3 rounded-[8px] bg-surface border border-border-subtle text-[11px] font-medium text-on-surface hover:border-promo/50 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh MP3</span>
                        </button>
                      </div>
                      <audio
                        controls
                        preload="none"
                        src={api.buildVideoDownloadUrl(data.musicUrl, 'audio-preview.mp3', true)}
                        className="w-full h-9 dark:[color-scheme:dark]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setVoiceActive((v) => !v)}
                      className={`p-3 rounded-[8px] border text-left flex items-center justify-between cursor-pointer transition-colors ${
                        voiceActive
                          ? 'bg-promo-container/50 border-promo/40 text-on-surface'
                          : 'bg-canvas border-border-subtle text-on-surface-muted'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 text-[12px] font-medium">
                        <Mic className={`w-4 h-4 ${voiceActive ? 'text-promo' : ''}`} />
                        <span>Voice Over (Vokal)</span>
                      </span>
                      <span className="text-[11px] font-mono">{voiceActive ? 'Aktif' : 'Mute'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMusicActive((m) => !m)}
                      className={`p-3 rounded-[8px] border text-left flex items-center justify-between cursor-pointer transition-colors ${
                        musicActive
                          ? 'bg-promo-container/50 border-promo/40 text-on-surface'
                          : 'bg-canvas border-border-subtle text-on-surface-muted'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 text-[12px] font-medium">
                        <Music className={`w-4 h-4 ${musicActive ? 'text-promo' : ''}`} />
                        <span>Musik Latar (BGM)</span>
                      </span>
                      <span className="text-[11px] font-mono">{musicActive ? 'Aktif' : 'Mute'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="font-headline text-[15px] font-semibold text-on-surface">
                      Transkrip &amp; Struktur Hook
                    </h3>
                    <button
                      type="button"
                      onClick={copyAllTranscript}
                      className="h-8 px-3 rounded-[8px] bg-primary text-on-primary text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Salin Semua</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    value={transcriptQuery}
                    onChange={(e) => setTranscriptQuery(e.target.value)}
                    placeholder="Cari kata dalam transkrip..."
                    className="h-9 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
                  />

                  <div className="flex flex-col divide-y divide-border-subtle rounded-[10px] border border-border-subtle bg-canvas overflow-hidden">
                    {filteredSegments.length === 0 ? (
                      <div className="p-6 text-center text-[12px] text-on-surface-muted">
                        Tidak ada segmen transkrip yang cocok.
                      </div>
                    ) : (
                      filteredSegments.map((seg, i) => (
                        <div key={i} className="p-3.5 flex items-start gap-3 hover:bg-surface-elevated/40">
                          <span className="font-mono text-[11px] font-semibold text-promo shrink-0 mt-0.5 tabular-nums">
                            {seg.time}
                          </span>
                          <p className="text-[13px] text-on-surface leading-relaxed flex-1">
                            {seg.text}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(seg.text).catch(() => {});
                              onNotify(`Baris [${seg.time}] disalin`, 'success');
                            }}
                            aria-label="Salin segmen"
                            className="p-1 text-on-surface-muted hover:text-on-surface cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

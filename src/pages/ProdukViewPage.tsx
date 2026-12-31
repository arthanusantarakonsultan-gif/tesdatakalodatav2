import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Search,
  Copy,
  Bookmark,
  BookmarkCheck,
  Star,
  Truck,
  ShieldCheck,
  Package,
  Download,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Radio,
  Database,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { SmartImage } from '../components/ui/SmartImage';
import { useWorkspace } from '../context/WorkspaceContext';
import { api, ApiError } from '../lib/api';
import { formatIDR } from '../lib/format';
import { getApiErrorHint, isAllowedMediaCdnUrl, sanitizeDownloadFilename } from '../lib/media-parsers';
import type { ProductViewLiveResult, SavedItem } from '../types';

interface ProdukViewPageProps {
  savedIds: Set<string>;
  onToggleSave: (item: SavedItem) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'warning' | 'error') => void;
}

export function ProdukViewPage({ savedIds, onToggleSave, onNotify }: ProdukViewPageProps) {
  const { products, selectedProduct, setSelectedProduct, logAnalysisHistory } = useWorkspace();
  const [mode, setMode] = useState<'url' | 'id'>('url');
  const [inputVal, setInputVal] = useState(
    selectedProduct?.shopUrl || selectedProduct?.id || ''
  );
  const [data, setData] = useState<ProductViewLiveResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [activeImg, setActiveImg] = useState(0);
  const [selectedSkuIdx, setSelectedSkuIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<'desc' | 'sku' | 'reviews'>('sku');
  const latestReqIdRef = useRef(0);

  const runLookup = useCallback(
    async (query: string, silent = false) => {
      const cleaned = query.trim();
      if (!cleaned) {
        setError('Masukkan URL atau Product ID TikTok Shop / Tokopedia Shop.');
        setErrorCode('INVALID_INPUT');
        return;
      }
      const reqId = ++latestReqIdRef.current;
      setLoading(true);
      setError('');
      setErrorCode(undefined);
      try {
        const res = await api.fetchProductView(cleaned);
        if (reqId !== latestReqIdRef.current) return;
        setData(res.data);
        setActiveImg(0);
        setSelectedSkuIdx(res.data.skus.length > 3 ? 3 : 0);
        if (!silent) {
          onNotify(
            res.data.source === 'live'
              ? 'Data live marketplace berhasil diambil'
              : 'Data produk dimuat dari katalog real-time',
            'success'
          );
          void logAnalysisHistory({
            type: 'analysis',
            code: res.data.productId.slice(-8),
            status: 'done',
            statusLabel: res.data.source === 'live' ? 'Live' : 'Katalog',
            title: res.data.title,
            subtitle: `${res.data.shopName} · ${res.data.soldCount.toLocaleString('id-ID')} terjual`,
            steps: ['Input', 'Cek Host', 'Ekstrak SKU', 'Selesai'],
            activeStep: 3,
            ctaLabel: 'Buka Produk View',
            ctaRoute: 'produk-view',
          });
        }
      } catch (err) {
        if (reqId !== latestReqIdRef.current) return;
        const msg = err instanceof Error ? err.message : 'Gagal menganalisis produk.';
        setError(msg);
        setErrorCode(err instanceof ApiError ? err.code : undefined);
        if (!silent) onNotify(msg, 'error');
      } finally {
        if (reqId === latestReqIdRef.current) setLoading(false);
      }
    },
    [logAnalysisHistory, onNotify]
  );

  // Only auto-fetch if a real product was handed off from Produk Trending
  useEffect(() => {
    if (!selectedProduct) return;
    const initialQuery = selectedProduct.shopUrl || selectedProduct.id;
    setInputVal(initialQuery);
    setMode(selectedProduct.shopUrl ? 'url' : 'id');
    setSelectedProduct(null);
    void runLookup(initialQuery, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runLookup(inputVal);
  };

  const activeSku = data?.skus[selectedSkuIdx] || data?.skus[0];
  const isSaved = data ? savedIds.has(data.productId) : false;
  const activeImageUrl = data?.images[activeImg] || data?.images[0] || '';
  const catalogMatch = data ? products.find((p) => p.id === data.productId) : undefined;
  const registeredCommPct =
    catalogMatch && typeof catalogMatch.commPct === 'number' && catalogMatch.commPct > 0
      ? catalogMatch.commPct
      : data?.source === 'catalog' && data.commPct > 0
      ? data.commPct
      : 0;
  const hasRegisteredComm = registeredCommPct > 0;

  const handleDownloadActiveImage = (format: 'jpeg' | 'png' = 'jpeg') => {
    if (!activeImageUrl || !data) return;
    const ext = format === 'png' ? 'png' : 'jpg';
    const filename = sanitizeDownloadFilename(`${data.productId}-foto-${activeImg + 1}.${ext}`, `produk-hd.${ext}`);
    const href = isAllowedMediaCdnUrl(activeImageUrl)
      ? api.buildImageDownloadUrl(activeImageUrl, filename, format)
      : activeImageUrl;
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onNotify(`Mengunduh foto produk HD (${ext.toUpperCase()})`, 'success');
  };

  const handleSave = () => {
    if (!data || !activeSku) return;
    onToggleSave({
      id: data.productId,
      type: 'product',
      title: data.title,
      cat: data.categoryPath.split('/')[0]?.trim() || 'Umum',
      savedAt: new Date().toISOString().slice(0, 10),
      thumb: data.images[0] || '',
      badge: data.source === 'live' ? 'Live' : 'Katalog',
      price: formatIDR(activeSku.priceIdr),
      m1Label: 'Terjual',
      m1Val: data.soldCount.toLocaleString('id-ID'),
      m2Label: 'Rating',
      m2Val: `${data.rating.toFixed(1)} / 5`,
      m3Label: hasRegisteredComm ? 'Komisi' : 'Stok',
      m3Val: hasRegisteredComm ? `${registeredCommPct}%` : data.totalStock.toLocaleString('id-ID'),
    });
  };

  const salesGrowthLabel = (() => {
    if (!data || data.salesSeries.length < 2) return '+0%';
    const first = data.salesSeries[0].sold || 1;
    const last = data.salesSeries[data.salesSeries.length - 1].sold;
    const pct = Math.round(((last - first) / first) * 100);
    return `${pct >= 0 ? '+' : ''}${pct}%`;
  })();

  const quickSamples = products.slice(0, 3);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-bold tracking-[-0.5px] text-on-canvas">
            Analitik Produk TikTok Shop
          </h1>
          <p className="text-[13px] text-on-surface-muted mt-1">
            Cek harga real-time, varian SKU, stok, tren penjualan, dan unduh foto HD original langsung dari link atau Product ID.
          </p>
        </div>
        {data && (
          <div className="inline-flex items-center gap-2 self-start sm:self-auto">
            <span
              className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1.5 border ${
                data.source === 'live'
                  ? 'bg-success-bg/50 border-success/30 text-success'
                  : 'bg-promo-container/40 border-promo/30 text-promo'
              }`}
            >
              {data.source === 'live' ? <Radio className="w-3 h-3" /> : <Database className="w-3 h-3" />}
              <span>
                {data.source === 'live' ? 'Live Marketplace' : 'Data Katalog'}
                {data.fromCache ? ' · Cache' : ''}
              </span>
            </span>
            <button
              type="button"
              onClick={() => void runLookup(inputVal)}
              disabled={loading}
              aria-label="Muat ulang produk"
              className="h-8 w-8 rounded-[8px] bg-surface border border-border-subtle hover:bg-surface-elevated text-on-surface inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* Analyzer Bar */}
      <form
        onSubmit={handleSubmit}
        className="bg-surface border border-border-subtle rounded-[10px] p-4 flex flex-col gap-3"
      >
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="inline-flex p-1 rounded-[8px] bg-canvas border border-border-subtle shrink-0 self-start">
            <button
              type="button"
              onClick={() => setMode('url')}
              className={`px-3 py-1.5 rounded-[6px] text-[12px] font-medium cursor-pointer transition-colors ${
                mode === 'url' ? 'bg-surface-elevated text-on-surface' : 'text-on-surface-muted'
              }`}
            >
              Product URL
            </button>
            <button
              type="button"
              onClick={() => setMode('id')}
              className={`px-3 py-1.5 rounded-[6px] text-[12px] font-medium cursor-pointer transition-colors ${
                mode === 'id' ? 'bg-surface-elevated text-on-surface' : 'text-on-surface-muted'
              }`}
            >
              Product ID
            </button>
          </div>
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={inputVal}
              onChange={(e) => {
                setInputVal(e.target.value);
                if (error) {
                  setError('');
                  setErrorCode(undefined);
                }
              }}
              placeholder={
                mode === 'url'
                  ? 'https://shop-id.tokopedia.com/pdp/... atau vt.tiktok.com/...'
                  : '1733562465263911995'
              }
              className="w-full h-10 pl-9 pr-3 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] text-on-surface focus:outline-none focus:border-promo"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="h-10 px-5 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold whitespace-nowrap cursor-pointer hover:opacity-90 disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            <span>{loading ? 'Mengecek...' : 'Analisis Produk'}</span>
          </button>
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
              onClick={() => void runLookup(inputVal)}
              disabled={loading}
              className="px-2.5 py-1 rounded-[6px] bg-surface/90 border border-error/30 text-[11px] font-semibold text-on-surface hover:bg-surface cursor-pointer disabled:opacity-50 shrink-0"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {quickSamples.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-on-surface-muted">
            <span>Dari katalog Anda:</span>
            {quickSamples.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  const q = p.shopUrl || p.id;
                  setMode(p.shopUrl ? 'url' : 'id');
                  setInputVal(q);
                  void runLookup(q);
                }}
                className="px-2 py-1 rounded-[6px] bg-surface-elevated hover:bg-surface-hover text-on-surface-muted hover:text-on-surface truncate max-w-[180px] cursor-pointer"
              >
                {p.name}
              </button>
            ))}
          </div>
        )}
      </form>

      {!data && !loading && (
        <div className="bg-surface border border-dashed border-border-subtle rounded-[10px] p-12 text-center flex flex-col items-center gap-2">
          <Search className="w-7 h-7 text-on-surface-muted opacity-70" />
          <div className="text-[14px] font-semibold text-on-surface">Siap menganalisis produk secara real-time</div>
          <p className="text-[12px] text-on-surface-muted max-w-md">
            Tempel tautan TikTok Shop / Tokopedia Shop, shortlink, atau Product ID di kolom di atas untuk mengambil harga, SKU, stok, dan foto HD langsung.
          </p>
        </div>
      )}

      {!data && loading && (
        <div className="bg-surface border border-border-subtle rounded-[10px] p-12 text-center text-[13px] text-on-surface-muted">
          Mengambil metadata produk, SKU, dan galeri gambar...
        </div>
      )}

      {data && activeSku && (
        <>
          {data.sourceNote && (
            <div className="px-3.5 py-2 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface-muted flex flex-wrap items-center justify-between gap-2">
              <span>{data.sourceNote}</span>
              <span className="font-mono text-[11px] opacity-80">
                Diperbarui {new Date(data.fetchedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          )}

          {/* 1. Hero Product Card (Stitch: Gallery 4 cols + SKU & Actions 8 cols) */}
          <div className="bg-surface border border-border-subtle rounded-[10px] p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left: Product Gallery (4 cols) */}
            <div className="lg:col-span-4 flex flex-col gap-2.5">
              <div className="aspect-square w-full rounded-[10px] overflow-hidden bg-canvas border border-border-subtle relative">
                <SmartImage
                  src={activeImageUrl}
                  alt={data.title}
                  fallbackLabel={data.title}
                  className="w-full h-full object-cover"
                />
              </div>

              {/* Thumbnail Strip */}
              <div className="grid grid-cols-5 gap-1.5">
                {data.images.slice(0, 5).map((img, i) => (
                  <button
                    key={`${img}-${i}`}
                    type="button"
                    onClick={() => setActiveImg(i)}
                    className={`aspect-square rounded-[6px] overflow-hidden border transition-colors cursor-pointer ${
                      activeImg === i
                        ? 'border-2 border-promo'
                        : 'border-border-subtle opacity-75 hover:opacity-100'
                    }`}
                  >
                    <SmartImage src={img} alt={`Foto ${i + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>

              {/* Download Media Row */}
              {activeImageUrl && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadActiveImage('jpeg')}
                    className="flex-1 h-9 rounded-[8px] bg-canvas border border-border-subtle text-[11px] font-medium text-on-surface hover:border-promo/50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Original</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadActiveImage('png')}
                    className="h-9 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[11px] font-medium text-on-surface-muted hover:text-on-surface hover:border-promo/50 cursor-pointer"
                  >
                    PNG
                  </button>
                </div>
              )}
            </div>

            {/* Right: Info, Selected SKU Price, Variant Chips, Action Buttons (8 cols) */}
            <div className="lg:col-span-8 flex flex-col gap-4 min-w-0">
              <div className="flex flex-col gap-1.5">
                <p className="text-[11px] text-on-surface-muted font-mono truncate">
                  {data.categoryPath} · ID: {data.productId}
                </p>
                <h2 className="font-headline text-[18px] sm:text-[20px] font-bold text-on-surface leading-snug">
                  {data.title}
                </h2>
                <div className="flex items-center gap-3 text-[12px] text-on-surface-muted flex-wrap">
                  <span className="font-semibold text-on-surface">{data.shopName}</span>
                  <span className="inline-flex items-center gap-1 text-warning font-semibold">
                    <Star className="w-3.5 h-3.5 fill-warning" /> {data.rating.toFixed(1)}{' '}
                    <span className="text-on-surface-muted font-normal">
                      ({data.reviewCount.toLocaleString('id-ID')} ulasan)
                    </span>
                  </span>
                </div>
              </div>

              {/* Selected SKU Price Box (Stitch 3-col) */}
              <div className="bg-canvas border border-border-subtle rounded-[10px] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                <div>
                  <span className="text-[10px] text-on-surface-muted block">Selected SKU Price</span>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className="font-mono text-[22px] font-bold text-on-surface tabular-nums">
                      {formatIDR(activeSku.priceIdr)}
                    </span>
                    <span className="font-mono text-[12px] text-on-surface-muted line-through tabular-nums">
                      {formatIDR(activeSku.origPriceIdr)}
                    </span>
                    <span className="font-mono text-[12px] font-semibold text-success">
                      {activeSku.discountLabel}
                    </span>
                  </div>
                </div>
                <div>
                  <span className="text-[10px] text-on-surface-muted block">SKU Stock</span>
                  <span
                    className={`font-mono text-[18px] font-bold mt-1 block tabular-nums ${
                      activeSku.stock === 0 ? 'text-error' : 'text-success'
                    }`}
                  >
                    {activeSku.stock === 0 ? 'Habis' : activeSku.stock.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-on-surface-muted block">Active SKU ID</span>
                  <span className="font-mono text-[12px] text-on-surface-muted mt-1 block truncate">
                    {activeSku.id}
                  </span>
                </div>
              </div>

              {/* Variant Selector Chips */}
              {data.skus.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-[12px] text-on-surface-muted">
                    Variasi: <strong className="text-on-surface">{activeSku.name}</strong>
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {data.skus.slice(0, 12).map((s, idx) => {
                      const active = idx === selectedSkuIdx;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSelectedSkuIdx(idx)}
                          className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-promo-container text-promo border-promo/40'
                              : 'bg-canvas text-on-surface-muted border-border-subtle hover:text-on-surface hover:border-promo/30'
                          }`}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Action Buttons Row */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={data.canonicalUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="h-10 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Toko</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(data.productId).catch(() => {});
                    onNotify('Product ID disalin', 'success');
                  }}
                  className="h-10 px-3.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface hover:border-promo/50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy ID</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(data.canonicalUrl).catch(() => {});
                    onNotify('Link produk disalin', 'success');
                  }}
                  className="h-10 px-3.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface hover:border-promo/50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Link</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className={`h-10 px-3.5 rounded-[8px] border text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    isSaved
                      ? 'bg-promo-container border-promo/40 text-promo'
                      : 'bg-canvas border-border-subtle text-promo hover:border-promo/50'
                  }`}
                >
                  {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                  <span>{isSaved ? 'Tersimpan' : 'Save Product'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* 2. KPI Cards Row (Komisi hidden when not registered in catalog) */}
          <div
            className={`grid grid-cols-2 sm:grid-cols-3 gap-3 ${
              hasRegisteredComm ? 'lg:grid-cols-6' : 'lg:grid-cols-5'
            }`}
          >
            <div className="bg-surface border border-border-subtle rounded-[10px] p-3">
              <span className="text-[10px] text-on-surface-muted">Total Sold</span>
              <p className="font-mono text-[18px] font-semibold text-on-surface tabular-nums mt-1">
                {data.soldCount.toLocaleString('id-ID')}
              </p>
            </div>
            <div className="bg-surface border border-border-subtle rounded-[10px] p-3">
              <span className="text-[10px] text-on-surface-muted">Total Stok</span>
              <p className="font-mono text-[18px] font-semibold text-on-surface tabular-nums mt-1">
                {data.totalStock.toLocaleString('id-ID')}
              </p>
            </div>
            {hasRegisteredComm && (
              <div className="bg-surface border border-border-subtle rounded-[10px] p-3">
                <span className="text-[10px] text-on-surface-muted">Komisi Affiliate</span>
                <p className="font-mono text-[18px] font-semibold text-promo tabular-nums mt-1">
                  {registeredCommPct}%
                </p>
              </div>
            )}
            <div className="bg-surface border border-border-subtle rounded-[10px] p-3">
              <span className="text-[10px] text-on-surface-muted">Ongkir Mulai</span>
              <p className="font-mono text-[18px] font-semibold text-on-surface tabular-nums mt-1">
                {formatIDR(data.shippingFromIdr)}
              </p>
            </div>
            <div className="bg-surface border border-border-subtle rounded-[10px] p-3">
              <span className="text-[10px] text-on-surface-muted">Rating</span>
              <p className="font-mono text-[18px] font-semibold text-warning tabular-nums mt-1">
                {data.rating.toFixed(1)}
              </p>
            </div>
            <div className="bg-surface border border-border-subtle rounded-[10px] p-3">
              <span className="text-[10px] text-on-surface-muted">Total Ulasan</span>
              <p className="font-mono text-[18px] font-semibold text-on-surface tabular-nums mt-1">
                {data.reviewCount.toLocaleString('id-ID')}
              </p>
            </div>
          </div>

          {/* 7-Day Sales Trend Chart (only shown when real series exists) */}
          {data.salesSeries.length > 0 && (
            <div className="bg-surface border border-border-subtle rounded-[10px] p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-headline text-[15px] font-semibold text-on-surface">
                  Tren Penjualan Harian (7 Hari Terakhir)
                </h3>
                <span className="font-mono text-[12px] text-success tabular-nums">{salesGrowthLabel}</span>
              </div>
              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.salesSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(163,160,154,0.18)" />
                    <XAxis dataKey="hari" tick={{ fontSize: 11, fill: '#A3A09A' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#A3A09A' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--color-surface)',
                        border: '1px solid var(--color-border-subtle)',
                        borderRadius: 8,
                        fontSize: 12,
                        color: 'var(--color-on-surface)',
                      }}
                    />
                    <Line type="monotone" dataKey="sold" stroke="#F4A261" strokeWidth={2.5} dot={{ r: 3, fill: '#F4A261' }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Tabs: Variants / Description / Reviews */}
          <section className="bg-surface border border-border-subtle rounded-[10px] overflow-hidden">
            <div className="flex items-center gap-1 p-2 border-b border-border-subtle overflow-x-auto no-scrollbar">
              {[
                { id: 'sku' as const, label: `Variants & SKUs (${data.skus.length})` },
                { id: 'desc' as const, label: 'Description & Specs' },
                { id: 'reviews' as const, label: `Buyer Reviews (${data.reviews.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-3.5 py-2 rounded-[8px] text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    activeTab === t.id
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {activeTab === 'sku' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border-subtle bg-canvas/50 text-[11px] font-medium text-on-surface-muted">
                      <th className="py-2.5 px-4">SKU ID</th>
                      <th className="py-2.5 px-3">Variant</th>
                      <th className="py-2.5 px-3 text-right">Harga</th>
                      <th className="py-2.5 px-3 text-right">Original</th>
                      <th className="py-2.5 px-3 text-center">Diskon</th>
                      <th className="py-2.5 px-4 text-right">Stok</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-[13px]">
                    {data.skus.map((s, idx) => {
                      const active = idx === selectedSkuIdx;
                      return (
                        <tr
                          key={s.id}
                          onClick={() => setSelectedSkuIdx(idx)}
                          className={`cursor-pointer transition-colors ${
                            active ? 'bg-promo-container/40' : 'hover:bg-surface-elevated/40'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono text-[12px] text-on-surface-muted">{s.id}</td>
                          <td className="py-3 px-3 font-medium text-on-surface">{s.name}</td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-promo tabular-nums">
                            {formatIDR(s.priceIdr)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-on-surface-muted line-through tabular-nums">
                            {formatIDR(s.origPriceIdr)}
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-error">{s.discountLabel}</td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                              s.stock === 0 ? 'text-error' : 'text-success'
                            }`}
                          >
                            {s.stock === 0 ? 'Habis' : s.stock.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'desc' && (
              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6 text-[13px] leading-relaxed text-on-surface-muted">
                <div className="flex flex-col gap-3">
                  <h3 className="font-headline text-[15px] font-semibold text-on-surface">
                    Deskripsi Produk
                  </h3>
                  <ul className="space-y-2 list-disc list-inside">
                    {data.descriptionBullets.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-col gap-3">
                  <h3 className="font-headline text-[15px] font-semibold text-on-surface">
                    Spesifikasi &amp; Logistik
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-[8px] bg-canvas border border-border-subtle flex items-center gap-2">
                      <Package className="w-4 h-4 text-promo shrink-0" />
                      <div>
                        <div className="text-[10px]">Produk Impor</div>
                        <div className="text-[12px] font-semibold text-on-surface">
                          {data.isImported ? 'Ya' : 'Tidak'}
                        </div>
                      </div>
                    </div>
                    <div className="p-3 rounded-[8px] bg-canvas border border-border-subtle flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-promo shrink-0" />
                      <div>
                        <div className="text-[10px]">Garansi</div>
                        <div className="text-[12px] font-semibold text-on-surface">{data.warranty}</div>
                      </div>
                    </div>
                    <div className="p-3 rounded-[8px] bg-canvas border border-border-subtle flex items-center gap-2 col-span-2">
                      <Truck className="w-4 h-4 text-promo shrink-0" />
                      <div>
                        <div className="text-[10px]">Pengiriman</div>
                        <div className="text-[12px] font-semibold text-on-surface">{data.shippingSummary}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'reviews' && (
              <div className="p-5">
                {data.reviews.length === 0 ? (
                  <div className="text-center py-8 text-[13px] text-on-surface-muted">
                    Belum ada ulasan pembeli yang tersedia pada respons halaman ini.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {data.reviews.map((r, i) => (
                      <div key={i} className="p-4 rounded-[10px] bg-canvas border border-border-subtle flex flex-col gap-2">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-semibold text-on-surface">{r.user}</span>
                          <span className="text-warning font-mono">{'★'.repeat(r.rating)}</span>
                        </div>
                        <div className="text-[11px] text-on-surface-muted">
                          Varian: {r.variant} · {r.date}
                        </div>
                        <p className="text-[13px] text-on-surface leading-relaxed">{r.text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

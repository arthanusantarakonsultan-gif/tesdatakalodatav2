import { useEffect, useRef, useState } from 'react';
import {
  Flame,
  ShoppingBag,
  BarChart3,
  Wrench,
  Bookmark,
  KeyRound,
  ArrowRight,
  Sun,
  Moon,
  Copy,
  Database,
} from 'lucide-react';
import { BrandMark } from '../components/ui/BrandMark';
import { SmartImage } from '../components/ui/SmartImage';
import { formatCompact, formatRupiah } from '../data/store';
import type { RouteId, ThemeMode } from '../types';

interface LandingPageProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onNavigate: (r: RouteId) => void;
}

interface PublicSummary {
  syncVersion: number;
  updatedAt: string;
  counts: {
    content: number;
    products: number;
    keywords: number;
    categories: number;
  };
  topProducts: Array<{
    id: string;
    name: string;
    cat: string;
    thumb: string;
    commPct: number;
    sold7d: number;
    gmvIdr: number;
  }>;
}

const BENTO_FEATURES = [
  {
    icon: Flame,
    title: 'Konten Trending',
    desc: 'Pantau video viral real-time lengkap dengan filter Main & Sub Kategori, Top Sales, serta periode 7/15/30 hari.',
    route: 'konten-trending' as RouteId,
  },
  {
    icon: ShoppingBag,
    title: 'Produk Trending',
    desc: 'Saring produk berdasarkan rentang komisi, harga, terjual terbanyak, dan estimasi GMV langsung dari server.',
    route: 'produk-trending' as RouteId,
  },
  {
    icon: BarChart3,
    title: 'Keyword Volume',
    desc: 'Analisis kata kunci bervolume tinggi dengan kompetisi rendah dan jam tayang puncak untuk memaksimalkan FYP.',
    route: 'keyword-volume' as RouteId,
  },
  {
    icon: Wrench,
    title: 'Produk View & TikTok Tools',
    desc: 'Cek langsung halaman produk TikTok Shop / Tokopedia, unduh foto HD original, dan resolve metadata video live.',
    route: 'tiktok-tools' as RouteId,
  },
  {
    icon: Bookmark,
    title: 'Koleksi, Riwayat & Request',
    desc: 'Simpan temuan riset ke folder koleksi, lacak riwayat analisis, dan kirim request data khusus ke tim admin.',
    route: 'koleksi' as RouteId,
  },
];

export function LandingPage({ theme, onToggleTheme, onNavigate }: LandingPageProps) {
  const [summary, setSummary] = useState<PublicSummary | null>(null);
  const [activeReel, setActiveReel] = useState(0);
  const [stageTilt, setStageTilt] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    const loadSummary = () => {
      fetch('/api/public/summary', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (active && json?.ok) {
            setSummary(json as PublicSummary);
          }
        })
        .catch(() => {
          // leave summary null if offline
        });
    };
    loadSummary();
    const poll = window.setInterval(loadSummary, 30_000);
    return () => {
      active = false;
      window.clearInterval(poll);
    };
  }, []);

  const topProducts = summary?.topProducts ?? [];

  useEffect(() => {
    if (topProducts.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveReel((prev) => (prev + 1) % topProducts.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [topProducts.length]);

  // Subtle ambient perspective grid canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let gridOffset = 0;
    let W = 0;
    let H = 0;

    const particles = Array.from({ length: 48 }, () => ({
      x: (Math.random() - 0.5) * 1600,
      y: (Math.random() - 0.5) * 1000,
      z: Math.random() * 1200 + 120,
      amber: Math.random() > 0.55,
    }));

    const resize = () => {
      W = canvas.width = window.innerWidth;
      H = canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      const isLight = theme === 'light';
      ctx.clearRect(0, 0, W, H);
      const horizonY = H * 0.64;

      ctx.strokeStyle = isLight ? 'rgba(31, 36, 42, 0.06)' : 'rgba(234, 231, 225, 0.05)';
      ctx.lineWidth = 1;
      for (let i = -8; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(W / 2 + i * 32, horizonY);
        ctx.lineTo(W / 2 + i * 240, H);
        ctx.stroke();
      }
      gridOffset = (gridOffset + 0.65) % 48;
      for (let z = 48 - gridOffset; z < 480; z += 48) {
        const y = horizonY + Math.pow(z / 480, 1.8) * (H - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      for (const p of particles) {
        p.z -= 1.2;
        if (p.z < 20) p.z = 1200;
        const scale = 360 / p.z;
        const sx = W / 2 + p.x * scale;
        const sy = H / 2 + p.y * scale;
        if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
        const r = Math.max(0.8, 2.2 * scale);
        ctx.fillStyle = p.amber
          ? isLight ? 'rgba(180, 83, 9, 0.22)' : 'rgba(244, 162, 97, 0.28)'
          : isLight ? 'rgba(31, 36, 42, 0.14)' : 'rgba(234, 231, 225, 0.16)';
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [theme]);

  const activeProduct = topProducts[activeReel % Math.max(1, topProducts.length)] || null;

  return (
    <div className="min-h-screen bg-canvas text-on-canvas overflow-x-hidden relative">
      <canvas
        ref={canvasRef}
        className="fixed inset-0 w-full h-full pointer-events-none z-0"
        aria-hidden="true"
      />

      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-canvas/85 backdrop-blur-md border-b border-border-subtle">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a href="#hero" className="shrink-0">
            <BrandMark />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-[14px] font-medium text-on-surface-muted">
            <a href="#fitur" className="hover:text-on-surface transition-colors whitespace-nowrap shrink-0">
              Fitur Riset
            </a>
            <a href="#alur" className="hover:text-on-surface transition-colors whitespace-nowrap shrink-0">
              Akses Privat
            </a>
            <a href="#metrik" className="hover:text-on-surface transition-colors whitespace-nowrap shrink-0">
              Data Live
            </a>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="hover:text-on-surface transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Admin Studio
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Ganti mode warna"
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover text-[11px] font-medium transition-colors shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-promo" /> : <Moon className="w-3.5 h-3.5 text-promo" />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="h-10 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Masuk dengan Secret Key</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero Section */}
        <section
          id="hero"
          className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = (e.clientX - rect.left) / rect.width - 0.5;
            const y = (e.clientY - rect.top) / rect.height - 0.5;
            setStageTilt(`rotateY(${(-10 + x * 22).toFixed(2)}deg) rotateX(${(6 - y * 18).toFixed(2)}deg)`);
          }}
          onMouseLeave={() => setStageTilt(null)}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-6 flex flex-col items-start gap-4">
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-promo-container border border-promo/40 text-promo text-[12px] font-medium">
                <span className="w-2 h-2 rounded-full bg-promo animate-ping" />
                <span>Live 3D Radar · TikTok Shop Affiliate Indonesia</span>
              </span>

              <h1 className="font-headline text-[34px] sm:text-[46px] leading-tight tracking-tight font-bold text-on-canvas text-balance">
                Temukan Produk &amp; Konten <span className="text-promo">Paling Laris</span> Sebelum Kompetitor Bergerak.
              </h1>

              <p className="text-[14px] sm:text-[16px] leading-relaxed text-on-surface-muted max-w-xl">
                Pantau video trending, komisi produk tertinggi, volume keyword kompetisi rendah, hingga analisis GMV toko dalam satu ruang kerja cepat yang siap eksekusi.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="min-h-11 px-5 rounded-[8px] bg-primary text-on-primary text-[13px] font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Masuk dengan Secret Key</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('konten-trending')}
                  className="min-h-11 px-5 rounded-[8px] bg-surface border border-border-subtle text-on-surface text-[13px] font-medium inline-flex items-center gap-2 hover:bg-surface-elevated transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Lihat Preview Workspace</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div id="metrik" className="w-full grid grid-cols-3 gap-4 pt-5 border-t border-border-subtle mt-2">
                <div>
                  <div className="font-mono text-[18px] sm:text-[26px] font-bold text-on-canvas tabular-nums">
                    {summary ? summary.counts.products.toLocaleString('id-ID') : '—'}
                  </div>
                  <div className="text-[12px] text-on-surface-muted mt-0.5">Produk Terkurasi</div>
                </div>
                <div>
                  <div className="font-mono text-[18px] sm:text-[26px] font-bold text-promo tabular-nums">
                    {summary ? summary.counts.keywords.toLocaleString('id-ID') : '—'}
                  </div>
                  <div className="text-[12px] text-on-surface-muted mt-0.5">Data Keyword/Bln</div>
                </div>
                <div>
                  <div className="font-mono text-[18px] sm:text-[26px] font-bold text-success tabular-nums">
                    {summary ? summary.counts.content.toLocaleString('id-ID') : 'Real-Time'}
                  </div>
                  <div className="text-[12px] text-on-surface-muted mt-0.5">Konten Viral</div>
                </div>
              </div>
            </div>

            {/* Right 3D Cinematic Motion Stage */}
            <div className="lg:col-span-6 scene-3d py-6">
              <div
                style={stageTilt ? { transform: stageTilt, animation: 'none' } : undefined}
                className="stage-3d relative mx-auto max-w-[540px] min-h-[450px] sm:min-h-[490px] flex items-center justify-center"
              >
                {/* Dual Counter-Rotating 3D Gyroscope Rings */}
                <div className="gyro-ring-a absolute top-1/2 left-1/2 w-[450px] h-[450px] rounded-full border border-promo/35 pointer-events-none" aria-hidden="true">
                  <span className="absolute -top-1.5 left-1/2 w-3 h-3 rounded-full bg-promo" />
                  <span className="absolute -bottom-1.5 left-1/2 w-2 h-2 rounded-full bg-primary" />
                </div>
                <div className="gyro-ring-b absolute top-1/2 left-1/2 w-[380px] h-[380px] rounded-full border border-primary/20 pointer-events-none" aria-hidden="true">
                  <span className="absolute top-1/2 -right-1.5 w-2.5 h-2.5 rounded-full bg-success" />
                </div>

                {/* Main Holographic 3D Console Deck */}
                <div className="w-full bg-surface/95 backdrop-blur-md border border-border-subtle rounded-[10px] p-4 shadow-2xl relative">
                  <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-error" />
                      <span className="w-2.5 h-2.5 rounded-full bg-warning" />
                      <span className="w-2.5 h-2.5 rounded-full bg-success" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-promo animate-ping" />
                      <span className="font-mono text-[10px] text-promo font-semibold">LIVE 3D STREAM</span>
                    </div>
                  </div>

                  {activeProduct ? (
                    <div className="mt-3 grid grid-cols-12 gap-3 items-center bg-canvas border border-border-subtle rounded-[10px] p-3 relative overflow-hidden">
                      <div
                        className="scan-beam absolute inset-x-0 h-12 pointer-events-none"
                        style={{ background: 'linear-gradient(to bottom, transparent, rgba(244,162,97,0.18), transparent)' }}
                        aria-hidden="true"
                      />
                      <div className="col-span-5 relative aspect-[3/4] rounded-[8px] overflow-hidden bg-surface-elevated">
                        <SmartImage
                          src={activeProduct.thumb}
                          alt={activeProduct.name}
                          fallbackLabel={activeProduct.name}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-[6px] bg-black/85 text-[#F4A261] text-[10px] font-semibold">
                          Komisi {activeProduct.commPct}%
                        </span>
                      </div>

                      <div className="col-span-7 flex flex-col gap-2 min-w-0">
                        <span className="self-start px-2 py-0.5 rounded-[6px] bg-promo-container text-promo text-[10px] font-semibold truncate max-w-full">
                          {activeProduct.cat}
                        </span>
                        <h2 className="font-headline text-[14px] font-bold text-on-surface line-clamp-2 leading-snug">
                          {activeProduct.name}
                        </h2>
                        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border-subtle">
                          <div>
                            <div className="text-[10px] text-on-surface-muted">Terjual 7 Hari</div>
                            <div className="font-mono text-[17px] font-bold text-on-surface tabular-nums">
                              {formatCompact(activeProduct.sold7d)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-on-surface-muted">Estimasi GMV</div>
                            <div className="font-mono text-[17px] font-bold text-promo tabular-nums">
                              Rp{formatCompact(activeProduct.gmvIdr)}
                            </div>
                          </div>
                        </div>
                        {topProducts.length > 1 && (
                          <div className="flex items-center gap-1.5 pt-1">
                            {topProducts.map((_, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setActiveReel(idx)}
                                aria-label={`Lihat sorotan ${idx + 1}`}
                                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                  idx === activeReel ? 'w-6 bg-promo' : 'w-2 bg-surface-elevated hover:bg-on-surface-muted/40'
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 bg-canvas border border-dashed border-border-subtle rounded-[10px] p-8 text-center flex flex-col items-center gap-2.5">
                      <Database className="w-7 h-7 text-promo opacity-80" />
                      <div className="text-[14px] font-semibold text-on-surface">
                        Database Real-Time Siap Digunakan
                      </div>
                      <p className="text-[12px] text-on-surface-muted max-w-sm leading-relaxed">
                        Belum ada data katalog yang diimpor. Masuk ke Admin Studio untuk menambahkan produk, video, atau keyword asli.
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigate('login')}
                        className="mt-1 h-9 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold cursor-pointer hover:opacity-90"
                      >
                        Setup Admin Studio
                      </button>
                    </div>
                  )}

                  {/* Live Animated Equalizer & Trend Bar */}
                  <div className="mt-3 p-3 rounded-[8px] bg-canvas border border-border-subtle flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] text-on-surface-muted">Sinyal Pencarian Real-Time</div>
                      <div className="font-mono text-[16px] font-bold text-success tabular-nums mt-0.5">
                        +284% <span className="text-[10px] text-on-surface-muted font-normal">Lonjakan 7 hari</span>
                      </div>
                    </div>
                    <div className="flex items-end gap-1.5 h-9" aria-hidden="true">
                      <span className="eq-bar w-2 h-5 rounded-sm bg-surface-elevated" style={{ animationDelay: '0s' }} />
                      <span className="eq-bar w-2 h-7 rounded-sm bg-promo/50" style={{ animationDelay: '0.2s' }} />
                      <span className="eq-bar w-2 h-9 rounded-sm bg-promo" style={{ animationDelay: '0.4s' }} />
                      <span className="eq-bar w-2 h-6 rounded-sm bg-promo/70" style={{ animationDelay: '0.6s' }} />
                      <span className="eq-bar w-2 h-8 rounded-sm bg-success" style={{ animationDelay: '0.8s' }} />
                      <span className="eq-bar w-2 h-5 rounded-sm bg-promo/60" style={{ animationDelay: '1s' }} />
                    </div>
                  </div>
                </div>

                {/* Floating 3D Satellites */}
                <div className="sat-a hidden sm:flex absolute -top-5 -right-4 bg-surface-elevated/95 backdrop-blur-md border border-promo/50 rounded-[10px] p-3 shadow-2xl items-center gap-2.5">
                  <div className="w-9 h-9 rounded-[8px] bg-promo-container text-promo flex items-center justify-center font-bold text-[11px]">
                    &gt;15%
                  </div>
                  <div>
                    <div className="text-[10px] text-promo font-semibold">Komisi Tinggi</div>
                    <div className="text-[12px] font-semibold text-on-surface">Filter Komisi</div>
                  </div>
                </div>

                <div className="sat-b hidden sm:flex absolute -bottom-5 -left-4 bg-surface-elevated/95 backdrop-blur-md border border-success/40 rounded-[10px] p-3 shadow-2xl items-center gap-2.5">
                  <span className="w-9 h-9 rounded-[8px] bg-success-bg text-success flex items-center justify-center font-bold text-[11px]">
                    LOW
                  </span>
                  <div>
                    <div className="text-[10px] text-on-surface-muted">Keyword Peluang</div>
                    <div className="text-[12px] font-semibold text-on-surface">
                      {summary ? `${summary.counts.categories} kategori` : 'Volume Tinggi'}
                    </div>
                  </div>
                </div>

                <div className="sat-c hidden sm:flex absolute -bottom-3 right-4 bg-promo-container border border-promo/50 rounded-full px-3 py-1.5 shadow-xl items-center gap-1.5">
                  <Copy className="w-3.5 h-3.5 text-promo" />
                  <span className="text-[10px] font-semibold text-promo">Salin Link TikTok Shop 1x Klik</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Marquee Strip (only renders when real products exist) */}
        {topProducts.length > 0 && (
          <div className="border-y border-border-subtle bg-sidebar py-3 overflow-hidden">
            <div className="marquee-track flex items-center gap-10 w-max text-[13px] text-on-surface-muted">
              {[...topProducts, ...topProducts].map((item, idx) => (
                <span key={`${item.id}-${idx}`} className="inline-flex items-center gap-2 whitespace-nowrap">
                  <strong className="text-on-surface font-semibold">{item.name}</strong>
                  <span aria-hidden="true">·</span>
                  <span className="text-promo">
                    Komisi {item.commPct}% · GMV {formatRupiah(item.gmvIdr)}
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Feature Bento Grid */}
        <section id="fitur" className="max-w-[1320px] mx-auto px-4 sm:px-8 py-16 sm:py-20">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <div className="text-[12px] font-semibold text-promo">Ekosistem Tools</div>
              <h2 className="font-headline text-[26px] sm:text-[32px] font-bold tracking-tight text-on-canvas mt-1 text-balance">
                Semua yang Dibutuhkan Kreator &amp; Seller
              </h2>
            </div>
            <p className="text-[14px] text-on-surface-muted max-w-md leading-relaxed">
              Setiap modul terhubung langsung ke server real-time tanpa data contoh atau simulasi.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {BENTO_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <button
                  key={feat.title}
                  type="button"
                  onClick={() => onNavigate(feat.route)}
                  className="text-left group bg-surface border border-border-subtle hover:border-promo/50 rounded-[10px] p-6 flex flex-col gap-3.5 transition-all hover:-translate-y-0.5 cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-[8px] bg-promo-container text-promo flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-headline text-[17px] font-semibold text-on-surface group-hover:text-promo transition-colors">
                    {feat.title}
                  </h3>
                  <p className="text-[13px] text-on-surface-muted leading-relaxed">
                    {feat.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Private Access CTA */}
        <section id="alur" className="max-w-[1320px] mx-auto px-4 sm:px-8 pb-20">
          <div className="bg-surface border border-border-subtle rounded-[10px] p-8 sm:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="flex flex-col gap-2 max-w-xl">
              <div className="text-[12px] font-semibold text-promo">Akses Privat</div>
              <h2 className="font-headline text-[24px] sm:text-[28px] font-bold text-on-canvas">
                Masuk Sekali dengan Secret Key Anda
              </h2>
              <p className="text-[14px] text-on-surface-muted leading-relaxed">
                Admin mengelola Secret Key member, impor massal auto-render, dan kategori 3 level langsung dari Admin Studio.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="h-11 px-6 rounded-[8px] bg-primary text-on-primary text-[13px] font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity shrink-0 cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4" />
              <span>Masukkan Secret Key</span>
            </button>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-border-subtle py-6 px-4 sm:px-8">
        <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-[12px] text-on-surface-muted">
          <span>© 2026 LarisData. Platform Riset TikTok Shop Indonesia.</span>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => onNavigate('login')} className="hover:text-on-surface cursor-pointer">
              Login Secret Key
            </button>
            <button type="button" onClick={() => onNavigate('konten-trending')} className="hover:text-on-surface cursor-pointer">
              Konten Trending
            </button>
            <button type="button" onClick={() => onNavigate('admin')} className="hover:text-on-surface cursor-pointer">
              Admin Studio
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

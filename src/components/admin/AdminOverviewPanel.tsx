import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  HardDrive,
  KeyRound,
  Plus,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {
  AdminActivityLog,
  AdminOverviewData,
  AppSettings,
  ImportSection,
  RouteId,
  ServiceRequestItem,
} from '../../types';

interface AdminOverviewPanelProps {
  overview: AdminOverviewData;
  days: 7 | 15 | 30;
  onChangeDays: (days: 7 | 15 | 30) => void;
  onNavigate: (r: RouteId) => void;
  onSaveSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onToggleClientStatus: (id: string) => Promise<void>;
  onUpdateRequestStatus: (id: string, status: ServiceRequestItem['status']) => Promise<void>;
  onJumpToTab: (
    tab: 'bulk-import' | 'categories' | 'users' | 'requests' | 'data-modules',
    moduleSection?: ImportSection
  ) => void;
}

type LogFilter = 'all' | AdminActivityLog['category'];

const LOG_FILTERS: Array<{ id: LogFilter; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'sync', label: 'Sync Firestore' },
  { id: 'client', label: 'Akses Client' },
  { id: 'request', label: 'Request' },
  { id: 'kategori', label: 'Kategori' },
];

function formatRelativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'Baru saja';
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} mnt lalu`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} jam lalu`;
  const days = Math.floor(hrs / 24);
  return `${days} hari lalu`;
}

export function AdminOverviewPanel({
  overview,
  days,
  onChangeDays,
  onNavigate,
  onSaveSettings,
  onToggleClientStatus,
  onUpdateRequestStatus,
  onJumpToTab,
}: AdminOverviewPanelProps) {
  const [dailyLimit, setDailyLimit] = useState(String(overview.settings.dailyRequestLimit));
  const [announcement, setAnnouncement] = useState(overview.settings.announcement);
  const [saving, setSaving] = useState(false);
  const [logFilter, setLogFilter] = useState<LogFilter>('all');

  useEffect(() => {
    setDailyLimit(String(overview.settings.dailyRequestLimit));
    setAnnouncement(overview.settings.announcement);
  }, [overview.settings.dailyRequestLimit, overview.settings.announcement]);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'all') return overview.activityLogs;
    return overview.activityLogs.filter((l) => l.category === logFilter);
  }, [logFilter, overview.activityLogs]);

  const workspaceCards: Array<{
    title: string;
    desc: string;
    route: RouteId;
    count: number;
    section?: ImportSection;
    tab?: 'data-modules' | 'requests';
  }> = [
    {
      title: 'Konten Trending',
      desc: 'Video viral, thumbnail & tautan produk yang tampil ke member.',
      route: 'konten-trending',
      count: overview.counts.content,
      section: 'content',
      tab: 'data-modules',
    },
    {
      title: 'Produk Trending',
      desc: 'Filter komisi, GMV, dan penjualan 7 hari katalog produk.',
      route: 'produk-trending',
      count: overview.counts.products,
      section: 'products',
      tab: 'data-modules',
    },
    {
      title: 'Keyword Volume',
      desc: 'Volume pencarian, grafik tren 6 bulan, dan kompetisi keyword.',
      route: 'keyword-volume',
      count: overview.counts.keywords,
      section: 'keywords',
      tab: 'data-modules',
    },
    {
      title: 'Produk View',
      desc: 'Analitik SKU live, stok, dan estimasi penjualan produk.',
      route: 'produk-view',
      count: overview.counts.products,
    },
    {
      title: 'Request Layanan',
      desc: 'Antrean riset khusus & tiket permintaan dari member.',
      route: 'request-layanan',
      count: overview.counts.pendingRequests,
      tab: 'requests',
    },
  ];

  const handleSettingsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        dailyRequestLimit: Number(dailyLimit) || 10,
        announcement,
      });
    } finally {
      setSaving(false);
    }
  };

  const clientQuotaPct =
    overview.counts.totalClients > 0
      ? Math.min(100, Math.round((overview.counts.activeClients / Math.max(10, overview.counts.totalClients)) * 100))
      : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Header + Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-headline text-[24px] sm:text-[26px] font-bold tracking-[-0.4px] text-on-canvas">
              Overview &amp; Monitoring
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-success-bg text-success text-[10px] font-semibold inline-flex items-center gap-1.5 border border-success/20">
              <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
              Sync Engine Live
            </span>
          </div>
          <p className="text-[12px] text-on-surface-muted mt-0.5">
            Pantau performa workspace, utilisasi Cloud Firestore, aktivitas client Secret Key, dan antrean request secara real-time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onJumpToTab('bulk-import')}
            className="h-9 px-3.5 rounded-[8px] bg-promo-solid text-on-promo-solid text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Impor Massal</span>
          </button>
          <button
            type="button"
            onClick={() => onJumpToTab('users')}
            className="h-9 px-3 rounded-[8px] bg-surface border border-border-subtle hover:bg-surface-elevated text-[12px] font-medium text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-promo" />
            <span>Tambah Client</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('beranda')}
            className="h-9 px-3 rounded-[8px] bg-surface border border-border-subtle hover:bg-surface-elevated text-[12px] font-medium text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Tes Halaman Depan</span>
          </button>
        </div>
      </div>

      {/* Date Range Preset Bar */}
      <div className="bg-surface border border-border-subtle rounded-[10px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-on-surface-muted mr-1">
            <Calendar className="w-3.5 h-3.5 text-promo" />
            <span>Rentang Monitoring:</span>
          </span>
          {([7, 15, 30] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onChangeDays(preset)}
              className={`h-7 px-3 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-colors ${
                days === preset
                  ? 'bg-promo-container text-promo border border-promo/40'
                  : 'bg-canvas border border-border-subtle text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {preset} Hari
            </button>
          ))}
          <span className="text-[11px] font-mono text-on-surface-muted ml-1">
            {overview.periodStats.fromDate} s/d {overview.periodStats.toDate}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          <span className="text-on-surface-muted">
            <strong className="text-on-surface tabular-nums">{overview.periodStats.rowsSyncedInPeriod}</strong> baris disinkron ({days}h)
          </span>
          <span className="px-2 py-0.5 rounded-full bg-success-bg/70 text-success font-mono font-semibold">
            Auto-Sync · v{overview.syncVersion}
          </span>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onJumpToTab('users')}
          className="text-left bg-surface border border-border-subtle hover:border-promo/50 rounded-[10px] p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] text-on-surface-muted">
            <span>Sesi Client Aktif</span>
            <KeyRound className="w-3.5 h-3.5 text-success" />
          </div>
          <div className="font-mono text-[24px] font-bold text-on-surface tabular-nums mt-1">
            {overview.counts.activeClients}
          </div>
          <div className="text-[11px] text-success mt-0.5">
            dari {overview.counts.totalClients} terdaftar · {overview.counts.totalUsage} akses
          </div>
        </button>

        <button
          type="button"
          onClick={() => onJumpToTab('data-modules', 'content')}
          className="text-left bg-surface border border-border-subtle hover:border-promo/50 rounded-[10px] p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] text-on-surface-muted">
            <span>Data Tersinkron ({days}H)</span>
            <Activity className="w-3.5 h-3.5 text-promo" />
          </div>
          <div className="font-mono text-[24px] font-bold text-on-surface tabular-nums mt-1">
            {(overview.counts.content + overview.counts.products + overview.counts.keywords).toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-on-surface-muted mt-0.5">
            {overview.counts.content}V · {overview.counts.products}P · {overview.counts.keywords}K
          </div>
        </button>

        <button
          type="button"
          onClick={() => onJumpToTab('requests')}
          className="text-left bg-surface border border-border-subtle hover:border-promo/50 rounded-[10px] p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] text-on-surface-muted">
            <span>Antrean Request</span>
            <Clock className="w-3.5 h-3.5 text-warning" />
          </div>
          <div className="font-mono text-[24px] font-bold text-promo tabular-nums mt-1">
            {overview.counts.pendingRequests}
          </div>
          <div className="text-[11px] text-on-surface-muted mt-0.5">
            {overview.periodStats.requestsInPeriod} masuk dalam {days} hari
          </div>
        </button>

        <div className="bg-surface border border-border-subtle rounded-[10px] p-4">
          <div className="flex items-center justify-between text-[11px] text-on-surface-muted">
            <span>Payload Cloud Firestore</span>
            <HardDrive className="w-3.5 h-3.5 text-info" />
          </div>
          <div className="font-mono text-[24px] font-bold text-on-surface tabular-nums mt-1">
            {overview.resourceStats.totalKB.toLocaleString('id-ID')} <span className="text-[13px] font-medium text-on-surface-muted">KB</span>
          </div>
          <div className="text-[11px] text-info mt-0.5">
            {overview.resourceStats.storagePct}% dari kuota cache
          </div>
        </div>
      </div>

      {/* 2-Col: Tracking Workspace User + Utilisasi Resource Sistem */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-7 bg-surface border border-border-subtle rounded-[10px] p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-[16px] font-bold text-on-surface">
                Tracking Workspace User — Real-Time
              </h2>
              <p className="text-[11px] text-on-surface-muted mt-0.5">
                Jumlah data aktif pada setiap halaman user &amp; pintasan uji langsung.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-[6px] bg-canvas border border-border-subtle text-[10px] font-mono text-on-surface-muted">
              {overview.counts.categories} Node Kategori
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {workspaceCards.map((w) => (
              <div
                key={w.route}
                className="p-3.5 rounded-[10px] bg-canvas border border-border-subtle flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-on-surface truncate">
                      {w.title}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-[5px] bg-surface-elevated font-mono text-[10px] font-semibold text-promo shrink-0">
                      {w.count}
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-muted mt-1 line-clamp-2 leading-relaxed">
                    {w.desc}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-border-subtle/70">
                  <button
                    type="button"
                    onClick={() => onNavigate(w.route)}
                    className="flex-1 h-7 px-2 rounded-[6px] bg-surface border border-border-subtle hover:border-promo/50 text-[11px] font-medium text-on-surface inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <span>Tes Live</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                  {w.tab && (
                    <button
                      type="button"
                      onClick={() => onJumpToTab(w.tab!, w.section)}
                      className="h-7 px-2.5 rounded-[6px] bg-surface-elevated hover:bg-surface-hover text-[11px] font-medium text-on-surface-muted hover:text-on-surface cursor-pointer"
                    >
                      Kelola
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="xl:col-span-5 flex flex-col gap-4">
          <section className="bg-surface border border-border-subtle rounded-[10px] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[16px] font-bold text-on-surface">
                Utilisasi Resource Sistem
              </h2>
              <ShieldCheck className="w-4 h-4 text-success" />
            </div>

            {/* Storage & Key gauges */}
            <div className="flex flex-col gap-3">
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-on-surface-muted">Estimasi Payload Firestore</span>
                  <span className="font-mono font-semibold text-on-surface">
                    {overview.resourceStats.totalKB} KB ({overview.resourceStats.storagePct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-canvas overflow-hidden border border-border-subtle">
                  <div
                    className="h-full rounded-full bg-promo transition-all"
                    style={{ width: `${Math.max(2, overview.resourceStats.storagePct)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-on-surface-muted">Kapasitas Sesi Secret Key Aktif</span>
                  <span className="font-mono font-semibold text-on-surface">
                    {overview.counts.activeClients} aktif ({clientQuotaPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-canvas overflow-hidden border border-border-subtle">
                  <div
                    className="h-full rounded-full bg-success transition-all"
                    style={{ width: `${Math.max(overview.counts.activeClients > 0 ? 4 : 0, clientQuotaPct)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Module Breakdown */}
            <div className="pt-2 border-t border-border-subtle flex flex-col gap-2">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-on-surface-muted">
                Distribusi Payload per Modul
              </div>
              {overview.resourceStats.moduleBreakdown.map((m) => (
                <div key={m.id} className="flex items-center gap-2.5 text-[11px]">
                  <span className="w-28 truncate text-on-surface">{m.label}</span>
                  <div className="flex-1 h-1.5 rounded-full bg-canvas overflow-hidden">
                    <div
                      className="h-full rounded-full bg-promo/80"
                      style={{ width: `${Math.max(m.bytes > 0 ? 3 : 0, m.pct)}%` }}
                    />
                  </div>
                  <span className="w-20 text-right font-mono text-on-surface-muted shrink-0">
                    {m.kb} KB
                  </span>
                </div>
              ))}
            </div>
          </section>

          <form
            onSubmit={handleSettingsSubmit}
            className="bg-surface border border-border-subtle rounded-[10px] p-4 flex flex-col gap-3"
          >
            <h3 className="font-headline text-[14px] font-bold text-on-surface">
              Pengaturan Sistem Cepat
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="flex flex-col gap-1">
                <label htmlFor="admin-daily-limit" className="text-[11px] font-medium text-on-surface-muted">
                  Batas Req/Hari
                </label>
                <input
                  id="admin-daily-limit"
                  type="number"
                  min={1}
                  max={100}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(e.target.value)}
                  className="h-9 px-2.5 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] text-on-surface focus:outline-none focus:border-promo"
                />
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label htmlFor="admin-announcement" className="text-[11px] font-medium text-on-surface-muted">
                  Pengumuman Workspace
                </label>
                <input
                  id="admin-announcement"
                  type="text"
                  value={announcement}
                  onChange={(e) => setAnnouncement(e.target.value)}
                  placeholder="Contoh: Katalog minggu ini diperbarui."
                  className="h-9 px-2.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="h-8 px-3.5 rounded-[8px] bg-primary text-on-primary text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 self-start"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* 2-Col: Monitoring Client + Antrean Request */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-6 bg-surface border border-border-subtle rounded-[10px] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-[15px] font-bold text-on-surface">
              Monitoring Client (Secret Key)
            </h2>
            <button
              type="button"
              onClick={() => onJumpToTab('users')}
              className="text-[11px] font-medium text-promo hover:underline cursor-pointer"
            >
              Kelola Semua
            </button>
          </div>
          {overview.clients.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-on-surface-muted">
              Belum ada Secret Key client terdaftar.
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {overview.clients.slice(0, 5).map((c) => {
                const targetId = c.keyFingerprint || c.id;
                return (
                  <div key={targetId} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-on-surface truncate">
                        {c.name}{' '}
                        <span className="text-[10px] font-medium text-on-surface-muted">· {c.plan}</span>
                      </div>
                      <div className="text-[11px] font-mono text-on-surface-muted truncate">
                        {c.keyMasked || c.key} · {c.usage} akses · {c.daysLeft} hari sisa
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onToggleClientStatus(targetId)}
                      className={`px-2.5 py-1 rounded-[6px] text-[10px] font-semibold shrink-0 cursor-pointer transition-colors ${
                        c.status === 'Nonaktif'
                          ? 'bg-error-bg text-error hover:opacity-80'
                          : c.status === 'Hampir Habis'
                          ? 'bg-warning-bg text-warning hover:opacity-80'
                          : 'bg-success-bg text-success hover:opacity-80'
                      }`}
                    >
                      {c.status}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="xl:col-span-6 bg-surface border border-border-subtle rounded-[10px] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-[15px] font-bold text-on-surface">
              Antrean Request Layanan
            </h2>
            <button
              type="button"
              onClick={() => onJumpToTab('requests')}
              className="text-[11px] font-medium text-promo hover:underline cursor-pointer"
            >
              Kelola Semua
            </button>
          </div>
          {overview.requests.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-on-surface-muted">
              Tidak ada request layanan saat ini.
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {overview.requests.slice(0, 5).map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-on-surface truncate">
                      {r.title}
                    </div>
                    <div className="text-[11px] text-on-surface-muted truncate">
                      <span className="font-mono">{r.id}</span> · {r.service} · {r.priority}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {r.status !== 'Selesai' ? (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateRequestStatus(
                            r.id,
                            r.status === 'Antrean' ? 'Diproses' : 'Selesai'
                          )
                        }
                        className="px-2.5 py-1 rounded-[6px] bg-promo-container text-promo text-[10px] font-semibold cursor-pointer hover:opacity-85"
                      >
                        {r.status === 'Antrean' ? 'Proses' : 'Selesaikan'}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-success-bg text-success text-[10px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        Selesai
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Log Aktivitas Alur Kerja Sistem */}
      <section className="bg-surface border border-border-subtle rounded-[10px] p-5 flex flex-col gap-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h2 className="font-headline text-[15px] font-bold text-on-surface">
            Log Aktivitas Alur Kerja Sistem
          </h2>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {LOG_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setLogFilter(f.id)}
                className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  logFilter === f.id
                    ? 'bg-primary text-on-primary'
                    : 'bg-canvas border border-border-subtle text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-6 text-center text-[12px] text-on-surface-muted">
            Belum ada log aktivitas pada kategori ini.
          </div>
        ) : (
          <div className="divide-y divide-border-subtle">
            {filteredLogs.slice(0, 10).map((log) => (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-on-surface">{log.title}</span>
                    <span className="px-1.5 py-0.5 rounded-[5px] bg-surface-elevated text-[10px] font-mono text-promo">
                      {log.badge}
                    </span>
                  </div>
                  <div className="text-[11px] text-on-surface-muted truncate mt-0.5">{log.detail}</div>
                </div>
                <span className="text-[10px] font-mono text-on-surface-muted shrink-0 mt-0.5">
                  {formatRelativeTime(log.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Search, Plus, ArrowRight, CheckCircle2, Clock, Trash2, RotateCcw } from 'lucide-react';
import type { HistoryItem, RouteId } from '../types';

interface RiwayatPageProps {
  items: HistoryItem[];
  onNavigate: (r: RouteId) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

export function RiwayatPage({ items, onNavigate, onDelete, onClearAll }: RiwayatPageProps) {
  const [filterType, setFilterType] = useState<'all' | 'request' | 'analysis' | 'tool'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'done' | 'processing'>('all');
  const [query, setQuery] = useState('');

  const counts = useMemo(
    () => ({
      all: items.length,
      request: items.filter((i) => i.type === 'request').length,
      analysis: items.filter((i) => i.type === 'analysis').length,
      tool: items.filter((i) => i.type === 'tool').length,
    }),
    [items]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filterType !== 'all' && item.type !== filterType) return false;
      if (statusFilter === 'done' && item.status !== 'done') return false;
      if (statusFilter === 'processing' && item.status === 'done') return false;
      if (q && !`${item.title} ${item.subtitle} ${item.code}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, filterType, statusFilter, query]);

  const resetFilters = () => {
    setFilterType('all');
    setStatusFilter('all');
    setQuery('');
  };

  return (
    <div className="flex flex-col gap-5">
      {/* PageHeading + 3 Summary KPI Cards (Stitch) */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-bold tracking-[-0.5px] text-on-canvas">
            Riwayat Aktivitas &amp; Request
          </h1>
          <p className="text-[13px] text-on-surface-muted mt-1">
            Pantau progres request layanan, riwayat analisis produk di Produk View &amp; TikTok Tools, serta aktivitas riset Anda.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <div className="px-3.5 py-2 rounded-[10px] bg-surface border border-border-subtle">
            <span className="text-[10px] text-on-surface-muted block">Request</span>
            <span className="font-mono text-[18px] font-semibold text-promo tabular-nums">
              {counts.request}
            </span>
          </div>
          <div className="px-3.5 py-2 rounded-[10px] bg-surface border border-border-subtle">
            <span className="text-[10px] text-on-surface-muted block">Analisis</span>
            <span className="font-mono text-[18px] font-semibold text-on-surface tabular-nums">
              {counts.analysis}
            </span>
          </div>
          <div className="px-3.5 py-2 rounded-[10px] bg-surface border border-border-subtle">
            <span className="text-[10px] text-on-surface-muted block">Tools</span>
            <span className="font-mono text-[18px] font-semibold text-success tabular-nums">
              {counts.tool}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('request-layanan')}
            className="h-10 px-3.5 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Request Baru</span>
          </button>
        </div>
      </section>

      {/* Toolbar: Underline Tabs + Search & Status Filter (Stitch) */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
        <div role="tablist" aria-label="Kategori riwayat" className="flex items-center gap-5 overflow-x-auto no-scrollbar">
          {[
            { id: 'all' as const, label: `Semua (${counts.all})` },
            { id: 'request' as const, label: `Request Layanan (${counts.request})` },
            { id: 'analysis' as const, label: `Analisis Produk (${counts.analysis})` },
            { id: 'tool' as const, label: `Tools (${counts.tool})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={filterType === t.id}
              onClick={() => setFilterType(t.id)}
              className={`min-h-9 pb-2 border-b-2 text-[13px] whitespace-nowrap cursor-pointer transition-colors ${
                filterType === t.id
                  ? 'border-primary text-on-surface font-semibold'
                  : 'border-transparent text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="w-3.5 h-3.5 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari riwayat atau ID..."
              className="w-full h-9 pl-8 pr-3 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'done' | 'processing')}
            className="h-9 px-3 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-primary"
          >
            <option value="all">Semua Status</option>
            <option value="done">Selesai</option>
            <option value="processing">Sedang Diproses</option>
          </select>
        </div>
      </section>

      {/* Summary Line */}
      <div className="flex items-center justify-between text-[11px] text-on-surface-muted -mt-1">
        <span>Menampilkan {filtered.length} aktivitas terbaru</span>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-[11px] text-on-surface-muted hover:text-error underline underline-offset-4 cursor-pointer"
          >
            Bersihkan riwayat
          </button>
        )}
      </div>

      {/* History Timeline List */}
      {filtered.length === 0 ? (
        <div className="py-16 px-5 rounded-[10px] bg-surface border border-border-subtle flex flex-col items-center text-center gap-3">
          <div className="w-12 h-12 rounded-full bg-surface-elevated flex items-center justify-center text-on-surface-muted">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-headline text-[18px] font-semibold text-on-surface">
              Tidak ada riwayat ditemukan
            </h2>
            <p className="text-[13px] text-on-surface-muted mt-1">
              Coba ubah filter status atau kata kunci pencarian Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="h-9 px-3.5 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filter</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="bg-surface border border-border-subtle rounded-[10px] p-4 sm:p-5 flex flex-col gap-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-on-surface-muted">
                    <span className="font-mono text-on-surface font-medium">{item.code}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`px-2 py-0.5 rounded-[6px] text-[10px] font-semibold ${
                        item.status === 'done'
                          ? 'bg-success-bg/50 text-success'
                          : 'bg-promo-container text-promo'
                      }`}
                    >
                      {item.statusLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.time}</span>
                  </div>
                  <h2 className="font-headline text-[16px] font-semibold text-on-surface mt-1.5">
                    {item.title}
                  </h2>
                  <p className="text-[12px] text-on-surface-muted mt-0.5">{item.subtitle}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-start">
                  <button
                    type="button"
                    onClick={() => onNavigate(item.ctaRoute)}
                    className="h-9 px-3.5 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-[12px] font-medium text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{item.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label={`Hapus riwayat ${item.title}`}
                    className="h-9 w-9 rounded-[8px] bg-surface-elevated hover:bg-error-bg/60 text-on-surface-muted hover:text-error inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Progress Steps */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-border-subtle">
                {item.steps.map((step, idx) => {
                  const completed = idx < item.activeStep || item.status === 'done';
                  const current = idx === item.activeStep && item.status !== 'done';
                  return (
                    <div key={step} className="flex items-center gap-2 text-[12px]">
                      {completed ? (
                        <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                      ) : current ? (
                        <Clock className="w-4 h-4 text-promo shrink-0" />
                      ) : (
                        <span className="w-4 h-4 rounded-full border border-border-subtle shrink-0" />
                      )}
                      <span
                        className={`truncate ${
                          completed || current ? 'text-on-surface font-medium' : 'text-on-surface-muted'
                        }`}
                      >
                        {step}
                      </span>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

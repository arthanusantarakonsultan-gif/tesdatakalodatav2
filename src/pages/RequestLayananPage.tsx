import { useMemo, useState, type FormEvent } from 'react';
import { Send, Clock, CheckCircle2 } from 'lucide-react';
import { formatDateShort } from '../data/store';
import type { ServiceRequestItem } from '../types';

interface RequestLayananPageProps {
  requests: ServiceRequestItem[];
  dailyLimit: number;
  onCreateRequest: (req: {
    title: string;
    service: string;
    priority: ServiceRequestItem['priority'];
    notes?: string;
  }) => Promise<boolean>;
}

const SERVICE_OPTIONS = [
  { value: 'Produk Trending', label: 'Produk TikTok Shop' },
  { value: 'Konten Trending', label: 'Konten / Video' },
  { value: 'Keyword & Volume', label: 'Keyword & Volume' },
  { value: 'TikTok Tools / Fitur', label: 'Tools / Fitur Baru' },
  { value: 'Riset Kompetitor', label: 'Riset Kompetitor' },
  { value: 'Lainnya', label: 'Lainnya / Custom' },
];

export function RequestLayananPage({
  requests,
  dailyLimit,
  onCreateRequest,
}: RequestLayananPageProps) {
  const [title, setTitle] = useState('');
  const [service, setService] = useState(SERVICE_OPTIONS[0].value);
  const [priority, setPriority] = useState<ServiceRequestItem['priority']>('Normal');
  const [notes, setNotes] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Diproses' | 'Selesai'>('all');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      const combinedNotes = [refUrl.trim() ? `Ref: ${refUrl.trim()}` : '', notes.trim()]
        .filter(Boolean)
        .join('\n');
      const ok = await onCreateRequest({
        title: title.trim(),
        service,
        priority,
        notes: combinedNotes || undefined,
      });
      if (ok) {
        setTitle('');
        setNotes('');
        setRefUrl('');
        setPriority('Normal');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const countProcessing = requests.filter((r) => r.status === 'Diproses' || r.status === 'Antrean').length;
  const countDone = requests.filter((r) => r.status === 'Selesai').length;

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'all') return requests;
    if (statusFilter === 'Diproses') {
      return requests.filter((r) => r.status === 'Diproses' || r.status === 'Antrean');
    }
    return requests.filter((r) => r.status === 'Selesai');
  }, [requests, statusFilter]);

  return (
    <div className="flex flex-col gap-5">
      {/* Heading + KPIs (Stitch) */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-bold tracking-[-0.5px] text-on-canvas">
            Request Data &amp; Layanan
          </h1>
          <p className="text-[13px] text-on-surface-muted mt-1">
            Ajukan permintaan data produk, konten trending, riset keyword, fitur baru, atau kebutuhan layanan lainnya. Kuota: {dailyLimit}/hari.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2.5 shrink-0">
          <div className="bg-surface border border-border-subtle rounded-[10px] px-4 py-2.5 text-center">
            <span className="text-[10px] text-on-surface-muted block">Total Request</span>
            <span className="font-mono text-[18px] font-bold text-on-surface tabular-nums">
              {requests.length}
            </span>
          </div>
          <div className="bg-surface border border-border-subtle rounded-[10px] px-4 py-2.5 text-center">
            <span className="text-[10px] text-on-surface-muted block">Diproses</span>
            <span className="font-mono text-[18px] font-bold text-promo tabular-nums">
              {countProcessing}
            </span>
          </div>
          <div className="bg-surface border border-border-subtle rounded-[10px] px-4 py-2.5 text-center">
            <span className="text-[10px] text-on-surface-muted block">Selesai</span>
            <span className="font-mono text-[18px] font-bold text-success tabular-nums">
              {countDone}
            </span>
          </div>
        </div>
      </section>

      {/* 2-Column Workspace (Stitch: Form 7 cols left, History 5 cols right) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 bg-surface border border-border-subtle rounded-[10px] p-5 flex flex-col gap-4">
          <div>
            <span className="text-[11px] font-semibold text-on-surface block mb-2">
              Pilih Jenis Layanan / Request
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SERVICE_OPTIONS.map((opt) => {
                const active = service === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setService(opt.value)}
                    className={`px-3 py-1.5 rounded-[8px] border text-[12px] font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-promo-container text-promo border-promo/30'
                        : 'bg-canvas text-on-surface-muted border-border-subtle hover:text-on-surface'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="req-title" className="text-[12px] font-medium text-on-surface">
                Judul / Topik Request
              </label>
              <input
                id="req-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Tambahkan data keyword kategori Skincare Bayi atau fitur export CSV"
                className="h-11 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface placeholder:text-on-surface-muted focus:border-promo focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="req-service" className="text-[12px] font-medium text-on-surface">
                  Layanan Terkait
                </label>
                <select
                  id="req-service"
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  className="h-11 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface focus:border-promo focus:outline-none"
                >
                  {SERVICE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.value}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="req-priority" className="text-[12px] font-medium text-on-surface">
                  Prioritas
                </label>
                <select
                  id="req-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as ServiceRequestItem['priority'])}
                  className="h-11 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface focus:border-promo focus:outline-none"
                >
                  <option value="Normal">Normal</option>
                  <option value="Prioritas">Prioritas</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="req-url" className="text-[12px] font-medium text-on-surface">
                Link / Referensi <span className="text-on-surface-muted font-normal">(Opsional)</span>
              </label>
              <input
                id="req-url"
                type="text"
                value={refUrl}
                onChange={(e) => setRefUrl(e.target.value)}
                placeholder="Tempel URL produk, video TikTok, atau referensi lainnya..."
                className="h-11 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface placeholder:text-on-surface-muted focus:border-promo focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="req-notes" className="text-[12px] font-medium text-on-surface">
                Detail Kebutuhan
              </label>
              <textarea
                id="req-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Jelaskan data, niche, atau layanan spesifik yang Anda butuhkan..."
                className="p-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface placeholder:text-on-surface-muted focus:border-promo focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-5 rounded-[8px] bg-primary text-on-primary text-[13px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Mengirim...' : 'Kirim Request'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: History & Status (Stitch) */}
        <section className="lg:col-span-5 bg-surface border border-border-subtle rounded-[10px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap pb-2.5 border-b border-border-subtle">
            <h2 className="font-headline text-[16px] font-semibold text-on-surface">
              Riwayat &amp; Status Request
            </h2>
            <div className="flex items-center gap-1" role="tablist">
              {(['all', 'Diproses', 'Selesai'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-2.5 py-1 rounded-[6px] text-[10px] font-medium cursor-pointer transition-colors ${
                    statusFilter === tab
                      ? 'bg-surface-elevated text-on-surface'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  {tab === 'all' ? 'Semua' : tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {filteredRequests.length === 0 ? (
              <div className="p-6 text-center text-[12px] text-on-surface-muted rounded-[8px] bg-canvas border border-dashed border-border-subtle">
                Belum ada request pada filter ini.
              </div>
            ) : (
              filteredRequests.map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-[8px] bg-canvas border border-border-subtle flex flex-col gap-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] font-medium text-on-surface leading-snug">
                      {r.title}
                    </p>
                    <span
                      className={`px-2 py-0.5 rounded-[6px] text-[10px] font-semibold shrink-0 inline-flex items-center gap-1 ${
                        r.status === 'Selesai'
                          ? 'bg-success-bg/50 text-success'
                          : 'bg-promo-container text-promo'
                      }`}
                    >
                      {r.status === 'Selesai' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      <span>{r.status}</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-on-surface-muted flex-wrap">
                    <span className="text-promo font-medium">{r.service}</span>
                    <span>·</span>
                    <span
                      className={
                        r.priority === 'Urgent'
                          ? 'text-error font-semibold'
                          : r.priority === 'Prioritas'
                          ? 'text-warning font-semibold'
                          : ''
                      }
                    >
                      {r.priority}
                    </span>
                    <span>·</span>
                    <span className="font-mono">{formatDateShort(r.date)}</span>
                  </div>
                  {r.notes && (
                    <p className="text-[11px] text-on-surface-muted line-clamp-2 whitespace-pre-line">
                      {r.notes}
                    </p>
                  )}
                  {r.adminNote && (
                    <div className="mt-0.5 px-2.5 py-1.5 rounded-[6px] bg-promo-container/35 border border-promo/25 text-[11px] text-promo">
                      Balasan Admin: {r.adminNote}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </section>
    </div>
  );
}

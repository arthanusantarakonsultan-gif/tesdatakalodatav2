import { useState } from 'react';
import { CheckCircle2, Clock, Send } from 'lucide-react';
import { formatDateShort } from '../../lib/format';
import type { ServiceRequestItem } from '../../types';

interface ProductRequestsPanelProps {
  requests: ServiceRequestItem[];
  onUpdateStatus: (
    id: string,
    patch: { status?: ServiceRequestItem['status']; adminNote?: string }
  ) => Promise<void>;
}

export function ProductRequestsPanel({ requests, onUpdateStatus }: ProductRequestsPanelProps) {
  const [filter, setFilter] = useState<'Semua' | ServiceRequestItem['status']>('Semua');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const visible = filter === 'Semua' ? requests : requests.filter((r) => r.status === filter);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(['Semua', 'Antrean', 'Diproses', 'Selesai'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium whitespace-nowrap cursor-pointer ${
              filter === status
                ? 'bg-primary text-on-primary'
                : 'bg-surface border border-border-subtle text-on-surface-muted hover:text-on-surface'
            }`}
          >
            {status} (
            {status === 'Semua'
              ? requests.length
              : requests.filter((r) => r.status === status).length}
            )
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        {visible.length === 0 ? (
          <div className="bg-surface border border-border-subtle rounded-[10px] p-10 text-center text-[13px] text-on-surface-muted">
            Tidak ada request pada status ini.
          </div>
        ) : (
          visible.map((r) => (
            <article
              key={r.id}
              className="bg-surface border border-border-subtle rounded-[10px] p-4 flex flex-col gap-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-on-surface-muted">
                    <span className="font-mono font-semibold text-on-surface">{r.id}</span>
                    <span>·</span>
                    <span>{r.service}</span>
                    <span>·</span>
                    <span>Prioritas {r.priority}</span>
                    <span>·</span>
                    <span>{formatDateShort(r.date)}</span>
                  </div>
                  <h3 className="text-[14px] font-bold text-on-surface mt-1">{r.title}</h3>
                  {r.userName && (
                    <div className="text-[11px] text-on-surface-muted mt-0.5">
                      Pemohon: {r.userName}
                    </div>
                  )}
                  {r.notes && (
                    <p className="text-[12px] text-on-surface-muted mt-1.5 leading-relaxed">
                      {r.notes}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {(['Antrean', 'Diproses', 'Selesai'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void onUpdateStatus(r.id, { status: st })}
                      className={`h-8 px-2.5 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        r.status === st
                          ? st === 'Selesai'
                            ? 'bg-success-bg text-success'
                            : st === 'Diproses'
                            ? 'bg-info-bg text-info'
                            : 'bg-warning-bg text-warning'
                          : 'bg-surface-elevated text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      {st === 'Selesai' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      <span>{st}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-border-subtle">
                <input
                  type="text"
                  value={noteDrafts[r.id] ?? r.adminNote ?? ''}
                  onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  placeholder="Catatan balasan admin untuk member..."
                  className="flex-1 h-9 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
                />
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateStatus(r.id, {
                      adminNote: (noteDrafts[r.id] ?? r.adminNote ?? '').trim(),
                    })
                  }
                  className="h-9 px-3 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-[12px] font-medium text-on-surface inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-promo" />
                  <span>Simpan Catatan</span>
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}

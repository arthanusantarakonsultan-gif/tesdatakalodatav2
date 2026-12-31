import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import type { CheckJobRecord, CheckStatus } from '../../types';

const STATUS_BADGE: Record<CheckStatus, { label: string; cls: string }> = {
  pending: { label: 'Antre', cls: 'bg-surface-elevated text-on-surface-muted' },
  processing: { label: 'Dicek', cls: 'bg-promo-container text-promo' },
  verified: { label: 'Verified', cls: 'bg-success-bg/80 text-success' },
  partial: { label: 'Partial', cls: 'bg-warning-bg text-warning' },
  not_found: { label: 'Tidak Ada', cls: 'bg-error-bg text-error' },
  inactive: { label: 'Nonaktif', cls: 'bg-warning-bg text-warning' },
  blocked: { label: 'Diblokir', cls: 'bg-error-bg text-error' },
  failed: { label: 'Gagal', cls: 'bg-error-bg text-error' },
  invalid_id: { label: 'ID Invalid', cls: 'bg-error-bg text-error' },
};

interface CheckQueueStats {
  total: number;
  queued: number;
  paused: number;
  processing: number;
  done: number;
  failed: number;
  verified: number;
  partial: number;
  linkedProducts: number;
}

const EMPTY_STATS: CheckQueueStats = {
  total: 0,
  queued: 0,
  paused: 0,
  processing: 0,
  done: 0,
  failed: 0,
  verified: 0,
  partial: 0,
  linkedProducts: 0,
};

export function EnrichQueueBar() {
  const { catalogTick, refreshCatalog } = useWorkspace();
  const [jobs, setJobs] = useState<CheckJobRecord[]>([]);
  const [stats, setStats] = useState<CheckQueueStats>(EMPTY_STATS);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const loadJobs = useCallback(async () => {
    try {
      const res = await api.getCheckJobsSql();
      setJobs(res.jobs);
      setStats(res.stats);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat status antrean cek.');
    }
  }, []);

  // Load on mount and whenever SSE reports catalog/admin updates
  useEffect(() => {
    void loadJobs();
  }, [catalogTick, loadJobs]);

  const isActive = stats.queued > 0 || stats.processing > 0;

  // Poll cleanly ONLY while server worker actually has active jobs
  useEffect(() => {
    if (!isActive) return;
    const timer = window.setInterval(() => {
      void loadJobs();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isActive, loadJobs]);

  const runAction = async (
    label: string,
    action: 'pause' | 'resume' | 'retry_failed' | 'retry_one' | 'clear_done' | 'wake',
    job?: CheckJobRecord
  ) => {
    setBusyAction(true);
    setError('');
    try {
      const res = await api.runCheckJobActionSql(action, job);
      setJobs(res.jobs);
      setStats(res.stats);
      if (action === 'retry_failed' || action === 'retry_one' || action === 'resume') {
        void refreshCatalog();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Gagal ${label}.`);
    } finally {
      setBusyAction(false);
    }
  };

  if (stats.total === 0 && !error) {
    return null;
  }

  return (
    <div className="rounded-[10px] bg-surface border border-border-subtle overflow-hidden">
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-[12px]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isActive ? (
            <Loader2 className="w-4 h-4 text-promo animate-spin shrink-0" />
          ) : stats.failed > 0 ? (
            <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
          )}

          <span className="font-semibold text-on-surface">Antrean Cek Server:</span>

          <span className="px-2 py-0.5 rounded-[5px] bg-surface-elevated font-mono text-[11px] text-on-surface-muted">
            Antre: <strong className="text-on-surface">{stats.queued}</strong>
          </span>
          {stats.paused > 0 && (
            <span className="px-2 py-0.5 rounded-[5px] bg-warning-bg font-mono text-[11px] text-warning">
              Jeda: <strong>{stats.paused}</strong>
            </span>
          )}
          <span className="px-2 py-0.5 rounded-[5px] bg-promo-container font-mono text-[11px] text-promo">
            Dicek: <strong>{stats.processing}</strong>
          </span>
          <span className="px-2 py-0.5 rounded-[5px] bg-success-bg/70 font-mono text-[11px] text-success">
            Verified: <strong>{stats.verified}</strong>
          </span>
          {stats.partial > 0 && (
            <span className="px-2 py-0.5 rounded-[5px] bg-warning-bg font-mono text-[11px] text-warning">
              Partial: <strong>{stats.partial}</strong>
            </span>
          )}
          {stats.failed > 0 && (
            <span className="px-2 py-0.5 rounded-[5px] bg-error-bg font-mono text-[11px] text-error">
              Gagal/Skip: <strong>{stats.failed}</strong>
            </span>
          )}
          {stats.linkedProducts > 0 && (
            <span className="px-2 py-0.5 rounded-[5px] bg-surface-elevated font-mono text-[11px] text-promo">
              Produk Tertaut: <strong>{stats.linkedProducts}</strong>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {stats.queued > 0 && (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void runAction('menjeda antrean', 'pause')}
              className="h-7 px-2.5 rounded-[6px] bg-canvas border border-border-subtle text-[11px] text-on-surface hover:bg-surface-elevated inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Pause className="w-3 h-3" />
              <span>Pause</span>
            </button>
          )}
          {stats.paused > 0 && (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void runAction('melanjutkan antrean', 'resume')}
              className="h-7 px-2.5 rounded-[6px] bg-promo-container border border-promo/30 text-[11px] text-promo font-semibold hover:opacity-90 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3 h-3" />
              <span>Resume</span>
            </button>
          )}
          {stats.failed > 0 && (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void runAction('mengulangi job gagal', 'retry_failed')}
              className="h-7 px-2.5 rounded-[6px] bg-error-bg border border-error/30 text-[11px] text-error font-semibold hover:opacity-90 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Ulangi Gagal</span>
            </button>
          )}
          {stats.done > 0 && !isActive && (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void runAction('membersihkan selesai', 'clear_done')}
              className="h-7 px-2.5 rounded-[6px] bg-canvas border border-border-subtle text-[11px] text-on-surface-muted hover:text-on-surface inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3 h-3" />
              <span>Bersihkan</span>
            </button>
          )}
          {stats.total > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="h-7 px-2.5 rounded-[6px] bg-canvas border border-border-subtle text-[11px] text-on-surface hover:bg-surface-elevated inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{expanded ? 'Tutup Detail' : 'Detail Item'}</span>
              {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="px-4 py-2 bg-error-bg/70 border-t border-error/20 text-[11px] text-error flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{error}</span>
        </div>
      )}

      {expanded && jobs.length > 0 && (
        <div className="border-t border-border-subtle max-h-[260px] overflow-y-auto bg-canvas/50">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-border-subtle text-[10px] text-on-surface-muted uppercase">
                <th className="py-2 px-3">Jenis</th>
                <th className="py-2 px-3">ID Entitas</th>
                <th className="py-2 px-3">Status Cek</th>
                <th className="py-2 px-3">Percobaan</th>
                <th className="py-2 px-3">Keterangan / Error</th>
                <th className="py-2 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/60">
              {jobs.slice(0, 100).map((job) => {
                const badge = STATUS_BADGE[job.checkStatus] || STATUS_BADGE.pending;
                return (
                  <tr key={job.id} className="hover:bg-surface-elevated/40">
                    <td className="py-1.5 px-3 font-mono uppercase text-on-surface-muted">
                      {job.kind}
                    </td>
                    <td className="py-1.5 px-3 font-mono text-on-surface">{job.entityId}</td>
                    <td className="py-1.5 px-3">
                      <span className={`px-1.5 py-0.5 rounded-[4px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-1.5 px-3 font-mono text-on-surface-muted">
                      {job.attempts}/{job.maxAttempts}
                    </td>
                    <td className="py-1.5 px-3 text-on-surface-muted max-w-[320px] truncate" title={job.lastError}>
                      {job.lastError || (job.status === 'paused' ? 'Dijeda admin' : '—')}
                    </td>
                    <td className="py-1.5 px-3 text-right">
                      {job.status !== 'processing' && job.checkStatus !== 'verified' && (
                        <button
                          type="button"
                          onClick={() => void runAction(`mengulang ${job.entityId}`, 'retry_one', job)}
                          className="text-promo hover:underline font-semibold cursor-pointer"
                        >
                          Cek Ulang
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

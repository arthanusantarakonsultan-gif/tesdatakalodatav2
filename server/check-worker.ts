import crypto from 'node:crypto';
import {
  applyProductCheckResult,
  applyVideoCheckResult,
  claimNextCheckJob,
  enqueueCheckJobs,
  finalizeCheckJob,
} from '../src/db/jobs-repo.ts';
import { recomputeLinkedVideoCounts } from '../src/db/catalog-repo.ts';
import { isSqlConfigured } from '../src/db/index.ts';
import type { CheckJobRecord, CheckStatus } from '../src/types.ts';
import { emitSyncEvent } from './events.ts';
import { fetchProductViewLive, fetchTikTokVideoLive } from './live-fetch.ts';

const WORKER_ID = `worker_${crypto.randomBytes(3).toString('hex')}`;
const POLL_INTERVAL_MS = 2500;
const CONCURRENCY = 2;

let loopTimer: NodeJS.Timeout | null = null;
let activeCount = 0;
let waking = false;

function mapErrorCodeToCheckStatus(code?: string): CheckStatus {
  if (code === 'NOT_FOUND') return 'not_found';
  if (code === 'PRODUCT_INACTIVE') return 'inactive';
  if (code === 'ACCESS_RESTRICTED') return 'blocked';
  if (code === 'INVALID_INPUT' || code === 'DISALLOWED_DOMAIN') return 'invalid_id';
  return 'failed';
}

async function processJob(job: CheckJobRecord): Promise<void> {
  try {
    if (job.kind === 'video') {
      const res = await fetchTikTokVideoLive(job.query);
      if (!res.ok) {
        const checkStatus = mapErrorCodeToCheckStatus(res.code);
        const retryable = checkStatus === 'failed' || checkStatus === 'blocked';
        const willRetry = retryable && job.attempts < job.maxAttempts;
        await applyVideoCheckResult(job.entityId, {
          checkStatus,
          checkError: res.error,
        });
        await finalizeCheckJob(job.id, {
          status: willRetry ? 'queued' : 'failed',
          checkStatus,
          lastError: res.error,
          nextRunAt: willRetry ? Date.now() + Math.pow(2, job.attempts) * 15_000 : 0,
        });
        return;
      }

      const d = res.data;
      const isLive = d.source === 'live';
      const checkStatus: CheckStatus = isLive && d.coverUrl ? 'verified' : 'partial';
      await applyVideoCheckResult(job.entityId, {
        title: d.caption,
        creator: d.author,
        handle: d.handle,
        thumb: d.coverUrl,
        views: d.stats.views,
        likes: d.stats.likes,
        comments: d.stats.comments,
        shares: d.stats.shares,
        durationSec: d.durationSec,
        durationLabel: d.durationLabel,
        musicTitle: d.musicTitle,
        sourceKind: d.sourceKind || d.source,
        checkStatus,
        checkError: '',
      });
      await finalizeCheckJob(job.id, {
        status: 'done',
        checkStatus,
        lastError: '',
      });
      emitSyncEvent({ type: 'catalog_updated', scope: 'content' }, 2500);
      return;
    }

    // kind === 'product'
    const res = await fetchProductViewLive(job.query);
    if (!res.ok) {
      const checkStatus = mapErrorCodeToCheckStatus(res.code);
      const retryable = checkStatus === 'failed' || checkStatus === 'blocked';
      const willRetry = retryable && job.attempts < job.maxAttempts;
      await applyProductCheckResult(job.entityId, {
        checkStatus,
        checkError: res.error,
        cat: job.cat,
        subcat: job.subcat,
        subsubcat: job.subsubcat,
        country: job.country,
        publishedAt: job.publishedAt,
      });
      await finalizeCheckJob(job.id, {
        status: willRetry ? 'queued' : 'failed',
        checkStatus,
        lastError: res.error,
        nextRunAt: willRetry ? Date.now() + Math.pow(2, job.attempts) * 20_000 : 0,
      });
      return;
    }

    const d = res.data;
    const isLive = d.source === 'live';
    const thumb = d.images?.[0] || '';
    const checkStatus: CheckStatus = isLive && thumb ? 'verified' : 'partial';
    const priceIdr = d.skus?.[0]?.priceIdr || 0;
    const gmvIdr = priceIdr > 0 && d.soldCount > 0 ? priceIdr * d.soldCount : 0;

    await applyProductCheckResult(job.entityId, {
      name: d.title,
      shop: d.shopName,
      priceIdr,
      sold7d: d.soldCount,
      gmvIdr,
      commPct: d.commPct,
      rating: d.rating,
      reviewCount: d.reviewCount,
      thumb,
      shopUrl: d.canonicalUrl,
      productUrl: d.canonicalUrl,
      sourceKind: d.source,
      checkStatus,
      checkError: '',
      cat: job.cat,
      subcat: job.subcat,
      subsubcat: job.subsubcat,
      country: job.country,
      publishedAt: job.publishedAt,
    });
    if (job.parentVideoId) {
      await recomputeLinkedVideoCounts([job.entityId]);
    }
    await finalizeCheckJob(job.id, {
      status: 'done',
      checkStatus,
      lastError: '',
    });
    emitSyncEvent({ type: 'catalog_updated', scope: 'products' }, 2500);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Kesalahan worker tak terduga.';
    const willRetry = job.attempts < job.maxAttempts;
    await finalizeCheckJob(job.id, {
      status: willRetry ? 'queued' : 'failed',
      checkStatus: 'failed',
      lastError: msg,
      nextRunAt: willRetry ? Date.now() + Math.pow(2, job.attempts) * 20_000 : 0,
    }).catch(() => {});
  }
}

async function pump(): Promise<void> {
  if (!isSqlConfigured() || waking) return;
  waking = true;
  try {
    while (activeCount < CONCURRENCY) {
      const job = await claimNextCheckJob(WORKER_ID);
      if (!job) break;
      activeCount += 1;
      void processJob(job).finally(() => {
        activeCount = Math.max(0, activeCount - 1);
        scheduleNextTick(300);
      });
    }
  } catch (err) {
    console.error('[check-worker] poll error:', err instanceof Error ? err.message : err);
  } finally {
    waking = false;
  }
}

function scheduleNextTick(delayMs = POLL_INTERVAL_MS): void {
  if (loopTimer) clearTimeout(loopTimer);
  loopTimer = setTimeout(() => {
    void pump().finally(() => scheduleNextTick(POLL_INTERVAL_MS));
  }, delayMs);
  loopTimer.unref?.();
}

export function startCheckWorker(): void {
  if (!isSqlConfigured()) return;
  // Delay initial poll slightly so container health check finishes immediately
  scheduleNextTick(3000);
}

export function wakeCheckWorker(): void {
  if (!isSqlConfigured()) return;
  scheduleNextTick(150);
}

export async function enqueueAndWakeCheckJobs(
  jobs: Parameters<typeof enqueueCheckJobs>[0]
): Promise<number> {
  const count = await enqueueCheckJobs(jobs);
  if (count > 0) wakeCheckWorker();
  return count;
}

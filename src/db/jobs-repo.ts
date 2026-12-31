import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { CheckJobRecord, CheckStatus, ContentItem, ProductItem } from '../types.ts';
import { getDb } from './index.ts';
import { catalogContent, catalogProducts, checkJobs, contentProductLinks } from './schema.ts';

function toCheckStatus(v: unknown): CheckStatus {
  const valid = new Set<CheckStatus>([
    'pending',
    'processing',
    'verified',
    'partial',
    'not_found',
    'inactive',
    'blocked',
    'failed',
    'invalid_id',
  ]);
  return typeof v === 'string' && valid.has(v as CheckStatus) ? (v as CheckStatus) : 'pending';
}

function mapJob(row: typeof checkJobs.$inferSelect): CheckJobRecord {
  return {
    id: row.id,
    kind: row.kind === 'product' ? 'product' : 'video',
    entityId: row.entityId,
    query: row.query,
    sourceBatchId: row.sourceBatchId,
    status:
      row.status === 'processing' ||
      row.status === 'done' ||
      row.status === 'failed' ||
      row.status === 'paused'
        ? row.status
        : 'queued',
    checkStatus: toCheckStatus(row.checkStatus),
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    nextRunAt: Number(row.nextRunAt || 0),
    lockedAt: Number(row.lockedAt || 0),
    lockedBy: row.lockedBy,
    lastError: row.lastError,
    parentVideoId: row.parentVideoId || undefined,
    discoveredProductIds: Array.isArray(row.discoveredProductIds) ? row.discoveredProductIds : [],
    cat: row.cat || undefined,
    subcat: row.subcat || undefined,
    subsubcat: row.subsubcat || undefined,
    country: row.country || undefined,
    publishedAt: row.publishedAt || undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface CheckQueueStats {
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

export async function enqueueCheckJobs(
  jobs: Array<{
    kind: 'video' | 'product';
    entityId: string;
    query: string;
    sourceBatchId?: string;
    parentVideoId?: string;
    cat?: string;
    subcat?: string;
    subsubcat?: string;
    country?: string;
    publishedAt?: string;
  }>
): Promise<number> {
  if (jobs.length === 0) return 0;
  const db = getDb();
  let enqueued = 0;
  for (let i = 0; i < jobs.length; i += 100) {
    const slice = jobs.slice(i, i + 100).filter((j) => j.entityId.trim());
    if (slice.length === 0) continue;
    await db
      .insert(checkJobs)
      .values(
        slice.map((j) => ({
          id: `${j.kind}_${j.entityId.trim()}`.slice(0, 128),
          kind: j.kind,
          entityId: j.entityId.trim(),
          query: j.query.trim() || j.entityId.trim(),
          sourceBatchId: j.sourceBatchId || '',
          status: 'queued',
          checkStatus: 'pending',
          attempts: 0,
          maxAttempts: 3,
          nextRunAt: 0,
          lockedAt: 0,
          lockedBy: '',
          lastError: '',
          parentVideoId: j.parentVideoId || null,
          discoveredProductIds: [],
          cat: j.cat || null,
          subcat: j.subcat || null,
          subsubcat: j.subsubcat || null,
          country: j.country || null,
          publishedAt: j.publishedAt || null,
          updatedAt: new Date(),
        }))
      )
      .onConflictDoUpdate({
        target: checkJobs.id,
        set: {
          query: sql`excluded.query`,
          status: sql`CASE WHEN ${checkJobs.status} = 'processing' THEN ${checkJobs.status} ELSE 'queued' END`,
          checkStatus: sql`CASE WHEN ${checkJobs.status} = 'processing' THEN ${checkJobs.checkStatus} ELSE 'pending' END`,
          nextRunAt: 0,
          lastError: '',
          updatedAt: new Date(),
        },
      });
    enqueued += slice.length;
  }
  return enqueued;
}

export async function claimNextCheckJob(workerId: string): Promise<CheckJobRecord | null> {
  const db = getDb();
  const nowMs = Date.now();
  const staleBefore = nowMs - 180_000;

  const result = await db.execute(sql`
    WITH candidate AS (
      SELECT id FROM check_jobs
      WHERE (status = 'queued' AND next_run_at <= ${nowMs})
         OR (status = 'processing' AND locked_at < ${staleBefore})
      ORDER BY next_run_at ASC, created_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE check_jobs
    SET status = 'processing',
        check_status = 'processing',
        attempts = attempts + 1,
        locked_at = ${nowMs},
        locked_by = ${workerId},
        updated_at = NOW()
    FROM candidate
    WHERE check_jobs.id = candidate.id
    RETURNING check_jobs.*;
  `);

  const row = result.rows?.[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    kind: row.kind === 'product' ? 'product' : 'video',
    entityId: String(row.entity_id),
    query: String(row.query),
    sourceBatchId: String(row.source_batch_id || ''),
    status: 'processing',
    checkStatus: 'processing',
    attempts: Number(row.attempts || 1),
    maxAttempts: Number(row.max_attempts || 3),
    nextRunAt: Number(row.next_run_at || 0),
    lockedAt: Number(row.locked_at || nowMs),
    lockedBy: String(row.locked_by || workerId),
    lastError: String(row.last_error || ''),
    parentVideoId: row.parent_video_id ? String(row.parent_video_id) : undefined,
    discoveredProductIds: Array.isArray(row.discovered_product_ids)
      ? (row.discovered_product_ids as string[])
      : [],
    cat: row.cat ? String(row.cat) : undefined,
    subcat: row.subcat ? String(row.subcat) : undefined,
    subsubcat: row.subsubcat ? String(row.subsubcat) : undefined,
    country: row.country ? String(row.country) : undefined,
    publishedAt: row.published_at ? String(row.published_at) : undefined,
  };
}

export async function finalizeCheckJob(
  jobId: string,
  patch: {
    status: CheckJobRecord['status'];
    checkStatus: CheckStatus;
    lastError?: string;
    nextRunAt?: number;
    discoveredProductIds?: string[];
  }
): Promise<void> {
  const db = getDb();
  await db
    .update(checkJobs)
    .set({
      status: patch.status,
      checkStatus: patch.checkStatus,
      lastError: (patch.lastError || '').slice(0, 500),
      nextRunAt: patch.nextRunAt ?? 0,
      lockedAt: 0,
      lockedBy: '',
      ...(patch.discoveredProductIds ? { discoveredProductIds: patch.discoveredProductIds } : {}),
      updatedAt: new Date(),
    })
    .where(eq(checkJobs.id, jobId));
}

export async function applyVideoCheckResult(
  videoId: string,
  patch: Partial<ContentItem> & { discoveredProductIds?: string[] }
): Promise<void> {
  const db = getDb();
  const checkedAt = new Date().toISOString();
  const hasThumb = Boolean(String(patch.thumb || '').trim());
  const nextTitle = String(patch.title || '').slice(0, 300);
  const nextCreator = String(patch.creator || '').slice(0, 120);
  const nextHandle = String(patch.handle || '').slice(0, 120);
  const nextThumb = String(patch.thumb || '').slice(0, 1000);
  const nextCheck = patch.checkStatus || 'partial';
  const nextMedia = hasThumb ? (nextCheck === 'verified' ? 'verified' : 'resolved') : 'pending';
  const isVerified = nextCheck === 'verified';
  const nextDurationSec =
    typeof patch.durationSec === 'number' && Number.isFinite(patch.durationSec) && patch.durationSec > 0
      ? Math.round(patch.durationSec)
      : 0;
  const nextDurationLabel = String(patch.durationLabel || '').trim().slice(0, 32);
  const nextMusicTitle = String(patch.musicTitle || '').trim().slice(0, 200);

  await db
    .update(catalogContent)
    .set({
      title: nextTitle ? sql`CASE WHEN ${nextTitle} <> '' THEN ${nextTitle} ELSE ${catalogContent.title} END` : catalogContent.title,
      creator: nextCreator ? sql`CASE WHEN ${nextCreator} <> '' THEN ${nextCreator} ELSE ${catalogContent.creator} END` : catalogContent.creator,
      handle: nextHandle ? sql`CASE WHEN ${nextHandle} <> '' THEN ${nextHandle} ELSE ${catalogContent.handle} END` : catalogContent.handle,
      thumb: nextThumb ? sql`CASE WHEN ${nextThumb} <> '' THEN ${nextThumb} ELSE ${catalogContent.thumb} END` : catalogContent.thumb,
      views: patch.views && patch.views > 0 ? sql`GREATEST(${Math.round(patch.views)}::bigint, ${catalogContent.views})` : catalogContent.views,
      likes: patch.likes && patch.likes > 0 ? sql`GREATEST(${Math.round(patch.likes)}::bigint, ${catalogContent.likes})` : catalogContent.likes,
      comments: patch.comments && patch.comments > 0 ? sql`GREATEST(${Math.round(patch.comments)}::bigint, ${catalogContent.comments})` : catalogContent.comments,
      shares: patch.shares && patch.shares > 0 ? sql`GREATEST(${Math.round(patch.shares)}::bigint, ${catalogContent.shares})` : catalogContent.shares,
      durationSec: nextDurationSec > 0 ? nextDurationSec : catalogContent.durationSec,
      durationLabel: nextDurationLabel ? nextDurationLabel : catalogContent.durationLabel,
      musicTitle: nextMusicTitle ? nextMusicTitle : catalogContent.musicTitle,
      mediaStatus: hasThumb ? nextMedia : catalogContent.mediaStatus,
      checkStatus: nextCheck,
      checkedAt,
      checkError: patch.checkError ? patch.checkError.slice(0, 500) : null,
      sourceKind: patch.sourceKind || catalogContent.sourceKind,
      verificationStatus: isVerified ? 'verified_id' : catalogContent.verificationStatus,
      ...(isVerified || hasThumb ? { enrichedAt: checkedAt } : {}),
      updatedAt: new Date(),
    })
    .where(eq(catalogContent.id, videoId));

  if (Array.isArray(patch.discoveredProductIds) && patch.discoveredProductIds.length > 0) {
    for (const pid of patch.discoveredProductIds) {
      await db
        .insert(contentProductLinks)
        .values({ videoId, productId: pid, source: 'auto_discover' })
        .onConflictDoNothing();
    }
  }
}

export async function applyProductCheckResult(
  productId: string,
  patch: Partial<ProductItem> & { cat?: string; subcat?: string; subsubcat?: string; country?: string; publishedAt?: string }
): Promise<void> {
  const db = getDb();
  const checkedAt = new Date().toISOString();
  const todayIso = checkedAt.slice(0, 10);
  const hasThumb = Boolean(String(patch.thumb || '').trim());
  const nextCheck = patch.checkStatus || 'partial';
  const nextMedia = hasThumb ? (nextCheck === 'verified' ? 'verified' : 'resolved') : 'pending';
  const nextPrice = Math.max(0, Math.round(Number(patch.priceIdr || 0)));
  const nextSold = Math.max(0, Math.round(Number(patch.sold7d || 0)));
  const nextGmv = Math.max(0, Math.round(Number(patch.gmvIdr || 0)));
  const nextComm = Math.max(0, Number(patch.commPct || 0));
  const nextRating = Math.max(0, Number(patch.rating || 0));
  const nextReviews = Math.max(0, Math.round(Number(patch.reviewCount || 0)));
  const isVerified = nextCheck === 'verified';

  await db
    .insert(catalogProducts)
    .values({
      id: productId,
      name: String(patch.name || '').slice(0, 300),
      shop: String(patch.shop || '').slice(0, 150),
      cat: String(patch.cat || 'Lainnya').slice(0, 100),
      subcat: String(patch.subcat || 'Umum').slice(0, 100),
      subsubcat: patch.subsubcat ? String(patch.subsubcat).slice(0, 100) : null,
      country: String(patch.country || 'ID').slice(0, 16),
      publishedAt: String(patch.publishedAt || todayIso).slice(0, 32),
      priceIdr: nextPrice,
      sold7d: nextSold,
      gmvIdr: String(nextGmv),
      commPct: String(nextComm),
      rating: String(nextRating),
      reviewCount: nextReviews,
      thumb: String(patch.thumb || '').slice(0, 1000),
      shopUrl: patch.shopUrl || `https://shop-id.tokopedia.com/pdp/${productId}`,
      productUrl: patch.productUrl || `https://shop-id.tokopedia.com/pdp/${productId}`,
      mediaStatus: nextMedia,
      checkStatus: nextCheck,
      checkedAt,
      checkError: patch.checkError ? patch.checkError.slice(0, 500) : null,
      sourceKind: patch.sourceKind || null,
      verificationStatus: isVerified ? 'verified_id' : 'unverified',
      enrichedAt: isVerified || hasThumb ? checkedAt : null,
      schemaVersion: 4,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: catalogProducts.id,
      set: {
        name: patch.name ? sql`CASE WHEN ${patch.name} <> '' THEN ${patch.name.slice(0, 300)} ELSE ${catalogProducts.name} END` : catalogProducts.name,
        shop: patch.shop ? sql`CASE WHEN ${patch.shop} <> '' THEN ${patch.shop.slice(0, 150)} ELSE ${catalogProducts.shop} END` : catalogProducts.shop,
        cat: patch.cat ? sql`CASE WHEN ${catalogProducts.cat} IN ('', 'Lainnya') THEN ${String(patch.cat).slice(0, 100)} ELSE ${catalogProducts.cat} END` : catalogProducts.cat,
        subcat: patch.subcat ? sql`CASE WHEN ${catalogProducts.subcat} IN ('', 'Umum') THEN ${String(patch.subcat).slice(0, 100)} ELSE ${catalogProducts.subcat} END` : catalogProducts.subcat,
        subsubcat: patch.subsubcat ? sql`CASE WHEN ${catalogProducts.subsubcat} IS NULL OR ${catalogProducts.subsubcat} = '' THEN ${String(patch.subsubcat).slice(0, 100)} ELSE ${catalogProducts.subsubcat} END` : catalogProducts.subsubcat,
        priceIdr: nextPrice > 0 ? nextPrice : catalogProducts.priceIdr,
        sold7d: sql`GREATEST(${nextSold}::bigint, ${catalogProducts.sold7d})`,
        gmvIdr: sql`GREATEST(${String(nextGmv)}::numeric, ${catalogProducts.gmvIdr}::numeric)::numeric(22,0)`,
        commPct: nextComm > 0 ? String(nextComm) : catalogProducts.commPct,
        rating: nextRating > 0 ? String(nextRating) : catalogProducts.rating,
        reviewCount: sql`GREATEST(${nextReviews}::bigint, ${catalogProducts.reviewCount})`,
        thumb: patch.thumb ? sql`CASE WHEN ${patch.thumb} <> '' THEN ${patch.thumb.slice(0, 1000)} ELSE ${catalogProducts.thumb} END` : catalogProducts.thumb,
        shopUrl: patch.shopUrl ? sql`CASE WHEN ${patch.shopUrl} <> '' THEN ${patch.shopUrl.slice(0, 1000)} ELSE ${catalogProducts.shopUrl} END` : catalogProducts.shopUrl,
        productUrl: patch.productUrl ? sql`CASE WHEN ${patch.productUrl} <> '' THEN ${patch.productUrl.slice(0, 1000)} ELSE ${catalogProducts.productUrl} END` : catalogProducts.productUrl,
        mediaStatus: hasThumb ? nextMedia : catalogProducts.mediaStatus,
        checkStatus: nextCheck,
        checkedAt,
        checkError: patch.checkError ? patch.checkError.slice(0, 500) : null,
        sourceKind: patch.sourceKind || catalogProducts.sourceKind,
        verificationStatus: isVerified ? 'verified_id' : catalogProducts.verificationStatus,
        ...(isVerified || hasThumb ? { enrichedAt: checkedAt } : {}),
        updatedAt: new Date(),
      },
    });
}

export async function listCheckJobsAndStats(limit = 120): Promise<{
  jobs: CheckJobRecord[];
  stats: CheckQueueStats;
}> {
  const db = getDb();
  const [rows, aggRows, linkRow] = await Promise.all([
    db.select().from(checkJobs).orderBy(desc(checkJobs.updatedAt)).limit(limit),
    db.execute(sql`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'queued')::int AS queued,
        COUNT(*) FILTER (WHERE status = 'paused')::int AS paused,
        COUNT(*) FILTER (WHERE status = 'processing')::int AS processing,
        COUNT(*) FILTER (WHERE status = 'done')::int AS done,
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
        COUNT(*) FILTER (WHERE check_status = 'verified')::int AS verified,
        COUNT(*) FILTER (WHERE check_status = 'partial')::int AS partial
      FROM check_jobs;
    `),
    db.select({ n: sql<number>`count(*)::int` }).from(contentProductLinks),
  ]);

  const a = (aggRows.rows?.[0] || {}) as Record<string, number>;
  return {
    jobs: rows.map(mapJob),
    stats: {
      total: Number(a.total || 0),
      queued: Number(a.queued || 0),
      paused: Number(a.paused || 0),
      processing: Number(a.processing || 0),
      done: Number(a.done || 0),
      failed: Number(a.failed || 0),
      verified: Number(a.verified || 0),
      partial: Number(a.partial || 0),
      linkedProducts: Number(linkRow[0]?.n || 0),
    },
  };
}

export async function runCheckJobAction(
  action: 'pause' | 'resume' | 'retry_failed' | 'retry_one' | 'clear_done' | 'wake',
  jobId?: string
): Promise<{ jobs: CheckJobRecord[]; stats: CheckQueueStats }> {
  const db = getDb();
  if (action === 'pause') {
    await db
      .update(checkJobs)
      .set({ status: 'paused', updatedAt: new Date() })
      .where(eq(checkJobs.status, 'queued'));
  } else if (action === 'resume') {
    await db
      .update(checkJobs)
      .set({ status: 'queued', nextRunAt: 0, updatedAt: new Date() })
      .where(eq(checkJobs.status, 'paused'));
  } else if (action === 'retry_failed') {
    await db
      .update(checkJobs)
      .set({
        status: 'queued',
        checkStatus: 'pending',
        attempts: 0,
        nextRunAt: 0,
        lockedAt: 0,
        lockedBy: '',
        lastError: '',
        updatedAt: new Date(),
      })
      .where(inArray(checkJobs.status, ['failed']));
  } else if (action === 'retry_one' && jobId) {
    await db
      .update(checkJobs)
      .set({
        status: 'queued',
        checkStatus: 'pending',
        attempts: 0,
        nextRunAt: 0,
        lockedAt: 0,
        lockedBy: '',
        lastError: '',
        updatedAt: new Date(),
      })
      .where(and(eq(checkJobs.id, jobId)));
  } else if (action === 'clear_done') {
    await db.delete(checkJobs).where(eq(checkJobs.status, 'done'));
  }
  return listCheckJobsAndStats();
}

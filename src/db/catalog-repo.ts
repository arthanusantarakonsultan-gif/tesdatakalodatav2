import { and, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { DEFAULT_CATEGORY_TREE, CATEGORY_LABELS_ID } from '../data/store.ts';
import { buildCategoryNodesFromTree } from '../lib/categories.ts';
import type {
  CategoryNode,
  CheckStatus,
  ContentItem,
  ImportBatchRecord,
  ImportBatchRowRecord,
  ImportHistoryRecord,
  ImportRowOutcome,
  ImportSection,
  KeywordItem,
  ProductItem,
} from '../types.ts';
import { getDb, sanitizeDbError } from './index.ts';
import {
  catalogContent,
  catalogKeywords,
  catalogProducts,
  catalogSnapshots,
  categories,
  contentProductLinks,
  importBatches,
  importBatchRows,
} from './schema.ts';

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toStrArr(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return Array.from(new Set(v.map((x) => String(x || '').trim()).filter(Boolean)));
}

function toMediaStatus(v: unknown): ContentItem['mediaStatus'] {
  if (v === 'verified' || v === 'resolved' || v === 'pending' || v === 'fallback') return v;
  return 'pending';
}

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

function toDataSource(v: unknown): ContentItem['dataSource'] {
  const valid = new Set(['terkunci', 'manual', 'impor', 'adapter', 'ai', 'estimasi']);
  return typeof v === 'string' && valid.has(v) ? (v as ContentItem['dataSource']) : 'impor';
}

function toVerificationStatus(v: unknown): ContentItem['verificationStatus'] {
  if (v === 'verified_id' || v === 'unverified' || v === 'draft_review' || v === 'draft') return v;
  return 'unverified';
}

function toPeriodDays(v: unknown): 7 | 15 | 30 | undefined {
  const n = Number(v);
  return n === 7 || n === 15 || n === 30 ? n : undefined;
}

function toComp(v: unknown): KeywordItem['comp'] {
  return v === 'Low' || v === 'High' ? v : 'Medium';
}

function toSearchIntent(v: unknown): KeywordItem['searchIntent'] {
  return v === 'informational' || v === 'commercial' || v === 'transactional' ? v : undefined;
}

function mapCategory(row: typeof categories.$inferSelect): CategoryNode {
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    labelId: row.labelId || undefined,
    slug: row.slug,
    level: row.level === 2 ? 2 : row.level === 3 ? 3 : 1,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    source_url: row.sourceUrl,
    is_pinned: row.isPinned,
  };
}

function mapContent(row: typeof catalogContent.$inferSelect): ContentItem {
  return {
    id: row.id,
    title: row.title,
    productName: row.productName,
    creator: row.creator,
    handle: row.handle,
    cat: row.cat,
    subcat: row.subcat,
    subsubcat: row.subsubcat || undefined,
    country: row.country,
    priceIdr: toNum(row.priceIdr),
    sold: toNum(row.sold),
    views: toNum(row.views),
    likes: toNum(row.likes),
    comments: toNum(row.comments),
    shares: toNum(row.shares),
    durationSec: row.durationSec,
    durationLabel: row.durationLabel,
    publishedAt: row.publishedAt,
    thumb: row.thumb,
    thumbCandidates: toStrArr(row.thumbCandidates),
    videoUrl: row.videoUrl,
    shopUrl: row.shopUrl,
    productUrl: row.productUrl || undefined,
    productId: row.productId || undefined,
    productIds: toStrArr(row.productIds),
    productCount: row.productCount || toStrArr(row.productIds).length,
    musicTitle: row.musicTitle || undefined,
    gmvIdr: toNum(row.gmvIdr),
    engagementRate: toNum(row.engagementRate),
    badge: row.badge || undefined,
    isAd: row.isAd,
    mediaStatus: toMediaStatus(row.mediaStatus),
    checkStatus: toCheckStatus(row.checkStatus),
    checkedAt: row.checkedAt || undefined,
    checkError: row.checkError || undefined,
    sourceKind: row.sourceKind || undefined,
    missingFields: toStrArr(row.missingFields),
    enrichedAt: row.enrichedAt || undefined,
    tags: toStrArr(row.tags),
    dataSource: toDataSource(row.dataSource),
    verificationStatus: toVerificationStatus(row.verificationStatus),
    isDraft: row.isDraft,
    periodDays: toPeriodDays(row.periodDays),
    capturedOn: row.capturedOn || undefined,
    importBatchId: row.importBatchId || undefined,
    productSnapshot: row.productSnapshot || undefined,
    schemaVersion: row.schemaVersion,
  };
}

function mapProduct(row: typeof catalogProducts.$inferSelect): ProductItem {
  return {
    id: row.id,
    name: row.name,
    shop: row.shop,
    cat: row.cat,
    subcat: row.subcat,
    subsubcat: row.subsubcat || undefined,
    publishedAt: row.publishedAt,
    country: row.country,
    priceIdr: toNum(row.priceIdr),
    commPct: toNum(row.commPct),
    sold7d: toNum(row.sold7d),
    gmvIdr: toNum(row.gmvIdr),
    estCommissionIdr: toNum(row.estCommissionIdr),
    conversionRate: row.conversionRate !== null ? toNum(row.conversionRate) : undefined,
    likes: toNum(row.likes),
    rating: toNum(row.rating),
    reviewCount: toNum(row.reviewCount),
    shopLocation: row.shopLocation || undefined,
    thumb: row.thumb,
    thumbCandidates: toStrArr(row.thumbCandidates),
    shopUrl: row.shopUrl || undefined,
    productUrl: row.productUrl || undefined,
    badge: row.badge || undefined,
    linkedVideoCount: row.linkedVideoCount,
    mediaStatus: toMediaStatus(row.mediaStatus),
    checkStatus: toCheckStatus(row.checkStatus),
    checkedAt: row.checkedAt || undefined,
    checkError: row.checkError || undefined,
    sourceKind: row.sourceKind || undefined,
    missingFields: toStrArr(row.missingFields),
    enrichedAt: row.enrichedAt || undefined,
    tags: toStrArr(row.tags),
    dataSource: toDataSource(row.dataSource),
    verificationStatus: toVerificationStatus(row.verificationStatus),
    isDraft: row.isDraft,
    periodDays: toPeriodDays(row.periodDays),
    capturedOn: row.capturedOn || undefined,
    importBatchId: row.importBatchId || undefined,
    detailSnapshot: row.detailSnapshot || undefined,
    schemaVersion: row.schemaVersion,
  };
}

function mapKeyword(row: typeof catalogKeywords.$inferSelect): KeywordItem {
  return {
    id: row.id,
    kw: row.kw,
    cat: row.cat,
    subcat: row.subcat,
    subsubcat: row.subsubcat || undefined,
    vol: toNum(row.vol),
    sales: toNum(row.sales),
    growth: toNum(row.growth),
    comp: toComp(row.comp),
    publishedAt: row.publishedAt,
    peak: row.peak,
    windowLabel: row.windowLabel,
    thumb: row.thumb,
    thumbCandidates: toStrArr(row.thumbCandidates),
    likes: toNum(row.likes),
    cpcIdr: row.cpcIdr !== null ? toNum(row.cpcIdr) : undefined,
    searchIntent: toSearchIntent(row.searchIntent),
    bars: Array.isArray(row.bars) ? row.bars.map((x) => toNum(x)) : [],
    related: toStrArr(row.related),
    productIds: toStrArr(row.productIds),
    tags: toStrArr(row.tags),
    missingFields: toStrArr(row.missingFields),
    mediaStatus: toMediaStatus(row.mediaStatus),
    enrichedAt: row.enrichedAt || undefined,
    dataSource: toDataSource(row.dataSource),
    verificationStatus: toVerificationStatus(row.verificationStatus),
    isDraft: row.isDraft,
    periodDays: toPeriodDays(row.periodDays),
    capturedOn: row.capturedOn || undefined,
    importBatchId: row.importBatchId || undefined,
    schemaVersion: row.schemaVersion,
  };
}

// ---------- CATEGORIES ----------

export async function listCategories(includeInactive = true): Promise<CategoryNode[]> {
  const db = getDb();
  const rows = includeInactive
    ? await db.select().from(categories).orderBy(categories.level, categories.sortOrder, categories.name)
    : await db
        .select()
        .from(categories)
        .where(eq(categories.isActive, true))
        .orderBy(categories.level, categories.sortOrder, categories.name);
  return rows.map(mapCategory);
}

export async function upsertCategoriesBatch(nodes: CategoryNode[]): Promise<number> {
  if (nodes.length === 0) return 0;
  const db = getDb();
  let count = 0;
  for (let i = 0; i < nodes.length; i += 100) {
    const slice = nodes.slice(i, i + 100);
    await db
      .insert(categories)
      .values(
        slice.map((n) => ({
          id: String(n.id).slice(0, 128),
          parentId: n.parentId || null,
          name: String(n.name || '').trim().slice(0, 100),
          labelId: n.labelId || null,
          slug: String(n.slug || n.id).slice(0, 120),
          level: n.level === 2 ? 2 : n.level === 3 ? 3 : 1,
          isActive: n.isActive !== false,
          sortOrder: Number.isFinite(n.sortOrder) ? Math.round(n.sortOrder) : 0,
          aliases: toStrArr(n.aliases),
          sourceUrl: n.source_url ?? null,
          isPinned: Boolean(n.is_pinned),
          updatedAt: new Date(),
        }))
      )
      .onConflictDoUpdate({
        target: categories.id,
        set: {
          parentId: sql`excluded.parent_id`,
          name: sql`excluded.name`,
          labelId: sql`excluded.label_id`,
          slug: sql`excluded.slug`,
          level: sql`excluded.level`,
          isActive: sql`excluded.is_active`,
          sortOrder: sql`excluded.sort_order`,
          aliases: sql`excluded.aliases`,
          sourceUrl: sql`COALESCE(excluded.source_url, ${categories.sourceUrl})`,
          isPinned: sql`excluded.is_pinned`,
          updatedAt: new Date(),
        },
      });
    count += slice.length;
  }
  return count;
}

export async function createCategory(input: {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  level: 1 | 2 | 3;
  sortOrder: number;
  aliases?: string[];
}): Promise<CategoryNode> {
  const db = getDb();
  const [row] = await db
    .insert(categories)
    .values({
      id: input.id,
      parentId: input.parentId,
      name: input.name.trim().slice(0, 100),
      slug: input.slug.slice(0, 120),
      level: input.level,
      isActive: true,
      sortOrder: input.sortOrder,
      aliases: toStrArr(input.aliases || [input.name.toLowerCase()]),
      updatedAt: new Date(),
    })
    .returning();
  return mapCategory(row);
}

export async function updateCategory(
  id: string,
  patch: { isActive?: boolean; source_url?: string | null; is_pinned?: boolean; name?: string }
): Promise<CategoryNode | null> {
  const db = getDb();
  const [existing] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
  if (!existing) return null;
  const [row] = await db
    .update(categories)
    .set({
      isActive: typeof patch.isActive === 'boolean' ? patch.isActive : existing.isActive,
      sourceUrl: patch.source_url !== undefined ? patch.source_url : existing.sourceUrl,
      isPinned: typeof patch.is_pinned === 'boolean' ? patch.is_pinned : existing.isPinned,
      name: typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 100) : existing.name,
      updatedAt: new Date(),
    })
    .where(eq(categories.id, id))
    .returning();
  return row ? mapCategory(row) : null;
}

export async function deleteCategoriesByIds(ids: string[]): Promise<number> {
  const clean = ids.map((x) => x.trim()).filter(Boolean);
  if (clean.length === 0) return 0;
  const db = getDb();
  const deleted = await db.delete(categories).where(inArray(categories.id, clean)).returning({ id: categories.id });
  return deleted.length;
}

export async function seedDefaultCategories(): Promise<number> {
  const nodes = buildCategoryNodesFromTree(DEFAULT_CATEGORY_TREE, CATEGORY_LABELS_ID);
  return upsertCategoriesBatch(nodes);
}

// ---------- CATALOG SUMMARY & PAGINATION ----------

export interface CatalogQueryParams {
  limit?: number;
  offset?: number;
  cat?: string;
  subcat?: string;
  subsubcat?: string;
  q?: string;
  includeDrafts?: boolean;
}

export async function getCatalogSummary(includeDrafts = false): Promise<{
  content: number;
  products: number;
  keywords: number;
  categories: number;
}> {
  const db = getDb();
  const draftCond = (col: typeof catalogContent.isDraft | typeof catalogProducts.isDraft | typeof catalogKeywords.isDraft) =>
    includeDrafts ? undefined : eq(col, false);
  const [cRow, pRow, kRow, catRow] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(catalogContent).where(draftCond(catalogContent.isDraft)),
    db.select({ n: sql<number>`count(*)::int` }).from(catalogProducts).where(draftCond(catalogProducts.isDraft)),
    db.select({ n: sql<number>`count(*)::int` }).from(catalogKeywords).where(draftCond(catalogKeywords.isDraft)),
    db.select({ n: sql<number>`count(*)::int` }).from(categories).where(eq(categories.isActive, true)),
  ]);
  return {
    content: cRow[0]?.n ?? 0,
    products: pRow[0]?.n ?? 0,
    keywords: kRow[0]?.n ?? 0,
    categories: catRow[0]?.n ?? 0,
  };
}

export async function getPublicSummary(): Promise<{
  counts: { content: number; products: number; keywords: number; categories: number };
  topProducts: Array<{
    id: string;
    name: string;
    cat: string;
    priceIdr: number;
    sold7d: number;
    gmvIdr: number;
    thumb: string;
  }>;
}> {
  const counts = await getCatalogSummary(false);
  const db = getDb();
  const topRows = await db
    .select({
      id: catalogProducts.id,
      name: catalogProducts.name,
      cat: catalogProducts.cat,
      priceIdr: catalogProducts.priceIdr,
      sold7d: catalogProducts.sold7d,
      gmvIdr: catalogProducts.gmvIdr,
      thumb: catalogProducts.thumb,
    })
    .from(catalogProducts)
    .where(and(eq(catalogProducts.isDraft, false), sql`${catalogProducts.thumb} <> ''`))
    .orderBy(desc(catalogProducts.gmvIdr))
    .limit(6);

  return {
    counts,
    topProducts: topRows.map((r) => ({
      id: r.id,
      name: r.name,
      cat: r.cat,
      priceIdr: toNum(r.priceIdr),
      sold7d: toNum(r.sold7d),
      gmvIdr: toNum(r.gmvIdr),
      thumb: r.thumb,
    })),
  };
}

export async function listContent(params: CatalogQueryParams): Promise<{ items: ContentItem[]; total: number; hasMore: boolean }> {
  const db = getDb();
  const limit = Math.max(1, Math.min(200, Number.isFinite(params.limit) ? Math.round(params.limit!) : 60));
  const offset = Math.max(0, Number.isFinite(params.offset) ? Math.round(params.offset!) : 0);
  const conds: SQL[] = [];
  if (!params.includeDrafts) conds.push(eq(catalogContent.isDraft, false));
  if (params.cat) conds.push(eq(catalogContent.cat, params.cat));
  if (params.subcat) conds.push(eq(catalogContent.subcat, params.subcat));
  if (params.subsubcat) conds.push(eq(catalogContent.subsubcat, params.subsubcat));
  if (params.q && params.q.trim()) {
    const pattern = `%${params.q.trim()}%`;
    const searchCond = or(
      ilike(catalogContent.title, pattern),
      ilike(catalogContent.creator, pattern),
      ilike(catalogContent.productName, pattern),
      ilike(catalogContent.id, pattern)
    );
    if (searchCond) conds.push(searchCond);
  }
  const whereClause = conds.length > 0 ? and(...conds) : undefined;
  const [rows, countRows] = await Promise.all([
    db
      .select()
      .from(catalogContent)
      .where(whereClause)
      .orderBy(desc(catalogContent.publishedAt), desc(catalogContent.updatedAt))
      .limit(limit)
      .offset(offset),
    db.select({ n: sql<number>`count(*)::int` }).from(catalogContent).where(whereClause),
  ]);
  const total = countRows[0]?.n ?? 0;
  return { items: rows.map(mapContent), total, hasMore: offset + rows.length < total };
}

export async function listProducts(params: CatalogQueryParams): Promise<{ items: ProductItem[]; total: number; hasMore: boolean }> {
  const db = getDb();
  const limit = Math.max(1, Math.min(200, Number.isFinite(params.limit) ? Math.round(params.limit!) : 60));
  const offset = Math.max(0, Number.isFinite(params.offset) ? Math.round(params.offset!) : 0);
  const conds: SQL[] = [];
  if (!params.includeDrafts) conds.push(eq(catalogProducts.isDraft, false));
  if (params.cat) conds.push(eq(catalogProducts.cat, params.cat));
  if (params.subcat) conds.push(eq(catalogProducts.subcat, params.subcat));
  if (params.subsubcat) conds.push(eq(catalogProducts.subsubcat, params.subsubcat));
  if (params.q && params.q.trim()) {
    const pattern = `%${params.q.trim()}%`;
    const searchCond = or(
      ilike(catalogProducts.name, pattern),
      ilike(catalogProducts.shop, pattern),
      ilike(catalogProducts.id, pattern)
    );
    if (searchCond) conds.push(searchCond);
  }
  const whereClause = conds.length > 0 ? and(...conds) : undefined;
  const [rows, countRows] = await Promise.all([
    db
      .select()
      .from(catalogProducts)
      .where(whereClause)
      .orderBy(desc(catalogProducts.publishedAt), desc(catalogProducts.updatedAt))
      .limit(limit)
      .offset(offset),
    db.select({ n: sql<number>`count(*)::int` }).from(catalogProducts).where(whereClause),
  ]);
  const total = countRows[0]?.n ?? 0;
  return { items: rows.map(mapProduct), total, hasMore: offset + rows.length < total };
}

export async function listKeywords(params: CatalogQueryParams): Promise<{ items: KeywordItem[]; total: number; hasMore: boolean }> {
  const db = getDb();
  const limit = Math.max(1, Math.min(200, Number.isFinite(params.limit) ? Math.round(params.limit!) : 60));
  const offset = Math.max(0, Number.isFinite(params.offset) ? Math.round(params.offset!) : 0);
  const conds: SQL[] = [];
  if (!params.includeDrafts) conds.push(eq(catalogKeywords.isDraft, false));
  if (params.cat) conds.push(eq(catalogKeywords.cat, params.cat));
  if (params.subcat) conds.push(eq(catalogKeywords.subcat, params.subcat));
  if (params.subsubcat) conds.push(eq(catalogKeywords.subsubcat, params.subsubcat));
  if (params.q && params.q.trim()) {
    const pattern = `%${params.q.trim()}%`;
    const searchCond = or(ilike(catalogKeywords.kw, pattern), ilike(catalogKeywords.id, pattern));
    if (searchCond) conds.push(searchCond);
  }
  const whereClause = conds.length > 0 ? and(...conds) : undefined;
  const [rows, countRows] = await Promise.all([
    db
      .select()
      .from(catalogKeywords)
      .where(whereClause)
      .orderBy(desc(catalogKeywords.vol), desc(catalogKeywords.publishedAt))
      .limit(limit)
      .offset(offset),
    db.select({ n: sql<number>`count(*)::int` }).from(catalogKeywords).where(whereClause),
  ]);
  const total = countRows[0]?.n ?? 0;
  return { items: rows.map(mapKeyword), total, hasMore: offset + rows.length < total };
}

export async function findProductById(productId: string): Promise<ProductItem | null> {
  const db = getDb();
  const [row] = await db.select().from(catalogProducts).where(eq(catalogProducts.id, productId)).limit(1);
  return row ? mapProduct(row) : null;
}

export async function findContentById(videoId: string): Promise<ContentItem | null> {
  const db = getDb();
  const [row] = await db.select().from(catalogContent).where(eq(catalogContent.id, videoId)).limit(1);
  return row ? mapContent(row) : null;
}

export async function getExistingIds(section: ImportSection, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const db = getDb();
  const found = new Set<string>();
  const tbl =
    section === 'content' ? catalogContent : section === 'products' ? catalogProducts : catalogKeywords;
  for (let i = 0; i < ids.length; i += 400) {
    const slice = ids.slice(i, i + 400);
    const rows = await db.select({ id: tbl.id }).from(tbl).where(inArray(tbl.id, slice));
    for (const r of rows) found.add(r.id);
  }
  return found;
}

export async function recomputeLinkedVideoCounts(productIds: string[]): Promise<void> {
  const clean = Array.from(new Set(productIds.map((x) => x.trim()).filter(Boolean)));
  if (clean.length === 0) return;
  const db = getDb();
  for (const pid of clean) {
    const [cnt] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(contentProductLinks)
      .where(eq(contentProductLinks.productId, pid));
    await db
      .update(catalogProducts)
      .set({ linkedVideoCount: cnt?.n ?? 0, updatedAt: new Date() })
      .where(eq(catalogProducts.id, pid));
  }
}

export async function upsertContentBatch(
  items: Array<Record<string, unknown>>,
  opts: { batchId?: string; source?: string } = {}
): Promise<{ inserted: number; updated: number; linkedProductIds: string[] }> {
  if (items.length === 0) return { inserted: 0, updated: 0, linkedProductIds: [] };
  const db = getDb();
  const ids = items.map((r) => String(r.id || '').trim()).filter(Boolean);
  const existing = await getExistingIds('content', ids);
  const todayIso = new Date().toISOString().slice(0, 10);
  const linkedProductIds: string[] = [];
  let inserted = 0;
  let updated = 0;

  try {
    for (let i = 0; i < items.length; i += 100) {
      const slice = items.slice(i, i + 100).filter((r) => String(r.id || '').trim());
      if (slice.length === 0) continue;
      await db.transaction(async (tx) => {
        for (const r of slice) {
          const id = String(r.id).trim();
          const pids = Array.from(
            new Set([
              ...toStrArr(r.productIds),
              ...(r.productId ? [String(r.productId).trim()] : []),
            ].filter(Boolean))
          );
          const isNew = !existing.has(id);
          if (isNew) inserted += 1;
          else updated += 1;

          await tx
            .insert(catalogContent)
            .values({
              id,
              title: String(r.title || '').slice(0, 300),
              productName: String(r.productName || '').slice(0, 300),
              creator: String(r.creator || '').slice(0, 120),
              handle: String(r.handle || '').slice(0, 120),
              cat: String(r.cat || 'Lainnya').slice(0, 100),
              subcat: String(r.subcat || 'Umum').slice(0, 100),
              subsubcat: r.subsubcat ? String(r.subsubcat).slice(0, 100) : null,
              country: String(r.country || 'ID').slice(0, 16),
              priceIdr: Math.max(0, Math.round(toNum(r.priceIdr))),
              sold: Math.max(0, Math.round(toNum(r.sold))),
              views: Math.max(0, Math.round(toNum(r.views))),
              likes: Math.max(0, Math.round(toNum(r.likes))),
              comments: Math.max(0, Math.round(toNum(r.comments))),
              shares: Math.max(0, Math.round(toNum(r.shares))),
              durationSec: Math.max(0, Math.round(toNum(r.durationSec))),
              durationLabel: String(r.durationLabel || '—').slice(0, 24),
              publishedAt: String(r.publishedAt || todayIso).slice(0, 32),
              thumb: String(r.thumb || '').slice(0, 1000),
              thumbCandidates: toStrArr(r.thumbCandidates),
              videoUrl: String(r.videoUrl || `https://www.tiktok.com/@_/video/${id}`).slice(0, 1000),
              shopUrl: String(r.shopUrl || '').slice(0, 1000),
              productUrl: r.productUrl ? String(r.productUrl).slice(0, 1000) : null,
              productId: pids[0] || null,
              productIds: pids,
              productCount: pids.length,
              musicTitle: r.musicTitle ? String(r.musicTitle).slice(0, 200) : null,
              gmvIdr: String(Math.max(0, Math.round(toNum(r.gmvIdr)))),
              engagementRate: String(Math.max(0, toNum(r.engagementRate))),
              badge: r.badge ? String(r.badge).slice(0, 80) : null,
              isAd: Boolean(r.isAd),
              mediaStatus: toMediaStatus(r.mediaStatus),
              checkStatus: toCheckStatus(r.checkStatus),
              checkedAt: r.checkedAt ? String(r.checkedAt) : null,
              checkError: r.checkError ? String(r.checkError).slice(0, 500) : null,
              sourceKind: r.sourceKind ? String(r.sourceKind) : null,
              missingFields: toStrArr(r.missingFields),
              enrichedAt: r.enrichedAt ? String(r.enrichedAt) : null,
              tags: toStrArr(r.tags),
              dataSource: toDataSource(r.dataSource),
              verificationStatus: toVerificationStatus(r.verificationStatus),
              isDraft: Boolean(r.isDraft),
              periodDays: toPeriodDays(r.periodDays) ?? null,
              capturedOn: r.capturedOn ? String(r.capturedOn).slice(0, 32) : todayIso,
              importBatchId: opts.batchId || (r.importBatchId ? String(r.importBatchId) : null),
              rawPayload: r,
              schemaVersion: 4,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: catalogContent.id,
              set: {
                title: sql`CASE WHEN excluded.title <> '' THEN excluded.title ELSE ${catalogContent.title} END`,
                productName: sql`CASE WHEN excluded.product_name <> '' THEN excluded.product_name ELSE ${catalogContent.productName} END`,
                creator: sql`CASE WHEN excluded.creator <> '' THEN excluded.creator ELSE ${catalogContent.creator} END`,
                handle: sql`CASE WHEN excluded.handle <> '' THEN excluded.handle ELSE ${catalogContent.handle} END`,
                cat: sql`CASE WHEN excluded.cat <> 'Lainnya' THEN excluded.cat ELSE ${catalogContent.cat} END`,
                subcat: sql`CASE WHEN excluded.subcat <> 'Umum' THEN excluded.subcat ELSE ${catalogContent.subcat} END`,
                subsubcat: sql`COALESCE(excluded.subsubcat, ${catalogContent.subsubcat})`,
                country: sql`CASE WHEN excluded.country <> '' THEN excluded.country ELSE ${catalogContent.country} END`,
                priceIdr: sql`CASE WHEN excluded.price_idr > 0 THEN excluded.price_idr ELSE ${catalogContent.priceIdr} END`,
                sold: sql`GREATEST(excluded.sold, ${catalogContent.sold})`,
                views: sql`GREATEST(excluded.views, ${catalogContent.views})`,
                likes: sql`GREATEST(excluded.likes, ${catalogContent.likes})`,
                comments: sql`GREATEST(excluded.comments, ${catalogContent.comments})`,
                shares: sql`GREATEST(excluded.shares, ${catalogContent.shares})`,
                durationSec: sql`CASE WHEN excluded.duration_sec > 0 THEN excluded.duration_sec ELSE ${catalogContent.durationSec} END`,
                durationLabel: sql`CASE WHEN excluded.duration_label <> '—' THEN excluded.duration_label ELSE ${catalogContent.durationLabel} END`,
                publishedAt: sql`CASE WHEN excluded.published_at <> '' THEN excluded.published_at ELSE ${catalogContent.publishedAt} END`,
                gmvIdr: sql`GREATEST(excluded.gmv_idr::numeric, ${catalogContent.gmvIdr}::numeric)::numeric(22,0)`,
                engagementRate: sql`CASE WHEN excluded.engagement_rate::numeric > 0 THEN excluded.engagement_rate::numeric ELSE ${catalogContent.engagementRate}::numeric END`,
                thumb: sql`CASE WHEN excluded.thumb <> '' THEN excluded.thumb ELSE ${catalogContent.thumb} END`,
                thumbCandidates: sql`(SELECT COALESCE(jsonb_agg(DISTINCT val), '[]'::jsonb) FROM jsonb_array_elements_text(${catalogContent.thumbCandidates} || excluded.thumb_candidates) AS val)`,
                videoUrl: sql`CASE WHEN excluded.video_url <> '' THEN excluded.video_url ELSE ${catalogContent.videoUrl} END`,
                shopUrl: sql`CASE WHEN excluded.shop_url <> '' THEN excluded.shop_url ELSE ${catalogContent.shopUrl} END`,
                productUrl: sql`COALESCE(excluded.product_url, ${catalogContent.productUrl})`,
                musicTitle: sql`COALESCE(excluded.music_title, ${catalogContent.musicTitle})`,
                badge: sql`COALESCE(excluded.badge, ${catalogContent.badge})`,
                isAd: sql`excluded.is_ad OR ${catalogContent.isAd}`,
                tags: sql`(SELECT COALESCE(jsonb_agg(DISTINCT val), '[]'::jsonb) FROM jsonb_array_elements_text(${catalogContent.tags} || excluded.tags) AS val)`,
                productId: sql`COALESCE(excluded.product_id, ${catalogContent.productId})`,
                productIds: sql`(SELECT COALESCE(jsonb_agg(DISTINCT val), '[]'::jsonb) FROM jsonb_array_elements_text(${catalogContent.productIds} || excluded.product_ids) AS val)`,
                productCount: sql`(SELECT COUNT(DISTINCT val)::int FROM jsonb_array_elements_text(${catalogContent.productIds} || excluded.product_ids) AS val)`,
                mediaStatus: sql`CASE WHEN excluded.thumb <> '' THEN excluded.media_status ELSE ${catalogContent.mediaStatus} END`,
                checkStatus: sql`CASE WHEN excluded.check_status IN ('verified','partial') THEN excluded.check_status ELSE ${catalogContent.checkStatus} END`,
                isDraft: sql`excluded.is_draft`,
                importBatchId: sql`COALESCE(excluded.import_batch_id, ${catalogContent.importBatchId})`,
                updatedAt: new Date(),
              },
            });

          for (const pid of pids) {
            linkedProductIds.push(pid);
            await tx
              .insert(contentProductLinks)
              .values({ videoId: id, productId: pid, source: opts.source || 'import' })
              .onConflictDoNothing();
          }
        }
      });
    }
    return { inserted, updated, linkedProductIds: Array.from(new Set(linkedProductIds)) };
  } catch (err) {
    throw sanitizeDbError(err, 'Gagal menyimpan batch konten ke Cloud SQL.');
  }
}

export async function upsertProductsBatch(
  items: Array<Record<string, unknown>>,
  opts: { batchId?: string } = {}
): Promise<{ inserted: number; updated: number }> {
  if (items.length === 0) return { inserted: 0, updated: 0 };
  const db = getDb();
  const ids = items.map((r) => String(r.id || '').trim()).filter(Boolean);
  const existing = await getExistingIds('products', ids);
  const todayIso = new Date().toISOString().slice(0, 10);
  let inserted = 0;
  let updated = 0;

  try {
    for (let i = 0; i < items.length; i += 100) {
      const slice = items.slice(i, i + 100).filter((r) => String(r.id || '').trim());
      if (slice.length === 0) continue;
      await db.transaction(async (tx) => {
        for (const r of slice) {
          const id = String(r.id).trim();
          const isNew = !existing.has(id);
          if (isNew) inserted += 1;
          else updated += 1;

          const priceIdr = Math.max(0, Math.round(toNum(r.priceIdr)));
          const sold7d = Math.max(0, Math.round(toNum(r.sold7d)));
          const gmvIdr = Math.max(0, Math.round(toNum(r.gmvIdr)));
          const commPct = Math.max(0, toNum(r.commPct));
          const capturedOn = r.capturedOn ? String(r.capturedOn).slice(0, 32) : todayIso;

          if (!isNew) {
            await tx
              .insert(catalogSnapshots)
              .values({
                entityType: 'products',
                entityId: id,
                capturedOn,
                metrics: { priceIdr, sold7d, gmvIdr, commPct, rating: toNum(r.rating), reviewCount: toNum(r.reviewCount) },
                importBatchId: opts.batchId || null,
                updatedAt: new Date(),
              })
              .onConflictDoNothing();
          }

          await tx
            .insert(catalogProducts)
            .values({
              id,
              name: String(r.name || '').slice(0, 300),
              shop: String(r.shop || '').slice(0, 150),
              cat: String(r.cat || 'Lainnya').slice(0, 100),
              subcat: String(r.subcat || 'Umum').slice(0, 100),
              subsubcat: r.subsubcat ? String(r.subsubcat).slice(0, 100) : null,
              publishedAt: String(r.publishedAt || todayIso).slice(0, 32),
              country: String(r.country || 'ID').slice(0, 16),
              priceIdr,
              commPct: String(commPct),
              sold7d,
              gmvIdr: String(gmvIdr),
              estCommissionIdr: Math.max(0, Math.round(toNum(r.estCommissionIdr))),
              conversionRate: r.conversionRate !== undefined ? String(toNum(r.conversionRate)) : null,
              likes: Math.max(0, Math.round(toNum(r.likes))),
              rating: String(Math.max(0, toNum(r.rating))),
              reviewCount: Math.max(0, Math.round(toNum(r.reviewCount))),
              shopLocation: r.shopLocation ? String(r.shopLocation).slice(0, 100) : null,
              thumb: String(r.thumb || '').slice(0, 1000),
              thumbCandidates: toStrArr(r.thumbCandidates),
              shopUrl: r.shopUrl ? String(r.shopUrl).slice(0, 1000) : `https://shop-id.tokopedia.com/pdp/${id}`,
              productUrl: r.productUrl ? String(r.productUrl).slice(0, 1000) : `https://shop-id.tokopedia.com/pdp/${id}`,
              badge: r.badge ? String(r.badge).slice(0, 80) : null,
              mediaStatus: toMediaStatus(r.mediaStatus),
              checkStatus: toCheckStatus(r.checkStatus),
              checkedAt: r.checkedAt ? String(r.checkedAt) : null,
              checkError: r.checkError ? String(r.checkError).slice(0, 500) : null,
              sourceKind: r.sourceKind ? String(r.sourceKind) : null,
              missingFields: toStrArr(r.missingFields),
              enrichedAt: r.enrichedAt ? String(r.enrichedAt) : null,
              tags: toStrArr(r.tags),
              dataSource: toDataSource(r.dataSource),
              verificationStatus: toVerificationStatus(r.verificationStatus),
              isDraft: Boolean(r.isDraft),
              periodDays: toPeriodDays(r.periodDays) ?? null,
              capturedOn,
              importBatchId: opts.batchId || (r.importBatchId ? String(r.importBatchId) : null),
              rawPayload: r,
              schemaVersion: 4,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: catalogProducts.id,
              set: {
                name: sql`CASE WHEN excluded.name <> '' THEN excluded.name ELSE ${catalogProducts.name} END`,
                shop: sql`CASE WHEN excluded.shop <> '' THEN excluded.shop ELSE ${catalogProducts.shop} END`,
                cat: sql`CASE WHEN excluded.cat <> 'Lainnya' THEN excluded.cat ELSE ${catalogProducts.cat} END`,
                subcat: sql`CASE WHEN excluded.subcat <> 'Umum' THEN excluded.subcat ELSE ${catalogProducts.subcat} END`,
                subsubcat: sql`COALESCE(excluded.subsubcat, ${catalogProducts.subsubcat})`,
                country: sql`CASE WHEN excluded.country <> '' THEN excluded.country ELSE ${catalogProducts.country} END`,
                publishedAt: sql`CASE WHEN excluded.published_at <> '' THEN excluded.published_at ELSE ${catalogProducts.publishedAt} END`,
                priceIdr: sql`CASE WHEN excluded.price_idr > 0 THEN excluded.price_idr ELSE ${catalogProducts.priceIdr} END`,
                commPct: sql`CASE WHEN excluded.comm_pct::numeric > 0 THEN excluded.comm_pct::numeric ELSE ${catalogProducts.commPct}::numeric END`,
                estCommissionIdr: sql`CASE WHEN excluded.est_commission_idr > 0 THEN excluded.est_commission_idr ELSE ${catalogProducts.estCommissionIdr} END`,
                sold7d: sql`GREATEST(excluded.sold_7d, ${catalogProducts.sold7d})`,
                gmvIdr: sql`GREATEST(excluded.gmv_idr::numeric, ${catalogProducts.gmvIdr}::numeric)::numeric(22,0)`,
                likes: sql`GREATEST(excluded.likes, ${catalogProducts.likes})`,
                rating: sql`CASE WHEN excluded.rating::numeric > 0 THEN excluded.rating::numeric ELSE ${catalogProducts.rating}::numeric END`,
                reviewCount: sql`GREATEST(excluded.review_count, ${catalogProducts.reviewCount})`,
                shopLocation: sql`COALESCE(excluded.shop_location, ${catalogProducts.shopLocation})`,
                thumb: sql`CASE WHEN excluded.thumb <> '' THEN excluded.thumb ELSE ${catalogProducts.thumb} END`,
                thumbCandidates: sql`(SELECT COALESCE(jsonb_agg(DISTINCT val), '[]'::jsonb) FROM jsonb_array_elements_text(${catalogProducts.thumbCandidates} || excluded.thumb_candidates) AS val)`,
                shopUrl: sql`COALESCE(NULLIF(excluded.shop_url, ''), ${catalogProducts.shopUrl})`,
                productUrl: sql`COALESCE(NULLIF(excluded.product_url, ''), ${catalogProducts.productUrl})`,
                badge: sql`COALESCE(excluded.badge, ${catalogProducts.badge})`,
                tags: sql`(SELECT COALESCE(jsonb_agg(DISTINCT val), '[]'::jsonb) FROM jsonb_array_elements_text(${catalogProducts.tags} || excluded.tags) AS val)`,
                mediaStatus: sql`CASE WHEN excluded.thumb <> '' THEN excluded.media_status ELSE ${catalogProducts.mediaStatus} END`,
                checkStatus: sql`CASE WHEN excluded.check_status IN ('verified','partial') THEN excluded.check_status ELSE ${catalogProducts.checkStatus} END`,
                isDraft: sql`excluded.is_draft`,
                importBatchId: sql`COALESCE(excluded.import_batch_id, ${catalogProducts.importBatchId})`,
                updatedAt: new Date(),
              },
            });
        }
      });
    }
    return { inserted, updated };
  } catch (err) {
    throw sanitizeDbError(err, 'Gagal menyimpan batch produk ke Cloud SQL.');
  }
}

export async function upsertKeywordsBatch(
  items: Array<Record<string, unknown>>,
  opts: { batchId?: string } = {}
): Promise<{ inserted: number; updated: number }> {
  if (items.length === 0) return { inserted: 0, updated: 0 };
  const db = getDb();
  const ids = items.map((r) => String(r.id || '').trim()).filter(Boolean);
  const existing = await getExistingIds('keywords', ids);
  const todayIso = new Date().toISOString().slice(0, 10);
  let inserted = 0;
  let updated = 0;

  try {
    for (let i = 0; i < items.length; i += 100) {
      const slice = items.slice(i, i + 100).filter((r) => String(r.id || '').trim());
      if (slice.length === 0) continue;
      await db.transaction(async (tx) => {
        for (const r of slice) {
          const id = String(r.id).trim();
          const isNew = !existing.has(id);
          if (isNew) inserted += 1;
          else updated += 1;
          const capturedOn = r.capturedOn ? String(r.capturedOn).slice(0, 32) : todayIso;
          const vol = Math.max(0, Math.round(toNum(r.vol)));
          const sales = Math.max(0, Math.round(toNum(r.sales)));
          const growth = toNum(r.growth);
          const comp = toComp(r.comp);

          if (!isNew) {
            await tx
              .insert(catalogSnapshots)
              .values({
                entityType: 'keywords',
                entityId: id,
                capturedOn,
                metrics: { vol, sales, growth, comp },
                importBatchId: opts.batchId || null,
                updatedAt: new Date(),
              })
              .onConflictDoNothing();
          }

          await tx
            .insert(catalogKeywords)
            .values({
              id,
              kw: String(r.kw || '').slice(0, 200),
              cat: String(r.cat || 'Lainnya').slice(0, 100),
              subcat: String(r.subcat || 'Umum').slice(0, 100),
              subsubcat: r.subsubcat ? String(r.subsubcat).slice(0, 100) : null,
              vol,
              sales,
              growth: String(growth),
              comp,
              publishedAt: String(r.publishedAt || todayIso).slice(0, 32),
              peak: String(r.peak || capturedOn.slice(0, 7)).slice(0, 64),
              windowLabel: String(r.windowLabel || '30 hari').slice(0, 64),
              thumb: String(r.thumb || '').slice(0, 1000),
              thumbCandidates: toStrArr(r.thumbCandidates),
              likes: Math.max(0, Math.round(toNum(r.likes))),
              cpcIdr: r.cpcIdr !== undefined && r.cpcIdr !== null ? Math.max(0, Math.round(toNum(r.cpcIdr))) : null,
              searchIntent: toSearchIntent(r.searchIntent) || null,
              bars: Array.isArray(r.bars) ? r.bars.map((x) => toNum(x)) : [],
              related: toStrArr(r.related),
              productIds: toStrArr(r.productIds),
              tags: toStrArr(r.tags),
              missingFields: toStrArr(r.missingFields),
              mediaStatus: toMediaStatus(r.mediaStatus),
              enrichedAt: r.enrichedAt ? String(r.enrichedAt) : null,
              dataSource: toDataSource(r.dataSource),
              verificationStatus: toVerificationStatus(r.verificationStatus),
              isDraft: Boolean(r.isDraft),
              periodDays: toPeriodDays(r.periodDays) ?? null,
              capturedOn,
              importBatchId: opts.batchId || (r.importBatchId ? String(r.importBatchId) : null),
              rawPayload: r,
              schemaVersion: 4,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: catalogKeywords.id,
              set: {
                kw: sql`CASE WHEN excluded.kw <> '' THEN excluded.kw ELSE ${catalogKeywords.kw} END`,
                cat: sql`CASE WHEN excluded.cat <> 'Lainnya' THEN excluded.cat ELSE ${catalogKeywords.cat} END`,
                subcat: sql`CASE WHEN excluded.subcat <> 'Umum' THEN excluded.subcat ELSE ${catalogKeywords.subcat} END`,
                subsubcat: sql`COALESCE(excluded.subsubcat, ${catalogKeywords.subsubcat})`,
                vol: sql`GREATEST(excluded.vol, ${catalogKeywords.vol})`,
                sales: sql`GREATEST(excluded.sales, ${catalogKeywords.sales})`,
                growth: sql`excluded.growth::numeric`,
                comp: sql`excluded.comp`,
                publishedAt: sql`CASE WHEN excluded.published_at <> '' THEN excluded.published_at ELSE ${catalogKeywords.publishedAt} END`,
                peak: sql`CASE WHEN excluded.peak <> '' THEN excluded.peak ELSE ${catalogKeywords.peak} END`,
                windowLabel: sql`CASE WHEN excluded.window_label <> '' THEN excluded.window_label ELSE ${catalogKeywords.windowLabel} END`,
                thumb: sql`CASE WHEN excluded.thumb <> '' THEN excluded.thumb ELSE ${catalogKeywords.thumb} END`,
                cpcIdr: sql`COALESCE(excluded.cpc_idr, ${catalogKeywords.cpcIdr})`,
                searchIntent: sql`COALESCE(excluded.search_intent, ${catalogKeywords.searchIntent})`,
                bars: sql`CASE WHEN jsonb_array_length(excluded.bars) > 0 THEN excluded.bars ELSE ${catalogKeywords.bars} END`,
                related: sql`(SELECT COALESCE(jsonb_agg(DISTINCT val), '[]'::jsonb) FROM jsonb_array_elements_text(${catalogKeywords.related} || excluded.related) AS val)`,
                tags: sql`(SELECT COALESCE(jsonb_agg(DISTINCT val), '[]'::jsonb) FROM jsonb_array_elements_text(${catalogKeywords.tags} || excluded.tags) AS val)`,
                isDraft: sql`excluded.is_draft`,
                importBatchId: sql`COALESCE(excluded.import_batch_id, ${catalogKeywords.importBatchId})`,
                updatedAt: new Date(),
              },
            });
        }
      });
    }
    return { inserted, updated };
  } catch (err) {
    throw sanitizeDbError(err, 'Gagal menyimpan batch keyword ke Cloud SQL.');
  }
}

export async function deleteCatalogItem(section: ImportSection, id: string): Promise<boolean> {
  const db = getDb();
  if (section === 'content') {
    await db.delete(contentProductLinks).where(eq(contentProductLinks.videoId, id));
    const [del] = await db.delete(catalogContent).where(eq(catalogContent.id, id)).returning({ id: catalogContent.id });
    return Boolean(del);
  }
  if (section === 'products') {
    await db.delete(contentProductLinks).where(eq(contentProductLinks.productId, id));
    const [del] = await db.delete(catalogProducts).where(eq(catalogProducts.id, id)).returning({ id: catalogProducts.id });
    return Boolean(del);
  }
  const [del] = await db.delete(catalogKeywords).where(eq(catalogKeywords.id, id)).returning({ id: catalogKeywords.id });
  return Boolean(del);
}

export async function rollbackCatalogByBatchId(batchId: string): Promise<{
  content: number;
  products: number;
  keywords: number;
}> {
  const clean = String(batchId || '').trim();
  if (!clean) return { content: 0, products: 0, keywords: 0 };
  const db = getDb();
  const [delContent, delProducts, delKeywords] = await Promise.all([
    db.delete(catalogContent).where(eq(catalogContent.importBatchId, clean)).returning({ id: catalogContent.id }),
    db.delete(catalogProducts).where(eq(catalogProducts.importBatchId, clean)).returning({ id: catalogProducts.id }),
    db.delete(catalogKeywords).where(eq(catalogKeywords.importBatchId, clean)).returning({ id: catalogKeywords.id }),
  ]);
  const videoIds = delContent.map((r) => r.id);
  const productIds = delProducts.map((r) => r.id);
  const deletedProdSet = new Set(productIds);
  const affectedProductIds: string[] = [];
  if (videoIds.length > 0) {
    const linked = await db
      .select({ productId: contentProductLinks.productId })
      .from(contentProductLinks)
      .where(inArray(contentProductLinks.videoId, videoIds));
    for (const l of linked) {
      if (!deletedProdSet.has(l.productId)) affectedProductIds.push(l.productId);
    }
    await db.delete(contentProductLinks).where(inArray(contentProductLinks.videoId, videoIds));
  }
  if (productIds.length > 0) {
    await db.delete(contentProductLinks).where(inArray(contentProductLinks.productId, productIds));
  }
  if (affectedProductIds.length > 0) {
    await recomputeLinkedVideoCounts(affectedProductIds);
  }
  return {
    content: delContent.length,
    products: delProducts.length,
    keywords: delKeywords.length,
  };
}

// ---------- IMPORT BATCH AUDIT ----------

export async function recordImportBatch(
  batch: Omit<ImportBatchRecord, 'createdAt' | 'updatedAt'> & { queuedJobsCount?: number; createdByUid?: string },
  rows: Array<{
    rowIndex: number;
    section: ImportSection;
    entityId?: string;
    outcome: ImportRowOutcome;
    sourcePath?: string;
    reason?: string;
    missingFields?: string[];
  }>
): Promise<ImportHistoryRecord> {
  const db = getDb();
  await db.insert(importBatches).values({
    id: batch.id,
    source: batch.source,
    format: batch.format,
    status: batch.status,
    totalRows: batch.totalRows,
    insertedCount: batch.insertedCount,
    updatedCount: batch.updatedCount,
    duplicateVideoCount: batch.duplicateVideoCount,
    mergedLinksCount: batch.mergedLinksCount,
    invalidCount: batch.invalidCount,
    queuedJobsCount: batch.queuedJobsCount ?? 0,
    sectionCounts: batch.sectionCounts,
    actor: batch.actor,
    note: batch.note || '',
    createdByUid: batch.createdByUid || null,
  });

  for (let i = 0; i < rows.length; i += 200) {
    const slice = rows.slice(i, i + 200);
    await db.insert(importBatchRows).values(
      slice.map((r) => ({
        batchId: batch.id,
        rowIndex: r.rowIndex,
        section: r.section,
        entityId: String(r.entityId || '').slice(0, 128),
        outcome: r.outcome,
        sourcePath: String(r.sourcePath || '').slice(0, 200),
        reason: String(r.reason || '').slice(0, 500),
        missingFields: toStrArr(r.missingFields),
      }))
    );
  }

  const dominant: ImportSection =
    batch.sectionCounts.products > batch.sectionCounts.content &&
    batch.sectionCounts.products >= batch.sectionCounts.keywords
      ? 'products'
      : batch.sectionCounts.keywords > batch.sectionCounts.content
      ? 'keywords'
      : 'content';

  const summary =
    batch.note ||
    `${batch.insertedCount} baru, ${batch.updatedCount} diperbarui, ${batch.duplicateVideoCount + batch.invalidCount} dilewati`;

  return {
    id: batch.id,
    section: dominant,
    format: batch.format,
    totalRows: batch.totalRows,
    inserted: batch.insertedCount,
    updated: batch.updatedCount,
    skipped: batch.duplicateVideoCount + batch.invalidCount,
    createdAt: new Date().toISOString(),
    actor: batch.actor,
    summary,
  };
}

export async function listImportHistory(limit = 40): Promise<ImportHistoryRecord[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(importBatches)
    .orderBy(desc(importBatches.createdAt))
    .limit(Math.max(1, Math.min(200, limit)));
  return rows.map((b) => {
    const sc = b.sectionCounts || { content: 0, products: 0, keywords: 0 };
    const dominant: ImportSection =
      sc.products > sc.content && sc.products >= sc.keywords
        ? 'products'
        : sc.keywords > sc.content
        ? 'keywords'
        : 'content';
    return {
      id: b.id,
      section: dominant,
      format: b.format === 'csv' || b.format === 'tsv' ? b.format : 'json',
      totalRows: b.totalRows,
      inserted: b.insertedCount,
      updated: b.updatedCount,
      skipped: b.duplicateVideoCount + b.invalidCount,
      createdAt: b.createdAt.toISOString(),
      actor: b.actor,
      summary:
        b.note ||
        `${b.insertedCount} baru, ${b.updatedCount} diperbarui, ${b.duplicateVideoCount + b.invalidCount} dilewati`,
    };
  });
}

export async function getImportBatchRows(
  batchId: string,
  opts: { outcome?: string; limit?: number; offset?: number } = {}
): Promise<ImportBatchRowRecord[]> {
  const db = getDb();
  const conds: SQL[] = [eq(importBatchRows.batchId, batchId)];
  if (opts.outcome) conds.push(eq(importBatchRows.outcome, opts.outcome));
  const rows = await db
    .select()
    .from(importBatchRows)
    .where(and(...conds))
    .orderBy(importBatchRows.rowIndex)
    .limit(Math.max(1, Math.min(500, opts.limit ?? 200)))
    .offset(Math.max(0, opts.offset ?? 0));
  return rows.map((r) => ({
    rowIndex: r.rowIndex,
    section: r.section === 'products' || r.section === 'keywords' ? r.section : 'content',
    entityId: r.entityId,
    outcome: r.outcome as ImportRowOutcome,
    sourcePath: r.sourcePath,
    reason: r.reason,
    missingFields: toStrArr(r.missingFields),
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function exportFullBackup(): Promise<Record<string, unknown>> {
  const db = getDb();
  const [cats, cont, prods, kws] = await Promise.all([
    db.select().from(categories),
    db.select().from(catalogContent),
    db.select().from(catalogProducts),
    db.select().from(catalogKeywords),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    backend: 'cloudsql-postgresql',
    categories: cats.map(mapCategory),
    content: cont.map(mapContent),
    products: prods.map(mapProduct),
    keywords: kws.map(mapKeyword),
  };
}

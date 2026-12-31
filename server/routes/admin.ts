import crypto from 'node:crypto';
import { Router } from 'express';
import {
  bumpSyncVersion,
  createClientKey,
  deleteClientKey,
  getGlobalSettings,
  listClientKeys,
  regenerateClientKey,
  updateClientKey,
  updateGlobalSettings,
} from '../../src/db/auth-repo.ts';
import {
  createCategory,
  deleteCatalogItem,
  deleteCategoriesByIds,
  exportFullBackup,
  getExistingIds,
  getImportBatchRows,
  listCategories,
  listImportHistory,
  recomputeLinkedVideoCounts,
  recordImportBatch,
  rollbackCatalogByBatchId,
  seedDefaultCategories,
  updateCategory,
  upsertCategoriesBatch,
  upsertContentBatch,
  upsertKeywordsBatch,
  upsertProductsBatch,
} from '../../src/db/catalog-repo.ts';
import { listCheckJobsAndStats, runCheckJobAction } from '../../src/db/jobs-repo.ts';
import {
  createPromptBatchRecord,
  createPromptRuns,
  createPromptTemplate,
  duplicatePromptTemplate,
  getPromptBatchById,
  getPromptGeneratorState,
  markPromptBatchRolledBack,
  updatePromptRunStatus,
  updatePromptSettings,
  updatePromptTemplate,
} from '../../src/db/prompts-repo.ts';
import { updateServiceRequestAdmin } from '../../src/db/workspace-repo.ts';
import { normalizeAndValidateMultiSectionImport } from '../../src/lib/import-engine.ts';
import { slugifyCategory } from '../../src/lib/format.ts';
import type {
  CategoryNode,
  ImportRowOutcome,
  ImportSection,
  PromptDataType,
  PromptGeneratorSettings,
  ServiceRequestItem,
} from '../../src/types.ts';
import { noStoreMiddleware, requireAdmin, type AuthedRequest } from '../auth.ts';
import { enqueueAndWakeCheckJobs, wakeCheckWorker } from '../check-worker.ts';
import { emitSyncEvent } from '../events.ts';

export function createAdminRouter(): Router {
  const router = Router();
  router.use(noStoreMiddleware, requireAdmin);

  // ---------- CLIENT SECRET KEYS ----------
  router.get('/users', async (_req, res) => {
    try {
      const clients = await listClientKeys();
      res.json({ ok: true, clients });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat client keys.' });
    }
  });

  router.post('/users', async (req, res) => {
    try {
      const result = await createClientKey({
        name: String(req.body?.name ?? ''),
        plan: String(req.body?.plan ?? 'Agency Pro'),
        durationDays: Number(req.body?.durationDays ?? 30),
        customKey: req.body?.customKey ? String(req.body.customKey) : undefined,
        note: req.body?.note ? String(req.body.note) : undefined,
      });
      if (!result.ok) {
        res.status(400).json({ ok: false, error: result.error });
        return;
      }
      await bumpSyncVersion();
      emitSyncEvent({ type: 'admin_updated', scope: 'clients' });
      res.status(201).json({ ok: true, client: result.client });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal membuat Secret Key.' });
    }
  });

  router.patch('/users/:id', async (req, res) => {
    try {
      const client = await updateClientKey(String(req.params.id), {
        toggleStatus: Boolean(req.body?.toggleStatus),
        status: req.body?.status === 'active' || req.body?.status === 'revoked' ? req.body.status : undefined,
        addDays: typeof req.body?.addDays === 'number' ? req.body.addDays : undefined,
        unbindUser: Boolean(req.body?.unbindUser),
        name: req.body?.name ? String(req.body.name) : undefined,
        plan: req.body?.plan ? String(req.body.plan) : undefined,
      });
      if (!client) {
        res.status(404).json({ ok: false, error: 'Secret Key tidak ditemukan.' });
        return;
      }
      await bumpSyncVersion();
      emitSyncEvent({ type: 'admin_updated', scope: 'clients' });
      if (client.status === 'Nonaktif' || req.body?.unbindUser) {
        emitSyncEvent({ type: 'session_invalidated', reason: 'Secret Key dinonaktifkan atau dilepas.' });
      }
      res.json({ ok: true, client });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memperbarui Secret Key.' });
    }
  });

  router.post('/users/:id/regenerate-key', async (req, res) => {
    try {
      const next = await regenerateClientKey(String(req.params.id));
      if (!next) {
        res.status(404).json({ ok: false, error: 'Secret Key tidak ditemukan.' });
        return;
      }
      await bumpSyncVersion();
      emitSyncEvent({ type: 'admin_updated', scope: 'clients' });
      if (next.invalidatedUid) {
        emitSyncEvent({ type: 'session_invalidated', reason: 'Secret Key diganti oleh Administrator.' });
      }
      res.json({ ok: true, client: next.client });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal mengganti Secret Key.' });
    }
  });

  router.delete('/users/:id', async (req, res) => {
    try {
      const del = await deleteClientKey(String(req.params.id));
      if (!del.deleted) {
        res.status(404).json({ ok: false, error: 'Secret Key tidak ditemukan.' });
        return;
      }
      await bumpSyncVersion();
      emitSyncEvent({ type: 'admin_updated', scope: 'clients' });
      if (del.invalidatedUid) {
        emitSyncEvent({ type: 'session_invalidated', reason: 'Secret Key dihapus oleh Administrator.' });
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menghapus Secret Key.' });
    }
  });

  // ---------- SETTINGS & REQUESTS ----------
  router.get('/settings', async (_req, res) => {
    try {
      const data = await getGlobalSettings();
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat pengaturan.' });
    }
  });

  router.patch('/settings', async (req, res) => {
    try {
      const updated = await updateGlobalSettings(req.body || {});
      emitSyncEvent({ type: 'admin_updated', scope: 'settings', syncVersion: updated.syncVersion });
      res.json({ ok: true, ...updated });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.' });
    }
  });

  router.patch('/requests/:id', async (req, res) => {
    try {
      const request = await updateServiceRequestAdmin(String(req.params.id), {
        status: req.body?.status as ServiceRequestItem['status'] | undefined,
        adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined,
      });
      if (!request) {
        res.status(404).json({ ok: false, error: 'Request tidak ditemukan.' });
        return;
      }
      emitSyncEvent({ type: 'request_updated', scope: 'requests' });
      res.json({ ok: true, request });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memperbarui request.' });
    }
  });

  // ---------- CATEGORIES ----------
  router.post('/categories', async (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const parentId = req.body?.parentId ? String(req.body.parentId).trim() : null;
      if (!name) {
        res.status(400).json({ ok: false, error: 'Nama kategori wajib diisi.' });
        return;
      }
      const existing = await listCategories(true);
      const parent = parentId ? existing.find((c) => c.id === parentId) : null;
      if (parent && parent.level >= 3) {
        res.status(400).json({ ok: false, error: 'Maksimal 3 tingkat kategori (Utama > Subkategori > Sub-subkategori).' });
        return;
      }
      const level: 1 | 2 | 3 = parent ? (parent.level === 1 ? 2 : 3) : 1;
      const slug = slugifyCategory(name);
      const id = parent ? `${parent.id}__${slug}` : `cat_${slug}`;
      const sortOrder = existing.filter((c) => c.parentId === parentId).length + 1;
      const node = await createCategory({ id, parentId, name, slug, level, sortOrder });
      await bumpSyncVersion();
      emitSyncEvent({ type: 'categories_updated', scope: 'categories' });
      res.status(201).json({ ok: true, node });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menambah kategori.' });
    }
  });

  router.patch('/categories/:id', async (req, res) => {
    try {
      const node = await updateCategory(String(req.params.id), {
        isActive: typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined,
        source_url: req.body?.source_url !== undefined ? (req.body.source_url ? String(req.body.source_url) : null) : undefined,
        is_pinned: typeof req.body?.is_pinned === 'boolean' ? req.body.is_pinned : undefined,
        name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      });
      if (!node) {
        res.status(404).json({ ok: false, error: 'Kategori tidak ditemukan.' });
        return;
      }
      await bumpSyncVersion();
      emitSyncEvent({ type: 'categories_updated', scope: 'categories' });
      res.json({ ok: true, node });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal mengubah kategori.' });
    }
  });

  router.post('/categories/seed', async (_req, res) => {
    try {
      const count = await seedDefaultCategories();
      await bumpSyncVersion();
      emitSyncEvent({ type: 'categories_updated', scope: 'categories' });
      res.json({ ok: true, count });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menyinkronkan kategori bawaan.' });
    }
  });

  router.post('/categories/batch', async (req, res) => {
    try {
      const nodes = Array.isArray(req.body?.nodes) ? (req.body.nodes as CategoryNode[]) : [];
      const synced = await upsertCategoriesBatch(nodes);
      await bumpSyncVersion();
      emitSyncEvent({ type: 'categories_updated', scope: 'categories' });
      res.json({ ok: true, synced });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menyinkronkan kategori.' });
    }
  });

  router.delete('/categories', async (req, res) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]) : [];
      const deleted = await deleteCategoriesByIds(ids);
      await bumpSyncVersion();
      emitSyncEvent({ type: 'categories_updated', scope: 'categories' });
      res.json({ ok: true, deleted });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menghapus kategori.' });
    }
  });

  router.delete('/categories/:id', async (req, res) => {
    try {
      const deleted = await deleteCategoriesByIds([String(req.params.id)]);
      await bumpSyncVersion();
      emitSyncEvent({ type: 'categories_updated', scope: 'categories' });
      res.json({ ok: true, deleted });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menghapus kategori.' });
    }
  });

  // ---------- BULK IMPORT & CATALOG WRITES ----------
  router.post('/sql/import', async (req: AuthedRequest, res) => {
    try {
      const section = (req.body?.section || 'content') as ImportSection;
      const forceSection = Boolean(req.body?.forceSection);
      const rawInput = String(req.body?.rawInput ?? '');
      const dryRun = Boolean(req.body?.dryRun);
      const enrich = req.body?.enrich !== false;
      const source = (req.body?.source || 'bulk_import') as 'bulk_import' | 'generator_prompt' | 'auto_discover';
      const batchCategory = req.body?.batchCategory as { cat?: string; subcat?: string; subsubcat?: string } | undefined;
      const batchDate = req.body?.batchDate as
        | { mode: 'single' | 'range'; date?: string; fromDate?: string; toDate?: string; overwrite?: boolean }
        | undefined;

      if (!rawInput.trim()) {
        res.status(400).json({ ok: false, error: 'Input JSON/CSV/TSV tidak boleh kosong.' });
        return;
      }

      const parsed = normalizeAndValidateMultiSectionImport(rawInput, {
        defaultSection: section,
        forceSection,
        allowMissingTitleForEnrich: enrich,
      });

      if (!parsed.ok) {
        res.status(400).json({ ok: false, error: parsed.error || 'Format impor tidak valid.' });
        return;
      }

      const applyBatchMeta = <T extends Record<string, unknown>>(list: T[], idxOffset = 0): T[] => {
        const rangeDates: string[] = [];
        if (batchDate?.mode === 'range' && batchDate.fromDate && batchDate.toDate) {
          const start = new Date(`${batchDate.fromDate}T00:00:00Z`).getTime();
          const end = new Date(`${batchDate.toDate}T00:00:00Z`).getTime();
          if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
            const dayMs = 86_400_000;
            const days = Math.min(366, Math.floor((end - start) / dayMs) + 1);
            for (let d = 0; d < days; d++) {
              rangeDates.push(new Date(start + d * dayMs).toISOString().slice(0, 10));
            }
          }
        }
        return list.map((item, i) => {
          const next = { ...item } as Record<string, unknown>;
          if (batchCategory?.cat) next.cat = batchCategory.cat;
          if (batchCategory?.subcat) next.subcat = batchCategory.subcat;
          if (batchCategory?.subsubcat) next.subsubcat = batchCategory.subsubcat;
          if (batchDate) {
            const existingDate = String(next.publishedAt || next.date || '').trim();
            if (batchDate.overwrite || !existingDate) {
              if (batchDate.mode === 'single' && batchDate.date) {
                next.publishedAt = batchDate.date;
              } else if (rangeDates.length > 0) {
                next.publishedAt = rangeDates[(idxOffset + i) % rangeDates.length];
              }
            }
          }
          return next as T;
        });
      };

      const contentItems = applyBatchMeta(parsed.content as unknown as Array<Record<string, unknown>>, 0);
      const productItems = applyBatchMeta(parsed.products as unknown as Array<Record<string, unknown>>, contentItems.length);
      const keywordItems = applyBatchMeta(
        parsed.keywords as unknown as Array<Record<string, unknown>>,
        contentItems.length + productItems.length
      );

      const [dbContentSet, dbProductSet, dbKeywordSet] = await Promise.all([
        getExistingIds('content', contentItems.map((i) => String(i.id || ''))),
        getExistingIds('products', productItems.map((i) => String(i.id || ''))),
        getExistingIds('keywords', keywordItems.map((i) => String(i.id || ''))),
      ]);

      let insertedCount = 0;
      let updatedCount = 0;

      const countExisting = (items: Array<Record<string, unknown>>, set: Set<string>) => {
        for (const it of items) {
          if (set.has(String(it.id || ''))) updatedCount += 1;
          else insertedCount += 1;
        }
      };
      countExisting(contentItems, dbContentSet);
      countExisting(productItems, dbProductSet);
      countExisting(keywordItems, dbKeywordSet);

      const duplicateVideoCount = parsed.stats.duplicateVideo;
      const mergedLinksCount = parsed.stats.mergedLinks;
      const validCount = contentItems.length + productItems.length + keywordItems.length;
      const previewItems =
        section === 'products' ? productItems : section === 'keywords' ? keywordItems : contentItems;

      const preview = {
        section,
        format: parsed.format,
        totalRows: parsed.totalRows,
        validCount,
        duplicateCount: duplicateVideoCount,
        errorCount: parsed.stats.invalid,
        warningCount: parsed.stats.warnings,
        insertedCount,
        updatedCount,
        duplicateVideoCount,
        mergedLinksCount,
        sectionCounts: parsed.sectionCounts,
        mappings: parsed.mappingsBySection[section] || [],
        issues: parsed.issues,
        previewRows: previewItems.slice(0, 50),
        rowOutcomes: parsed.outcomes,
      };

      if (dryRun) {
        res.json({ ok: true, preview });
        return;
      }

      const batchId = `batch_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const [cRes, pRes, kRes] = await Promise.all([
        upsertContentBatch(contentItems, { batchId, source }),
        upsertProductsBatch(productItems, { batchId }),
        upsertKeywordsBatch(keywordItems, { batchId }),
      ]);

      const allLinkedPids = Array.from(new Set(cRes.linkedProductIds));
      if (allLinkedPids.length > 0) {
        await recomputeLinkedVideoCounts(allLinkedPids);
      }

      let queuedJobs = 0;
      if (enrich) {
        const jobs: Parameters<typeof enqueueAndWakeCheckJobs>[0] = [];
        for (const c of contentItems) {
          const vid = String(c.id || '').trim();
          if (!vid) continue;
          jobs.push({
            kind: 'video',
            entityId: vid,
            query: String(c.videoUrl || vid),
            sourceBatchId: batchId,
            cat: String(c.cat || ''),
            subcat: String(c.subcat || ''),
            subsubcat: c.subsubcat ? String(c.subsubcat) : undefined,
            country: String(c.country || 'ID'),
            publishedAt: String(c.publishedAt || ''),
          });
        }
        for (const p of productItems) {
          const pid = String(p.id || '').trim();
          if (!pid) continue;
          jobs.push({
            kind: 'product',
            entityId: pid,
            query: String(p.shopUrl || p.productUrl || pid),
            sourceBatchId: batchId,
            cat: String(p.cat || ''),
            subcat: String(p.subcat || ''),
            subsubcat: p.subsubcat ? String(p.subsubcat) : undefined,
            country: String(p.country || 'ID'),
            publishedAt: String(p.publishedAt || ''),
          });
        }
        for (const pid of allLinkedPids) {
          if (!productItems.some((p) => String(p.id) === pid)) {
            jobs.push({
              kind: 'product',
              entityId: pid,
              query: pid,
              sourceBatchId: batchId,
            });
          }
        }
        queuedJobs = await enqueueAndWakeCheckJobs(jobs);
      }

      const actualInserted = cRes.inserted + pRes.inserted + kRes.inserted;
      const actualUpdated = cRes.updated + pRes.updated + kRes.updated;
      const outcomes = parsed.outcomes.map((r) => {
        const eid = r.entityId || '';
        let outcome = (r.outcome || 'inserted') as ImportRowOutcome;
        if (outcome === 'inserted' && eid) {
          const existedBefore =
            (r.section === 'content' && dbContentSet.has(eid)) ||
            (r.section === 'products' && dbProductSet.has(eid)) ||
            (r.section === 'keywords' && dbKeywordSet.has(eid));
          if (existedBefore) outcome = 'updated';
        }
        return {
          rowIndex: r.rowIndex,
          section: r.section,
          entityId: eid,
          outcome,
          sourcePath: r.sourcePath || '',
          reason: r.reason || '',
          missingFields: r.missingFields || [],
        };
      });

      const record = await recordImportBatch(
        {
          id: batchId,
          source,
          format: parsed.format,
          status: 'done',
          totalRows: parsed.totalRows,
          insertedCount: actualInserted,
          updatedCount: actualUpdated,
          duplicateVideoCount,
          mergedLinksCount,
          invalidCount: parsed.stats.invalid,
          queuedJobsCount: queuedJobs,
          sectionCounts: {
            content: contentItems.length,
            products: productItems.length,
            keywords: keywordItems.length,
          },
          actor: req.authUser?.name || 'Admin',
          createdByUid: req.authUser?.id,
        },
        outcomes
      );

      await bumpSyncVersion();
      emitSyncEvent({ type: 'catalog_updated', scope: 'all' });

      res.json({
        ok: true,
        preview: { ...preview, insertedCount: actualInserted, updatedCount: actualUpdated },
        record,
        queuedJobs,
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memproses impor massal.' });
    }
  });

  router.post('/sql/upsert-batch', async (req: AuthedRequest, res) => {
    try {
      const section = req.body?.section as ImportSection;
      const items = Array.isArray(req.body?.items) ? (req.body.items as Array<Record<string, unknown>>) : [];
      const enqueueChecks = Boolean(req.body?.enqueueChecks);
      const batchId = req.body?.batchId ? String(req.body.batchId) : undefined;
      const source = req.body?.source ? String(req.body.source) : 'admin_batch';

      if (!['content', 'products', 'keywords'].includes(section)) {
        res.status(400).json({ ok: false, error: 'Section tidak valid.' });
        return;
      }

      let inserted = 0;
      let updated = 0;
      let linkedProductIds: string[] = [];

      if (section === 'content') {
        const up = await upsertContentBatch(items, { batchId, source });
        inserted = up.inserted;
        updated = up.updated;
        linkedProductIds = up.linkedProductIds;
        if (linkedProductIds.length > 0) await recomputeLinkedVideoCounts(linkedProductIds);
      } else if (section === 'products') {
        const up = await upsertProductsBatch(items, { batchId });
        inserted = up.inserted;
        updated = up.updated;
      } else {
        const up = await upsertKeywordsBatch(items, { batchId });
        inserted = up.inserted;
        updated = up.updated;
      }

      let queuedJobs = 0;
      if (enqueueChecks && section !== 'keywords') {
        const jobs: Parameters<typeof enqueueAndWakeCheckJobs>[0] = items
          .filter((i) => String(i.id || '').trim())
          .map((i) => ({
            kind: section === 'content' ? ('video' as const) : ('product' as const),
            entityId: String(i.id).trim(),
            query: String(section === 'content' ? i.videoUrl || i.id : i.shopUrl || i.productUrl || i.id),
            sourceBatchId: batchId || '',
            cat: i.cat ? String(i.cat) : undefined,
            subcat: i.subcat ? String(i.subcat) : undefined,
            subsubcat: i.subsubcat ? String(i.subsubcat) : undefined,
            country: i.country ? String(i.country) : 'ID',
            publishedAt: i.publishedAt ? String(i.publishedAt) : undefined,
          }));
        for (const pid of linkedProductIds) {
          jobs.push({ kind: 'product', entityId: pid, query: pid, sourceBatchId: batchId || '' });
        }
        queuedJobs = await enqueueAndWakeCheckJobs(jobs);
      }

      await bumpSyncVersion();
      emitSyncEvent({ type: 'catalog_updated', scope: section }, 500);
      res.json({ ok: true, inserted, updated, synced: inserted + updated, queuedJobs });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan batch.' });
    }
  });

  router.delete('/sql/catalog/:section/:id', async (req, res) => {
    try {
      const section = req.params.section as ImportSection;
      if (!['content', 'products', 'keywords'].includes(section)) {
        res.status(400).json({ ok: false, error: 'Section tidak valid.' });
        return;
      }
      await deleteCatalogItem(section, String(req.params.id));
      await bumpSyncVersion();
      emitSyncEvent({ type: 'catalog_updated', scope: section });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menghapus item.' });
    }
  });

  router.get('/sql/import-batches', async (req, res) => {
    try {
      const limit = Number(req.query.limit ?? 40);
      const batches = await listImportHistory(Number.isFinite(limit) ? limit : 40);
      res.json({ ok: true, batches });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat riwayat impor.' });
    }
  });

  router.get('/sql/import-batches/:batchId/rows', async (req, res) => {
    try {
      const rows = await getImportBatchRows(String(req.params.batchId), {
        outcome: typeof req.query.outcome === 'string' ? req.query.outcome : undefined,
        limit: Number(req.query.limit ?? 200),
        offset: Number(req.query.offset ?? 0),
      });
      res.json({ ok: true, rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat detail baris impor.' });
    }
  });

  router.get('/sql/check-jobs', async (_req, res) => {
    try {
      const data = await listCheckJobsAndStats(120);
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat antrean cek.' });
    }
  });

  router.post('/sql/check-jobs/action', async (req, res) => {
    try {
      const action = String(req.body?.action ?? '') as
        | 'pause'
        | 'resume'
        | 'retry_failed'
        | 'retry_one'
        | 'clear_done'
        | 'wake';
      const allowedActions = new Set(['pause', 'resume', 'retry_failed', 'retry_one', 'clear_done', 'wake']);
      if (!allowedActions.has(action)) {
        res.status(400).json({ ok: false, error: 'Aksi antrean tidak valid.' });
        return;
      }
      const jobId = req.body?.job?.id ? String(req.body.job.id) : req.body?.jobId ? String(req.body.jobId) : undefined;
      const data = await runCheckJobAction(action, jobId);
      if (action === 'resume' || action === 'retry_failed' || action === 'retry_one' || action === 'wake') {
        wakeCheckWorker();
      }
      emitSyncEvent({ type: 'admin_updated', scope: 'check_jobs' }, 300);
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menjalankan aksi antrean.' });
    }
  });

  router.get('/sql/backup', async (_req, res) => {
    try {
      const backup = await exportFullBackup();
      res.json({ ok: true, backup });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal membuat backup.' });
    }
  });

  router.post('/sql/restore', async (req, res) => {
    try {
      const data = req.body?.backup ?? req.body ?? {};
      const cats = Array.isArray(data.categories) ? (data.categories as CategoryNode[]) : [];
      const cont = Array.isArray(data.content) ? (data.content as Array<Record<string, unknown>>) : [];
      const prods = Array.isArray(data.products) ? (data.products as Array<Record<string, unknown>>) : [];
      const kws = Array.isArray(data.keywords) ? (data.keywords as Array<Record<string, unknown>>) : [];

      if (cats.length > 0) await upsertCategoriesBatch(cats);
      const [cRes, pRes, kRes] = await Promise.all([
        upsertContentBatch(cont, { source: 'backup_restore' }),
        upsertProductsBatch(prods),
        upsertKeywordsBatch(kws),
      ]);
      if (cRes.linkedProductIds.length > 0) await recomputeLinkedVideoCounts(cRes.linkedProductIds);
      await bumpSyncVersion();
      emitSyncEvent({ type: 'catalog_updated', scope: 'all' });

      res.json({
        ok: true,
        counts: {
          categories: cats.length,
          content: cRes.inserted + cRes.updated,
          products: pRes.inserted + pRes.updated,
          keywords: kRes.inserted + kRes.updated,
        },
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memulihkan backup.' });
    }
  });

  // ---------- GENERATOR PROMPT ----------
  router.get('/prompt-generator/state', async (_req, res) => {
    try {
      const [state, cats] = await Promise.all([getPromptGeneratorState(), listCategories(true)]);
      res.json({ ok: true, ...state, categories: cats });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat Generator Prompt.' });
    }
  });

  router.post('/prompt-generator/templates', async (req, res) => {
    try {
      const template = await createPromptTemplate({
        type: (req.body?.type || 'konten_trending') as PromptDataType,
        name: String(req.body?.name ?? 'Template Baru'),
        body: String(req.body?.body ?? ''),
      });
      res.status(201).json({ ok: true, template });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal membuat template.' });
    }
  });

  router.patch('/prompt-generator/templates/:id', async (req, res) => {
    try {
      const template = await updatePromptTemplate(String(req.params.id), {
        name: req.body?.name,
        body: req.body?.body,
        is_active: req.body?.is_active,
        resetDefault: Boolean(req.body?.resetDefault),
      });
      if (!template) {
        res.status(404).json({ ok: false, error: 'Template tidak ditemukan.' });
        return;
      }
      res.json({ ok: true, template });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memperbarui template.' });
    }
  });

  router.post('/prompt-generator/templates/:id/duplicate', async (req, res) => {
    try {
      const template = await duplicatePromptTemplate(String(req.params.id));
      if (!template) {
        res.status(404).json({ ok: false, error: 'Template tidak ditemukan.' });
        return;
      }
      res.status(201).json({ ok: true, template });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menduplikasi template.' });
    }
  });

  router.patch('/prompt-generator/settings', async (req, res) => {
    try {
      const settings = await updatePromptSettings(req.body as PromptGeneratorSettings);
      res.json({ ok: true, settings });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan default prompt.' });
    }
  });

  router.patch('/prompt-generator/categories/:id', async (req, res) => {
    try {
      const node = await updateCategory(String(req.params.id), {
        source_url:
          req.body?.source_url !== undefined
            ? req.body.source_url
              ? String(req.body.source_url)
              : null
            : undefined,
        is_pinned: typeof req.body?.is_pinned === 'boolean' ? req.body.is_pinned : undefined,
      });
      if (!node) {
        res.status(404).json({ ok: false, error: 'Kategori tidak ditemukan.' });
        return;
      }
      emitSyncEvent({ type: 'categories_updated', scope: 'categories' }, 300);
      res.json({ ok: true, node });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memperbarui metadata kategori.' });
    }
  });

  router.post('/prompt-generator/categories/import-urls', async (req, res) => {
    try {
      const csvText = String(req.body?.csvText ?? '');
      const cats = await listCategories(true);
      const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      let updated = 0;
      const unmatched: string[] = [];
      for (const line of lines) {
        const delimMatch = line.match(/[,;\t]/);
        if (!delimMatch || delimMatch.index === undefined) continue;
        const keyRaw = line.slice(0, delimMatch.index).trim().replace(/^["']|["']$/g, '');
        const urlRaw = line.slice(delimMatch.index + 1).trim().replace(/^["']|["']$/g, '');
        if (!keyRaw || !urlRaw) continue;
        const match = cats.find(
          (c) => c.id === keyRaw || c.slug === keyRaw.toLowerCase() || c.name.toLowerCase() === keyRaw.toLowerCase()
        );
        if (!match) {
          unmatched.push(keyRaw);
          continue;
        }
        await updateCategory(match.id, { source_url: urlRaw });
        updated += 1;
      }
      res.json({ ok: true, updated, unmatched });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal impor URL kategori.' });
    }
  });

  router.post('/prompt-generator/runs', async (req, res) => {
    try {
      const runs = await createPromptRuns(Array.isArray(req.body?.runs) ? req.body.runs : []);
      res.status(201).json({ ok: true, runs });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan run prompt.' });
    }
  });

  router.patch('/prompt-generator/runs/:id', async (req, res) => {
    try {
      const run = await updatePromptRunStatus(
        String(req.params.id),
        req.body?.status === 'imported' || req.body?.status === 'copied' ? req.body.status : 'pending'
      );
      if (!run) {
        res.status(404).json({ ok: false, error: 'Run prompt tidak ditemukan.' });
        return;
      }
      res.json({ ok: true, run });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal mengubah status run.' });
    }
  });

  router.post('/prompt-generator/commit', async (req, res) => {
    try {
      const cats = await listCategories(true);
      const catId = String(req.body?.category_id ?? '');
      const catNode = cats.find((c) => c.id === catId);
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      const batch = await createPromptBatchRecord({
        type: (req.body?.type || 'konten_trending') as PromptDataType,
        category_id: catId,
        category_label: catNode?.name || catId,
        period_days: Number(req.body?.period_days) === 15 ? 15 : Number(req.body?.period_days) === 30 ? 30 : 7,
        requested_n: req.body?.requested_n !== null && req.body?.requested_n !== undefined ? Number(req.body.requested_n) : null,
        received_n: rows.length,
        prompt_run_id: req.body?.prompt_run_id ? String(req.body.prompt_run_id) : null,
        prompt_text: String(req.body?.prompt_text ?? ''),
      });
      res.status(201).json({ ok: true, batch });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal mencatat batch prompt.' });
    }
  });

  router.post('/prompt-generator/batches/:batchId/rollback', async (req, res) => {
    try {
      const batchId = String(req.params.batchId);
      const existing = await getPromptBatchById(batchId);
      if (!existing) {
        res.status(404).json({ ok: false, error: 'Batch tidak ditemukan.' });
        return;
      }
      if (existing.rolled_back) {
        res.status(409).json({ ok: false, error: 'Batch ini sudah di-rollback sebelumnya.' });
        return;
      }
      const removed = await rollbackCatalogByBatchId(batchId);
      const batch = await markPromptBatchRolledBack(batchId);
      await bumpSyncVersion();
      emitSyncEvent({ type: 'catalog_updated', scope: 'all' });
      res.json({ ok: true, batch, removed });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal rollback batch.' });
    }
  });

  return router;
}

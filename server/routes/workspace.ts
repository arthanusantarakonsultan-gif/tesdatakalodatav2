import { Router } from 'express';
import { getGlobalSettings } from '../../src/db/auth-repo.ts';
import { listCategories } from '../../src/db/catalog-repo.ts';
import {
  addHistoryEntry,
  clearUserHistory,
  createCollection,
  createServiceRequest,
  deleteCollection,
  getUserWorkspace,
  removeHistoryEntry,
  removeSavedItem,
  toggleSavedItem,
} from '../../src/db/workspace-repo.ts';
import type { HistoryItem, SavedItem } from '../../src/types.ts';
import { noStoreMiddleware, requireAuth, type AuthedRequest } from '../auth.ts';
import { emitSyncEvent } from '../events.ts';

export function createWorkspaceRouter(): Router {
  const router = Router();
  router.use(noStoreMiddleware, requireAuth);

  router.get('/data', async (req: AuthedRequest, res) => {
    try {
      const user = req.authUser!;
      const [ws, cats, globalState] = await Promise.all([
        getUserWorkspace(user.id, user.role === 'admin'),
        listCategories(user.role === 'admin'),
        getGlobalSettings(),
      ]);
      res.json({
        ok: true,
        user,
        syncVersion: globalState.syncVersion,
        updatedAt: new Date().toISOString(),
        settings: globalState.settings,
        categories: cats,
        collections: ws.collections,
        savedItems: ws.savedItems,
        history: ws.history,
        requests: ws.requests,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat workspace.' });
    }
  });

  router.post('/collections', async (req: AuthedRequest, res) => {
    try {
      const folder = await createCollection(req.authUser!.id, {
        name: String(req.body?.name ?? ''),
        description: String(req.body?.description ?? ''),
      });
      res.status(201).json({ ok: true, folder });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal membuat koleksi.' });
    }
  });

  router.delete('/collections/:id', async (req: AuthedRequest, res) => {
    try {
      await deleteCollection(req.authUser!.id, String(req.params.id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menghapus koleksi.' });
    }
  });

  router.post('/saved', async (req: AuthedRequest, res) => {
    try {
      const mode = req.body?.mode === 'upsert' ? 'upsert' : 'toggle';
      const savedItems = await toggleSavedItem(req.authUser!.id, req.body as SavedItem, mode);
      res.json({ ok: true, savedItems });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan item.' });
    }
  });

  router.delete('/saved/:id', async (req: AuthedRequest, res) => {
    try {
      const savedItems = await removeSavedItem(req.authUser!.id, String(req.params.id));
      res.json({ ok: true, savedItems });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menghapus item tersimpan.' });
    }
  });

  router.post('/history', async (req: AuthedRequest, res) => {
    try {
      const history = await addHistoryEntry(req.authUser!.id, req.body as HistoryItem);
      res.json({ ok: true, history });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal mencatat riwayat.' });
    }
  });

  router.delete('/history/:id', async (req: AuthedRequest, res) => {
    try {
      const history = await removeHistoryEntry(req.authUser!.id, String(req.params.id));
      res.json({ ok: true, history });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menghapus riwayat.' });
    }
  });

  router.delete('/history', async (req: AuthedRequest, res) => {
    try {
      await clearUserHistory(req.authUser!.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal membersihkan riwayat.' });
    }
  });

  router.post('/requests', async (req: AuthedRequest, res) => {
    try {
      const request = await createServiceRequest(req.authUser!.id, req.authUser!.name, {
        title: String(req.body?.title ?? ''),
        service: String(req.body?.service ?? ''),
        priority: req.body?.priority ? String(req.body.priority) : undefined,
        notes: req.body?.notes ? String(req.body.notes) : undefined,
      });
      emitSyncEvent({ type: 'request_updated', scope: 'requests' });
      res.status(201).json({ ok: true, request });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal mengirim request.' });
    }
  });

  return router;
}

import { Router } from 'express';
import {
  getCatalogSummary,
  listCategories,
  listContent,
  listKeywords,
  listProducts,
} from '../../src/db/catalog-repo.ts';
import { noStoreMiddleware, requireAuth, type AuthedRequest } from '../auth.ts';

function parsePageQuery(query: Record<string, unknown>) {
  const rawLimit = Number(query.limit ?? 60);
  const rawOffset = Number(query.offset ?? 0);
  return {
    limit: Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.round(rawLimit))) : 60,
    offset: Number.isFinite(rawOffset) ? Math.max(0, Math.round(rawOffset)) : 0,
    cat: typeof query.cat === 'string' && query.cat.trim() ? query.cat.trim() : undefined,
    subcat: typeof query.subcat === 'string' && query.subcat.trim() ? query.subcat.trim() : undefined,
    subsubcat: typeof query.subsubcat === 'string' && query.subsubcat.trim() ? query.subsubcat.trim() : undefined,
    q: typeof query.q === 'string' ? query.q : undefined,
  };
}

export function createCatalogRouter(): Router {
  const router = Router();
  router.use(noStoreMiddleware, requireAuth);

  router.get('/summary', async (req: AuthedRequest, res) => {
    try {
      const includeDrafts = req.authUser?.role === 'admin' && req.query.includeDrafts === 'true';
      const [counts, cats] = await Promise.all([
        getCatalogSummary(includeDrafts),
        listCategories(req.authUser?.role === 'admin'),
      ]);
      res.json({ ok: true, counts, categories: cats });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat ringkasan katalog.' });
    }
  });

  router.get('/categories', async (req: AuthedRequest, res) => {
    try {
      const cats = await listCategories(req.authUser?.role === 'admin');
      res.json({ ok: true, categories: cats });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat kategori.' });
    }
  });

  router.get('/content', async (req: AuthedRequest, res) => {
    try {
      const params = parsePageQuery(req.query as Record<string, unknown>);
      const includeDrafts = req.authUser?.role === 'admin' && req.query.includeDrafts === 'true';
      const data = await listContent({ ...params, includeDrafts });
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat konten trending.' });
    }
  });

  router.get('/products', async (req: AuthedRequest, res) => {
    try {
      const params = parsePageQuery(req.query as Record<string, unknown>);
      const includeDrafts = req.authUser?.role === 'admin' && req.query.includeDrafts === 'true';
      const data = await listProducts({ ...params, includeDrafts });
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat produk trending.' });
    }
  });

  router.get('/keywords', async (req: AuthedRequest, res) => {
    try {
      const params = parsePageQuery(req.query as Record<string, unknown>);
      const includeDrafts = req.authUser?.role === 'admin' && req.query.includeDrafts === 'true';
      const data = await listKeywords({ ...params, includeDrafts });
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memuat keyword volume.' });
    }
  });

  return router;
}

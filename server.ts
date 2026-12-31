import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { findContentById, findProductById, getPublicSummary } from './src/db/catalog-repo.ts';
import { isSqlConfigured } from './src/db/index.ts';
import { FIREBASE_PROJECT_ID } from './src/lib/firebase-admin.ts';
import type { SyncEventPayload } from './src/types.ts';
import { noStoreMiddleware, requireMediaAuth } from './server/auth.ts';
import { startCheckWorker } from './server/check-worker.ts';
import { getLatestSyncVersion, syncBus } from './server/events.ts';
import { registerCatalogLookup } from './server/live-fetch.ts';
import { createAdminRouter } from './server/routes/admin.ts';
import { createAuthRouter } from './server/routes/auth.ts';
import { createCatalogRouter } from './server/routes/catalog.ts';
import { createMediaRouter } from './server/routes/media.ts';
import { createWorkspaceRouter } from './server/routes/workspace.ts';

dotenv.config();

// Connect live fetcher fallback lookups directly to Cloud SQL PostgreSQL
registerCatalogLookup({
  findProductById,
  findContentById,
});

const app = express();
app.set('trust proxy', 1);

// Baseline security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Route-scoped 25 MB parser strictly for bulk import & backup restore routes
const bulkJsonParser = express.json({ limit: '25mb' });
app.use('/api/admin/sql/import', bulkJsonParser);
app.use('/api/admin/sql/upsert-batch', bulkJsonParser);
app.use('/api/admin/sql/restore', bulkJsonParser);
app.use(express.json({ limit: '5mb' }));

// Health check — zero DB blocking so container starts instantaneously
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    syncVersion: getLatestSyncVersion(),
    backend: 'cloudsql-postgresql',
    sqlConfigured: isSqlConfigured(),
    projectId: FIREBASE_PROJECT_ID,
  });
});

// Public landing page summary (non-sensitive aggregated counts & top public thumbnails)
app.get('/api/public/summary', noStoreMiddleware, async (_req, res) => {
  try {
    if (!isSqlConfigured()) {
      res.json({
        ok: true,
        counts: { content: 0, products: 0, keywords: 0, categories: 0 },
        topProducts: [],
      });
      return;
    }
    const summary = await getPublicSummary();
    res.json({ ok: true, ...summary });
  } catch {
    res.json({
      ok: true,
      counts: { content: 0, products: 0, keywords: 0, categories: 0 },
      topProducts: [],
    });
  }
});

// Real-time Server-Sent Events stream (authenticated via Bearer or ?token=)
app.get('/api/sync/stream', requireMediaAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const send = (payload: SyncEventPayload) => {
    try {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // socket closed
    }
  };

  send({ type: 'connected', syncVersion: getLatestSyncVersion(), timestamp: new Date().toISOString() });

  const onSync = (payload: SyncEventPayload) => send(payload);
  syncBus.on('sync', onSync);

  const heartbeat = setInterval(() => {
    try {
      res.write(': heartbeat\n\n');
    } catch {
      // ignore
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    syncBus.off('sync', onSync);
  });
});

// Modular API routers
app.use('/api/auth', createAuthRouter());
app.use('/api/workspace', createWorkspaceRouter());
app.use('/api/catalog', createCatalogRouter());
app.use('/api/admin', createAdminRouter());
app.use('/api', createMediaRouter());

// API 404 handler (never serve index.html for unknown /api routes)
app.use('/api', (_req, res) => {
  res.status(404).json({ ok: false, error: 'Endpoint API tidak ditemukan.' });
});

async function start() {
  const port = Number(process.env.PORT || 3000);
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProduction = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[larisdata] server listening on http://0.0.0.0:${port}`);
    startCheckWorker();
  });
}

start().catch((err) => {
  console.error('[larisdata] fatal startup error:', err);
  process.exit(1);
});

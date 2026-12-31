import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { bumpSyncVersion } from '../../src/db/auth-repo.ts';
import {
  recomputeLinkedVideoCounts,
  upsertContentBatch,
  upsertProductsBatch,
} from '../../src/db/catalog-repo.ts';
import {
  isAllowedLocalImagePath,
  isAllowedMediaCdnUrl,
  upgradeToOriginalImageUrl,
} from '../../src/lib/media-parsers.ts';
import {
  checkRateLimit,
  getClientIp,
  noStoreMiddleware,
  requireAuth,
  requireMediaAuth,
  type AuthedRequest,
} from '../auth.ts';
import { enqueueAndWakeCheckJobs } from '../check-worker.ts';
import { emitSyncEvent } from '../events.ts';
import {
  assertSafeHost,
  enrichImportRecords,
  fetchProductViewLive,
  fetchTikTokVideoLive,
} from '../live-fetch.ts';

function sanitizeDownloadFilename(raw: string): string {
  const clean = path.basename(raw || 'media').replace(/[^a-zA-Z0-9._-]/g, '_');
  return clean.slice(0, 120) || 'media';
}

async function fetchAllowlistedMediaWithRedirects(
  startUrl: string,
  headers: Record<string, string>,
  timeoutMs = 15_000
): Promise<{ response: globalThis.Response; finalUrl: string }> {
  let current = startUrl;
  for (let hop = 0; hop < 6; hop++) {
    if (!isAllowedMediaCdnUrl(current)) throw new Error('DISALLOWED_MEDIA_HOST');
    await assertSafeHost(current);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(current, {
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        if (!loc) return { response, finalUrl: current };
        current = new URL(loc, current).toString();
        continue;
      }
      return { response, finalUrl: current };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('TOO_MANY_REDIRECTS');
}

export function createMediaRouter(): Router {
  const router = Router();

  router.post('/product-view', noStoreMiddleware, requireAuth, async (req, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`pv:${ip}`, 40, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        ok: false,
        code: 'ACCESS_RESTRICTED',
        error: `Terlalu banyak permintaan. Coba lagi dalam ${limit.retryAfterSeconds} detik.`,
      });
      return;
    }
    const query = String(req.body?.query ?? req.body?.url ?? '').trim();
    const result = await fetchProductViewLive(query);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, code: result.code, error: result.error });
      return;
    }
    res.json({ ok: true, data: result.data });
  });

  router.get('/product-view/download-image', requireMediaAuth, async (req, res) => {
    const rawUrl = String(req.query.url ?? '').trim();
    const filename = sanitizeDownloadFilename(String(req.query.filename ?? 'product.jpg'));
    const format = req.query.format === 'png' ? 'png' : 'jpeg';

    if (!rawUrl) {
      res.status(400).json({ ok: false, code: 'INVALID_INPUT', error: 'Parameter URL gambar wajib diisi.' });
      return;
    }
    if (rawUrl.startsWith('/images/')) {
      if (!isAllowedLocalImagePath(rawUrl)) {
        res.status(400).json({ ok: false, code: 'INVALID_INPUT', error: 'Path gambar lokal tidak valid.' });
        return;
      }
      const baseDir = path.resolve(process.cwd(), 'public', 'images');
      const resolved = path.resolve(baseDir, rawUrl.slice('/images/'.length));
      if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'File gambar lokal tidak ditemukan.' });
        return;
      }
      const ext = path.extname(resolved).toLowerCase();
      res.setHeader('Content-Type', ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      fs.createReadStream(resolved).pipe(res);
      return;
    }
    if (!isAllowedMediaCdnUrl(rawUrl)) {
      res.status(400).json({ ok: false, code: 'DISALLOWED_DOMAIN', error: 'Host gambar tidak diizinkan.' });
      return;
    }

    const MAX_BYTES = 25 * 1024 * 1024;
    const upgraded = upgradeToOriginalImageUrl(rawUrl, format);
    const candidates = upgraded !== rawUrl && isAllowedMediaCdnUrl(upgraded) ? [upgraded, rawUrl] : [rawUrl];

    for (const candidate of candidates) {
      try {
        const { response } = await fetchAllowlistedMediaWithRedirects(candidate, {
          Accept: 'image/*,*/*;q=0.8',
          Referer: 'https://www.tiktok.com/',
        });
        if (!response.ok || !response.body) continue;
        const ct = (response.headers.get('content-type') || '').toLowerCase();
        if (!ct.startsWith('image/')) continue;
        if (Number(response.headers.get('content-length') || 0) > MAX_BYTES) {
          res.status(413).json({ ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Ukuran gambar melebihi batas 25 MB.' });
          return;
        }
        res.setHeader('Content-Type', ct);
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const reader = response.body.getReader();
        let sent = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          sent += value.byteLength;
          if (sent > MAX_BYTES) {
            await reader.cancel();
            res.destroy();
            return;
          }
          res.write(Buffer.from(value));
        }
        res.end();
        return;
      } catch (err) {
        if (err instanceof Error && err.message === 'DISALLOWED_MEDIA_HOST') {
          res.status(400).json({ ok: false, code: 'DISALLOWED_DOMAIN', error: 'Host gambar tidak diizinkan.' });
          return;
        }
      }
    }
    res.status(502).json({ ok: false, code: 'FETCH_FAILED', error: 'Gagal mengunduh gambar dari CDN sumber.' });
  });

  router.post('/media/enrich-batch', noStoreMiddleware, requireAuth, async (req: AuthedRequest, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`enrich:${ip}`, 20, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        ok: false,
        code: 'ACCESS_RESTRICTED',
        error: `Terlalu banyak permintaan enrich. Coba lagi dalam ${limit.retryAfterSeconds} detik.`,
      });
      return;
    }
    const section = req.body?.section === 'products' ? 'products' : req.body?.section === 'content' ? 'content' : null;
    const rawItems = Array.isArray(req.body?.items) ? (req.body.items as Array<Record<string, unknown>>) : null;
    if (!section || !rawItems) {
      res.status(400).json({ ok: false, code: 'INVALID_INPUT', error: 'Parameter section dan items wajib diisi.' });
      return;
    }

    const itemsCopy = rawItems.slice(0, 25).map((i) => ({ ...i }));
    const { records, enrichedCount, discoveredProducts } = await enrichImportRecords(section, itemsCopy);

    // Only persist automatically to Cloud SQL when triggered by an Admin
    if (req.authUser?.role === 'admin' && (enrichedCount > 0 || discoveredProducts.length > 0)) {
      let persisted = false;
      let hasDiscovered = false;

      if (enrichedCount > 0) {
        if (section === 'content') {
          const up = await upsertContentBatch(records as Array<Record<string, unknown>>, { source: 'auto_enrich' }).catch(() => null);
          if (up) {
            persisted = true;
            if (up.linkedProductIds.length) {
              await recomputeLinkedVideoCounts(up.linkedProductIds).catch(() => {});
            }
          }
        } else {
          const up = await upsertProductsBatch(records as Array<Record<string, unknown>>).catch(() => null);
          if (up) persisted = true;
        }
      }

      if (discoveredProducts.length > 0) {
        const upProd = await upsertProductsBatch(discoveredProducts as unknown as Array<Record<string, unknown>>).catch(() => null);
        if (upProd) {
          persisted = true;
          hasDiscovered = true;
        }
        const jobs = discoveredProducts
          .filter((p) => p.id && !String(p.thumb || '').trim())
          .map((p) => ({
            kind: 'product' as const,
            entityId: String(p.id).trim(),
            query: String(p.shopUrl || p.productUrl || p.id).trim(),
            cat: p.cat || undefined,
            subcat: p.subcat || undefined,
            subsubcat: p.subsubcat || undefined,
            country: p.country || undefined,
            publishedAt: p.publishedAt || undefined,
          }));
        if (jobs.length > 0) {
          await enqueueAndWakeCheckJobs(jobs).catch(() => {});
        }
      }

      if (persisted) {
        await bumpSyncVersion().catch(() => {});
        emitSyncEvent({ type: 'catalog_updated', scope: hasDiscovered ? 'all' : section }, 1500);
      }
    }

    res.json({ ok: true, items: records, enrichedCount, discoveredProducts });
  });

  router.get('/media/proxy', requireMediaAuth, async (req, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`imgproxy:${ip}`, 180, 60_000);
    if (!limit.allowed) {
      res.status(429).json({ ok: false, code: 'ACCESS_RESTRICTED', error: 'Batas permintaan proxy gambar tercapai.' });
      return;
    }
    const rawUrl = String(req.query.url ?? '').trim();
    if (!rawUrl || !isAllowedMediaCdnUrl(rawUrl)) {
      res.status(400).json({ ok: false, code: 'DISALLOWED_DOMAIN', error: 'URL gambar tidak diizinkan.' });
      return;
    }

    const MAX_BYTES = 15 * 1024 * 1024;
    const upgraded = upgradeToOriginalImageUrl(rawUrl, 'jpeg');
    const candidates = upgraded !== rawUrl && isAllowedMediaCdnUrl(upgraded) ? [upgraded, rawUrl] : [rawUrl];

    for (const candidate of candidates) {
      try {
        const { response } = await fetchAllowlistedMediaWithRedirects(
          candidate,
          { Accept: 'image/*,*/*;q=0.8', Referer: 'https://www.tiktok.com/' },
          10_000
        );
        if (!response.ok || !response.body) continue;
        const ct = (response.headers.get('content-type') || '').toLowerCase();
        if (!ct.startsWith('image/')) continue;
        if (Number(response.headers.get('content-length') || 0) > MAX_BYTES) continue;

        res.setHeader('Content-Type', ct);
        res.setHeader('Content-Disposition', 'inline');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=600');
        const reader = response.body.getReader();
        let sent = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          sent += value.byteLength;
          if (sent > MAX_BYTES) {
            await reader.cancel();
            res.destroy();
            return;
          }
          res.write(Buffer.from(value));
        }
        res.end();
        return;
      } catch {
        // try fallback
      }
    }
    res.status(502).json({ ok: false, code: 'FETCH_FAILED', error: 'Gagal memuat thumbnail dari CDN sumber.' });
  });

  router.post('/tiktok-tools/resolve', noStoreMiddleware, requireAuth, async (req, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`tt:${ip}`, 30, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        ok: false,
        code: 'ACCESS_RESTRICTED',
        error: `Terlalu banyak permintaan. Coba lagi dalam ${limit.retryAfterSeconds} detik.`,
      });
      return;
    }
    const query = String(req.body?.query ?? req.body?.url ?? '').trim();
    const result = await fetchTikTokVideoLive(query);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, code: result.code, error: result.error });
      return;
    }
    res.json({ ok: true, data: result.data });
  });

  router.get('/tiktok-tools/download', requireMediaAuth, async (req, res) => {
    const rawUrl = String(req.query.url ?? '').trim();
    const inline = req.query.download === '0' || req.query.inline === '1';
    const filename = sanitizeDownloadFilename(String(req.query.filename ?? 'tiktok-media.mp4'));

    if (!rawUrl || !isAllowedMediaCdnUrl(rawUrl)) {
      res.status(400).json({ ok: false, code: 'DISALLOWED_DOMAIN', error: 'Host media tidak diizinkan.' });
      return;
    }

    const MAX_BYTES = 300 * 1024 * 1024;
    const headers: Record<string, string> = { Referer: 'https://www.tiktok.com/', Accept: '*/*' };
    if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range)) {
      headers.Range = req.headers.range;
    }

    try {
      const { response } = await fetchAllowlistedMediaWithRedirects(rawUrl, headers, 25_000);
      if ((!response.ok && response.status !== 206) || !response.body) {
        res.status(502).json({ ok: false, code: 'FETCH_FAILED', error: 'Gagal mengambil media dari server sumber.' });
        return;
      }
      const ct = (response.headers.get('content-type') || 'application/octet-stream').toLowerCase();
      if (
        !ct.startsWith('video/') &&
        !ct.startsWith('audio/') &&
        !ct.startsWith('image/') &&
        ct !== 'application/octet-stream'
      ) {
        res.status(415).json({ ok: false, code: 'INVALID_INPUT', error: 'Tipe file media tidak didukung.' });
        return;
      }
      if (response.status === 206) res.status(206);
      const cr = response.headers.get('content-range');
      if (cr) res.setHeader('Content-Range', cr);
      const cl = response.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      res.setHeader('Content-Type', ct);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${filename}"`);

      const reader = response.body.getReader();
      let sent = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        sent += value.byteLength;
        if (sent > MAX_BYTES) {
          await reader.cancel();
          res.destroy();
          return;
        }
        res.write(Buffer.from(value));
      }
      res.end();
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ ok: false, code: 'FETCH_FAILED', error: 'Gagal streaming media.' });
      }
    }
  });

  return router;
}

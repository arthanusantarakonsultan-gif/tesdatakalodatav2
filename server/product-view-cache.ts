import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ProductViewLiveResult } from '../src/types.ts';

/**
 * In-memory + persistent JSON cache for successfully extracted live Product View records.
 * Keeps repeat lookups instant and allows serving the last verified snapshot when the
 * marketplace temporarily displays a Security Check challenge.
 */

const FRESH_TTL_MS = 10 * 60 * 1000;
const STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 200;

interface CacheEntry {
  data: ProductViewLiveResult;
  storedAtMs: number;
}

const memoryCache = new Map<string, CacheEntry>();
let loaded = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function cacheFilePath(): string {
  const custom = process.env.LARISDATA_PV_CACHE_PATH?.trim();
  if (custom) return path.resolve(custom);
  return path.resolve(process.cwd(), '.data', 'product-view-cache.json');
}

function ensureLoaded(): void {
  if (loaded) return;
  loaded = true;
  const file = cacheFilePath();
  try {
    if (!existsSync(file)) return;
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, CacheEntry>;
    const now = Date.now();
    for (const [id, entry] of Object.entries(raw ?? {})) {
      if (!entry?.data?.productId || typeof entry.storedAtMs !== 'number') continue;
      if (now - entry.storedAtMs <= STALE_TTL_MS) {
        memoryCache.set(id, entry);
      }
    }
  } catch {
    // ignore corrupt cache file
  }
}

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const file = cacheFilePath();
      const now = Date.now();
      const entries = Array.from(memoryCache.entries())
        .filter(([, e]) => now - e.storedAtMs <= STALE_TTL_MS)
        .sort((a, b) => b[1].storedAtMs - a[1].storedAtMs)
        .slice(0, MAX_ENTRIES);
      const out: Record<string, CacheEntry> = Object.fromEntries(entries);
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      writeFileSync(file, JSON.stringify(out), { encoding: 'utf8', mode: 0o600 });
    } catch {
      // best effort
    }
  }, 400);
  persistTimer.unref?.();
}

export function getFreshProductViewCache(productId: string): ProductViewLiveResult | null {
  ensureLoaded();
  const entry = memoryCache.get(productId);
  if (!entry) return null;
  if (Date.now() - entry.storedAtMs <= FRESH_TTL_MS) {
    return { ...entry.data, fromCache: true };
  }
  return null;
}

export function getStaleProductViewCache(productId: string): ProductViewLiveResult | null {
  ensureLoaded();
  const entry = memoryCache.get(productId);
  if (!entry) return null;
  if (Date.now() - entry.storedAtMs <= STALE_TTL_MS) {
    return {
      ...entry.data,
      fromCache: true,
      sourceNote: 'Menampilkan snapshot live tersimpan (akses langsung marketplace dibatasi sementara).',
    };
  }
  return null;
}

export function setProductViewCache(productId: string, data: ProductViewLiveResult): void {
  if (!productId || data.source !== 'live') return;
  ensureLoaded();
  memoryCache.set(productId, { data: { ...data, fromCache: false }, storedAtMs: Date.now() });
  if (memoryCache.size > MAX_ENTRIES) {
    const oldest = Array.from(memoryCache.entries()).sort((a, b) => a[1].storedAtMs - b[1].storedAtMs)[0];
    if (oldest) memoryCache.delete(oldest[0]);
  }
  schedulePersist();
}

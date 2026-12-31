import { EventEmitter } from 'node:events';
import type { SyncEventPayload } from '../src/types.ts';

export const syncBus = new EventEmitter();
syncBus.setMaxListeners(200);

let latestSyncVersion = 1;
let lastBroadcastMs = 0;
let pendingTimer: NodeJS.Timeout | null = null;
let pendingPayload: SyncEventPayload | null = null;

export function getLatestSyncVersion(): number {
  return latestSyncVersion;
}

export function emitSyncEvent(payload: SyncEventPayload, throttleMs = 0): void {
  if (typeof payload.syncVersion === 'number' && payload.syncVersion > latestSyncVersion) {
    latestSyncVersion = payload.syncVersion;
  } else {
    latestSyncVersion += 1;
  }

  const enriched: SyncEventPayload = {
    ...payload,
    syncVersion: payload.syncVersion ?? latestSyncVersion,
    timestamp: payload.timestamp ?? new Date().toISOString(),
  };

  if (throttleMs <= 0) {
    syncBus.emit('sync', enriched);
    lastBroadcastMs = Date.now();
    return;
  }

  pendingPayload = enriched;
  const elapsed = Date.now() - lastBroadcastMs;
  if (elapsed >= throttleMs) {
    const out = pendingPayload;
    pendingPayload = null;
    lastBroadcastMs = Date.now();
    syncBus.emit('sync', out);
    return;
  }
  if (!pendingTimer) {
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      if (!pendingPayload) return;
      const out = pendingPayload;
      pendingPayload = null;
      lastBroadcastMs = Date.now();
      syncBus.emit('sync', out);
    }, Math.max(50, throttleMs - elapsed));
  }
}

import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import type {
  CollectionFolder,
  HistoryItem,
  RouteId,
  SavedItem,
  ServiceRequestItem,
} from '../types.ts';
import { getDb, sanitizeDbError } from './index.ts';
import {
  serviceRequests,
  userCollections,
  userHistory,
  userSavedItems,
} from './schema.ts';

const VALID_ROUTES = new Set<RouteId>([
  'beranda',
  'login',
  'konten-trending',
  'produk-trending',
  'keyword-volume',
  'produk-view',
  'tiktok-tools',
  'koleksi',
  'riwayat',
  'request-layanan',
  'admin',
]);

function mapCollection(row: typeof userCollections.$inferSelect): CollectionFolder {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapSaved(row: typeof userSavedItems.$inferSelect): SavedItem {
  return {
    id: row.id,
    type: row.type === 'product' || row.type === 'keyword' ? row.type : 'content',
    collectionId: row.collectionId || undefined,
    title: row.title,
    cat: row.cat,
    savedAt: row.savedAt,
    thumb: row.thumb,
    badge: row.badge || undefined,
    price: row.price || undefined,
    m1Label: row.m1Label,
    m1Val: row.m1Val,
    m2Label: row.m2Label,
    m2Val: row.m2Val,
    m3Label: row.m3Label,
    m3Val: row.m3Val,
    rankVal: row.rankVal || undefined,
    link: row.link || undefined,
  };
}

function mapHistory(row: typeof userHistory.$inferSelect): HistoryItem {
  const ctaRoute: RouteId = VALID_ROUTES.has(row.ctaRoute as RouteId)
    ? (row.ctaRoute as RouteId)
    : 'konten-trending';
  return {
    id: row.id,
    type: row.type === 'request' || row.type === 'tool' ? row.type : 'analysis',
    code: row.code,
    status: row.status === 'processing' || row.status === 'queued' ? row.status : 'done',
    statusLabel: row.statusLabel,
    title: row.title,
    subtitle: row.subtitle,
    time: row.timeLabel,
    steps: Array.isArray(row.steps) ? row.steps : [],
    activeStep: row.activeStep,
    ctaLabel: row.ctaLabel,
    ctaRoute,
  };
}

function mapRequest(row: typeof serviceRequests.$inferSelect): ServiceRequestItem {
  return {
    id: row.id,
    userId: row.userUid,
    userName: row.userName,
    title: row.title,
    service: row.service,
    priority:
      row.priority === 'Prioritas' || row.priority === 'Urgent' ? row.priority : 'Normal',
    date: row.date,
    status:
      row.status === 'Diproses' || row.status === 'Selesai' ? row.status : 'Antrean',
    notes: row.notes || undefined,
    adminNote: row.adminNote || undefined,
  };
}

export async function getUserWorkspace(ownerUid: string, isAdmin: boolean): Promise<{
  collections: CollectionFolder[];
  savedItems: SavedItem[];
  history: HistoryItem[];
  requests: ServiceRequestItem[];
}> {
  const db = getDb();
  const [cols, saved, hist, reqs] = await Promise.all([
    db
      .select()
      .from(userCollections)
      .where(eq(userCollections.ownerUid, ownerUid))
      .orderBy(desc(userCollections.createdAt)),
    db
      .select()
      .from(userSavedItems)
      .where(eq(userSavedItems.ownerUid, ownerUid))
      .orderBy(desc(userSavedItems.createdAt)),
    db
      .select()
      .from(userHistory)
      .where(eq(userHistory.ownerUid, ownerUid))
      .orderBy(desc(userHistory.createdAt))
      .limit(200),
    isAdmin
      ? db.select().from(serviceRequests).orderBy(desc(serviceRequests.createdAt)).limit(300)
      : db
          .select()
          .from(serviceRequests)
          .where(eq(serviceRequests.userUid, ownerUid))
          .orderBy(desc(serviceRequests.createdAt))
          .limit(100),
  ]);

  return {
    collections: cols.map(mapCollection),
    savedItems: saved.map((r) => ({ ...mapSaved(r), id: r.id.replace(`${ownerUid}__`, '') })),
    history: hist.map(mapHistory),
    requests: reqs.map(mapRequest),
  };
}

export async function createCollection(
  ownerUid: string,
  input: { name: string; description?: string }
): Promise<CollectionFolder> {
  const name = String(input.name || '').trim().slice(0, 100);
  if (!name) throw new Error('Nama folder koleksi wajib diisi.');
  const id = `col_${crypto.randomBytes(6).toString('hex')}`;
  try {
    const db = getDb();
    const [row] = await db
      .insert(userCollections)
      .values({
        id,
        ownerUid,
        name,
        description: String(input.description || '').trim().slice(0, 300),
      })
      .returning();
    return mapCollection(row);
  } catch (err) {
    throw sanitizeDbError(err, 'Gagal membuat folder koleksi.');
  }
}

export async function deleteCollection(ownerUid: string, id: string): Promise<boolean> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(userCollections)
      .where(and(eq(userCollections.id, id), eq(userCollections.ownerUid, ownerUid)))
      .returning({ id: userCollections.id });
    if (deleted) {
      await tx
        .update(userSavedItems)
        .set({ collectionId: null, updatedAt: new Date() })
        .where(and(eq(userSavedItems.ownerUid, ownerUid), eq(userSavedItems.collectionId, id)));
    }
    return Boolean(deleted);
  });
}

export async function toggleSavedItem(
  ownerUid: string,
  item: SavedItem,
  mode: 'toggle' | 'upsert' = 'toggle'
): Promise<SavedItem[]> {
  const cleanId = String(item.id || '').trim().slice(0, 128);
  if (!cleanId) throw new Error('ID item tidak valid.');
  const compositeId = `${ownerUid}__${cleanId}`;
  const normalizedFolder =
    item.collectionId && item.collectionId !== 'col_default' ? item.collectionId : null;
  const db = getDb();
  const [existing] = await db
    .select()
    .from(userSavedItems)
    .where(and(eq(userSavedItems.id, compositeId), eq(userSavedItems.ownerUid, ownerUid)))
    .limit(1);

  if (mode === 'toggle' && existing && (!item.collectionId || existing.collectionId === normalizedFolder)) {
    await db
      .delete(userSavedItems)
      .where(and(eq(userSavedItems.id, compositeId), eq(userSavedItems.ownerUid, ownerUid)));
  } else {
    const safeTitle = String(item.title || '').slice(0, 300);
    const safeCat = String(item.cat || '').slice(0, 100);
    const safeSavedAt = String(item.savedAt || new Date().toISOString().slice(0, 10)).slice(0, 32);
    const safeThumb = String(item.thumb || '').slice(0, 1000);
    const safeM1Label = String(item.m1Label || '').slice(0, 64);
    const safeM1Val = String(item.m1Val || '').slice(0, 64);
    const safeM2Label = String(item.m2Label || '').slice(0, 64);
    const safeM2Val = String(item.m2Val || '').slice(0, 64);
    const safeM3Label = String(item.m3Label || '').slice(0, 64);
    const safeM3Val = String(item.m3Val || '').slice(0, 64);

    await db
      .insert(userSavedItems)
      .values({
        id: compositeId,
        ownerUid,
        type: item.type,
        collectionId: normalizedFolder,
        title: safeTitle,
        cat: safeCat,
        savedAt: safeSavedAt,
        thumb: safeThumb,
        badge: item.badge || null,
        price: item.price || null,
        m1Label: safeM1Label,
        m1Val: safeM1Val,
        m2Label: safeM2Label,
        m2Val: safeM2Val,
        m3Label: safeM3Label,
        m3Val: safeM3Val,
        rankVal: item.rankVal || null,
        link: item.link || null,
      })
      .onConflictDoUpdate({
        target: userSavedItems.id,
        set: {
          collectionId: normalizedFolder,
          title: safeTitle,
          cat: safeCat,
          savedAt: safeSavedAt,
          thumb: safeThumb,
          badge: item.badge || null,
          price: item.price || null,
          m1Label: safeM1Label,
          m1Val: safeM1Val,
          m2Label: safeM2Label,
          m2Val: safeM2Val,
          m3Label: safeM3Label,
          m3Val: safeM3Val,
          rankVal: item.rankVal || null,
          link: item.link || null,
          updatedAt: new Date(),
        },
      });
  }

  const rows = await db
    .select()
    .from(userSavedItems)
    .where(eq(userSavedItems.ownerUid, ownerUid))
    .orderBy(desc(userSavedItems.createdAt));
  return rows.map((r) => ({ ...mapSaved(r), id: r.id.replace(`${ownerUid}__`, '') }));
}

export async function removeSavedItem(ownerUid: string, rawId: string): Promise<SavedItem[]> {
  const db = getDb();
  const compositeId = rawId.startsWith(`${ownerUid}__`) ? rawId : `${ownerUid}__${rawId}`;
  await db
    .delete(userSavedItems)
    .where(and(eq(userSavedItems.id, compositeId), eq(userSavedItems.ownerUid, ownerUid)));
  const rows = await db
    .select()
    .from(userSavedItems)
    .where(eq(userSavedItems.ownerUid, ownerUid))
    .orderBy(desc(userSavedItems.createdAt));
  return rows.map((r) => ({ ...mapSaved(r), id: r.id.replace(`${ownerUid}__`, '') }));
}

export async function addHistoryEntry(ownerUid: string, entry: HistoryItem): Promise<HistoryItem[]> {
  const id = `hist_${crypto.randomBytes(6).toString('hex')}`;
  const db = getDb();
  await db.insert(userHistory).values({
    id,
    ownerUid,
    type: entry.type,
    code: String(entry.code || '').slice(0, 64),
    status: entry.status,
    statusLabel: String(entry.statusLabel || '').slice(0, 64),
    title: String(entry.title || '').slice(0, 200),
    subtitle: String(entry.subtitle || '').slice(0, 300),
    timeLabel: String(entry.time || new Date().toLocaleTimeString('id-ID')).slice(0, 64),
    steps: Array.isArray(entry.steps) ? entry.steps.slice(0, 8) : [],
    activeStep: Math.max(0, Math.round(entry.activeStep || 0)),
    ctaLabel: String(entry.ctaLabel || 'Lihat').slice(0, 64),
    ctaRoute: String(entry.ctaRoute || 'konten-trending').slice(0, 64),
  });
  const rows = await db
    .select()
    .from(userHistory)
    .where(eq(userHistory.ownerUid, ownerUid))
    .orderBy(desc(userHistory.createdAt))
    .limit(200);
  return rows.map(mapHistory);
}

export async function removeHistoryEntry(ownerUid: string, id: string): Promise<HistoryItem[]> {
  const db = getDb();
  await db
    .delete(userHistory)
    .where(and(eq(userHistory.id, id), eq(userHistory.ownerUid, ownerUid)));
  const rows = await db
    .select()
    .from(userHistory)
    .where(eq(userHistory.ownerUid, ownerUid))
    .orderBy(desc(userHistory.createdAt))
    .limit(200);
  return rows.map(mapHistory);
}

export async function clearUserHistory(ownerUid: string): Promise<void> {
  const db = getDb();
  await db.delete(userHistory).where(eq(userHistory.ownerUid, ownerUid));
}

export async function createServiceRequest(
  userUid: string,
  userName: string,
  input: { title: string; service: string; priority?: string; notes?: string }
): Promise<ServiceRequestItem> {
  const title = String(input.title || '').trim().slice(0, 200);
  const service = String(input.service || '').trim().slice(0, 100);
  if (!title || !service) throw new Error('Judul dan jenis layanan wajib diisi.');
  const id = `REQ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const priority =
    input.priority === 'Prioritas' || input.priority === 'Urgent' ? input.priority : 'Normal';
  const db = getDb();
  const [row] = await db
    .insert(serviceRequests)
    .values({
      id,
      userUid,
      userName: String(userName || 'Member').slice(0, 100),
      title,
      service,
      priority,
      date: new Date().toISOString().slice(0, 10),
      status: 'Antrean',
      notes: String(input.notes || '').slice(0, 1000),
      adminNote: '',
    })
    .returning();
  return mapRequest(row);
}

export async function updateServiceRequestAdmin(
  id: string,
  patch: { status?: ServiceRequestItem['status']; adminNote?: string }
): Promise<ServiceRequestItem | null> {
  const db = getDb();
  const [existing] = await db.select().from(serviceRequests).where(eq(serviceRequests.id, id)).limit(1);
  if (!existing) return null;
  const nextStatus =
    patch.status === 'Antrean' || patch.status === 'Diproses' || patch.status === 'Selesai'
      ? patch.status
      : existing.status;
  const [row] = await db
    .update(serviceRequests)
    .set({
      status: nextStatus,
      adminNote: typeof patch.adminNote === 'string' ? patch.adminNote.slice(0, 1000) : existing.adminNote,
      updatedAt: new Date(),
    })
    .where(eq(serviceRequests.id, id))
    .returning();
  return row ? mapRequest(row) : null;
}

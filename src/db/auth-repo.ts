import { desc, eq, sql } from 'drizzle-orm';
import {
  fingerprintSecretKey,
  generateSecretKey,
  hashSecretKey,
  maskSecretKey,
  normalizeSecretKey,
  sealSecretKey,
  unsealSecretKey,
  verifySecretKeyHash,
} from '../../server/crypto.ts';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/firebase-admin.ts';
import type { AppSettings, ClientKeyRecord, UserRole } from '../types.ts';
import { getDb, sanitizeDbError } from './index.ts';
import { appSettings, clientKeys, users } from './schema.ts';

function computeDaysLeft(expiresAt: Date): number {
  const diffMs = expiresAt.getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / 86_400_000));
}

function mapKeyRowToClient(row: typeof clientKeys.$inferSelect): ClientKeyRecord {
  const daysLeft = computeDaysLeft(row.expiresAt);
  const expired = row.expiresAt.getTime() <= Date.now();
  const status: ClientKeyRecord['status'] =
    row.status === 'revoked' || expired ? 'Nonaktif' : daysLeft <= 5 ? 'Hampir Habis' : 'Aktif';
  const revealed = unsealSecretKey(row.keySealed);
  return {
    id: row.id,
    keyFingerprint: row.id,
    name: row.name,
    key: revealed || row.keyMasked,
    keyMasked: row.keyMasked,
    plan: row.plan,
    status,
    daysLeft,
    expiresAt: row.expiresAt.toISOString(),
    boundUid: row.boundUid,
    usage: row.usage,
    lastActive: row.lastActive,
    note: row.note,
  };
}

export async function ensureUserInDb(input: {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}): Promise<typeof users.$inferSelect> {
  try {
    const db = getDb();
    const isBootstrap =
      input.emailVerified && input.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const [existing] = await db.select().from(users).where(eq(users.uid, input.uid)).limit(1);

    if (existing) {
      const nextRole: UserRole = isBootstrap || existing.role === 'admin' ? 'admin' : 'member';
      const nextDisplay = input.displayName || existing.displayName;
      const nextPlan = nextRole === 'admin' ? 'Administrator Studio' : existing.plan;
      if (
        existing.role !== nextRole ||
        existing.email !== input.email ||
        existing.displayName !== nextDisplay ||
        existing.plan !== nextPlan
      ) {
        const [updated] = await db
          .update(users)
          .set({
            email: input.email,
            displayName: nextDisplay,
            role: nextRole,
            plan: nextPlan,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, input.uid))
          .returning();
        return updated;
      }
      return existing;
    }

    const role: UserRole = isBootstrap ? 'admin' : 'member';
    const [created] = await db
      .insert(users)
      .values({
        uid: input.uid,
        email: input.email,
        displayName: input.displayName || input.email.split('@')[0] || 'User',
        role,
        plan: role === 'admin' ? 'Administrator Studio' : 'free',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: input.email,
          displayName: input.displayName || input.email.split('@')[0] || 'User',
          updatedAt: new Date(),
        },
      })
      .returning();
    return created;
  } catch (err) {
    throw sanitizeDbError(err, 'Gagal memuat profil pengguna.');
  }
}

export async function getUserByUid(uid: string): Promise<typeof users.$inferSelect | null> {
  const db = getDb();
  const [row] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  return row ?? null;
}

export async function verifyUserActiveKey(
  user: typeof users.$inferSelect
): Promise<
  | { ok: true; key: ClientKeyRecord }
  | { ok: false; reason: string }
> {
  if (!user.activeKeyId) {
    return { ok: false, reason: 'Akun belum terhubung dengan Secret Key aktif.' };
  }
  const db = getDb();
  const [row] = await db.select().from(clientKeys).where(eq(clientKeys.id, user.activeKeyId)).limit(1);
  if (!row) {
    return { ok: false, reason: 'Secret Key sudah dihapus oleh Administrator.' };
  }
  if (row.status !== 'active') {
    return { ok: false, reason: 'Secret Key telah dinonaktifkan oleh Administrator.' };
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    return { ok: false, reason: 'Masa aktif Secret Key Anda telah berakhir.' };
  }
  if (row.boundUid && row.boundUid !== user.uid) {
    return { ok: false, reason: 'Secret Key ini terikat pada akun Google lain.' };
  }
  return { ok: true, key: mapKeyRowToClient(row) };
}

export async function redeemClientKey(
  user: typeof users.$inferSelect,
  rawKey: string
): Promise<
  | { ok: true; key: ClientKeyRecord; user: typeof users.$inferSelect }
  | { ok: false; status: number; error: string }
> {
  const cleanKey = normalizeSecretKey(rawKey);
  if (cleanKey.length < 6) {
    return { ok: false, status: 400, error: 'Secret Key minimal 6 karakter.' };
  }
  const fp = fingerprintSecretKey(cleanKey);
  const db = getDb();
  const [row] = await db.select().from(clientKeys).where(eq(clientKeys.id, fp)).limit(1);
  if (!row || !verifySecretKeyHash(cleanKey, row.keyHash)) {
    return { ok: false, status: 401, error: 'Secret Key tidak valid atau tidak terdaftar.' };
  }
  if (row.status !== 'active') {
    return { ok: false, status: 403, error: 'Secret Key ini sedang dinonaktifkan oleh Administrator.' };
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    return { ok: false, status: 403, error: 'Masa aktif Secret Key ini sudah habis.' };
  }
  if (row.boundUid && row.boundUid !== user.uid) {
    return { ok: false, status: 409, error: 'Secret Key sudah terikat ke akun Google lain. Hubungi Admin untuk lepas ikatan.' };
  }

  try {
    const now = new Date();
    const label = now.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'short' });
    const updatedKey = await db.transaction(async (tx) => {
      if (user.activeKeyId && user.activeKeyId !== row.id) {
        await tx
          .update(clientKeys)
          .set({ boundUid: null, updatedAt: now })
          .where(eq(clientKeys.id, user.activeKeyId));
      }
      const [k] = await tx
        .update(clientKeys)
        .set({
          boundUid: user.uid,
          usage: sql`${clientKeys.usage} + 1`,
          lastActive: label,
          updatedAt: now,
        })
        .where(eq(clientKeys.id, row.id))
        .returning();
      await tx
        .update(users)
        .set({
          activeKeyId: row.id,
          plan: user.role === 'admin' ? 'Administrator Studio' : row.plan,
          updatedAt: now,
        })
        .where(eq(users.uid, user.uid));
      return k;
    });
    const [freshUser] = await db.select().from(users).where(eq(users.uid, user.uid)).limit(1);
    return { ok: true, key: mapKeyRowToClient(updatedKey), user: freshUser || user };
  } catch (err) {
    throw sanitizeDbError(err, 'Gagal mengaktifkan Secret Key.');
  }
}

export async function listClientKeys(): Promise<ClientKeyRecord[]> {
  const db = getDb();
  const rows = await db.select().from(clientKeys).orderBy(desc(clientKeys.createdAt));
  return rows.map(mapKeyRowToClient);
}

export async function createClientKey(input: {
  name: string;
  plan: string;
  durationDays: number;
  customKey?: string;
  note?: string;
}): Promise<{ ok: true; client: ClientKeyRecord; plainKey: string } | { ok: false; error: string }> {
  const cleanName = String(input.name || '').trim();
  if (!cleanName) return { ok: false, error: 'Nama client wajib diisi.' };
  const days = Math.max(1, Math.min(3650, Math.round(Number(input.durationDays) || 30)));
  const rawKey = input.customKey ? normalizeSecretKey(input.customKey) : generateSecretKey();
  if (rawKey.length < 6) return { ok: false, error: 'Custom Secret Key minimal 6 karakter.' };

  const fp = fingerprintSecretKey(rawKey);
  const expiresAt = new Date(Date.now() + days * 86_400_000);
  try {
    const db = getDb();
    const [existing] = await db.select({ id: clientKeys.id }).from(clientKeys).where(eq(clientKeys.id, fp)).limit(1);
    if (existing) {
      return { ok: false, error: 'Secret Key tersebut sudah digunakan. Gunakan key lain.' };
    }
    const [created] = await db
      .insert(clientKeys)
      .values({
        id: fp,
        keyHash: hashSecretKey(rawKey),
        keyMasked: maskSecretKey(rawKey),
        keySealed: sealSecretKey(rawKey),
        name: cleanName.slice(0, 100),
        plan: String(input.plan || 'Agency Pro').trim().slice(0, 64),
        status: 'active',
        durationDays: days,
        expiresAt,
        boundUid: null,
        usage: 0,
        lastActive: 'Belum pernah',
        note: String(input.note || '').slice(0, 300),
      })
      .returning();
    const client = mapKeyRowToClient(created);
    client.key = rawKey;
    return { ok: true, client, plainKey: rawKey };
  } catch (err) {
    throw sanitizeDbError(err, 'Gagal membuat Secret Key.');
  }
}

export async function updateClientKey(
  id: string,
  patch: { toggleStatus?: boolean; status?: 'active' | 'revoked'; addDays?: number; unbindUser?: boolean; plan?: string; name?: string }
): Promise<ClientKeyRecord | null> {
  const db = getDb();
  const [existing] = await db.select().from(clientKeys).where(eq(clientKeys.id, id)).limit(1);
  if (!existing) return null;

  let nextStatus = existing.status;
  if (patch.toggleStatus) {
    nextStatus = existing.status === 'active' ? 'revoked' : 'active';
  } else if (patch.status === 'active' || patch.status === 'revoked') {
    nextStatus = patch.status;
  }

  let nextExpiresAt = existing.expiresAt;
  let nextDuration = existing.durationDays;
  if (typeof patch.addDays === 'number' && Number.isFinite(patch.addDays) && patch.addDays !== 0) {
    const baseMs = Math.max(Date.now(), existing.expiresAt.getTime());
    nextExpiresAt = new Date(baseMs + Math.round(patch.addDays) * 86_400_000);
    nextDuration = Math.max(1, existing.durationDays + Math.round(patch.addDays));
  }

  const nextBoundUid = patch.unbindUser ? null : existing.boundUid;

  const [updated] = await db.transaction(async (tx) => {
    const rows = await tx
      .update(clientKeys)
      .set({
        status: nextStatus,
        expiresAt: nextExpiresAt,
        durationDays: nextDuration,
        boundUid: nextBoundUid,
        name: patch.name ? patch.name.trim().slice(0, 100) : existing.name,
        plan: patch.plan ? patch.plan.trim().slice(0, 64) : existing.plan,
        updatedAt: new Date(),
      })
      .where(eq(clientKeys.id, id))
      .returning();
    if (patch.unbindUser && existing.boundUid) {
      await tx
        .update(users)
        .set({ activeKeyId: null, updatedAt: new Date() })
        .where(eq(users.uid, existing.boundUid));
    }
    return rows;
  });

  return updated ? mapKeyRowToClient(updated) : null;
}

export async function regenerateClientKey(
  oldId: string
): Promise<{ client: ClientKeyRecord; plainKey: string; invalidatedUid: string | null } | null> {
  const db = getDb();
  const [existing] = await db.select().from(clientKeys).where(eq(clientKeys.id, oldId)).limit(1);
  if (!existing) return null;

  const newRaw = generateSecretKey();
  const newFp = fingerprintSecretKey(newRaw);
  const invalidatedUid = existing.boundUid;

  const created = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(clientKeys)
      .values({
        id: newFp,
        keyHash: hashSecretKey(newRaw),
        keyMasked: maskSecretKey(newRaw),
        keySealed: sealSecretKey(newRaw),
        name: existing.name,
        plan: existing.plan,
        status: existing.status,
        durationDays: existing.durationDays,
        expiresAt: existing.expiresAt,
        boundUid: null,
        usage: existing.usage,
        lastActive: existing.lastActive,
        note: existing.note,
      })
      .returning();
    if (invalidatedUid) {
      await tx
        .update(users)
        .set({ activeKeyId: null, updatedAt: new Date() })
        .where(eq(users.uid, invalidatedUid));
    }
    await tx.delete(clientKeys).where(eq(clientKeys.id, oldId));
    return inserted;
  });

  const client = mapKeyRowToClient(created);
  client.key = newRaw;
  return { client, plainKey: newRaw, invalidatedUid };
}

export async function deleteClientKey(id: string): Promise<{ deleted: boolean; invalidatedUid: string | null }> {
  const db = getDb();
  const [existing] = await db.select().from(clientKeys).where(eq(clientKeys.id, id)).limit(1);
  if (!existing) return { deleted: false, invalidatedUid: null };
  await db.transaction(async (tx) => {
    if (existing.boundUid) {
      await tx
        .update(users)
        .set({ activeKeyId: null, updatedAt: new Date() })
        .where(eq(users.uid, existing.boundUid));
    }
    await tx.delete(clientKeys).where(eq(clientKeys.id, id));
  });
  return { deleted: true, invalidatedUid: existing.boundUid };
}

export async function getGlobalSettings(): Promise<{ settings: AppSettings; syncVersion: number }> {
  const db = getDb();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.id, 'global')).limit(1);
  if (!row) {
    return {
      settings: { dailyRequestLimit: 20, announcement: '', maintenanceNote: '' },
      syncVersion: 1,
    };
  }
  return {
    settings: {
      dailyRequestLimit: row.dailyRequestLimit,
      announcement: row.announcement,
      maintenanceNote: row.maintenanceNote,
    },
    syncVersion: row.syncVersion,
  };
}

export async function updateGlobalSettings(patch: Partial<AppSettings>): Promise<{ settings: AppSettings; syncVersion: number }> {
  const db = getDb();
  const current = await getGlobalSettings();
  const next: AppSettings = {
    dailyRequestLimit:
      typeof patch.dailyRequestLimit === 'number' && Number.isFinite(patch.dailyRequestLimit)
        ? Math.max(1, Math.min(1000, Math.round(patch.dailyRequestLimit)))
        : current.settings.dailyRequestLimit,
    announcement: typeof patch.announcement === 'string' ? patch.announcement.slice(0, 500) : current.settings.announcement,
    maintenanceNote:
      typeof patch.maintenanceNote === 'string' ? patch.maintenanceNote.slice(0, 500) : current.settings.maintenanceNote,
  };
  const nextVersion = current.syncVersion + 1;
  await db
    .insert(appSettings)
    .values({
      id: 'global',
      dailyRequestLimit: next.dailyRequestLimit,
      announcement: next.announcement,
      maintenanceNote: next.maintenanceNote,
      syncVersion: nextVersion,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: appSettings.id,
      set: {
        dailyRequestLimit: next.dailyRequestLimit,
        announcement: next.announcement,
        maintenanceNote: next.maintenanceNote,
        syncVersion: nextVersion,
        updatedAt: new Date(),
      },
    });
  return { settings: next, syncVersion: nextVersion };
}

export async function bumpSyncVersion(): Promise<number> {
  const db = getDb();
  const [row] = await db
    .insert(appSettings)
    .values({
      id: 'global',
      dailyRequestLimit: 20,
      announcement: '',
      maintenanceNote: '',
      syncVersion: 2,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: appSettings.id,
      set: {
        syncVersion: sql`${appSettings.syncVersion} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning({ syncVersion: appSettings.syncVersion });
  return row?.syncVersion ?? 1;
}

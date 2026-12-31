import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { DEFAULT_PROMPT_TEMPLATES, getTodayJakartaIso } from '../lib/prompt-engine.ts';
import type {
  PromptDataType,
  PromptGeneratorSettings,
  PromptImportBatchRecord,
  PromptRunRecord,
  PromptTemplateRecord,
  PromptTemplateVersion,
} from '../types.ts';
import { getDb } from './index.ts';
import {
  promptBatches,
  promptRuns,
  promptSettings,
  promptTemplates,
  promptTemplateVersions,
} from './schema.ts';

const DEFAULT_SETTINGS: PromptGeneratorSettings = {
  defaults: {
    konten_trending: { period_days: 7, limit_n: 50 },
    produk_trending: { period_days: 7, limit_n: 50 },
    keyword_volume: { period_days: 30, limit_n: 50 },
  },
};

function toPeriod(v: number): 7 | 15 | 30 {
  return v === 15 ? 15 : v === 30 ? 30 : 7;
}

function toPromptType(v: string): PromptDataType {
  return v === 'produk_trending' || v === 'keyword_volume' ? v : 'konten_trending';
}

function mapTemplate(row: typeof promptTemplates.$inferSelect): PromptTemplateRecord {
  return {
    id: row.id,
    type: toPromptType(row.type),
    name: row.name,
    body: row.body,
    is_default: row.isDefault,
    is_active: row.isActive,
    version: row.version,
    updated_at: row.updatedAt.toISOString(),
  };
}

function mapVersion(row: typeof promptTemplateVersions.$inferSelect): PromptTemplateVersion {
  return {
    id: row.id,
    template_id: row.templateId,
    version: row.version,
    body: row.body,
    updated_at: row.updatedAt.toISOString(),
  };
}

function mapRun(row: typeof promptRuns.$inferSelect): PromptRunRecord {
  return {
    id: row.id,
    template_id: row.templateId,
    type: toPromptType(row.type),
    category_id: row.categoryId,
    category_label: row.categoryLabel,
    period_days: toPeriod(row.periodDays),
    limit_n: row.limitN,
    prompt_text: row.promptText,
    status: row.status === 'copied' || row.status === 'imported' ? row.status : 'pending',
    import_batch_id: row.importBatchId,
    batch_group: row.batchGroup,
    created_at: row.createdAt.toISOString(),
  };
}

function mapBatch(row: typeof promptBatches.$inferSelect): PromptImportBatchRecord {
  return {
    id: row.id,
    type: toPromptType(row.type),
    category_id: row.categoryId,
    category_label: row.categoryLabel,
    period_days: toPeriod(row.periodDays),
    captured_on: row.capturedOn,
    requested_n: row.requestedN,
    received_n: row.receivedN,
    saved_n: row.savedN,
    updated_n: row.updatedN,
    failed_n: row.failedN,
    draft_n: row.draftN,
    verified_id_n: row.verifiedIdN,
    rolled_back: row.rolledBack,
    prompt_run_id: row.promptRunId,
    prompt_text: row.promptText,
    inserted_ids: Array.isArray(row.insertedIds) ? row.insertedIds : [],
    updated_snapshots: Array.isArray(row.updatedSnapshots) ? row.updatedSnapshots : [],
    created_at: row.createdAt.toISOString(),
  };
}

export async function ensureDefaultPromptTemplates(): Promise<void> {
  const db = getDb();
  const existing = await db.select({ id: promptTemplates.id }).from(promptTemplates).limit(1);
  if (existing.length > 0) return;
  for (const type of ['konten_trending', 'produk_trending', 'keyword_volume'] as PromptDataType[]) {
    const def = DEFAULT_PROMPT_TEMPLATES[type];
    const id = `tpl_default_${type}`;
    await db
      .insert(promptTemplates)
      .values({
        id,
        type,
        name: def.name,
        body: def.body,
        isDefault: true,
        isActive: true,
        version: 1,
      })
      .onConflictDoNothing();
  }
}

export async function getPromptGeneratorState(): Promise<{
  templates: PromptTemplateRecord[];
  versions: PromptTemplateVersion[];
  runs: PromptRunRecord[];
  batches: PromptImportBatchRecord[];
  settings: PromptGeneratorSettings;
  todayJakarta: string;
}> {
  await ensureDefaultPromptTemplates();
  const db = getDb();
  const [tpls, vers, runs, batches, settingRow] = await Promise.all([
    db.select().from(promptTemplates).orderBy(promptTemplates.type, promptTemplates.name),
    db.select().from(promptTemplateVersions).orderBy(desc(promptTemplateVersions.updatedAt)).limit(100),
    db.select().from(promptRuns).orderBy(desc(promptRuns.createdAt)).limit(200),
    db.select().from(promptBatches).orderBy(desc(promptBatches.createdAt)).limit(100),
    db.select().from(promptSettings).where(eq(promptSettings.id, 'global')).limit(1),
  ]);

  const settings: PromptGeneratorSettings = settingRow[0]
    ? { defaults: settingRow[0].defaults as PromptGeneratorSettings['defaults'] }
    : DEFAULT_SETTINGS;

  return {
    templates: tpls.map(mapTemplate),
    versions: vers.map(mapVersion),
    runs: runs.map(mapRun),
    batches: batches.map(mapBatch),
    settings,
    todayJakarta: getTodayJakartaIso(),
  };
}

export async function createPromptTemplate(input: {
  type: PromptDataType;
  name: string;
  body: string;
}): Promise<PromptTemplateRecord> {
  const db = getDb();
  const id = `tpl_${crypto.randomBytes(6).toString('hex')}`;
  const [row] = await db
    .insert(promptTemplates)
    .values({
      id,
      type: input.type,
      name: input.name.trim().slice(0, 150),
      body: input.body,
      isDefault: false,
      isActive: true,
      version: 1,
    })
    .returning();
  return mapTemplate(row);
}

export async function updatePromptTemplate(
  id: string,
  patch: { name?: string; body?: string; is_active?: boolean; resetDefault?: boolean }
): Promise<PromptTemplateRecord | null> {
  const db = getDb();
  const [existing] = await db.select().from(promptTemplates).where(eq(promptTemplates.id, id)).limit(1);
  if (!existing) return null;

  const type = toPromptType(existing.type);
  const nextBody = patch.resetDefault
    ? DEFAULT_PROMPT_TEMPLATES[type].body
    : typeof patch.body === 'string'
    ? patch.body
    : existing.body;
  const nextName = patch.resetDefault
    ? DEFAULT_PROMPT_TEMPLATES[type].name
    : typeof patch.name === 'string' && patch.name.trim()
    ? patch.name.trim().slice(0, 150)
    : existing.name;
  const changedBody = nextBody !== existing.body;
  const nextVersion = changedBody ? existing.version + 1 : existing.version;

  if (changedBody) {
    await db.insert(promptTemplateVersions).values({
      id: `ver_${crypto.randomBytes(6).toString('hex')}`,
      templateId: existing.id,
      version: existing.version,
      body: existing.body,
    });
  }

  const [updated] = await db
    .update(promptTemplates)
    .set({
      name: nextName,
      body: nextBody,
      isActive: typeof patch.is_active === 'boolean' ? patch.is_active : existing.isActive,
      version: nextVersion,
      updatedAt: new Date(),
    })
    .where(eq(promptTemplates.id, id))
    .returning();
  return updated ? mapTemplate(updated) : null;
}

export async function duplicatePromptTemplate(id: string): Promise<PromptTemplateRecord | null> {
  const db = getDb();
  const [existing] = await db.select().from(promptTemplates).where(eq(promptTemplates.id, id)).limit(1);
  if (!existing) return null;
  return createPromptTemplate({
    type: toPromptType(existing.type),
    name: `${existing.name} (Salinan)`,
    body: existing.body,
  });
}

export async function updatePromptSettings(settings: PromptGeneratorSettings): Promise<PromptGeneratorSettings> {
  const db = getDb();
  await db
    .insert(promptSettings)
    .values({ id: 'global', defaults: settings.defaults, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: promptSettings.id,
      set: { defaults: settings.defaults, updatedAt: new Date() },
    });
  return settings;
}

export async function createPromptRuns(
  runs: Array<{
    template_id: string;
    type: PromptDataType;
    category_id: string;
    category_label: string;
    period_days: 7 | 15 | 30;
    limit_n: number | null;
    prompt_text: string;
    status?: 'pending' | 'copied' | 'imported';
    batch_group?: string | null;
  }>
): Promise<PromptRunRecord[]> {
  if (runs.length === 0) return [];
  const db = getDb();
  const rows = await db
    .insert(promptRuns)
    .values(
      runs.map((r) => ({
        id: `run_${crypto.randomBytes(6).toString('hex')}`,
        templateId: r.template_id,
        type: r.type,
        categoryId: r.category_id,
        categoryLabel: r.category_label,
        periodDays: r.period_days,
        limitN: r.limit_n,
        promptText: r.prompt_text,
        status: r.status || 'pending',
        batchGroup: r.batch_group || null,
      }))
    )
    .returning();
  return rows.map(mapRun);
}

export async function updatePromptRunStatus(
  id: string,
  status: 'pending' | 'copied' | 'imported',
  importBatchId?: string | null
): Promise<PromptRunRecord | null> {
  const db = getDb();
  const [row] = await db
    .update(promptRuns)
    .set({
      status,
      ...(importBatchId !== undefined ? { importBatchId } : {}),
    })
    .where(eq(promptRuns.id, id))
    .returning();
  return row ? mapRun(row) : null;
}

export async function createPromptBatchRecord(input: {
  type: PromptDataType;
  category_id: string;
  category_label: string;
  period_days: 7 | 15 | 30;
  requested_n: number | null;
  received_n: number;
  prompt_run_id?: string | null;
  prompt_text?: string;
}): Promise<PromptImportBatchRecord> {
  const db = getDb();
  const id = `pbatch_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const [row] = await db
    .insert(promptBatches)
    .values({
      id,
      type: input.type,
      categoryId: input.category_id,
      categoryLabel: input.category_label,
      periodDays: input.period_days,
      capturedOn: getTodayJakartaIso(),
      requestedN: input.requested_n,
      receivedN: input.received_n,
      savedN: input.received_n,
      updatedN: 0,
      failedN: 0,
      draftN: 0,
      verifiedIdN: 0,
      rolledBack: false,
      promptRunId: input.prompt_run_id || null,
      promptText: input.prompt_text || '',
    })
    .returning();
  if (input.prompt_run_id) {
    await updatePromptRunStatus(input.prompt_run_id, 'imported', id);
  }
  return mapBatch(row);
}

export async function getPromptBatchById(id: string): Promise<PromptImportBatchRecord | null> {
  const db = getDb();
  const [row] = await db.select().from(promptBatches).where(eq(promptBatches.id, id)).limit(1);
  return row ? mapBatch(row) : null;
}

export async function markPromptBatchRolledBack(id: string): Promise<PromptImportBatchRecord | null> {
  const db = getDb();
  const [row] = await db
    .update(promptBatches)
    .set({ rolledBack: true })
    .where(eq(promptBatches.id, id))
    .returning();
  return row ? mapBatch(row) : null;
}

import { getFreshIdToken } from './firebase';
import type {
  AppSettings,
  AuthSessionUser,
  CategoryNode,
  CheckJobRecord,
  ClientKeyRecord,
  CollectionFolder,
  ContentItem,
  HistoryItem,
  ImportBatchRowRecord,
  ImportHistoryRecord,
  ImportPreviewResult,
  ImportSection,
  KeywordItem,
  ProductItem,
  ProductViewLiveResult,
  PromptDataType,
  PromptGeneratorSettings,
  PromptImportBatchRecord,
  PromptRunRecord,
  PromptTemplateRecord,
  PromptTemplateVersion,
  SavedItem,
  ServiceRequestItem,
  TikTokVideoLiveResult,
} from '../types';

export class ApiError extends Error {
  status?: number;
  code?: string;
  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let inMemoryMediaToken: string | null = null;
let onUnauthorizedHandler: ((reason?: string) => void) | null = null;

export function setMediaToken(token: string | null): void {
  inMemoryMediaToken = token;
}

export function setUnauthorizedHandler(fn: ((reason?: string) => void) | null): void {
  onUnauthorizedHandler = fn;
}

async function resolveBearerToken(): Promise<string | null> {
  const fresh = await getFreshIdToken();
  if (fresh) {
    inMemoryMediaToken = fresh;
    return fresh;
  }
  return inMemoryMediaToken;
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = await resolveBearerToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
    cache: 'no-store',
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    code?: string;
  };

  if (!res.ok || data.ok === false) {
    if ((res.status === 401 || data.code === 'SESSION_INVALID') && onUnauthorizedHandler) {
      onUnauthorizedHandler(data.error);
    }
    throw new ApiError(data.error || `Permintaan gagal (${res.status}).`, res.status, data.code);
  }

  return data as T;
}

function withTokenParam(url: string): string {
  if (!inMemoryMediaToken) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(inMemoryMediaToken)}`;
}

export interface CatalogPageResult<T> {
  ok: true;
  items: T[];
  total: number;
  hasMore: boolean;
}

export interface CheckQueueStats {
  total: number;
  queued: number;
  paused: number;
  processing: number;
  done: number;
  failed: number;
  verified: number;
  partial: number;
  linkedProducts: number;
}

export const api = {
  // ---------- AUTH ----------
  getSession: () =>
    requestJson<{
      ok: true;
      authenticated: boolean;
      needsKey: boolean;
      reason?: string;
      user: AuthSessionUser;
      settings: AppSettings;
      syncVersion: number;
    }>('/api/auth/session'),

  redeemMemberKey: (secretKey: string) =>
    requestJson<{ ok: true; user: AuthSessionUser }>('/api/auth/redeem-key', {
      method: 'POST',
      body: JSON.stringify({ secretKey }),
    }),

  // ---------- WORKSPACE ----------
  getWorkspaceData: () =>
    requestJson<{
      ok: true;
      user: AuthSessionUser;
      syncVersion: number;
      updatedAt: string;
      settings: AppSettings;
      categories: CategoryNode[];
      collections: CollectionFolder[];
      savedItems: SavedItem[];
      history: HistoryItem[];
      requests: ServiceRequestItem[];
    }>('/api/workspace/data'),

  createCollection: (payload: { name: string; description?: string }) =>
    requestJson<{ ok: true; folder: CollectionFolder }>('/api/workspace/collections', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCollection: (id: string) =>
    requestJson<{ ok: true }>(`/api/workspace/collections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  toggleSavedItem: (item: SavedItem) =>
    requestJson<{ ok: true; savedItems: SavedItem[] }>('/api/workspace/saved', {
      method: 'POST',
      body: JSON.stringify({ ...item, mode: 'toggle' }),
    }),

  saveItemToCollection: (item: SavedItem) =>
    requestJson<{ ok: true; savedItems: SavedItem[] }>('/api/workspace/saved', {
      method: 'POST',
      body: JSON.stringify({ ...item, mode: 'upsert' }),
    }),

  deleteSavedItem: (id: string) =>
    requestJson<{ ok: true; savedItems: SavedItem[] }>(`/api/workspace/saved/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  addHistory: (entry: HistoryItem) =>
    requestJson<{ ok: true; history: HistoryItem[] }>('/api/workspace/history', {
      method: 'POST',
      body: JSON.stringify(entry),
    }),

  deleteHistoryItem: (id: string) =>
    requestJson<{ ok: true; history: HistoryItem[] }>(`/api/workspace/history/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  clearHistory: () =>
    requestJson<{ ok: true }>('/api/workspace/history', { method: 'DELETE' }),

  createServiceRequest: (payload: {
    title: string;
    service: string;
    priority: 'Normal' | 'Prioritas' | 'Urgent';
    notes?: string;
  }) =>
    requestJson<{ ok: true; request: ServiceRequestItem }>('/api/workspace/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // ---------- CATALOG READS ----------
  getCatalogSummary: (includeDrafts = false) =>
    requestJson<{
      ok: true;
      counts: { content: number; products: number; keywords: number; categories: number };
      categories: CategoryNode[];
    }>(`/api/catalog/summary${includeDrafts ? '?includeDrafts=true' : ''}`),

  getContentPage: (params: {
    limit?: number;
    offset?: number;
    cat?: string;
    subcat?: string;
    subsubcat?: string;
    q?: string;
    includeDrafts?: boolean;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    if (params.cat) qs.set('cat', params.cat);
    if (params.subcat) qs.set('subcat', params.subcat);
    if (params.subsubcat) qs.set('subsubcat', params.subsubcat);
    if (params.q) qs.set('q', params.q);
    if (params.includeDrafts) qs.set('includeDrafts', 'true');
    return requestJson<CatalogPageResult<ContentItem>>(`/api/catalog/content${qs.toString() ? `?${qs}` : ''}`);
  },

  getProductsPage: (params: {
    limit?: number;
    offset?: number;
    cat?: string;
    subcat?: string;
    subsubcat?: string;
    q?: string;
    includeDrafts?: boolean;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    if (params.cat) qs.set('cat', params.cat);
    if (params.subcat) qs.set('subcat', params.subcat);
    if (params.subsubcat) qs.set('subsubcat', params.subsubcat);
    if (params.q) qs.set('q', params.q);
    if (params.includeDrafts) qs.set('includeDrafts', 'true');
    return requestJson<CatalogPageResult<ProductItem>>(`/api/catalog/products${qs.toString() ? `?${qs}` : ''}`);
  },

  getKeywordsPage: (params: {
    limit?: number;
    offset?: number;
    cat?: string;
    subcat?: string;
    subsubcat?: string;
    q?: string;
    includeDrafts?: boolean;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    if (params.cat) qs.set('cat', params.cat);
    if (params.subcat) qs.set('subcat', params.subcat);
    if (params.subsubcat) qs.set('subsubcat', params.subsubcat);
    if (params.q) qs.set('q', params.q);
    if (params.includeDrafts) qs.set('includeDrafts', 'true');
    return requestJson<CatalogPageResult<KeywordItem>>(`/api/catalog/keywords${qs.toString() ? `?${qs}` : ''}`);
  },

  // ---------- LIVE MEDIA TOOLS ----------
  fetchProductView: (query: string) =>
    requestJson<{ ok: true; data: ProductViewLiveResult }>('/api/product-view', {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),

  resolveTikTokVideo: (query: string) =>
    requestJson<{ ok: true; data: TikTokVideoLiveResult }>('/api/tiktok-tools/resolve', {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),

  enrichMediaBatch: (section: 'content' | 'products', items: Array<Record<string, unknown>>) =>
    requestJson<{
      ok: true;
      items: Array<Record<string, unknown>>;
      enrichedCount: number;
      discoveredProducts: Array<Record<string, unknown>>;
    }>('/api/media/enrich-batch', {
      method: 'POST',
      body: JSON.stringify({ section, items }),
    }),

  buildImageDownloadUrl: (url: string, filename: string, format: 'jpeg' | 'png' = 'jpeg') => {
    const qs = new URLSearchParams({ url, filename, format });
    return withTokenParam(`/api/product-view/download-image?${qs.toString()}`);
  },

  buildVideoDownloadUrl: (url: string, filename: string, inline = false) => {
    const qs = new URLSearchParams({ url, filename, download: inline ? '0' : '1' });
    return withTokenParam(`/api/tiktok-tools/download?${qs.toString()}`);
  },

  buildProxyImageUrl: (url: string) => {
    const qs = new URLSearchParams({ url });
    return withTokenParam(`/api/media/proxy?${qs.toString()}`);
  },

  // ---------- ADMIN: CLIENT KEYS, SETTINGS & REQUESTS ----------
  listAdminClients: () =>
    requestJson<{ ok: true; clients: ClientKeyRecord[] }>('/api/admin/users'),

  createAdminClient: (payload: { name: string; plan: string; durationDays: number; customKey?: string }) =>
    requestJson<{ ok: true; client: ClientKeyRecord }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAdminClient: (
    id: string,
    patch: { toggleStatus?: boolean; status?: 'active' | 'revoked'; addDays?: number; unbindUser?: boolean; name?: string; plan?: string }
  ) =>
    requestJson<{ ok: true; client: ClientKeyRecord }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  regenerateAdminClientKey: (id: string) =>
    requestJson<{ ok: true; client: ClientKeyRecord }>(`/api/admin/users/${encodeURIComponent(id)}/regenerate-key`, {
      method: 'POST',
    }),

  deleteAdminClient: (id: string) =>
    requestJson<{ ok: true }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  updateAdminSettings: (patch: Partial<AppSettings>) =>
    requestJson<{ ok: true; settings: AppSettings; syncVersion: number }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  updateAdminRequest: (id: string, patch: { status?: ServiceRequestItem['status']; adminNote?: string }) =>
    requestJson<{ ok: true; request: ServiceRequestItem }>(`/api/admin/requests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  // ---------- ADMIN: CATEGORIES ----------
  createAdminCategory: (payload: { name: string; parentId: string | null }) =>
    requestJson<{ ok: true; node: CategoryNode }>('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAdminCategory: (id: string, patch: { isActive?: boolean; source_url?: string | null; is_pinned?: boolean; name?: string }) =>
    requestJson<{ ok: true; node: CategoryNode }>(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  seedDefaultCategories: () =>
    requestJson<{ ok: true; count: number }>('/api/admin/categories/seed', { method: 'POST' }),

  deleteCategoriesSql: (ids: string[]) =>
    requestJson<{ ok: true; deleted: number }>('/api/admin/categories', {
      method: 'DELETE',
      body: JSON.stringify({ ids }),
    }),

  // ---------- ADMIN: CLOUD SQL CATALOG, IMPORT & CHECK QUEUE ----------
  importCatalogSql: (payload: {
    section: ImportSection;
    forceSection?: boolean;
    rawInput: string;
    dryRun: boolean;
    enrich?: boolean;
    source?: 'bulk_import' | 'generator_prompt' | 'auto_discover';
    batchCategory?: { cat?: string; subcat?: string; subsubcat?: string };
    batchDate?: {
      mode: 'single' | 'range';
      date?: string;
      fromDate?: string;
      toDate?: string;
      overwrite?: boolean;
    };
  }) =>
    requestJson<{
      ok: true;
      preview: ImportPreviewResult;
      record?: ImportHistoryRecord;
      queuedJobs?: number;
    }>('/api/admin/sql/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  upsertBatchSql: (payload: {
    section: ImportSection;
    items: Array<Record<string, unknown>>;
    source?: string;
    actor?: string;
    enqueueChecks?: boolean;
    recordBatch?: boolean;
    batchId?: string;
  }) =>
    requestJson<{
      ok: true;
      inserted: number;
      updated: number;
      synced: number;
      queuedJobs: number;
    }>('/api/admin/sql/upsert-batch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCatalogItemSql: (section: ImportSection, id: string) =>
    requestJson<{ ok: true }>(`/api/admin/sql/catalog/${section}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getImportBatchesSql: (limit = 40) =>
    requestJson<{ ok: true; batches: ImportHistoryRecord[] }>(`/api/admin/sql/import-batches?limit=${limit}`),

  getImportBatchRowsSql: (batchId: string, opts: { outcome?: string; limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (opts.outcome) qs.set('outcome', opts.outcome);
    if (opts.limit) qs.set('limit', String(opts.limit));
    if (opts.offset) qs.set('offset', String(opts.offset));
    return requestJson<{ ok: true; rows: ImportBatchRowRecord[] }>(
      `/api/admin/sql/import-batches/${encodeURIComponent(batchId)}/rows${qs.toString() ? `?${qs}` : ''}`
    );
  },

  getCheckJobsSql: () =>
    requestJson<{ ok: true; jobs: CheckJobRecord[]; stats: CheckQueueStats }>('/api/admin/sql/check-jobs'),

  runCheckJobActionSql: (
    action: 'pause' | 'resume' | 'retry_failed' | 'retry_one' | 'clear_done' | 'wake',
    job?: CheckJobRecord
  ) =>
    requestJson<{ ok: true; jobs: CheckJobRecord[]; stats: CheckQueueStats }>('/api/admin/sql/check-jobs/action', {
      method: 'POST',
      body: JSON.stringify({ action, job, jobId: job?.id }),
    }),

  exportBackupSql: () =>
    requestJson<{ ok: true; backup: Record<string, unknown> }>('/api/admin/sql/backup'),

  restoreBackupSql: (backup: Record<string, unknown>) =>
    requestJson<{
      ok: true;
      counts: { categories: number; content: number; products: number; keywords: number };
    }>('/api/admin/sql/restore', {
      method: 'POST',
      body: JSON.stringify({ backup }),
    }),

  // ---------- ADMIN: GENERATOR PROMPT ----------
  getPromptGeneratorState: () =>
    requestJson<{
      ok: true;
      templates: PromptTemplateRecord[];
      versions: PromptTemplateVersion[];
      runs: PromptRunRecord[];
      batches: PromptImportBatchRecord[];
      categories: CategoryNode[];
      settings: PromptGeneratorSettings;
      todayJakarta: string;
    }>('/api/admin/prompt-generator/state'),

  createPromptTemplate: (payload: { type: PromptDataType; name: string; body: string }) =>
    requestJson<{ ok: true; template: PromptTemplateRecord }>('/api/admin/prompt-generator/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePromptTemplate: (
    id: string,
    patch: { name?: string; body?: string; is_active?: boolean; resetDefault?: boolean }
  ) =>
    requestJson<{ ok: true; template: PromptTemplateRecord }>(
      `/api/admin/prompt-generator/templates/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),

  duplicatePromptTemplate: (id: string) =>
    requestJson<{ ok: true; template: PromptTemplateRecord }>(
      `/api/admin/prompt-generator/templates/${encodeURIComponent(id)}/duplicate`,
      { method: 'POST' }
    ),

  updatePromptSettings: (settings: PromptGeneratorSettings) =>
    requestJson<{ ok: true; settings: PromptGeneratorSettings }>('/api/admin/prompt-generator/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),

  updateCategoryPromptMeta: (id: string, patch: { source_url?: string | null; is_pinned?: boolean }) =>
    requestJson<{ ok: true; node: CategoryNode }>(
      `/api/admin/prompt-generator/categories/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),

  importCategorySourceUrlsCsv: (csvText: string) =>
    requestJson<{ ok: true; updated: number; unmatched: string[] }>(
      '/api/admin/prompt-generator/categories/import-urls',
      { method: 'POST', body: JSON.stringify({ csvText }) }
    ),

  createPromptRuns: (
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
  ) =>
    requestJson<{ ok: true; runs: PromptRunRecord[] }>('/api/admin/prompt-generator/runs', {
      method: 'POST',
      body: JSON.stringify({ runs }),
    }),

  updatePromptRunStatus: (id: string, status: 'pending' | 'copied' | 'imported') =>
    requestJson<{ ok: true; run: PromptRunRecord }>(
      `/api/admin/prompt-generator/runs/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) }
    ),

  commitPromptImport: (payload: {
    type: PromptDataType;
    category_id: string;
    period_days: 7 | 15 | 30;
    requested_n: number | null;
    rows: Array<Record<string, unknown>>;
    prompt_run_id?: string | null;
    prompt_text?: string;
    enrich?: boolean;
  }) =>
    requestJson<{ ok: true; batch: PromptImportBatchRecord }>('/api/admin/prompt-generator/commit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  rollbackPromptBatch: (batchId: string) =>
    requestJson<{ ok: true; batch: PromptImportBatchRecord }>(
      `/api/admin/prompt-generator/batches/${encodeURIComponent(batchId)}/rollback`,
      { method: 'POST' }
    ),
};

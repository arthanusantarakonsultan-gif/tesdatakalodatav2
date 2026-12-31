export type ThemeMode = 'dark' | 'light';

export type UserRole = 'member' | 'admin';

export type RouteId =
  | 'beranda'
  | 'login'
  | 'konten-trending'
  | 'produk-trending'
  | 'keyword-volume'
  | 'produk-view'
  | 'tiktok-tools'
  | 'koleksi'
  | 'riwayat'
  | 'request-layanan'
  | 'admin';

export type CheckStatus =
  | 'pending'
  | 'processing'
  | 'verified'
  | 'partial'
  | 'not_found'
  | 'inactive'
  | 'blocked'
  | 'failed'
  | 'invalid_id';

export type ImportRowOutcome =
  | 'inserted'
  | 'updated'
  | 'duplicate_video'
  | 'merged_links'
  | 'invalid';

export interface ContentItem {
  id: string;
  title: string;
  productName: string;
  creator: string;
  handle: string;
  cat: string;
  subcat: string;
  subsubcat?: string;
  country: string;
  priceIdr: number;
  sold: number;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  durationSec: number;
  durationLabel: string;
  publishedAt: string;
  thumb: string;
  videoUrl: string;
  shopUrl: string;
  engagementRate: number;
  badge?: string;
  isAd?: boolean;
  dataSource?: 'terkunci' | 'manual' | 'impor' | 'adapter' | 'ai' | 'estimasi';
  verificationStatus?: 'verified_id' | 'unverified' | 'draft_review' | 'draft';
  isDraft?: boolean;
  periodDays?: 7 | 15 | 30;
  capturedOn?: string;
  importBatchId?: string;
  productId?: string;
  productIds?: string[];
  productCount?: number;
  gmvIdr?: number;
  productUrl?: string;
  musicTitle?: string;
  thumbCandidates?: string[];
  mediaStatus?: 'verified' | 'resolved' | 'pending' | 'fallback';
  checkStatus?: CheckStatus;
  checkedAt?: string;
  checkError?: string;
  sourceKind?: string;
  missingFields?: string[];
  enrichedAt?: string;
  tags?: string[];
  productSnapshot?: Record<string, unknown>;
  schemaVersion?: number;
}

export interface ProductItem {
  id: string;
  name: string;
  shop: string;
  cat: string;
  subcat: string;
  subsubcat?: string;
  publishedAt: string;
  country: string;
  priceIdr: number;
  commPct: number;
  sold7d: number;
  gmvIdr: number;
  likes: number;
  thumb: string;
  badge?: string;
  shopUrl?: string;
  productUrl?: string;
  shopLocation?: string;
  rating?: number;
  reviewCount?: number;
  estCommissionIdr?: number;
  conversionRate?: number;
  thumbCandidates?: string[];
  mediaStatus?: 'verified' | 'resolved' | 'pending' | 'fallback';
  checkStatus?: CheckStatus;
  checkedAt?: string;
  checkError?: string;
  sourceKind?: string;
  missingFields?: string[];
  linkedVideoCount?: number;
  enrichedAt?: string;
  tags?: string[];
  detailSnapshot?: Record<string, unknown>;
  schemaVersion?: number;
  dataSource?: 'terkunci' | 'manual' | 'impor' | 'adapter' | 'ai' | 'estimasi';
  verificationStatus?: 'verified_id' | 'unverified' | 'draft_review' | 'draft';
  isDraft?: boolean;
  periodDays?: 7 | 15 | 30;
  capturedOn?: string;
  importBatchId?: string;
}

export interface KeywordItem {
  id: string;
  kw: string;
  cat: string;
  subcat: string;
  subsubcat?: string;
  vol: number;
  sales: number;
  growth: number;
  comp: 'Low' | 'Medium' | 'High';
  publishedAt: string;
  peak: string;
  windowLabel: string;
  thumb: string;
  likes: number;
  bars: number[];
  related: string[];
  productIds?: string[];
  missingFields?: string[];
  searchIntent?: 'informational' | 'commercial' | 'transactional';
  cpcIdr?: number;
  thumbCandidates?: string[];
  mediaStatus?: 'verified' | 'resolved' | 'pending' | 'fallback';
  enrichedAt?: string;
  tags?: string[];
  schemaVersion?: number;
  dataSource?: 'terkunci' | 'manual' | 'impor' | 'adapter' | 'ai' | 'estimasi';
  verificationStatus?: 'verified_id' | 'unverified' | 'draft_review' | 'draft';
  isDraft?: boolean;
  periodDays?: 7 | 15 | 30;
  capturedOn?: string;
  importBatchId?: string;
}

export interface KeywordProductEntry {
  kw: string;
  intent: string;
  vol: string;
  trend: string;
  rel: number;
  pos: string;
  comp: string;
}

export interface KeywordProductDetail {
  title: string;
  cat: string;
  shop: string;
  thumb: string;
  totalVol: string;
  avgRel: string;
  bestPos: string;
  tags: string[];
  kws: KeywordProductEntry[];
}

export interface SkuVariant {
  id: string;
  name: string;
  price: string;
  orig: string;
  disc: string;
  stock: number;
}

export interface CollectionFolder {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface SavedItem {
  id: string;
  type: 'content' | 'product' | 'keyword';
  collectionId?: string;
  title: string;
  cat: string;
  savedAt: string;
  thumb: string;
  badge?: string;
  price?: string;
  m1Label: string;
  m1Val: string;
  m2Label: string;
  m2Val: string;
  m3Label: string;
  m3Val: string;
  rankVal?: string;
  link?: string;
}

export interface HistoryItem {
  id: string;
  type: 'request' | 'analysis' | 'tool';
  code: string;
  status: 'processing' | 'done' | 'queued';
  statusLabel: string;
  title: string;
  subtitle: string;
  time: string;
  steps: string[];
  activeStep: number;
  ctaLabel: string;
  ctaRoute: RouteId;
}

export interface ServiceRequestItem {
  id: string;
  userId?: string;
  userName?: string;
  title: string;
  service: string;
  priority: 'Normal' | 'Prioritas' | 'Urgent';
  date: string;
  status: 'Antrean' | 'Diproses' | 'Selesai';
  notes?: string;
  adminNote?: string;
}

export interface TikTokPreset {
  id: string;
  author: string;
  handle: string;
  duration: string;
  caption: string;
  stats: string;
  poster: string;
  music: string;
  segments: Array<{
    time: string;
    sec: number;
    text: string;
  }>;
}

export interface ClientKeyRecord {
  id: string;
  keyFingerprint?: string;
  name: string;
  key: string;
  keyMasked?: string;
  plan: string;
  status: 'Aktif' | 'Hampir Habis' | 'Nonaktif';
  daysLeft: number;
  expiresAt?: string;
  boundUid?: string | null;
  usage: number;
  lastActive: string;
  note?: string;
}

export interface CategoryNode {
  id: string;
  parentId: string | null;
  name: string;
  labelId?: string;
  slug: string;
  level: 1 | 2 | 3;
  isActive: boolean;
  sortOrder: number;
  aliases: string[];
  source_url?: string | null;
  is_pinned?: boolean;
}

export type ImportSection = 'content' | 'products' | 'keywords';

export interface ColumnMappingEntry {
  sourceHeader: string;
  targetField: string | null;
  confidence: 'exact' | 'alias' | 'unmapped';
}

export interface ImportRowIssue {
  rowIndex: number;
  field: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface ImportPreviewResult<T = Record<string, unknown>> {
  section: ImportSection;
  format: 'json' | 'csv' | 'tsv';
  totalRows: number;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  warningCount: number;
  insertedCount?: number;
  updatedCount?: number;
  duplicateVideoCount?: number;
  mergedLinksCount?: number;
  sectionCounts?: Record<ImportSection, number>;
  enrichedCount?: number;
  mappings: ColumnMappingEntry[];
  issues: ImportRowIssue[];
  previewRows: T[];
  rowOutcomes?: Array<{
    rowIndex: number;
    section: ImportSection;
    entityId?: string;
    outcome: ImportRowOutcome;
    sourcePath?: string;
    reason?: string;
    missingFields?: string[];
  }>;
}

export interface ImportBatchRecord {
  id: string;
  source: 'bulk_import' | 'generator_prompt' | 'auto_discover';
  format: 'json' | 'csv' | 'tsv';
  status: 'processing' | 'done' | 'failed';
  totalRows: number;
  insertedCount: number;
  updatedCount: number;
  duplicateVideoCount: number;
  mergedLinksCount: number;
  invalidCount: number;
  sectionCounts: Record<ImportSection, number>;
  actor: string;
  note?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ImportBatchRowRecord {
  rowIndex: number;
  section: ImportSection;
  entityId: string;
  outcome: ImportRowOutcome;
  sourcePath: string;
  reason: string;
  missingFields: string[];
  createdAt?: string;
}

export interface CheckJobRecord {
  id: string;
  kind: 'video' | 'product';
  entityId: string;
  query: string;
  sourceBatchId: string;
  status: 'queued' | 'processing' | 'done' | 'failed' | 'paused';
  checkStatus: CheckStatus;
  attempts: number;
  maxAttempts: number;
  nextRunAt: number;
  lockedAt: number;
  lockedBy: string;
  lastError: string;
  parentVideoId?: string;
  discoveredProductIds?: string[];
  cat?: string;
  subcat?: string;
  subsubcat?: string;
  country?: string;
  publishedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CatalogSnapshotRecord {
  id: string;
  section: 'products' | 'keywords';
  entityId: string;
  capturedOn: string;
  priceIdr?: number;
  sold7d?: number;
  gmvIdr?: number;
  commPct?: number;
  rating?: number;
  reviewCount?: number;
  vol?: number;
  sales?: number;
  growth?: number;
  comp?: string;
  batchId?: string;
  createdAt?: string;
}

export type ApiErrorCode =
  | 'INVALID_INPUT'
  | 'DISALLOWED_DOMAIN'
  | 'NOT_FOUND'
  | 'PRODUCT_INACTIVE'
  | 'TIMEOUT'
  | 'NO_STRUCTURED_DATA'
  | 'ACCESS_RESTRICTED'
  | 'FETCH_FAILED'
  | 'PAYLOAD_TOO_LARGE'
  | 'SESSION_INVALID';

export interface ProductViewSku {
  id: string;
  name: string;
  priceIdr: number;
  origPriceIdr: number;
  discountLabel: string;
  stock: number;
  image?: string | null;
}

export interface ProductViewReview {
  user: string;
  rating: number;
  date: string;
  variant: string;
  text: string;
}

export interface ProductViewLiveResult {
  productId: string;
  canonicalUrl: string;
  source: 'live' | 'catalog';
  sourceNote: string;
  title: string;
  shopName: string;
  categoryPath: string;
  rating: number;
  reviewCount: number;
  soldCount: number;
  totalStock: number;
  commPct: number;
  shippingFromIdr: number;
  isImported: boolean;
  warranty: string;
  shippingSummary: string;
  images: string[];
  descriptionBullets: string[];
  skus: ProductViewSku[];
  salesSeries: Array<{ hari: string; sold: number }>;
  reviews: ProductViewReview[];
  status?: 'aktif' | 'nonaktif' | 'tidak_diketahui';
  sellerAvatar?: string | null;
  fromCache?: boolean;
  fetchedAt: string;
}

export interface TikTokVideoVariant {
  label: string;
  url: string;
  quality: string;
  sizeLabel: string;
  sizeBytes?: number | null;
  watermark: boolean;
  proxied?: boolean;
}

export interface TikTokVideoLiveResult {
  videoId: string;
  canonicalUrl: string;
  source: 'live' | 'catalog';
  sourceKind?: 'rehydration' | 'oembed' | 'catalog';
  sourceNote: string;
  author: string;
  handle: string;
  avatarUrl: string | null;
  caption: string;
  durationSec: number;
  durationLabel: string;
  width?: number | null;
  height?: number | null;
  stats: {
    views: number;
    likes: number;
    comments: number;
    shares: number;
    collects: number;
  };
  coverUrl: string;
  musicTitle: string;
  musicAuthor?: string | null;
  musicUrl: string | null;
  variants: TikTokVideoVariant[];
  segments: Array<{ time: string; sec: number; text: string }>;
  fetchedAt: string;
}

export interface ImportHistoryRecord {
  id: string;
  section: ImportSection;
  format: 'json' | 'csv' | 'tsv';
  totalRows: number;
  inserted: number;
  updated: number;
  skipped: number;
  createdAt: string;
  actor: string;
  summary: string;
}

export interface AppSettings {
  dailyRequestLimit: number;
  announcement: string;
  maintenanceNote: string;
}

export interface AuthSessionUser {
  id: string;
  role: UserRole;
  name: string;
  email?: string;
  plan: string;
  keyMasked: string;
  keyFingerprint?: string | null;
  daysLeft: number | null;
  expiresAt: string | null;
}

export interface SessionConfigResponse {
  ok: boolean;
  adminConfiguredByEnv: boolean;
  adminClaimed: boolean;
  needsAdminSetup: boolean;
  storageBackend: 'firestore' | 'json-store';
}

export interface WorkspaceSnapshot {
  syncVersion: number;
  updatedAt: string;
  settings: AppSettings;
  content: ContentItem[];
  products: ProductItem[];
  keywords: KeywordItem[];
  categories: CategoryNode[];
  collections: CollectionFolder[];
  savedItems: SavedItem[];
  history: HistoryItem[];
  requests: ServiceRequestItem[];
}

export interface AdminResourceBreakdownItem {
  id: string;
  label: string;
  count: number;
  bytes: number;
  kb: number;
  pct: number;
}

export interface AdminResourceStats {
  totalBytes: number;
  totalKB: number;
  storageQuotaBytes: number;
  storagePct: number;
  moduleBreakdown: AdminResourceBreakdownItem[];
}

export interface AdminPeriodStats {
  days: 7 | 15 | 30;
  fromDate: string;
  toDate: string;
  importsInPeriod: number;
  rowsSyncedInPeriod: number;
  requestsInPeriod: number;
}

export interface AdminActivityLog {
  id: string;
  category: 'sync' | 'client' | 'request' | 'kategori';
  title: string;
  detail: string;
  badge: string;
  timestamp: string;
}

export interface AdminOverviewData {
  syncVersion: number;
  updatedAt: string;
  counts: {
    content: number;
    products: number;
    keywords: number;
    categories: number;
    activeClients: number;
    totalClients: number;
    pendingRequests: number;
    totalUsage: number;
  };
  resourceStats: AdminResourceStats;
  periodStats: AdminPeriodStats;
  activityLogs: AdminActivityLog[];
  settings: AppSettings;
  clients: ClientKeyRecord[];
  requests: ServiceRequestItem[];
  categories: CategoryNode[];
  importHistory: ImportHistoryRecord[];
}

export interface SyncEventPayload {
  type: 'catalog_updated' | 'request_updated' | 'categories_updated' | 'admin_updated' | 'session_invalidated' | 'connected';
  scope?: string;
  syncVersion?: number;
  timestamp?: string;
  reason?: string;
}

export interface AdminModuleDef {
  id: string;
  title: string;
  subtitle: string;
  storageKey: string;
  userUrl: string;
  filterField: string;
  columns: string[];
  fields: Array<{ key: string; label: string; type: string }>;
  sampleData: Array<Record<string, unknown>>;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'default' | 'success' | 'warning' | 'error';
}

// ---------- GENERATOR PROMPT MODULE ----------
export type PromptDataType = 'konten_trending' | 'produk_trending' | 'keyword_volume';

export interface PromptTemplateRecord {
  id: string;
  type: PromptDataType;
  name: string;
  body: string;
  is_default: boolean;
  is_active: boolean;
  version: number;
  updated_at: string;
}

export interface PromptTemplateVersion {
  id: string;
  template_id: string;
  version: number;
  body: string;
  updated_at: string;
}

export interface PromptRunRecord {
  id: string;
  template_id: string;
  type: PromptDataType;
  category_id: string;
  category_label: string;
  period_days: 7 | 15 | 30;
  limit_n: number | null;
  prompt_text: string;
  status: 'pending' | 'copied' | 'imported';
  import_batch_id: string | null;
  batch_group: string | null;
  created_at: string;
}

export interface PromptGeneratorSettings {
  defaults: Record<PromptDataType, { period_days: 7 | 15 | 30; limit_n: number }>;
}

export interface PromptImportBatchRecord {
  id: string;
  type: PromptDataType;
  category_id: string;
  category_label: string;
  period_days: 7 | 15 | 30;
  captured_on: string;
  requested_n: number | null;
  received_n: number;
  saved_n: number;
  updated_n: number;
  failed_n: number;
  draft_n: number;
  verified_id_n: number;
  rolled_back: boolean;
  prompt_run_id: string | null;
  prompt_text: string;
  inserted_ids: string[];
  updated_snapshots: Array<{ id: string; prev: Record<string, unknown> }>;
  created_at: string;
}

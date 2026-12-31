import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ---------- 1. AUTH & ACCESS CONTROL ----------

export const clientKeys = pgTable(
  'client_keys',
  {
    // SHA-256 hex fingerprint of the secret key (no plaintext stored in index)
    id: text('id').primaryKey(),
    keyHash: text('key_hash').notNull(),
    keyMasked: text('key_masked').notNull(),
    // Optional AES-256-GCM sealed copy (key: SESSION_SIGNING_SECRET); null if unavailable
    keySealed: text('key_sealed'),
    name: text('name').notNull(),
    plan: text('plan').notNull().default('Agency Pro'),
    status: text('status').notNull().default('active'), // 'active' | 'revoked'
    durationDays: integer('duration_days').notNull().default(30),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    boundUid: text('bound_uid'),
    usage: integer('usage').notNull().default(0),
    lastActive: text('last_active').notNull().default('Belum pernah'),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('client_keys_bound_uid_idx').on(t.boundUid),
    index('client_keys_status_expires_idx').on(t.status, t.expiresAt),
  ]
);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role').notNull().default('member'), // 'member' | 'admin'
    plan: text('plan').notNull().default('free'),
    activeKeyId: text('active_key_id').references(() => clientKeys.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('users_uid_idx').on(t.uid),
    index('users_email_idx').on(t.email),
  ]
);

export const appSettings = pgTable('app_settings', {
  id: text('id').primaryKey().default('global'),
  dailyRequestLimit: integer('daily_request_limit').notNull().default(20),
  announcement: text('announcement').notNull().default(''),
  maintenanceNote: text('maintenance_note').notNull().default(''),
  syncVersion: integer('sync_version').notNull().default(1),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ---------- 2. TAXONOMY ----------

export const categories = pgTable(
  'categories',
  {
    id: text('id').primaryKey(),
    parentId: text('parent_id'),
    name: text('name').notNull(),
    labelId: text('label_id'),
    slug: text('slug').notNull(),
    level: integer('level').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    aliases: jsonb('aliases').$type<string[]>().notNull().default([]),
    sourceUrl: text('source_url'),
    isPinned: boolean('is_pinned').notNull().default(false),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('categories_parent_idx').on(t.parentId),
    index('categories_level_sort_idx').on(t.level, t.sortOrder),
  ]
);

// ---------- 3. CATALOG ----------

export const catalogContent = pgTable(
  'catalog_content',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull().default(''),
    productName: text('product_name').notNull().default(''),
    creator: text('creator').notNull().default(''),
    handle: text('handle').notNull().default(''),
    cat: text('cat').notNull().default('Lainnya'),
    subcat: text('subcat').notNull().default('Umum'),
    subsubcat: text('subsubcat'),
    country: text('country').notNull().default('ID'),
    priceIdr: bigint('price_idr', { mode: 'number' }).notNull().default(0),
    sold: bigint('sold', { mode: 'number' }).notNull().default(0),
    views: bigint('views', { mode: 'number' }).notNull().default(0),
    likes: bigint('likes', { mode: 'number' }).notNull().default(0),
    comments: bigint('comments', { mode: 'number' }).notNull().default(0),
    shares: bigint('shares', { mode: 'number' }).notNull().default(0),
    durationSec: integer('duration_sec').notNull().default(0),
    durationLabel: text('duration_label').notNull().default('—'),
    publishedAt: text('published_at').notNull(),
    thumb: text('thumb').notNull().default(''),
    thumbCandidates: jsonb('thumb_candidates').$type<string[]>().notNull().default([]),
    videoUrl: text('video_url').notNull().default(''),
    shopUrl: text('shop_url').notNull().default(''),
    productUrl: text('product_url'),
    productId: text('product_id'),
    productIds: jsonb('product_ids').$type<string[]>().notNull().default([]),
    musicTitle: text('music_title'),
    gmvIdr: numeric('gmv_idr', { precision: 22, scale: 0 }).notNull().default('0'),
    engagementRate: numeric('engagement_rate', { precision: 10, scale: 4 }).notNull().default('0'),
    productCount: integer('product_count').notNull().default(0),
    badge: text('badge'),
    isAd: boolean('is_ad').notNull().default(false),
    mediaStatus: text('media_status').notNull().default('pending'),
    checkStatus: text('check_status').notNull().default('pending'),
    checkedAt: text('checked_at'),
    checkError: text('check_error'),
    sourceKind: text('source_kind'),
    missingFields: jsonb('missing_fields').$type<string[]>().notNull().default([]),
    enrichedAt: text('enriched_at'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    dataSource: text('data_source').notNull().default('impor'),
    verificationStatus: text('verification_status').notNull().default('unverified'),
    isDraft: boolean('is_draft').notNull().default(false),
    periodDays: integer('period_days'),
    capturedOn: text('captured_on'),
    importBatchId: text('import_batch_id'),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>(),
    productSnapshot: jsonb('product_snapshot').$type<Record<string, unknown>>(),
    schemaVersion: integer('schema_version').notNull().default(4),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('content_draft_pub_idx').on(t.isDraft, t.publishedAt),
    index('content_cat_sub_idx').on(t.cat, t.subcat),
    index('content_check_status_idx').on(t.checkStatus),
    index('content_batch_idx').on(t.importBatchId),
  ]
);

export const catalogProducts = pgTable(
  'catalog_products',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default(''),
    shop: text('shop').notNull().default(''),
    cat: text('cat').notNull().default('Lainnya'),
    subcat: text('subcat').notNull().default('Umum'),
    subsubcat: text('subsubcat'),
    publishedAt: text('published_at').notNull(),
    country: text('country').notNull().default('ID'),
    priceIdr: bigint('price_idr', { mode: 'number' }).notNull().default(0),
    commPct: numeric('comm_pct', { precision: 8, scale: 2 }).notNull().default('0'),
    sold7d: bigint('sold_7d', { mode: 'number' }).notNull().default(0),
    gmvIdr: numeric('gmv_idr', { precision: 22, scale: 0 }).notNull().default('0'),
    estCommissionIdr: bigint('est_commission_idr', { mode: 'number' }).notNull().default(0),
    conversionRate: numeric('conversion_rate', { precision: 10, scale: 4 }),
    likes: bigint('likes', { mode: 'number' }).notNull().default(0),
    rating: numeric('rating', { precision: 4, scale: 2 }).notNull().default('0'),
    reviewCount: bigint('review_count', { mode: 'number' }).notNull().default(0),
    shopLocation: text('shop_location'),
    thumb: text('thumb').notNull().default(''),
    thumbCandidates: jsonb('thumb_candidates').$type<string[]>().notNull().default([]),
    shopUrl: text('shop_url'),
    productUrl: text('product_url'),
    badge: text('badge'),
    linkedVideoCount: integer('linked_video_count').notNull().default(0),
    mediaStatus: text('media_status').notNull().default('pending'),
    checkStatus: text('check_status').notNull().default('pending'),
    checkedAt: text('checked_at'),
    checkError: text('check_error'),
    sourceKind: text('source_kind'),
    missingFields: jsonb('missing_fields').$type<string[]>().notNull().default([]),
    enrichedAt: text('enriched_at'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    dataSource: text('data_source').notNull().default('impor'),
    verificationStatus: text('verification_status').notNull().default('unverified'),
    isDraft: boolean('is_draft').notNull().default(false),
    periodDays: integer('period_days'),
    capturedOn: text('captured_on'),
    importBatchId: text('import_batch_id'),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>(),
    detailSnapshot: jsonb('detail_snapshot').$type<Record<string, unknown>>(),
    schemaVersion: integer('schema_version').notNull().default(4),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('products_draft_pub_idx').on(t.isDraft, t.publishedAt),
    index('products_cat_sub_idx').on(t.cat, t.subcat),
    index('products_check_status_idx').on(t.checkStatus),
    index('products_batch_idx').on(t.importBatchId),
  ]
);

export const catalogKeywords = pgTable(
  'catalog_keywords',
  {
    id: text('id').primaryKey(),
    kw: text('kw').notNull(),
    cat: text('cat').notNull().default('Lainnya'),
    subcat: text('subcat').notNull().default('Umum'),
    subsubcat: text('subsubcat'),
    vol: bigint('vol', { mode: 'number' }).notNull().default(0),
    sales: bigint('sales', { mode: 'number' }).notNull().default(0),
    growth: numeric('growth', { precision: 12, scale: 2 }).notNull().default('0'),
    comp: text('comp').notNull().default('Medium'),
    publishedAt: text('published_at').notNull(),
    peak: text('peak').notNull().default(''),
    windowLabel: text('window_label').notNull().default('30 hari'),
    thumb: text('thumb').notNull().default(''),
    thumbCandidates: jsonb('thumb_candidates').$type<string[]>().notNull().default([]),
    likes: bigint('likes', { mode: 'number' }).notNull().default(0),
    cpcIdr: bigint('cpc_idr', { mode: 'number' }),
    searchIntent: text('search_intent'),
    bars: jsonb('bars').$type<number[]>().notNull().default([]),
    related: jsonb('related').$type<string[]>().notNull().default([]),
    productIds: jsonb('product_ids').$type<string[]>().notNull().default([]),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    missingFields: jsonb('missing_fields').$type<string[]>().notNull().default([]),
    checkStatus: text('check_status').notNull().default('pending'),
    mediaStatus: text('media_status').notNull().default('pending'),
    enrichedAt: text('enriched_at'),
    dataSource: text('data_source').notNull().default('impor'),
    verificationStatus: text('verification_status').notNull().default('draft'),
    isDraft: boolean('is_draft').notNull().default(false),
    periodDays: integer('period_days'),
    capturedOn: text('captured_on'),
    importBatchId: text('import_batch_id'),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>(),
    schemaVersion: integer('schema_version').notNull().default(4),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('keywords_draft_pub_idx').on(t.isDraft, t.publishedAt),
    index('keywords_cat_sub_idx').on(t.cat, t.subcat),
    index('keywords_vol_idx').on(t.vol),
    index('keywords_batch_idx').on(t.importBatchId),
  ]
);

export const contentProductLinks = pgTable(
  'content_product_links',
  {
    videoId: text('video_id').notNull(),
    productId: text('product_id').notNull(),
    source: text('source').notNull().default('import'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.videoId, t.productId] }),
    index('cpl_product_idx').on(t.productId),
  ]
);

export const catalogSnapshots = pgTable(
  'catalog_snapshots',
  {
    entityType: text('entity_type').notNull(), // 'products' | 'keywords'
    entityId: text('entity_id').notNull(),
    capturedOn: text('captured_on').notNull(),
    metrics: jsonb('metrics').$type<Record<string, unknown>>().notNull().default({}),
    importBatchId: text('import_batch_id'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.entityType, t.entityId, t.capturedOn] })]
);

// ---------- 4. BULK IMPORT AUDIT & VERIFICATION QUEUE ----------

export const importBatches = pgTable(
  'import_batches',
  {
    id: text('id').primaryKey(),
    source: text('source').notNull().default('bulk_import'),
    format: text('format').notNull().default('json'),
    status: text('status').notNull().default('done'),
    totalRows: integer('total_rows').notNull().default(0),
    insertedCount: integer('inserted_count').notNull().default(0),
    updatedCount: integer('updated_count').notNull().default(0),
    duplicateVideoCount: integer('duplicate_video_count').notNull().default(0),
    mergedLinksCount: integer('merged_links_count').notNull().default(0),
    invalidCount: integer('invalid_count').notNull().default(0),
    queuedJobsCount: integer('queued_jobs_count').notNull().default(0),
    sectionCounts: jsonb('section_counts')
      .$type<{ content: number; products: number; keywords: number }>()
      .notNull()
      .default({ content: 0, products: 0, keywords: 0 }),
    actor: text('actor').notNull().default('Admin'),
    note: text('note').notNull().default(''),
    createdByUid: text('created_by_uid'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('import_batches_created_idx').on(t.createdAt)]
);

export const importBatchRows = pgTable(
  'import_batch_rows',
  {
    id: serial('id').primaryKey(),
    batchId: text('batch_id')
      .notNull()
      .references(() => importBatches.id, { onDelete: 'cascade' }),
    rowIndex: integer('row_index').notNull(),
    section: text('section').notNull(),
    entityId: text('entity_id').notNull().default(''),
    outcome: text('outcome').notNull(),
    sourcePath: text('source_path').notNull().default(''),
    reason: text('reason').notNull().default(''),
    missingFields: jsonb('missing_fields').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('import_batch_rows_batch_idx').on(t.batchId, t.rowIndex),
    index('import_batch_rows_outcome_idx').on(t.batchId, t.outcome),
  ]
);

export const checkJobs = pgTable(
  'check_jobs',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(), // 'video' | 'product'
    entityId: text('entity_id').notNull(),
    query: text('query').notNull(),
    sourceBatchId: text('source_batch_id').notNull().default(''),
    status: text('status').notNull().default('queued'), // 'queued' | 'processing' | 'done' | 'failed' | 'paused'
    checkStatus: text('check_status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    nextRunAt: bigint('next_run_at', { mode: 'number' }).notNull().default(0),
    lockedAt: bigint('locked_at', { mode: 'number' }).notNull().default(0),
    lockedBy: text('locked_by').notNull().default(''),
    lastError: text('last_error').notNull().default(''),
    parentVideoId: text('parent_video_id'),
    discoveredProductIds: jsonb('discovered_product_ids').$type<string[]>().notNull().default([]),
    cat: text('cat'),
    subcat: text('subcat'),
    subsubcat: text('subsubcat'),
    country: text('country'),
    publishedAt: text('published_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('check_jobs_poll_idx').on(t.status, t.nextRunAt),
    index('check_jobs_kind_entity_idx').on(t.kind, t.entityId),
  ]
);

// ---------- 5. USER WORKSPACE & SERVICE REQUESTS ----------

export const serviceRequests = pgTable(
  'service_requests',
  {
    id: text('id').primaryKey(),
    userUid: text('user_uid').notNull(),
    userName: text('user_name').notNull().default('Member'),
    title: text('title').notNull(),
    service: text('service').notNull(),
    priority: text('priority').notNull().default('Normal'),
    date: text('date').notNull(),
    status: text('status').notNull().default('Antrean'),
    notes: text('notes').notNull().default(''),
    adminNote: text('admin_note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('service_requests_user_idx').on(t.userUid, t.createdAt),
    index('service_requests_status_idx').on(t.status, t.createdAt),
  ]
);

export const userCollections = pgTable(
  'user_collections',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('user_collections_owner_idx').on(t.ownerUid, t.createdAt)]
);

export const userSavedItems = pgTable(
  'user_saved_items',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    type: text('type').notNull(), // 'content' | 'product' | 'keyword'
    collectionId: text('collection_id'),
    title: text('title').notNull(),
    cat: text('cat').notNull().default(''),
    savedAt: text('saved_at').notNull(),
    thumb: text('thumb').notNull().default(''),
    badge: text('badge'),
    price: text('price'),
    m1Label: text('m1_label').notNull().default(''),
    m1Val: text('m1_val').notNull().default(''),
    m2Label: text('m2_label').notNull().default(''),
    m2Val: text('m2_val').notNull().default(''),
    m3Label: text('m3_label').notNull().default(''),
    m3Val: text('m3_val').notNull().default(''),
    rankVal: text('rank_val'),
    link: text('link'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('user_saved_owner_idx').on(t.ownerUid, t.createdAt),
    index('user_saved_collection_idx').on(t.ownerUid, t.collectionId),
  ]
);

export const userHistory = pgTable(
  'user_history',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    type: text('type').notNull(), // 'request' | 'analysis' | 'tool'
    code: text('code').notNull().default(''),
    status: text('status').notNull().default('done'),
    statusLabel: text('status_label').notNull().default('Selesai'),
    title: text('title').notNull(),
    subtitle: text('subtitle').notNull().default(''),
    timeLabel: text('time_label').notNull().default(''),
    steps: jsonb('steps').$type<string[]>().notNull().default([]),
    activeStep: integer('active_step').notNull().default(0),
    ctaLabel: text('cta_label').notNull().default('Lihat'),
    ctaRoute: text('cta_route').notNull().default('konten-trending'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('user_history_owner_idx').on(t.ownerUid, t.createdAt)]
);

// ---------- 6. GENERATOR PROMPT ----------

export const promptSettings = pgTable('prompt_settings', {
  id: text('id').primaryKey().default('global'),
  defaults: jsonb('defaults')
    .$type<Record<string, { period_days: 7 | 15 | 30; limit_n: number }>>()
    .notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const promptTemplates = pgTable('prompt_templates', {
  id: text('id').primaryKey(),
  type: text('type').notNull(), // 'konten_trending' | 'produk_trending' | 'keyword_volume'
  name: text('name').notNull(),
  body: text('body').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  version: integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const promptTemplateVersions = pgTable(
  'prompt_template_versions',
  {
    id: text('id').primaryKey(),
    templateId: text('template_id')
      .notNull()
      .references(() => promptTemplates.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    body: text('body').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('prompt_tpl_ver_tpl_idx').on(t.templateId, t.version)]
);

export const promptRuns = pgTable(
  'prompt_runs',
  {
    id: text('id').primaryKey(),
    templateId: text('template_id').notNull(),
    type: text('type').notNull(),
    categoryId: text('category_id').notNull(),
    categoryLabel: text('category_label').notNull(),
    periodDays: integer('period_days').notNull().default(7),
    limitN: integer('limit_n'),
    promptText: text('prompt_text').notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'copied' | 'imported'
    importBatchId: text('import_batch_id'),
    batchGroup: text('batch_group'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('prompt_runs_group_idx').on(t.batchGroup),
    index('prompt_runs_created_idx').on(t.createdAt),
  ]
);

export const promptBatches = pgTable(
  'prompt_batches',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    categoryId: text('category_id').notNull(),
    categoryLabel: text('category_label').notNull(),
    periodDays: integer('period_days').notNull().default(7),
    capturedOn: text('captured_on').notNull(),
    requestedN: integer('requested_n'),
    receivedN: integer('received_n').notNull().default(0),
    savedN: integer('saved_n').notNull().default(0),
    updatedN: integer('updated_n').notNull().default(0),
    failedN: integer('failed_n').notNull().default(0),
    draftN: integer('draft_n').notNull().default(0),
    verifiedIdN: integer('verified_id_n').notNull().default(0),
    rolledBack: boolean('rolled_back').notNull().default(false),
    promptRunId: text('prompt_run_id'),
    promptText: text('prompt_text').notNull().default(''),
    insertedIds: jsonb('inserted_ids').$type<string[]>().notNull().default([]),
    updatedSnapshots: jsonb('updated_snapshots')
      .$type<Array<{ id: string; prev: Record<string, unknown> }>>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('prompt_batches_created_idx').on(t.createdAt)]
);

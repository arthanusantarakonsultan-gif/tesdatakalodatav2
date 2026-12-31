import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  History,
  Layers,
  Pin,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import { api } from '../../lib/api';
import { getCategoryAncestors } from '../../lib/categories';
import { computeDeterministicKeywordId } from '../../lib/import-engine';
import {
  PROMPT_PLACEHOLDERS,
  buildCategoryPathLabel,
  getCategoryPlaceholderValue,
  getTodayJakartaIso,
  parsePromptResultJson,
  renderPromptTemplate,
  validatePromptResultRows,
  validateTemplateBody,
} from '../../lib/prompt-engine';
import type {
  CategoryNode,
  ContentItem,
  KeywordItem,
  ProductItem,
  PromptDataType,
  PromptGeneratorSettings,
  PromptImportBatchRecord,
  PromptRunRecord,
  PromptTemplateRecord,
  PromptTemplateVersion,
} from '../../types';

interface GeneratorPromptPanelProps {
  content: ContentItem[];
  products: ProductItem[];
  keywords: KeywordItem[];
  onNotify: (text: string, tone?: 'default' | 'success' | 'warning' | 'error') => void;
  onSyncAll: () => Promise<void>;
}

type GenTab = 'buat' | 'tempel' | 'pengaturan' | 'riwayat';

const TYPE_META: Record<PromptDataType, { label: string; short: string }> = {
  konten_trending: { label: 'Konten Trending', short: 'Konten' },
  produk_trending: { label: 'Produk Trending', short: 'Produk' },
  keyword_volume: { label: 'Keyword Volume', short: 'Keyword' },
};

const LIMIT_PRESETS = [10, 25, 50, 100] as const;
const PERIOD_PRESETS: Array<7 | 15 | 30> = [7, 15, 30];

export function GeneratorPromptPanel({
  content,
  products,
  keywords,
  onNotify,
  onSyncAll,
}: GeneratorPromptPanelProps) {
  const [subTab, setSubTab] = useState<GenTab>('buat');
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<PromptTemplateRecord[]>([]);
  const [versions, setVersions] = useState<PromptTemplateVersion[]>([]);
  const [runs, setRuns] = useState<PromptRunRecord[]>([]);
  const [batches, setBatches] = useState<PromptImportBatchRecord[]>([]);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [todayJakarta, setTodayJakarta] = useState<string>(getTodayJakartaIso());
  const [settings, setSettings] = useState<PromptGeneratorSettings>({
    defaults: {
      konten_trending: { period_days: 7, limit_n: 50 },
      produk_trending: { period_days: 7, limit_n: 50 },
      keyword_volume: { period_days: 30, limit_n: 50 },
    },
  });

  // Tab 1: Buat Prompt state
  const [dataType, setDataType] = useState<PromptDataType>('konten_trending');
  const [periodDays, setPeriodDays] = useState<7 | 15 | 30>(7);
  const [limitN, setLimitN] = useState<number>(50);
  const [customLimit, setCustomLimit] = useState<string>('50');
  const [catSearch, setCatSearch] = useState('');
  const [lv1Id, setLv1Id] = useState('');
  const [lv2Id, setLv2Id] = useState('');
  const [lv3Id, setLv3Id] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [activeBatchGroup, setActiveBatchGroup] = useState<string | null>(null);
  const [lastRunId, setLastRunId] = useState<string | null>(null);
  const [busyQueue, setBusyQueue] = useState(false);

  // Tab 2: Tempel Hasil state
  const [pasteType, setPasteType] = useState<PromptDataType>('konten_trending');
  const [pasteCategoryId, setPasteCategoryId] = useState('');
  const [pastePeriod, setPastePeriod] = useState<7 | 15 | 30>(7);
  const [pasteRaw, setPasteRaw] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<string>>(new Set());
  const [enrichOnSave, setEnrichOnSave] = useState(true);
  const [savingBatch, setSavingBatch] = useState(false);
  const [lastSavedBatch, setLastSavedBatch] = useState<PromptImportBatchRecord | null>(null);

  // Tab 3: Pengaturan state
  const [editingTplId, setEditingTplId] = useState<string>('');
  const [tplNameDraft, setTplNameDraft] = useState('');
  const [tplBodyDraft, setTplBodyDraft] = useState('');
  const [newTplType, setNewTplType] = useState<PromptDataType>('konten_trending');
  const [newTplName, setNewTplName] = useState('');
  const [urlFilter, setUrlFilter] = useState('');
  const [urlDrafts, setUrlDrafts] = useState<Record<string, string>>({});
  const [csvUrlText, setCsvUrlText] = useState('');

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPromptGeneratorState();
      setTemplates(res.templates);
      setVersions(res.versions);
      setRuns(res.runs);
      setBatches(res.batches);
      setCategories(res.categories);
      setSettings(res.settings);
      setTodayJakarta(res.todayJakarta);

      // Initialize default level 1 selection if empty
      const roots = res.categories.filter((c) => c.level === 1 && c.isActive);
      setLv1Id((prev) => prev || roots[0]?.id || '');
      setPasteCategoryId((prev) => prev || roots[0]?.id || '');

      const firstGroup = res.runs.find((r) => r.batch_group)?.batch_group || null;
      setActiveBatchGroup((prev) => prev || firstGroup);

      const firstTpl = res.templates.find((t) => t.type === 'konten_trending' && t.is_active) || res.templates[0];
      if (firstTpl) {
        setEditingTplId((prev) => prev || firstTpl.id);
        setTplNameDraft((prev) => prev || firstTpl.name);
        setTplBodyDraft((prev) => prev || firstTpl.body);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat Generator Prompt', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Sort pinned categories first
  const sortCats = (list: CategoryNode[]) =>
    [...list].sort(
      (a, b) =>
        Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned)) ||
        a.sortOrder - b.sortOrder ||
        a.name.localeCompare(b.name, 'id')
    );

  const rootCats = useMemo(
    () => sortCats(categories.filter((c) => c.level === 1 && c.isActive)),
    [categories]
  );
  const lv2Cats = useMemo(
    () => (lv1Id ? sortCats(categories.filter((c) => c.parentId === lv1Id && c.isActive)) : []),
    [categories, lv1Id]
  );
  const lv3Cats = useMemo(
    () => (lv2Id ? sortCats(categories.filter((c) => c.parentId === lv2Id && c.isActive)) : []),
    [categories, lv2Id]
  );

  const catSearchResults = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return [];
    return sortCats(
      categories.filter(
        (c) =>
          c.isActive &&
          (`${c.name} ${c.labelId || ''} ${c.slug} ${(c.aliases || []).join(' ')}`.toLowerCase().includes(q))
      )
    ).slice(0, 12);
  }, [catSearch, categories]);

  const activeCategoryId = lv3Id || lv2Id || lv1Id;

  const activeTemplatesForType = useMemo(
    () => templates.filter((t) => t.type === dataType && t.is_active),
    [templates, dataType]
  );

  const activeTemplate = useMemo(() => {
    return (
      activeTemplatesForType.find((t) => t.id === selectedTemplateId) ||
      activeTemplatesForType[0] ||
      templates.find((t) => t.type === dataType) ||
      null
    );
  }, [activeTemplatesForType, dataType, selectedTemplateId, templates]);

  const promptPreview = useMemo(() => {
    if (!activeTemplate || !activeCategoryId) {
      return { text: '', unresolved: [...PROMPT_PLACEHOLDERS] };
    }
    const katVal = getCategoryPlaceholderValue(categories, activeCategoryId);
    return renderPromptTemplate({
      body: activeTemplate.body,
      kategori: katVal,
      hari: periodDays,
      jumlah: dataType === 'keyword_volume' ? null : limitN,
      tanggal: todayJakarta,
    });
  }, [activeCategoryId, activeTemplate, categories, dataType, limitN, periodDays, todayJakarta]);

  const canCopy = Boolean(promptPreview.text && promptPreview.unresolved.length === 0);

  // Batch queue derived from persisted runs
  const queueRuns = useMemo(
    () => (activeBatchGroup ? runs.filter((r) => r.batch_group === activeBatchGroup) : []),
    [activeBatchGroup, runs]
  );
  const queueDoneCount = useMemo(
    () => queueRuns.filter((r) => r.status !== 'pending').length,
    [queueRuns]
  );

  const handleSelectType = (next: PromptDataType) => {
    setDataType(next);
    const def = settings.defaults[next];
    if (def) {
      setPeriodDays(def.period_days);
      setLimitN(def.limit_n);
      setCustomLimit(String(def.limit_n));
    }
    setSelectedTemplateId('');
  };

  const handleSelectSearchCategory = (node: CategoryNode) => {
    const map = new Map(categories.map((c) => [c.id, c]));
    if (node.level === 1) {
      setLv1Id(node.id);
      setLv2Id('');
      setLv3Id('');
    } else if (node.level === 2) {
      setLv1Id(node.parentId || '');
      setLv2Id(node.id);
      setLv3Id('');
    } else {
      const parent = node.parentId ? map.get(node.parentId) : undefined;
      setLv1Id(parent?.parentId || '');
      setLv2Id(parent?.id || '');
      setLv3Id(node.id);
    }
    setCatSearch('');
  };

  const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };

  const handleCopyPrompt = async (openPasteTab = false) => {
    if (!canCopy || !activeTemplate || !activeCategoryId) return;
    await copyToClipboard(promptPreview.text);
    onNotify('Tersalin', 'success');

    try {
      const label = buildCategoryPathLabel(categories, activeCategoryId);
      const res = await api.createPromptRuns([
        {
          template_id: activeTemplate.id,
          type: dataType,
          category_id: activeCategoryId,
          category_label: label,
          period_days: periodDays,
          limit_n: dataType === 'keyword_volume' ? null : limitN,
          prompt_text: promptPreview.text,
          status: 'copied',
        },
      ]);
      const created = res.runs[0];
      if (created) {
        setRuns((prev) => [created, ...prev]);
        setLastRunId(created.id);
      }
    } catch {
      // Non-fatal if run log fails
    }

    if (openPasteTab) {
      setPasteType(dataType);
      setPasteCategoryId(activeCategoryId);
      setPastePeriod(periodDays);
      setSubTab('tempel');
    }
  };

  const handleGenerateBulkQueue = async () => {
    if (!activeTemplate) return;
    const parentId = lv2Id || lv1Id;
    if (!parentId) return;
    const descendants = sortCats(categories.filter((c) => c.parentId === parentId && c.isActive));
    if (descendants.length === 0) {
      onNotify('Kategori ini tidak memiliki kategori turunan.', 'warning');
      return;
    }
    setBusyQueue(true);
    try {
      const groupId = `grp_${Date.now().toString(36)}`;
      const payload = descendants.map((d) => {
        const katVal = getCategoryPlaceholderValue(categories, d.id);
        const rendered = renderPromptTemplate({
          body: activeTemplate.body,
          kategori: katVal,
          hari: periodDays,
          jumlah: dataType === 'keyword_volume' ? null : limitN,
          tanggal: todayJakarta,
        });
        return {
          template_id: activeTemplate.id,
          type: dataType,
          category_id: d.id,
          category_label: buildCategoryPathLabel(categories, d.id),
          period_days: periodDays,
          limit_n: dataType === 'keyword_volume' ? null : limitN,
          prompt_text: rendered.text,
          status: 'pending' as const,
          batch_group: groupId,
        };
      });
      const res = await api.createPromptRuns(payload);
      setRuns((prev) => [...res.runs, ...prev]);
      setActiveBatchGroup(groupId);
      onNotify(`${res.runs.length} prompt turunan dibuat`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat antrean massal', 'error');
    } finally {
      setBusyQueue(false);
    }
  };

  const handleCopyQueueRow = async (run: PromptRunRecord) => {
    await copyToClipboard(run.prompt_text);
    onNotify('Tersalin', 'success');
    setLastRunId(run.id);
    setPasteType(run.type);
    setPasteCategoryId(run.category_id);
    setPastePeriod(run.period_days);
    try {
      const res = await api.updatePromptRunStatus(run.id, run.status === 'imported' ? 'imported' : 'copied');
      setRuns((prev) => prev.map((x) => (x.id === run.id ? res.run : x)));
    } catch {
      // ignore
    }
  };

  const handleCopyNextInQueue = async () => {
    const next = queueRuns.find((r) => r.status === 'pending');
    if (!next) {
      onNotify('Semua prompt dalam antrean sudah disalin!', 'success');
      return;
    }
    await handleCopyQueueRow(next);
  };

  // Tab 2: Live parse & validate JSON
  const parsedPaste = useMemo(() => {
    if (!pasteRaw.trim()) return null;
    return parsePromptResultJson(pasteRaw);
  }, [pasteRaw]);

  const existingIdsForPaste = useMemo(() => {
    if (pasteType === 'konten_trending') return new Set(content.map((c) => c.id));
    if (pasteType === 'produk_trending') return new Set(products.map((p) => p.id));
    return new Set(keywords.map((k) => k.kw.toLowerCase()));
  }, [content, keywords, pasteType, products]);

  const validation = useMemo(() => {
    if (!parsedPaste || !parsedPaste.ok || parsedPaste.emptyArray) return null;
    return validatePromptResultRows({
      type: pasteType,
      rows: parsedPaste.rows,
      existingIds: existingIdsForPaste,
    });
  }, [existingIdsForPaste, parsedPaste, pasteType]);

  // Auto-select valid rows when pasted JSON changes
  useEffect(() => {
    if (!validation) {
      setSelectedRowKeys(new Set());
      return;
    }
    const next = new Set<string>();
    for (const r of validation.validated) {
      if (r.selectedDefault) next.add(`${r.index}:${r.key}`);
    }
    setSelectedRowKeys(next);
  }, [validation]);

  const handleCommitSelected = async () => {
    if (!validation || !pasteCategoryId) return;
    const rowsToSave = validation.validated
      .filter((r) => selectedRowKeys.has(`${r.index}:${r.key}`) && r.status !== 'Bermasalah')
      .map((r) => r.normalized);
    if (rowsToSave.length === 0) {
      onNotify('Pilih minimal 1 baris valid untuk disimpan.', 'warning');
      return;
    }
    setSavingBatch(true);
    try {
      const res = await api.commitPromptImport({
        type: pasteType,
        category_id: pasteCategoryId,
        period_days: pastePeriod,
        requested_n: pasteType === 'keyword_volume' ? null : limitN,
        rows: rowsToSave,
        prompt_run_id: lastRunId,
        prompt_text: promptPreview.text,
        enrich: enrichOnSave,
      });
      setLastSavedBatch(res.batch);
      setBatches((prev) => [res.batch, ...prev]);
      setPasteRaw('');
      if (lastRunId) {
        setRuns((prev) =>
          prev.map((r) => (r.id === lastRunId ? { ...r, status: 'imported', import_batch_id: res.batch.id } : r))
        );
      }

      // Persist committed rows directly to Cloud SQL PostgreSQL with server-side check queue
      const chain = getCategoryAncestors(categories, pasteCategoryId);
      const rootCat = chain[0]?.name || 'Lainnya';
      const subcat = chain[1]?.name || 'Umum';
      const subsubcat = chain[2]?.name || undefined;
      const capturedOn = res.batch.captured_on || getTodayJakartaIso();
      const batchId = res.batch.id;

      let queuedJobs = 0;
      let savedSqlSummary = '';

      if (pasteType === 'konten_trending') {
        const fsContent: ContentItem[] = rowsToSave.map((row) => {
          const vid = String(row.video_id || '').trim();
          const pid = row.product_id ? String(row.product_id).trim() : '';
          const sold = Math.max(0, Math.round(Number(row.total_sales || 0)));
          const gmv = Math.max(0, Math.round(Number(row.gmv || 0)));
          const missingFields: string[] = ['title', 'creator', 'handle', 'views', 'likes', 'comments', 'shares', 'durationSec', 'thumb'];
          if (!sold) missingFields.push('sold');
          if (!gmv) missingFields.push('gmvIdr');
          return {
            id: vid,
            title: '',
            productName: '',
            creator: '',
            handle: '',
            cat: rootCat,
            subcat,
            subsubcat,
            country: 'Indonesia',
            priceIdr: gmv > 0 && sold > 0 ? Math.round(gmv / sold) : 0,
            sold,
            views: 0,
            likes: 0,
            comments: 0,
            shares: 0,
            durationSec: 0,
            durationLabel: '—',
            publishedAt: capturedOn,
            thumb: '',
            mediaStatus: 'pending',
            checkStatus: 'pending',
            missingFields,
            schemaVersion: 3,
            gmvIdr: gmv > 0 ? gmv : undefined,
            videoUrl: `https://www.tiktok.com/@_/video/${vid}`,
            shopUrl: pid ? `https://shop-id.tokopedia.com/pdp/${pid}` : '',
            engagementRate: 0,
            badge: 'Angka AI · Menunggu Cek',
            dataSource: 'ai',
            verificationStatus: 'unverified',
            isDraft: false,
            periodDays: pastePeriod,
            capturedOn,
            importBatchId: batchId,
            productId: pid || undefined,
            productIds: pid ? [pid] : [],
          };
        });
        const up = await api.upsertBatchSql({
          section: 'content',
          items: fsContent as unknown as Array<Record<string, unknown>>,
          source: 'generator_prompt',
          actor: 'Generator Prompt',
          enqueueChecks: enrichOnSave,
          batchId,
        });
        queuedJobs = up.queuedJobs || 0;
        savedSqlSummary = `${up.inserted ?? 0} baru, ${up.updated ?? 0} diperbarui`;
      } else if (pasteType === 'produk_trending') {
        const fsProducts: ProductItem[] = rowsToSave.map((row) => {
          const pid = String(row.product_id || '').trim();
          const priceIdr = Math.max(0, Math.round(Number(row.harga_produk_idr || 0)));
          const commPct = Math.max(0, Number(row.komisi_persen || 0));
          const sold7d = Math.max(0, Math.round(Number(row.total_sales || 0)));
          const gmvIdr = Math.max(0, Math.round(Number(row.gmv_idr || (priceIdr > 0 && sold7d > 0 ? priceIdr * sold7d : 0))));
          const missingFields: string[] = ['name', 'shop', 'thumb'];
          if (!priceIdr) missingFields.push('priceIdr');
          if (!commPct) missingFields.push('commPct');
          if (!sold7d) missingFields.push('sold7d');
          return {
            id: pid,
            name: '',
            shop: '',
            cat: rootCat,
            subcat,
            subsubcat,
            publishedAt: capturedOn,
            country: 'Indonesia',
            priceIdr,
            commPct,
            sold7d,
            gmvIdr,
            estCommissionIdr: priceIdr > 0 && commPct > 0 ? Math.round((priceIdr * commPct) / 100) : undefined,
            likes: 0,
            thumb: '',
            mediaStatus: 'pending',
            checkStatus: 'pending',
            missingFields,
            schemaVersion: 3,
            shopUrl: `https://shop-id.tokopedia.com/pdp/${pid}`,
            productUrl: `https://shop-id.tokopedia.com/pdp/${pid}`,
            badge: 'Angka AI · Menunggu Cek',
            dataSource: 'ai',
            verificationStatus: 'unverified',
            isDraft: false,
            periodDays: pastePeriod,
            capturedOn,
            importBatchId: batchId,
          };
        });
        const up = await api.upsertBatchSql({
          section: 'products',
          items: fsProducts as unknown as Array<Record<string, unknown>>,
          source: 'generator_prompt',
          actor: 'Generator Prompt',
          enqueueChecks: enrichOnSave,
          batchId,
        });
        queuedJobs = up.queuedJobs || 0;
        savedSqlSummary = `${up.inserted ?? 0} baru, ${up.updated ?? 0} diperbarui`;
      } else {
        const fsKeywords: KeywordItem[] = rowsToSave.map((row) => {
          const kw = String(row.keyword || '').trim();
          const compVal = String(row.competition || 'Medium');
          const comp: KeywordItem['comp'] =
            compVal === 'Low' || compVal === 'High' ? compVal : 'Medium';
          const vol = Math.max(0, Math.round(Number(row.est_search_volume || 0)));
          const sales = Math.max(0, Math.round(Number(row.content_count || 0)));
          const growth = Number(row.growth_persen || 0);
          const missingFields: string[] = [];
          if (!vol) missingFields.push('vol');
          if (!sales) missingFields.push('sales');
          if (row.growth_persen === undefined || row.growth_persen === null || row.growth_persen === '') {
            missingFields.push('growth');
          }
          return {
            id: computeDeterministicKeywordId(kw, 'Indonesia', rootCat),
            kw,
            cat: rootCat,
            subcat,
            subsubcat,
            vol,
            sales,
            growth,
            comp,
            publishedAt: capturedOn,
            peak: capturedOn.slice(0, 7),
            windowLabel: `${pastePeriod} hari`,
            thumb: '',
            likes: 0,
            bars: [],
            related: [kw],
            missingFields,
            schemaVersion: 3,
            dataSource: 'ai',
            verificationStatus: 'draft',
            isDraft: false,
            periodDays: pastePeriod,
            capturedOn,
            importBatchId: batchId,
          };
        });
        const up = await api.upsertBatchSql({
          section: 'keywords',
          items: fsKeywords as unknown as Array<Record<string, unknown>>,
          source: 'generator_prompt',
          actor: 'Generator Prompt',
          enqueueChecks: false,
          batchId,
        });
        savedSqlSummary = `${up.inserted ?? 0} baru, ${up.updated ?? 0} diperbarui`;
      }

      onNotify(
        queuedJobs > 0
          ? `Tersimpan ke Cloud SQL (${savedSqlSummary}) · ${queuedJobs} item masuk antrean cek server`
          : `Tersimpan ke Cloud SQL (${savedSqlSummary})`,
        'success'
      );
      await onSyncAll();
    } catch (err) {
      console.error('[GeneratorPromptPanel] handleCommitSelected failed:', err);
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan batch ke database', 'error');
    } finally {
      setSavingBatch(false);
    }
  };

  const handleRollbackBatch = async (batchId: string) => {
    try {
      await api.rollbackPromptBatch(batchId);
      setBatches((prev) => prev.map((b) => (b.id === batchId ? { ...b, rolled_back: true } : b)));
      if (lastSavedBatch?.id === batchId) {
        setLastSavedBatch((prev) => (prev ? { ...prev, rolled_back: true } : null));
      }
      onNotify('Batch berhasil dibatalkan & data dipulihkan', 'success');
      await onSyncAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membatalkan batch', 'error');
    }
  };

  // Tab 3 handlers
  const handleSelectEditTemplate = (tpl: PromptTemplateRecord) => {
    setEditingTplId(tpl.id);
    setTplNameDraft(tpl.name);
    setTplBodyDraft(tpl.body);
  };

  const handleSaveTemplate = async () => {
    if (!editingTplId) return;
    try {
      const res = await api.updatePromptTemplate(editingTplId, {
        name: tplNameDraft,
        body: tplBodyDraft,
      });
      setTemplates((prev) => prev.map((t) => (t.id === res.template.id ? res.template : t)));
      onNotify('Template disimpan (versi baru tercatat)', 'success');
      await loadState();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan template', 'error');
    }
  };

  const handleResetTemplateDefault = async () => {
    if (!editingTplId) return;
    try {
      const res = await api.updatePromptTemplate(editingTplId, { resetDefault: true });
      setTemplates((prev) => prev.map((t) => (t.id === res.template.id ? res.template : t)));
      setTplNameDraft(res.template.name);
      setTplBodyDraft(res.template.body);
      onNotify('Template dikembalikan ke bawaan', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal reset template', 'error');
    }
  };

  const handleCreateTemplate = async () => {
    if (!newTplName.trim()) {
      onNotify('Nama template baru wajib diisi.', 'warning');
      return;
    }
    try {
      const res = await api.createPromptTemplate({
        type: newTplType,
        name: newTplName.trim(),
        body: tplBodyDraft,
      });
      setTemplates((prev) => [...prev, res.template]);
      handleSelectEditTemplate(res.template);
      setNewTplName('');
      onNotify('Template baru ditambahkan', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah template', 'error');
    }
  };

  const handleDuplicateTemplate = async (id: string) => {
    try {
      const res = await api.duplicatePromptTemplate(id);
      setTemplates((prev) => [...prev, res.template]);
      handleSelectEditTemplate(res.template);
      onNotify('Template diduplikasi', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menduplikasi template', 'error');
    }
  };

  const handleToggleTemplateActive = async (tpl: PromptTemplateRecord) => {
    try {
      const res = await api.updatePromptTemplate(tpl.id, { is_active: !tpl.is_active });
      setTemplates((prev) => prev.map((t) => (t.id === res.template.id ? res.template : t)));
      onNotify(res.template.is_active ? 'Template diaktifkan' : 'Template dinonaktifkan', 'default');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status template', 'error');
    }
  };

  const handleSaveDefaults = async () => {
    try {
      await api.updatePromptSettings(settings);
      onNotify('Default periode & jumlah disimpan', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan default', 'error');
    }
  };

  const handleSaveCategoryUrl = async (cat: CategoryNode) => {
    const val = urlDrafts[cat.id] !== undefined ? urlDrafts[cat.id] : cat.source_url || '';
    try {
      const res = await api.updateCategoryPromptMeta(cat.id, { source_url: val });
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? res.node : c)));
      onNotify(`source_url "${cat.name}" diperbarui`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan source_url', 'error');
    }
  };

  const handleTogglePin = async (cat: CategoryNode) => {
    try {
      const res = await api.updateCategoryPromptMeta(cat.id, { is_pinned: !cat.is_pinned });
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? res.node : c)));
      onNotify(res.node.is_pinned ? `"${cat.name}" di-pin ke atas` : `Pin "${cat.name}" dilepas`, 'default');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah pin', 'error');
    }
  };

  const handleImportUrlsCsv = async () => {
    if (!csvUrlText.trim()) return;
    try {
      const res = await api.importCategorySourceUrlsCsv(csvUrlText);
      onNotify(`${res.updated} source_url diperbarui${res.unmatched.length ? `, ${res.unmatched.length} tidak cocok` : ''}`, 'success');
      setCsvUrlText('');
      await loadState();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal impor CSV URL', 'error');
    }
  };

  const handleUrlCsvFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setCsvUrlText(String(reader.result || ''));
    reader.readAsText(f);
  };

  const editingTemplate = templates.find((t) => t.id === editingTplId) || null;
  const editingTemplateCheck = editingTemplate
    ? validateTemplateBody(editingTemplate.type, tplBodyDraft)
    : null;
  const editingVersions = useMemo(
    () => versions.filter((v) => v.template_id === editingTplId).slice(0, 8),
    [editingTplId, versions]
  );

  const visibleSettingCats = useMemo(() => {
    const q = urlFilter.trim().toLowerCase();
    return sortCats(
      categories.filter((c) => {
        if (!q) return c.level === 1 || Boolean(c.source_url) || Boolean(c.is_pinned);
        return `${c.name} ${c.id} ${c.labelId || ''} ${c.source_url || ''}`.toLowerCase().includes(q);
      })
    ).slice(0, 40);
  }, [categories, urlFilter]);

  if (loading) {
    return (
      <div className="bg-surface border border-border-subtle rounded-[10px] p-12 text-center text-[13px] text-on-surface-muted">
        Memuat Generator Prompt...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] sm:text-[26px] font-bold tracking-[-0.4px] text-on-canvas">
            Generator Prompt
          </h1>
          <p className="text-[12px] text-on-surface-muted mt-0.5">
            Buat prompt siap salin per kategori &amp; periode, tempel hasil JSON dengan validasi presisi ID 19-digit, lalu simpan ke katalog.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-promo-container text-promo text-[11px] font-mono font-semibold">
          Asia/Jakarta · {todayJakarta}
        </span>
      </div>

      {/* 4 Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'buat', label: 'Buat Prompt', icon: Sparkles },
            { id: 'tempel', label: 'Tempel Hasil', icon: Copy },
            { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
            { id: 'riwayat', label: `Riwayat (${batches.length})`, icon: History },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`h-9 px-3.5 rounded-[8px] text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                subTab === t.id
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface border border-border-subtle text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ========== TAB 1: BUAT PROMPT ========== */}
      {subTab === 'buat' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Left Controls */}
            <section className="xl:col-span-5 bg-surface border border-border-subtle rounded-[12px] p-4 flex flex-col gap-4">
              {/* Jenis Data */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold text-on-surface-muted uppercase tracking-wider">
                  Jenis Data
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['konten_trending', 'produk_trending', 'keyword_volume'] as PromptDataType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleSelectType(t)}
                      className={`h-9 px-2 rounded-[8px] text-[11px] font-semibold cursor-pointer border transition-colors ${
                        dataType === t
                          ? 'bg-promo-container text-promo border-promo/40'
                          : 'bg-canvas border-border-subtle text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      {TYPE_META[t].short}
                    </button>
                  ))}
                </div>
              </div>

              {/* Template select if multiple active */}
              {activeTemplatesForType.length > 1 && (
                <div className="flex flex-col gap-1">
                  <label htmlFor="gp-tpl-select" className="text-[11px] font-medium text-on-surface-muted">
                    Pilih Template
                  </label>
                  <select
                    id="gp-tpl-select"
                    value={activeTemplate?.id || ''}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                    className="h-9 px-2.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface"
                  >
                    {activeTemplatesForType.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} (v{t.version})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Search + 3-Level Category */}
              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-semibold text-on-surface-muted uppercase tracking-wider">
                  Kategori (Level 1 / 2 / 3)
                </span>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catSearch}
                    onChange={(e) => setCatSearch(e.target.value)}
                    placeholder="Cari kategori cepat..."
                    className="w-full h-9 pl-8 pr-3 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
                  />
                  {catSearchResults.length > 0 && (
                    <div className="absolute z-20 left-0 right-0 mt-1 max-h-52 overflow-y-auto bg-surface border border-border-subtle rounded-[8px] shadow-xl">
                      {catSearchResults.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectSearchCategory(c)}
                          className="w-full text-left px-3 py-2 text-[12px] hover:bg-surface-elevated border-b border-border-subtle/50 last:border-b-0 cursor-pointer flex items-center justify-between gap-2"
                        >
                          <span className="truncate text-on-surface">
                            {c.is_pinned ? '📌 ' : ''}
                            {buildCategoryPathLabel(categories, c.id)}
                          </span>
                          <span className="text-[10px] font-mono text-promo shrink-0">Lv {c.level}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <select
                  aria-label="Level 1"
                  value={lv1Id}
                  onChange={(e) => {
                    setLv1Id(e.target.value);
                    setLv2Id('');
                    setLv3Id('');
                  }}
                  className="h-9 px-2.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface"
                >
                  {rootCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.is_pinned ? '📌 ' : ''}
                      {c.name}
                      {c.labelId ? ` (${c.labelId})` : ''}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Level 2"
                  value={lv2Id}
                  onChange={(e) => {
                    setLv2Id(e.target.value);
                    setLv3Id('');
                  }}
                  disabled={lv2Cats.length === 0}
                  className="h-9 px-2.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface disabled:opacity-50"
                >
                  <option value="">-- Semua / pilih Level 2 --</option>
                  {lv2Cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.is_pinned ? '📌 ' : ''}
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Level 3"
                  value={lv3Id}
                  onChange={(e) => setLv3Id(e.target.value)}
                  disabled={lv3Cats.length === 0}
                  className="h-9 px-2.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface disabled:opacity-50"
                >
                  <option value="">-- Semua / pilih Level 3 --</option>
                  {lv3Cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.is_pinned ? '📌 ' : ''}
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Periode */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold text-on-surface-muted uppercase tracking-wider">
                  Periode
                </span>
                <div className="flex items-center gap-2">
                  {PERIOD_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPeriodDays(p)}
                      className={`h-8 px-3.5 rounded-full text-[12px] font-semibold cursor-pointer border transition-colors ${
                        periodDays === p
                          ? 'bg-promo-container text-promo border-promo/40'
                          : 'bg-canvas border-border-subtle text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      {p} Hari
                    </button>
                  ))}
                </div>
              </div>

              {/* Jumlah (hidden for keyword_volume) */}
              {dataType !== 'keyword_volume' && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold text-on-surface-muted uppercase tracking-wider">
                    Jumlah Data
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {LIMIT_PRESETS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => {
                          setLimitN(n);
                          setCustomLimit(String(n));
                        }}
                        className={`h-8 px-3 rounded-[8px] text-[12px] font-mono font-semibold cursor-pointer border ${
                          limitN === n
                            ? 'bg-promo-container text-promo border-promo/40'
                            : 'bg-canvas border-border-subtle text-on-surface-muted hover:text-on-surface'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={customLimit}
                      onChange={(e) => {
                        setCustomLimit(e.target.value);
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 1 && v <= 200) setLimitN(Math.round(v));
                      }}
                      aria-label="Jumlah bebas 1 sampai 200"
                      className="w-20 h-8 px-2 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] text-on-surface"
                    />
                  </div>
                </div>
              )}

              {/* Mode Massal */}
              {!lv3Id && (
                <button
                  type="button"
                  disabled={busyQueue}
                  onClick={() => void handleGenerateBulkQueue()}
                  className="h-9 px-3.5 rounded-[8px] bg-surface-elevated border border-border-subtle hover:border-promo/50 text-[12px] font-semibold text-on-surface inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Layers className="w-3.5 h-3.5 text-promo" />
                  <span>{busyQueue ? 'Membuat antrean...' : 'Buat Antrean "Semua Turunan"'}</span>
                </button>
              )}
            </section>

            {/* Right Live Preview */}
            <section className="xl:col-span-7 bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-[16px] font-bold text-on-surface">
                  Pratinjau Prompt ({TYPE_META[dataType].label})
                </h2>
                {promptPreview.unresolved.length > 0 ? (
                  <span className="px-2 py-0.5 rounded-[6px] bg-error-bg text-error text-[11px] font-semibold">
                    Placeholder tersisa: {promptPreview.unresolved.join(', ')}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-[6px] bg-success-bg text-success text-[11px] font-semibold">
                    Semua placeholder terganti
                  </span>
                )}
              </div>

              <textarea
                readOnly
                rows={9}
                value={promptPreview.text}
                className="w-full p-3.5 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] leading-relaxed text-on-surface focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={!canCopy}
                  onClick={() => void handleCopyPrompt(false)}
                  className="flex-1 min-w-[180px] h-11 px-5 rounded-[8px] bg-promo-solid text-on-promo-solid text-[13px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 disabled:opacity-50"
                >
                  <Copy className="w-4 h-4" />
                  <span>Salin Prompt</span>
                </button>
                <button
                  type="button"
                  disabled={!canCopy}
                  onClick={() => void handleCopyPrompt(true)}
                  className="h-11 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 disabled:opacity-50"
                >
                  <span>Salin + Buka tab Tempel Hasil</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          </div>

          {/* Bulk Queue Panel */}
          {queueRuns.length > 0 && (
            <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-headline text-[15px] font-bold text-on-surface">
                    Antrean Massal "Semua Turunan"
                  </h3>
                  <p className="text-[11px] text-on-surface-muted">
                    Progres tersimpan di database: <strong className="text-promo font-mono">{queueDoneCount}/{queueRuns.length}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyNextInQueue()}
                  className="h-9 px-3.5 rounded-[8px] bg-promo-solid text-on-promo-solid text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Berikutnya</span>
                </button>
              </div>
              <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-[12px]">
                  <thead>
                    <tr className="border-b border-border-subtle text-[11px] text-on-surface-muted">
                      <th className="py-2 pr-3">Kategori</th>
                      <th className="py-2 px-3">Periode</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {queueRuns.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-3 text-on-surface font-medium">{r.category_label}</td>
                        <td className="py-2 px-3 font-mono text-on-surface-muted">{r.period_days}h</td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-[5px] text-[10px] font-semibold ${
                              r.status === 'imported'
                                ? 'bg-success-bg text-success'
                                : r.status === 'copied'
                                ? 'bg-promo-container text-promo'
                                : 'bg-surface-elevated text-on-surface-muted'
                            }`}
                          >
                            {r.status === 'imported' ? 'Hasil masuk' : r.status === 'copied' ? 'Disalin' : 'Belum'}
                          </span>
                        </td>
                        <td className="py-2 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleCopyQueueRow(r)}
                            className="h-7 px-2.5 rounded-[6px] bg-canvas border border-border-subtle hover:border-promo/50 text-[11px] font-medium text-on-surface inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Salin</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ========== TAB 2: TEMPEL HASIL ========== */}
      {subTab === 'tempel' && (
        <div className="flex flex-col gap-4">
          <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="gp-paste-type" className="text-[11px] font-medium text-on-surface-muted">
                  Jenis Data
                </label>
                <select
                  id="gp-paste-type"
                  value={pasteType}
                  onChange={(e) => setPasteType(e.target.value as PromptDataType)}
                  className="h-9 px-2.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface"
                >
                  <option value="konten_trending">Konten Trending</option>
                  <option value="produk_trending">Produk Trending</option>
                  <option value="keyword_volume">Keyword Volume</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="gp-paste-cat" className="text-[11px] font-medium text-on-surface-muted">
                  Kategori Target
                </label>
                <select
                  id="gp-paste-cat"
                  value={pasteCategoryId}
                  onChange={(e) => setPasteCategoryId(e.target.value)}
                  className="h-9 px-2.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface"
                >
                  {sortCats(categories.filter((c) => c.isActive)).slice(0, 200).map((c) => (
                    <option key={c.id} value={c.id}>
                      {buildCategoryPathLabel(categories, c.id)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="gp-paste-period" className="text-[11px] font-medium text-on-surface-muted">
                  Periode Snapshot
                </label>
                <select
                  id="gp-paste-period"
                  value={pastePeriod}
                  onChange={(e) => setPastePeriod(Number(e.target.value) as 7 | 15 | 30)}
                  className="h-9 px-2.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface"
                >
                  <option value={7}>7 Hari</option>
                  <option value={15}>15 Hari</option>
                  <option value={30}>30 Hari</option>
                </select>
              </div>
            </div>

            <textarea
              rows={9}
              spellCheck={false}
              value={pasteRaw}
              onChange={(e) => setPasteRaw(e.target.value)}
              placeholder='Tempel hasil JSON di sini (mendukung ```json fence, teks di luar array, koma sisa, objek berderet, dan ID angka 19-digit aman)...'
              className="w-full p-3.5 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] leading-relaxed text-on-surface focus:outline-none focus:border-promo"
            />

            {parsedPaste && !parsedPaste.ok && (
              <div className="px-3.5 py-2.5 rounded-[8px] bg-error-bg text-error text-[12px] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{parsedPaste.error}</span>
              </div>
            )}

            {parsedPaste?.ok && parsedPaste.emptyArray && (
              <div className="px-3.5 py-2.5 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface text-[12px]">
                Platform tidak punya data (`[]`).
              </div>
            )}

            {lastSavedBatch && (
              <div className="px-4 py-3 rounded-[8px] bg-success-bg/70 border border-success/30 text-success text-[12px] flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Batch <strong>{lastSavedBatch.id}</strong>: {lastSavedBatch.saved_n} baru, {lastSavedBatch.updated_n} update, {lastSavedBatch.verified_id_n} ID terverifikasi, {lastSavedBatch.draft_n} draft review.
                  </span>
                </span>
                {!lastSavedBatch.rolled_back && (
                  <button
                    type="button"
                    onClick={() => void handleRollbackBatch(lastSavedBatch.id)}
                    className="h-7 px-2.5 rounded-[6px] bg-surface text-error border border-error/30 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Batalkan batch</span>
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              {pasteType !== 'keyword_volume' ? (
                <label className="inline-flex items-center gap-2 text-[12px] text-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enrichOnSave}
                    onChange={(e) => setEnrichOnSave(e.target.checked)}
                    className="w-4 h-4 accent-[#F4A261] rounded"
                  />
                  <span>Jalankan enrich adapter (caption, kreator, cover, nama &amp; harga produk)</span>
                </label>
              ) : (
                <span className="text-[11px] text-on-surface-muted">
                  Keyword selalu disimpan sebagai <strong>Draft</strong> sampai admin mem-publish.
                </span>
              )}

              <button
                type="button"
                disabled={savingBatch || !validation || selectedRowKeys.size === 0}
                onClick={() => void handleCommitSelected()}
                className="h-9 px-4 rounded-[8px] bg-promo-solid text-on-promo-solid text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingBatch ? 'Menyimpan...' : `Simpan yang dipilih (${selectedRowKeys.size})`}
                </span>
              </button>
            </div>
          </section>

          {validation && (
            <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="font-bold text-on-surface">
                  Pratinjau Validasi ({validation.validated.length} baris)
                </span>
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                  <span className="text-success">Baru: {validation.counts.baru}</span>
                  <span className="text-info">Update: {validation.counts.update}</span>
                  <span className="text-warning">Duplikat: {validation.counts.duplikat}</span>
                  <span className="text-error">Bermasalah: {validation.counts.bermasalah}</span>
                </div>
              </div>

              {validation.batchWarnings.map((w, i) => (
                <div key={i} className="px-3 py-2 rounded-[8px] bg-warning-bg text-warning text-[11px] flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}

              <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-border-subtle text-on-surface-muted">
                      <th className="py-2 pr-2">Pilih</th>
                      <th className="py-2 px-2">#</th>
                      <th className="py-2 px-2">ID / Keyword</th>
                      <th className="py-2 px-2">Status</th>
                      <th className="py-2 px-2">Catatan Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {validation.validated.map((r) => {
                      const rk = `${r.index}:${r.key}`;
                      const checked = selectedRowKeys.has(rk);
                      return (
                        <tr key={rk}>
                          <td className="py-2 pr-2">
                            <input
                              type="checkbox"
                              disabled={r.status === 'Bermasalah'}
                              checked={checked}
                              onChange={(e) => {
                                setSelectedRowKeys((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(rk);
                                  else next.delete(rk);
                                  return next;
                                });
                              }}
                              className="w-3.5 h-3.5 accent-[#F4A261]"
                            />
                          </td>
                          <td className="py-2 px-2 font-mono text-on-surface-muted">{r.index}</td>
                          <td className="py-2 px-2 font-mono text-on-surface">{r.key}</td>
                          <td className="py-2 px-2">
                            <span
                              className={`px-2 py-0.5 rounded-[5px] font-semibold ${
                                r.status === 'Baru'
                                  ? 'bg-success-bg text-success'
                                  : r.status === 'Update'
                                  ? 'bg-info-bg text-info'
                                  : r.status === 'Duplikat'
                                  ? 'bg-warning-bg text-warning'
                                  : 'bg-error-bg text-error'
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-on-surface-muted">
                            {r.errors.length > 0 && (
                              <span className="text-error">{r.errors.join(' ')}</span>
                            )}
                            {r.warnings.length > 0 && (
                              <span className="text-warning">{r.warnings.join(' ')}</span>
                            )}
                            {r.errors.length === 0 && r.warnings.length === 0 && (
                              <span className="text-success">Valid · Sumber: ai (Belum diverifikasi)</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ========== TAB 3: PENGATURAN ========== */}
      {subTab === 'pengaturan' && (
        <div className="flex flex-col gap-4">
          {/* Templates Editor */}
          <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-headline text-[16px] font-bold text-on-surface">
                Template Prompt &amp; Riwayat Versi
              </h2>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                {PROMPT_PLACEHOLDERS.map((p) => (
                  <span key={p} className="px-2 py-0.5 rounded-[5px] bg-promo-container text-promo">
                    {p}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-4 flex flex-col gap-2">
                {templates.map((t) => (
                  <div
                    key={t.id}
                    className={`p-3 rounded-[8px] border cursor-pointer flex flex-col gap-1.5 ${
                      editingTplId === t.id
                        ? 'border-promo bg-promo-container/25'
                        : 'border-border-subtle bg-canvas'
                    }`}
                    onClick={() => handleSelectEditTemplate(t)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-bold text-on-surface truncate">{t.name}</span>
                      <span className="text-[10px] font-mono text-promo">v{t.version}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-on-surface-muted">{TYPE_META[t.type].short}</span>
                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => void handleToggleTemplateActive(t)}
                          className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                            t.is_active ? 'bg-success-bg text-success' : 'bg-surface-elevated text-on-surface-muted'
                          }`}
                        >
                          {t.is_active ? 'Aktif' : 'Nonaktif'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicateTemplate(t.id)}
                          className="px-1.5 py-0.5 rounded bg-surface-elevated text-on-surface cursor-pointer"
                        >
                          Duplikat
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                <div className="p-3 rounded-[8px] bg-canvas border border-border-subtle flex flex-col gap-2 mt-1">
                  <span className="text-[11px] font-semibold text-on-surface">Tambah Template Baru</span>
                  <select
                    value={newTplType}
                    onChange={(e) => setNewTplType(e.target.value as PromptDataType)}
                    className="h-8 px-2 rounded-[6px] bg-surface border border-border-subtle text-[11px] text-on-surface"
                  >
                    <option value="konten_trending">Konten Trending</option>
                    <option value="produk_trending">Produk Trending</option>
                    <option value="keyword_volume">Keyword Volume</option>
                  </select>
                  <input
                    type="text"
                    value={newTplName}
                    onChange={(e) => setNewTplName(e.target.value)}
                    placeholder="Nama template baru..."
                    className="h-8 px-2 rounded-[6px] bg-surface border border-border-subtle text-[11px] text-on-surface"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateTemplate()}
                    className="h-8 px-2.5 rounded-[6px] bg-primary text-on-primary text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tambah</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-8 flex flex-col gap-3">
                <input
                  type="text"
                  value={tplNameDraft}
                  onChange={(e) => setTplNameDraft(e.target.value)}
                  className="h-9 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] font-semibold text-on-surface"
                />
                <textarea
                  rows={8}
                  value={tplBodyDraft}
                  onChange={(e) => setTplBodyDraft(e.target.value)}
                  className="w-full p-3 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] leading-relaxed text-on-surface"
                />
                {editingTemplateCheck && (editingTemplateCheck.errors.length > 0 || editingTemplateCheck.warnings.length > 0) && (
                  <div className="flex flex-col gap-1 text-[11px]">
                    {editingTemplateCheck.errors.map((err, i) => (
                      <div key={i} className="text-error">{err}</div>
                    ))}
                    {editingTemplateCheck.warnings.map((w, i) => (
                      <div key={i} className="text-warning">{w}</div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveTemplate()}
                    disabled={editingTemplateCheck ? !editingTemplateCheck.ok : false}
                    className="h-9 px-4 rounded-[8px] bg-promo-solid text-on-promo-solid text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Simpan Template</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResetTemplateDefault()}
                    className="h-9 px-3.5 rounded-[8px] bg-surface-elevated border border-border-subtle text-[12px] font-medium text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Kembalikan ke bawaan</span>
                  </button>
                </div>

                {editingVersions.length > 0 && (
                  <div className="pt-2 border-t border-border-subtle">
                    <div className="text-[11px] font-semibold text-on-surface-muted mb-1.5">
                      Riwayat Versi Template
                    </div>
                    <div className="flex flex-col gap-1 max-h-32 overflow-y-auto text-[11px]">
                      {editingVersions.map((v) => (
                        <div key={v.id} className="flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-canvas font-mono">
                          <span className="text-promo">v{v.version}</span>
                          <span className="text-on-surface-muted truncate flex-1">{v.body.slice(0, 70)}...</span>
                          <span className="text-on-surface-muted shrink-0">
                            {new Date(v.updated_at).toLocaleDateString('id-ID')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Defaults per type */}
          <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-3">
            <h2 className="font-headline text-[15px] font-bold text-on-surface">
              Default Periode &amp; Jumlah per Jenis
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['konten_trending', 'produk_trending', 'keyword_volume'] as PromptDataType[]).map((t) => (
                <div key={t} className="p-3 rounded-[8px] bg-canvas border border-border-subtle flex flex-col gap-2">
                  <span className="text-[12px] font-bold text-on-surface">{TYPE_META[t].label}</span>
                  <div className="flex items-center gap-2">
                    <select
                      value={settings.defaults[t].period_days}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          defaults: {
                            ...prev.defaults,
                            [t]: { ...prev.defaults[t], period_days: Number(e.target.value) as 7 | 15 | 30 },
                          },
                        }))
                      }
                      className="h-8 px-2 rounded-[6px] bg-surface border border-border-subtle text-[11px] text-on-surface flex-1"
                    >
                      <option value={7}>7 Hari</option>
                      <option value={15}>15 Hari</option>
                      <option value={30}>30 Hari</option>
                    </select>
                    {t !== 'keyword_volume' && (
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={settings.defaults[t].limit_n}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            defaults: {
                              ...prev.defaults,
                              [t]: { ...prev.defaults[t], limit_n: Number(e.target.value) || 50 },
                            },
                          }))
                        }
                        className="w-20 h-8 px-2 rounded-[6px] bg-surface border border-border-subtle font-mono text-[11px] text-on-surface"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void handleSaveDefaults()}
              className="h-9 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold self-start cursor-pointer"
            >
              Simpan Default
            </button>
          </section>

          {/* source_url + Pin */}
          <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-3">
            <h2 className="font-headline text-[15px] font-bold text-on-surface">
              source_url Kategori &amp; Pin Favorit
            </h2>
            <div className="flex flex-col sm:flex-row gap-2">
              <textarea
                rows={2}
                value={csvUrlText}
                onChange={(e) => setCsvUrlText(e.target.value)}
                placeholder="Impor CSV (category_id,source_url), mis: cat_sports-outdoor,https://shop-id.tokopedia.com/c/sports-outerwear/603706"
                className="flex-1 p-2.5 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[11px] text-on-surface"
              />
              <div className="flex sm:flex-col gap-1.5">
                <label className="h-8 px-3 rounded-[6px] bg-surface-elevated border border-border-subtle text-[11px] font-medium text-on-surface inline-flex items-center justify-center gap-1 cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>CSV</span>
                  <input type="file" accept=".csv,.txt" onChange={handleUrlCsvFile} className="sr-only" />
                </label>
                <button
                  type="button"
                  onClick={() => void handleImportUrlsCsv()}
                  className="h-8 px-3 rounded-[6px] bg-promo-solid text-on-promo-solid text-[11px] font-semibold cursor-pointer"
                >
                  Impor URL
                </button>
              </div>
            </div>

            <input
              type="text"
              value={urlFilter}
              onChange={(e) => setUrlFilter(e.target.value)}
              placeholder="Cari kategori untuk diatur source_url / pin..."
              className="h-9 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface"
            />

            <div className="divide-y divide-border-subtle max-h-72 overflow-y-auto">
              {visibleSettingCats.map((cat) => (
                <div key={cat.id} className="py-2 flex flex-wrap sm:flex-nowrap items-center gap-2 text-[12px]">
                  <button
                    type="button"
                    onClick={() => void handleTogglePin(cat)}
                    className={`w-7 h-7 rounded-[6px] border inline-flex items-center justify-center shrink-0 cursor-pointer ${
                      cat.is_pinned
                        ? 'bg-promo-container border-promo/40 text-promo'
                        : 'bg-canvas border-border-subtle text-on-surface-muted'
                    }`}
                    title="Pin kategori favorit"
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  <div className="min-w-[160px] flex-1 truncate">
                    <span className="font-semibold text-on-surface">{cat.name}</span>
                    <span className="text-[10px] font-mono text-on-surface-muted ml-1.5">Lv {cat.level}</span>
                  </div>
                  <input
                    type="text"
                    value={urlDrafts[cat.id] !== undefined ? urlDrafts[cat.id] : cat.source_url || ''}
                    onChange={(e) => setUrlDrafts((prev) => ({ ...prev, [cat.id]: e.target.value }))}
                    placeholder="https://shop-id.tokopedia.com/c/..."
                    className="h-8 px-2.5 rounded-[6px] bg-canvas border border-border-subtle font-mono text-[11px] text-on-surface flex-[2] min-w-[200px]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveCategoryUrl(cat)}
                    className="h-8 px-2.5 rounded-[6px] bg-surface-elevated border border-border-subtle hover:border-promo/50 text-[11px] font-semibold text-on-surface cursor-pointer"
                  >
                    Simpan
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ========== TAB 4: RIWAYAT ========== */}
      {subTab === 'riwayat' && (
        <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-3">
          <h2 className="font-headline text-[16px] font-bold text-on-surface">
            Riwayat Batch Generator Prompt
          </h2>
          {batches.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-on-surface-muted">
              Belum ada batch hasil impor dari Generator Prompt.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-border-subtle text-[11px] text-on-surface-muted">
                    <th className="py-2 pr-3">Tanggal</th>
                    <th className="py-2 px-2">Jenis</th>
                    <th className="py-2 px-2">Kategori</th>
                    <th className="py-2 px-2">Periode</th>
                    <th className="py-2 px-2 text-right">Diminta/Terima</th>
                    <th className="py-2 px-2 text-right">Simpan/Gagal</th>
                    <th className="py-2 pl-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {batches.map((b) => (
                    <tr key={b.id} className={b.rolled_back ? 'opacity-55' : ''}>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-on-surface-muted whitespace-nowrap">
                        {b.captured_on}
                      </td>
                      <td className="py-2.5 px-2 font-semibold text-on-surface">
                        {TYPE_META[b.type].short}
                      </td>
                      <td className="py-2.5 px-2 text-on-surface max-w-[200px] truncate">
                        {b.category_label}
                      </td>
                      <td className="py-2.5 px-2 font-mono">{b.period_days}h</td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        {b.requested_n ?? 'auto'} / {b.received_n}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        <span className="text-success">{b.saved_n + b.updated_n}</span> /{' '}
                        <span className="text-error">{b.failed_n}</span>
                      </td>
                      <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {b.prompt_text && (
                            <button
                              type="button"
                              onClick={async () => {
                                await copyToClipboard(b.prompt_text);
                                onNotify('Tersalin', 'success');
                              }}
                              className="h-7 px-2 rounded-[6px] bg-canvas border border-border-subtle text-[10px] font-medium text-on-surface cursor-pointer"
                            >
                              Salin ulang
                            </button>
                          )}
                          {b.rolled_back ? (
                            <span className="text-[10px] font-semibold text-error">Dibatalkan</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleRollbackBatch(b.id)}
                              className="h-7 px-2 rounded-[6px] bg-error-bg text-error text-[10px] font-semibold cursor-pointer"
                            >
                              Batalkan
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

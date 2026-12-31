import { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  ExternalLink,
  Flame,
  FolderTree,
  KeyRound,
  LogOut,
  Package,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import { AdminOverviewPanel } from '../components/admin/AdminOverviewPanel';
import { BulkImportPanel } from '../components/admin/BulkImportPanel';
import { CategoryManagerPanel } from '../components/admin/CategoryManagerPanel';
import { DataModulesPanel } from '../components/admin/DataModulesPanel';
import { EnrichQueueBar } from '../components/admin/EnrichQueueBar';
import { GeneratorPromptPanel } from '../components/admin/GeneratorPromptPanel';
import { ProductRequestsPanel } from '../components/admin/ProductRequestsPanel';
import { UserKeysPanel } from '../components/admin/UserKeysPanel';
import { useWorkspace } from '../context/WorkspaceContext';
import { downloadTextFile } from '../data/store';
import { api } from '../lib/api';
import { collectDescendantIds } from '../lib/categories';
import type {
  AdminActivityLog,
  AdminOverviewData,
  AppSettings,
  CategoryNode,
  ContentItem,
  ImportSection,
  KeywordItem,
  ProductItem,
  ServiceRequestItem,
} from '../types';

type AdminTab =
  | 'overview'
  | 'bulk-import'
  | 'categories'
  | 'generator-prompt'
  | 'users'
  | 'requests'
  | 'data-modules';

const TAB_TITLES: Record<AdminTab, string> = {
  overview: 'Overview & Monitoring',
  'bulk-import': 'Impor Massal',
  categories: 'Kelola Kategori',
  'generator-prompt': 'Generator Prompt',
  users: 'Secret Key & Client',
  requests: 'Request Layanan',
  'data-modules': 'Kelola Data Modul',
};

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export function AdminDashboardPage() {
  const {
    sessionUser,
    content,
    products,
    keywords,
    categories,
    requests,
    settings,
    syncVersion,
    adminClients,
    importHistory,
    catalogCounts,
    hasMoreContent,
    hasMoreProducts,
    hasMoreKeywords,
    loadingMoreContent,
    loadingMoreProducts,
    loadingMoreKeywords,
    loadMoreContent,
    loadMoreProducts,
    loadMoreKeywords,
    refreshCatalog,
    refreshCatalogCounts,
    refreshImportHistory,
    refreshAdminClients,
    navigate,
    notify,
    refreshWorkspace,
    logout,
  } = useWorkspace();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [moduleSection, setModuleSection] = useState<ImportSection>('content');
  const [days, setDays] = useState<7 | 15 | 30>(30);
  const [refreshing, setRefreshing] = useState(false);

  const overview: AdminOverviewData = useMemo(() => {
    const todayIso = isoDateDaysAgo(0);
    const fromIso = isoDateDaysAgo(Math.max(1, days) - 1);
    const activeClients = adminClients.filter((c) => c.status !== 'Nonaktif').length;
    const pendingRequests = requests.filter((r) => r.status !== 'Selesai').length;
    const totalUsage = adminClients.reduce((sum, c) => sum + (c.usage || 0), 0);

    const enc = new TextEncoder();
    const sizeOf = (val: unknown) => enc.encode(JSON.stringify(val)).length;
    const bContent = sizeOf(content);
    const bProducts = sizeOf(products);
    const bKeywords = sizeOf(keywords);
    const bCategories = sizeOf(categories);
    const bClients = sizeOf(adminClients);
    const bRequests = sizeOf(requests);
    const totalBytes = bContent + bProducts + bKeywords + bCategories + bClients + bRequests;
    const quota = 5 * 1024 * 1024;

    const moduleBreakdown = [
      { id: 'content', label: 'Konten Trending', count: content.length, bytes: bContent },
      { id: 'products', label: 'Produk Trending', count: products.length, bytes: bProducts },
      { id: 'keywords', label: 'Keyword Volume', count: keywords.length, bytes: bKeywords },
      { id: 'categories', label: 'Kategori', count: categories.length, bytes: bCategories },
      { id: 'clients', label: 'Secret Key', count: adminClients.length, bytes: bClients },
      { id: 'requests', label: 'Request', count: requests.length, bytes: bRequests },
    ].map((m) => ({
      ...m,
      kb: Number((m.bytes / 1024).toFixed(1)),
      pct: totalBytes > 0 ? Math.round((m.bytes / totalBytes) * 100) : 0,
    }));

    const importsInRange = importHistory.filter((h) => h.createdAt.slice(0, 10) >= fromIso);
    const rowsSyncedInPeriod = importsInRange.reduce((acc, h) => acc + h.inserted + h.updated, 0);
    const requestsInPeriod = requests.filter((r) => (r.date || '') >= fromIso).length;

    const activityLogs: AdminActivityLog[] = [
      ...importHistory.slice(0, 8).map((h) => ({
        id: `log_imp_${h.id}`,
        category: 'sync' as const,
        title: `Impor ${h.section.toUpperCase()} (${h.format.toUpperCase()})`,
        detail: `${h.summary} oleh ${h.actor}`,
        badge: `+${h.inserted + h.updated} baris`,
        timestamp: h.createdAt,
      })),
      ...requests.slice(0, 6).map((r) => ({
        id: `log_req_${r.id}`,
        category: 'request' as const,
        title: r.title,
        detail: `${r.service} · ${r.userName || 'Member'}`,
        badge: r.status,
        timestamp: r.date ? `${r.date}T12:00:00Z` : new Date().toISOString(),
      })),
      ...adminClients.slice(0, 6).map((c) => ({
        id: `log_cli_${c.keyFingerprint || c.id}`,
        category: 'client' as const,
        title: `Secret Key: ${c.name}`,
        detail: `${c.plan} · ${c.daysLeft} hari tersisa · ${c.boundUid ? 'Terhubung Google' : 'Siap pakai'}`,
        badge: c.status,
        timestamp: c.expiresAt || new Date().toISOString(),
      })),
    ].slice(0, 15);

    return {
      syncVersion,
      updatedAt: new Date().toISOString(),
      counts: {
        content: catalogCounts?.content ?? content.length,
        products: catalogCounts?.products ?? products.length,
        keywords: catalogCounts?.keywords ?? keywords.length,
        categories: categories.length,
        activeClients,
        totalClients: adminClients.length,
        pendingRequests,
        totalUsage,
      },
      resourceStats: {
        totalBytes,
        totalKB: Number((totalBytes / 1024).toFixed(1)),
        storageQuotaBytes: quota,
        storagePct: Number(Math.min(100, (totalBytes / quota) * 100).toFixed(1)),
        moduleBreakdown,
      },
      periodStats: {
        days,
        fromDate: fromIso,
        toDate: todayIso,
        importsInPeriod: importsInRange.length,
        rowsSyncedInPeriod,
        requestsInPeriod,
      },
      activityLogs,
      settings,
      clients: adminClients,
      requests,
      categories,
      importHistory,
    };
  }, [adminClients, catalogCounts, categories, content, days, importHistory, keywords, products, requests, settings, syncVersion]);

  const syncAllNow = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refreshWorkspace(),
        refreshCatalog(),
        refreshCatalogCounts(),
        refreshImportHistory(),
        refreshAdminClients(),
      ]);
      notify('Data Cloud SQL PostgreSQL disinkronkan', 'success');
    } finally {
      setRefreshing(false);
    }
  };

  const handleJumpToTab = (nextTab: AdminTab, nextSection?: ImportSection) => {
    if (nextSection) setModuleSection(nextSection);
    setTab(nextTab);
  };

  const handleImport = async (payload: {
    section: ImportSection;
    forceSection?: boolean;
    rawInput: string;
    dryRun: boolean;
    enrich?: boolean;
    batchCategory?: { cat?: string; subcat?: string; subsubcat?: string };
    batchDate?: {
      mode: 'single' | 'range';
      date?: string;
      fromDate?: string;
      toDate?: string;
      overwrite?: boolean;
    };
  }) => {
    try {
      const res = await api.importCatalogSql({
        section: payload.section,
        forceSection: Boolean(payload.forceSection),
        rawInput: payload.rawInput,
        dryRun: payload.dryRun,
        enrich: payload.enrich !== false,
        source: 'bulk_import',
        batchCategory: payload.batchCategory,
        batchDate: payload.batchDate,
      });

      if (payload.dryRun) {
        return { preview: res.preview };
      }

      const queuedJobs = res.queuedJobs || 0;
      const summary = res.record?.summary || `${res.preview.validCount} baris diproses`;
      notify(
        queuedJobs > 0
          ? `Tersimpan di Cloud SQL (${summary}) · ${queuedJobs} item masuk antrean cek server`
          : `Impor Cloud SQL selesai: ${summary}`,
        'success'
      );

      await Promise.all([refreshCatalog(), refreshCatalogCounts(), refreshImportHistory()]);
      return { preview: res.preview, record: res.record };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengimpor data ke Cloud SQL';
      console.error('[AdminDashboardPage] handleImport failed:', err);
      notify(msg, 'error');
      return { error: msg };
    }
  };

  const handleSaveSettings = async (patch: Partial<AppSettings>) => {
    try {
      await api.updateAdminSettings(patch);
      await refreshWorkspace();
      notify('Pengaturan sistem disinkronkan ke seluruh user', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan', 'error');
    }
  };

  const resolveKeyFingerprint = (idOrFp: string) => {
    const match = adminClients.find((c) => c.keyFingerprint === idOrFp || c.id === idOrFp);
    return match?.keyFingerprint || idOrFp;
  };

  const handleCreateClient = async (payload: {
    name: string;
    plan: string;
    durationDays: number;
    customKey?: string;
  }) => {
    try {
      const res = await api.createAdminClient(payload);
      await refreshAdminClients();
      notify(`Secret Key ${res.client.key} dibuat untuk ${res.client.name}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat Secret Key', 'error');
    }
  };

  const handleToggleClient = async (id: string) => {
    try {
      const fp = resolveKeyFingerprint(id);
      await api.updateAdminClient(fp, { toggleStatus: true });
      await refreshAdminClients();
      notify('Status Secret Key diperbarui', 'default');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui status', 'error');
    }
  };

  const handleExtendDays = async (id: string, addDays: number) => {
    try {
      const fp = resolveKeyFingerprint(id);
      await api.updateAdminClient(fp, { addDays });
      await refreshAdminClients();
      notify(`Masa aktif diperpanjang +${addDays} hari`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperpanjang masa aktif', 'error');
    }
  };

  const handleUnbindClient = async (id: string) => {
    try {
      const fp = resolveKeyFingerprint(id);
      await api.updateAdminClient(fp, { unbindUser: true });
      await refreshAdminClients();
      notify('Ikatan akun Google dilepas — key dapat dipakai kembali', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal melepas ikatan akun', 'error');
    }
  };

  const handleRegenerate = async (id: string) => {
    try {
      const fp = resolveKeyFingerprint(id);
      const res = await api.regenerateAdminClientKey(fp);
      await refreshAdminClients();
      notify(`Key baru: ${res.client.key} (sesi lama otomatis dicabut)`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat ulang key', 'error');
    }
  };

  const handleDeleteClient = async (id: string) => {
    try {
      const fp = resolveKeyFingerprint(id);
      await api.deleteAdminClient(fp);
      await refreshAdminClients();
      notify('Client Secret Key dihapus — akses user langsung dihentikan', 'default');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus client', 'error');
    }
  };

  const handleCreateCategory = async (payload: { name: string; parentId: string | null }) => {
    try {
      await api.createAdminCategory(payload);
      await refreshCatalogCounts();
      notify(`Kategori "${payload.name}" disimpan`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menambah kategori', 'error');
    }
  };

  const handleToggleCategory = async (id: string, isActive: boolean) => {
    try {
      await api.updateAdminCategory(id, { isActive });
      await refreshCatalogCounts();
      notify(isActive ? 'Kategori diaktifkan' : 'Kategori disembunyikan', 'default');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengubah kategori', 'error');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      const idsToDelete = Array.from(collectDescendantIds(categories, id));
      await api.deleteCategoriesSql(idsToDelete);
      await refreshCatalogCounts();
      notify('Kategori & subkategorinya dihapus', 'default');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus kategori', 'error');
    }
  };

  const handleSeedDefaultCategories = async () => {
    try {
      const res = await api.seedDefaultCategories();
      await refreshCatalogCounts();
      notify(`${res.count} node kategori bawaan disinkronkan`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyinkronkan kategori bawaan', 'error');
    }
  };

  const handleUpdateRequest = async (
    id: string,
    patch: { status?: ServiceRequestItem['status']; adminNote?: string }
  ) => {
    try {
      await api.updateAdminRequest(id, patch);
      await refreshWorkspace();
      notify(`Request ${id} diperbarui`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui request', 'error');
    }
  };

  const handleDeleteCatalogItem = async (section: ImportSection, id: string) => {
    try {
      await api.deleteCatalogItemSql(section, id);
      await Promise.all([refreshCatalog(section), refreshCatalogCounts()]);
      notify(`Item ${id} dihapus dari katalog ${section}`, 'default');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus item', 'error');
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const res = await api.exportBackupSql();
      const backupPayload = {
        ...res.backup,
        syncVersion,
        settings,
        categories:
          Array.isArray(res.backup.categories) && res.backup.categories.length > 0
            ? res.backup.categories
            : categories,
        requests,
      };
      downloadTextFile(
        `larisdata-cloudsql-backup-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(backupPayload, null, 2),
        'application/json;charset=utf-8'
      );
      notify('Backup JSON lengkap dari Cloud SQL berhasil diunduh', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengunduh backup', 'error');
    }
  };

  const handleRestoreBackup = async (rawJson: string) => {
    try {
      const parsed = JSON.parse(rawJson) as {
        content?: ContentItem[];
        products?: ProductItem[];
        keywords?: KeywordItem[];
        categories?: CategoryNode[];
        settings?: Partial<AppSettings>;
      };

      const res = await api.restoreBackupSql(parsed as unknown as Record<string, unknown>);
      const totalRestored = res.counts.content + res.counts.products + res.counts.keywords;

      if (parsed.settings) {
        await api.updateAdminSettings(parsed.settings);
      }

      await Promise.all([refreshWorkspace(), refreshCatalog(), refreshCatalogCounts(), refreshImportHistory()]);
      notify(`Backup dipulihkan ke Cloud SQL (${totalRestored} entri katalog)`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'File backup JSON tidak valid', 'error');
    }
  };

  const navButtonClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2 min-h-9 px-2.5 rounded-[8px] text-[12px] font-medium text-left transition-colors cursor-pointer ${
      active
        ? 'bg-promo-container text-promo border border-promo/30'
        : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated border border-transparent'
    }`;

  return (
    <div className="flex flex-col lg:flex-row gap-5 items-start">
      {/* Admin Studio Internal Sidebar Rail */}
      <aside className="hidden lg:flex w-[228px] shrink-0 bg-surface border border-border-subtle rounded-[12px] p-3 flex-col gap-4 sticky top-[72px]">
        <div className="flex items-center justify-between px-1.5 pb-2 border-b border-border-subtle">
          <div className="min-w-0">
            <div className="font-headline text-[13px] font-bold text-on-surface leading-tight">
              Admin <span className="text-promo">Studio</span>
            </div>
            <div className="text-[10px] text-on-surface-muted">Cloud SQL + Firebase</div>
          </div>
          <span className="px-1.5 py-0.5 rounded-full bg-promo-container text-promo text-[10px] font-semibold">
            Live
          </span>
        </div>

        <nav aria-label="Navigasi Admin Studio" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="px-2 text-[10px] uppercase tracking-wider text-on-surface-muted font-semibold">
              Pusat Kendali
            </span>
            <button
              type="button"
              onClick={() => handleJumpToTab('overview')}
              className={navButtonClass(tab === 'overview')}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Overview &amp; Monitoring</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleJumpToTab('bulk-import')}
              className={navButtonClass(tab === 'bulk-import')}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Impor Massal</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[5px] bg-promo-container text-promo text-[9px] font-bold">
                Multi
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleJumpToTab('categories')}
              className={navButtonClass(tab === 'categories')}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <FolderTree className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Kelola Kategori</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[5px] bg-surface-elevated text-on-surface-muted text-[9px] font-semibold">
                3 Lv
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleJumpToTab('generator-prompt')}
              className={navButtonClass(tab === 'generator-prompt')}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Generator Prompt</span>
              </span>
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <span className="px-2 text-[10px] uppercase tracking-wider text-on-surface-muted font-semibold">
              Kelola Data Modul
            </span>
            <button
              type="button"
              onClick={() => handleJumpToTab('data-modules', 'content')}
              className={navButtonClass(tab === 'data-modules' && moduleSection === 'content')}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Flame className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Konten Trending</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[5px] bg-surface-elevated font-mono text-[10px] text-on-surface-muted">
                {overview.counts.content}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleJumpToTab('data-modules', 'products')}
              className={navButtonClass(tab === 'data-modules' && moduleSection === 'products')}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Produk Trending</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[5px] bg-surface-elevated font-mono text-[10px] text-on-surface-muted">
                {overview.counts.products}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleJumpToTab('data-modules', 'keywords')}
              className={navButtonClass(tab === 'data-modules' && moduleSection === 'keywords')}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Keyword Volume</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[5px] bg-surface-elevated font-mono text-[10px] text-on-surface-muted">
                {overview.counts.keywords}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleJumpToTab('requests')}
              className={navButtonClass(tab === 'requests')}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Request Layanan</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[5px] bg-surface-elevated font-mono text-[10px] text-promo">
                {overview.counts.pendingRequests}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleJumpToTab('users')}
              className={navButtonClass(tab === 'users')}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Secret Key &amp; Client</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[5px] bg-surface-elevated font-mono text-[10px] text-on-surface-muted">
                {overview.counts.totalClients}
              </span>
            </button>
          </div>
        </nav>

        <div className="pt-2 border-t border-border-subtle flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => navigate('konten-trending')}
            className="h-8 px-2.5 rounded-[8px] border border-border-subtle bg-canvas hover:border-promo/50 text-[11px] font-medium text-on-surface inline-flex items-center gap-2 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span>Buka User Workspace</span>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="h-8 px-2.5 rounded-[8px] border border-border-subtle bg-canvas hover:text-error text-[11px] font-medium text-on-surface-muted inline-flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Keluar Admin</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 w-full flex flex-col gap-4">
        {/* Compact Admin Topbar */}
        <div className="bg-surface border border-border-subtle rounded-[10px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <select
              aria-label="Pilih modul admin"
              value={tab === 'data-modules' ? `mod:${moduleSection}` : tab}
              onChange={(e) => {
                const v = e.target.value;
                if (v.startsWith('mod:')) {
                  handleJumpToTab('data-modules', v.slice(4) as ImportSection);
                } else {
                  handleJumpToTab(v as AdminTab);
                }
              }}
              className="lg:hidden h-8 px-2.5 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface"
            >
              <option value="overview">Overview &amp; Monitoring</option>
              <option value="bulk-import">Impor Massal</option>
              <option value="categories">Kelola Kategori</option>
              <option value="generator-prompt">Generator Prompt</option>
              <option value="mod:content">Konten Trending</option>
              <option value="mod:products">Produk Trending</option>
              <option value="mod:keywords">Keyword Volume</option>
              <option value="requests">Request Layanan</option>
              <option value="users">Secret Key &amp; Client</option>
            </select>

            <div className="hidden lg:flex items-center gap-1.5 text-[12px] text-on-surface-muted">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className="hover:text-on-surface cursor-pointer"
              >
                Admin Studio
              </button>
              <span>/</span>
              <span className="text-on-surface font-semibold">{TAB_TITLES[tab]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] bg-canvas border border-border-subtle hover:bg-surface-elevated text-[11px] font-medium text-on-surface cursor-pointer">
              <Upload className="w-3 h-3" />
              <span>Restore</span>
              <input
                type="file"
                accept=".json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => void handleRestoreBackup(String(reader.result || ''));
                  reader.readAsText(file);
                }}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={() => void handleDownloadBackup()}
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] bg-surface-elevated border border-border-subtle hover:bg-surface-hover text-[11px] font-medium text-on-surface cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Backup JSON</span>
            </button>
            <button
              type="button"
              onClick={() => void syncAllNow()}
              className="h-8 px-2.5 rounded-[8px] bg-canvas border border-border-subtle hover:bg-surface-elevated text-[11px] font-medium text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sinkronkan</span>
            </button>
          </div>
        </div>

        {/* Global Durable Check Queue Bar (visible across ALL admin tabs) */}
        <EnrichQueueBar />

        {tab === 'overview' && (
          <AdminOverviewPanel
            overview={overview}
            days={days}
            onChangeDays={(d) => setDays(d)}
            onNavigate={navigate}
            onSaveSettings={handleSaveSettings}
            onToggleClientStatus={handleToggleClient}
            onUpdateRequestStatus={(id, status) => handleUpdateRequest(id, { status })}
            onJumpToTab={handleJumpToTab}
          />
        )}
        {tab === 'bulk-import' && (
          <BulkImportPanel
            categories={overview.categories}
            importHistory={overview.importHistory}
            syncVersion={overview.syncVersion}
            onJumpToCategories={() => setTab('categories')}
            onImport={handleImport}
          />
        )}
        {tab === 'categories' && (
          <CategoryManagerPanel
            categories={overview.categories}
            onCreate={handleCreateCategory}
            onToggleActive={handleToggleCategory}
            onDelete={handleDeleteCategory}
            onSeedDefaults={handleSeedDefaultCategories}
          />
        )}
        {tab === 'generator-prompt' && (
          <GeneratorPromptPanel
            content={content}
            products={products}
            keywords={keywords}
            onNotify={notify}
            onSyncAll={syncAllNow}
          />
        )}
        {tab === 'users' && (
          <UserKeysPanel
            clients={overview.clients}
            onCreate={handleCreateClient}
            onToggleStatus={handleToggleClient}
            onExtendDays={handleExtendDays}
            onRegenerate={handleRegenerate}
            onUnbind={handleUnbindClient}
            onDelete={handleDeleteClient}
            onNotify={notify}
          />
        )}
        {tab === 'requests' && (
          <ProductRequestsPanel
            requests={overview.requests}
            onUpdateStatus={handleUpdateRequest}
          />
        )}
        {tab === 'data-modules' && (
          <DataModulesPanel
            content={content}
            products={products}
            keywords={keywords}
            initialSection={moduleSection}
            totalCounts={catalogCounts ?? undefined}
            hasMoreBySection={{
              content: hasMoreContent,
              products: hasMoreProducts,
              keywords: hasMoreKeywords,
            }}
            loadingMoreBySection={{
              content: loadingMoreContent,
              products: loadingMoreProducts,
              keywords: loadingMoreKeywords,
            }}
            onLoadMore={(sec) => {
              if (sec === 'content') void loadMoreContent();
              else if (sec === 'products') void loadMoreProducts();
              else void loadMoreKeywords();
            }}
            onDeleteItem={handleDeleteCatalogItem}
            onDownloadBackup={handleDownloadBackup}
            onRestoreBackup={handleRestoreBackup}
          />
        )}
      </div>
    </div>
  );
}

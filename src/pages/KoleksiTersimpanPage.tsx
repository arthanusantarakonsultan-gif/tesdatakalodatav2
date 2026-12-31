import { useMemo, useState, type FormEvent } from 'react';
import { Search, Trash2, Copy, ArrowRight, Bookmark, Folder, FolderPlus, RotateCcw } from 'lucide-react';
import { SmartImage } from '../components/ui/SmartImage';
import { formatDateShort } from '../data/store';
import type { CollectionFolder, RouteId, SavedItem } from '../types';

interface KoleksiTersimpanPageProps {
  items: SavedItem[];
  collections: CollectionFolder[];
  onCreateCollection: (name: string, description: string) => Promise<CollectionFolder | null>;
  onDeleteCollection: (id: string) => Promise<void>;
  onRemove: (id: string) => void;
  onNavigate: (r: RouteId) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'warning' | 'error') => void;
}

export function KoleksiTersimpanPage({
  items,
  collections,
  onCreateCollection,
  onDeleteCollection,
  onRemove,
  onNavigate,
  onNotify,
}: KoleksiTersimpanPageProps) {
  const [filterType, setFilterType] = useState<'all' | 'content' | 'product' | 'keyword'>('all');
  const [activeFolderId, setActiveFolderId] = useState<string>('all');
  const [catFilter, setCatFilter] = useState<string>('Semua');
  const [sortBy, setSortBy] = useState<'recent' | 'cat'>('recent');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [query, setQuery] = useState('');

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.cat) set.add(i.cat);
    });
    return ['Semua', ...Array.from(set)];
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (activeFolderId !== 'all' && (item.collectionId || 'col_default') !== activeFolderId) {
        return false;
      }
      if (filterType !== 'all' && item.type !== filterType) return false;
      if (catFilter !== 'Semua' && item.cat !== catFilter) return false;
      if (q && !`${item.title} ${item.cat}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortBy === 'cat') {
      return [...list].sort((a, b) => a.cat.localeCompare(b.cat));
    }
    return list;
  }, [items, activeFolderId, filterType, catFilter, query, sortBy]);

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const folder = await onCreateCollection(newFolderName.trim(), '');
    if (folder) {
      setActiveFolderId(folder.id);
      setNewFolderName('');
      setCreatingFolder(false);
    }
  };

  const resetFilters = () => {
    setFilterType('all');
    setActiveFolderId('all');
    setCatFilter('Semua');
    setQuery('');
    setSortBy('recent');
  };

  const counts = {
    all: items.length,
    content: items.filter((i) => i.type === 'content').length,
    product: items.filter((i) => i.type === 'product').length,
    keyword: items.filter((i) => i.type === 'keyword').length,
  };

  const typeLabel: Record<SavedItem['type'], string> = {
    content: 'Video',
    product: 'Produk',
    keyword: 'Keyword',
  };

  const copyLabel: Record<SavedItem['type'], string> = {
    content: 'Salin Link Video',
    product: 'Salin Link',
    keyword: 'Salin Keyword',
  };

  const routeForType = (t: SavedItem['type']): RouteId =>
    t === 'content' ? 'konten-trending' : t === 'product' ? 'produk-trending' : 'keyword-volume';

  return (
    <div className="flex flex-col gap-5">
      {/* PageHeading + Quick Stats (Stitch) */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-bold tracking-[-0.5px] text-on-canvas">
            Koleksi Tersimpan
          </h1>
          <p className="text-[13px] text-on-surface-muted mt-1">
            Semua produk, video inspirasi, dan keyword peluang tinggi yang Anda simpan untuk eksekusi konten.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="px-3.5 py-2 rounded-[10px] bg-surface border border-border-subtle">
            <span className="text-[10px] text-on-surface-muted block">Produk</span>
            <span className="font-mono text-[18px] font-semibold text-on-surface tabular-nums">
              {counts.product}
            </span>
          </div>
          <div className="px-3.5 py-2 rounded-[10px] bg-surface border border-border-subtle">
            <span className="text-[10px] text-on-surface-muted block">Video</span>
            <span className="font-mono text-[18px] font-semibold text-on-surface tabular-nums">
              {counts.content}
            </span>
          </div>
          <div className="px-3.5 py-2 rounded-[10px] bg-surface border border-border-subtle">
            <span className="text-[10px] text-on-surface-muted block">Keyword</span>
            <span className="font-mono text-[18px] font-semibold text-promo tabular-nums">
              {counts.keyword}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('riwayat')}
            className="hidden sm:inline-flex h-10 px-3 rounded-[8px] bg-surface border border-border-subtle hover:bg-surface-elevated text-[12px] font-medium text-on-surface items-center gap-1.5 cursor-pointer"
          >
            <span>Riwayat</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Folder Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveFolderId('all')}
          className={`h-8 px-3 rounded-[8px] text-[11px] font-medium inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
            activeFolderId === 'all'
              ? 'bg-promo-container/50 border-promo/40 text-promo'
              : 'bg-surface border-border-subtle text-on-surface-muted hover:text-on-surface'
          }`}
        >
          <Folder className="w-3.5 h-3.5" />
          <span>Semua Folder ({items.length})</span>
        </button>
        {collections.map((folder) => {
          const count = items.filter((i) => (i.collectionId || 'col_default') === folder.id).length;
          const active = activeFolderId === folder.id;
          return (
            <div key={folder.id} className="inline-flex items-center">
              <button
                type="button"
                onClick={() => setActiveFolderId(folder.id)}
                className={`h-8 px-3 text-[11px] font-medium inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
                  folder.id !== 'col_default' ? 'rounded-l-[8px]' : 'rounded-[8px]'
                } ${
                  active
                    ? 'bg-promo-container/50 border-promo/40 text-promo'
                    : 'bg-surface border-border-subtle text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <Folder className="w-3.5 h-3.5" />
                <span>
                  {folder.name} ({count})
                </span>
              </button>
              {folder.id !== 'col_default' && (
                <button
                  type="button"
                  onClick={() => {
                    void onDeleteCollection(folder.id);
                    if (activeFolderId === folder.id) setActiveFolderId('all');
                  }}
                  aria-label={`Hapus folder ${folder.name}`}
                  className="h-8 px-2 rounded-r-[8px] bg-surface border border-l-0 border-border-subtle text-on-surface-muted hover:text-error cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        {!creatingFolder ? (
          <button
            type="button"
            onClick={() => setCreatingFolder(true)}
            className="h-8 px-3 rounded-[8px] border border-dashed border-border-subtle hover:border-promo text-[11px] font-medium text-on-surface-muted hover:text-promo inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Folder Baru</span>
          </button>
        ) : (
          <form onSubmit={handleCreateFolder} className="inline-flex items-center gap-1.5">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Nama folder..."
              className="h-8 px-2.5 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo w-40"
            />
            <button
              type="submit"
              className="h-8 px-3 rounded-[8px] bg-primary text-on-primary text-[11px] font-semibold cursor-pointer"
            >
              Simpan
            </button>
          </form>
        )}
      </div>

      {/* Toolbar: Underline Tabs + Search & Filters (Stitch) */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
        <div role="tablist" aria-label="Jenis koleksi" className="flex items-center gap-5 overflow-x-auto no-scrollbar">
          {[
            { id: 'all' as const, label: `Semua (${counts.all})` },
            { id: 'product' as const, label: `Produk (${counts.product})` },
            { id: 'content' as const, label: `Konten Video (${counts.content})` },
            { id: 'keyword' as const, label: `Keyword (${counts.keyword})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterType === tab.id}
              onClick={() => setFilterType(tab.id)}
              className={`min-h-9 pb-2 border-b-2 text-[13px] whitespace-nowrap cursor-pointer transition-colors ${
                filterType === tab.id
                  ? 'border-primary text-on-surface font-semibold'
                  : 'border-transparent text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial sm:w-56">
            <Search className="w-3.5 h-3.5 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari di koleksi..."
              className="w-full h-9 pl-8 pr-3 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-9 px-3 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-primary"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'Semua' ? 'Semua Kategori' : c}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'cat')}
            className="h-9 px-3 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-primary"
          >
            <option value="recent">Terbaru Disimpan</option>
            <option value="cat">Urutkan Kategori</option>
          </select>
        </div>
      </section>

      {/* Summary Line */}
      <div className="flex items-center justify-between text-[11px] text-on-surface-muted -mt-1">
        <span>Menampilkan {filtered.length} item tersimpan</span>
        <span className="hidden sm:inline">Klik salin link untuk langsung tempel ke TikTok Shop atau skrip konten</span>
      </div>

      {/* 5-Column Collection Grid (Stitch) */}
      {filtered.length === 0 ? (
        <div className="py-16 px-5 rounded-[10px] bg-surface border border-border-subtle flex flex-col items-center text-center gap-3">
          <div className="w-12 h-12 rounded-full bg-surface-elevated flex items-center justify-center text-on-surface-muted">
            <Bookmark className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-headline text-[18px] font-semibold text-on-surface">
              Belum ada item yang cocok
            </h2>
            <p className="text-[13px] text-on-surface-muted mt-1">
              Ubah filter pencarian atau jelajahi produk dan konten trending untuk disimpan.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="h-9 px-3.5 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filter</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('produk-trending')}
              className="h-9 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold cursor-pointer"
            >
              Jelajahi Produk
            </button>
          </div>
        </div>
      ) : (
        <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-5">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="bg-surface border border-border-subtle hover:border-promo/40 rounded-[10px] p-2 flex flex-col gap-2 transition-colors group"
            >
              <div className="relative aspect-[2/3] w-full rounded-[8px] overflow-hidden bg-surface-elevated">
                <SmartImage
                  src={item.thumb}
                  alt={item.title}
                  fallbackLabel={item.title}
                  className={`w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03] ${
                    item.type === 'keyword' ? 'opacity-60' : ''
                  }`}
                />
                <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1">
                  {item.badge && (
                    <span className="px-1.5 py-0.5 rounded-[6px] bg-black/75 text-[#F4A261] text-[10px] font-semibold backdrop-blur-sm">
                      {item.badge}
                    </span>
                  )}
                  <span className="px-1.5 py-0.5 rounded-[6px] bg-black/65 text-white text-[10px] font-medium ml-auto">
                    {typeLabel[item.type]}
                  </span>
                </div>
                <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/85 via-black/40 to-transparent text-white">
                  <div className="text-[10px] text-white/80 truncate">{item.cat}</div>
                  {item.price && <div className="font-mono text-[11px] font-semibold truncate">{item.price}</div>}
                </div>
              </div>

              <div className="px-0.5 flex flex-col gap-1 flex-1">
                <h3 className="text-[12px] font-semibold text-on-surface line-clamp-2 leading-snug">
                  {item.title}
                </h3>
                <div className="text-[10px] text-on-surface-muted font-mono">
                  {formatDateShort(item.savedAt)}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1 pt-1.5 border-t border-border-subtle text-center">
                <div className="min-w-0">
                  <div className="text-[9px] text-on-surface-muted truncate">{item.m1Label}</div>
                  <div className="font-mono text-[11px] font-semibold text-on-surface tabular-nums truncate">
                    {item.m1Val}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[9px] text-on-surface-muted truncate">{item.m2Label}</div>
                  <div className="font-mono text-[11px] font-semibold text-promo tabular-nums truncate">
                    {item.m2Val}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[9px] text-on-surface-muted truncate">{item.m3Label}</div>
                  <div className="font-mono text-[11px] font-semibold text-success tabular-nums truncate">
                    {item.m3Val}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => onNavigate(routeForType(item.type))}
                  className="flex-1 h-8 px-2 rounded-[6px] bg-surface-elevated hover:bg-surface-hover text-[10px] font-medium text-on-surface cursor-pointer truncate"
                >
                  Buka
                </button>
                <button
                  type="button"
                  title={copyLabel[item.type]}
                  onClick={() => {
                    navigator.clipboard?.writeText(item.link || item.title).catch(() => {});
                    onNotify('Item disalin ke clipboard', 'success');
                  }}
                  aria-label={copyLabel[item.type]}
                  className="h-8 w-8 rounded-[6px] bg-surface-elevated hover:bg-surface-hover text-on-surface-muted hover:text-on-surface inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  aria-label="Hapus dari koleksi"
                  className="h-8 w-8 rounded-[6px] bg-surface-elevated hover:bg-error-bg text-on-surface-muted hover:text-error inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}

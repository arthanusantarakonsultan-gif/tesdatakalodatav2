import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Filter,
  Heart,
  MoreVertical,
  RotateCcw,
  Search,
  ShoppingBag,
  TrendingUp,
  X,
} from 'lucide-react';
import { SmartImage } from '../components/ui/SmartImage';
import { CategoryCascadeFilter } from '../components/filters/CategoryCascadeFilter';
import { COUNTRIES, formatCompact, formatRupiah } from '../data/store';
import { api } from '../lib/api';
import { matchesCategoryHierarchy } from '../lib/categories';
import type { CategoryNode, ProductItem, RouteId, SavedItem } from '../types';

interface ProdukTrendingPageProps {
  items: ProductItem[];
  categories: string[];
  categoryNodes?: CategoryNode[];
  subcategoriesMap: Record<string, string[]>;
  savedIds: Set<string>;
  isAdmin?: boolean;
  hasMoreCloud?: boolean;
  loadingMoreCloud?: boolean;
  onLoadMoreCloud?: () => void;
  onToggleSave: (item: SavedItem) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'warning' | 'error') => void;
  onNavigate: (r: RouteId) => void;
}

type SortKey = 'sold' | 'gmv' | 'comm';
type CommKey = 'all' | 'lt5' | '5to10' | '10to15' | 'gt15';
type PriceKey = 'all' | 'under100' | 'over100';
type MenuId =
  | null
  | 'country'
  | 'mainCategory'
  | 'subCategory'
  | 'sort'
  | 'comm'
  | 'price'
  | 'date';

const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_FULL_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const SORT_LABELS: Record<SortKey, string> = {
  sold: 'Top Sales',
  gmv: 'GMV Tertinggi',
  comm: 'Komisi Tertinggi',
};

const COMM_LABELS: Record<CommKey, string> = {
  all: 'Komisi',
  lt5: 'Komisi < 5%',
  '5to10': 'Komisi 5% - 10%',
  '10to15': 'Komisi 10% - 15%',
  gt15: 'Komisi > 15%',
};

function formatIndoDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS_SHORT_ID[(m || 1) - 1]} ${y}`;
}

function formatGmv(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '-';
  if (n >= 1_000_000_000) return `Rp${(n / 1_000_000_000).toFixed(1).replace('.', ',').replace(/,0$/, '')} M`;
  if (n >= 1_000_000) return `Rp${Math.round(n / 1_000_000)} jt`;
  return `Rp${formatCompact(n)}`;
}

function buildCalendarCells(year: number, month: number) {
  const firstDow = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const prevDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<{ day: number; iso: string | null; outside: boolean }> = [];
  for (let i = firstDow - 1; i >= 0; i--) cells.push({ day: prevDays - i, iso: null, outside: true });
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      day: d,
      iso: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      outside: false,
    });
  }
  while (cells.length < 42) cells.push({ day: cells.length - (firstDow + daysInMonth) + 1, iso: null, outside: true });
  return cells;
}

export function ProdukTrendingPage({
  items,
  categoryNodes = [],
  savedIds,
  hasMoreCloud = false,
  loadingMoreCloud = false,
  onLoadMoreCloud,
  onToggleSave,
  onNotify,
  onNavigate,
}: ProdukTrendingPageProps) {
  const [tab, setTab] = useState<'all' | 'high-comm'>('all');
  const [country, setCountry] = useState('Semua');
  const [mainCategory, setMainCategory] = useState('Semua');
  const [subCategory, setSubCategory] = useState('Semua');
  const [subSubCategory, setSubSubCategory] = useState('Semua');
  const [minComm, setMinComm] = useState<CommKey>('all');
  const [priceRange, setPriceRange] = useState<PriceKey>('all');
  const [sort, setSort] = useState<SortKey>('sold');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Calendar state
  const [calYear, setCalYear] = useState(2026);
  const [calMonth, setCalMonth] = useState(11);
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');
  const [calPickingEnd, setCalPickingEnd] = useState(false);

  // Menus & popovers
  const [openMenu, setOpenMenu] = useState<MenuId>(null);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [activeProduct, setActiveProduct] = useState<ProductItem | null>(null);
  const [likedIds, setLikedIds] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem('trenjual_product_likes');
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const filterBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (openMenu && filterBarRef.current && !filterBarRef.current.contains(target)) {
        setOpenMenu(null);
      }
      if (openCardMenuId && !target.closest('[data-prod-menu-wrap]')) {
        setOpenCardMenuId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setOpenCardMenuId(null);
        setActiveProduct(null);
        setMobileSheetOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu, openCardMenuId]);

  const [autoEnrichedMap, setAutoEnrichedMap] = useState<Record<string, Partial<ProductItem>>>({});
  const attemptedEnrichIdsRef = useRef<Set<string>>(new Set());

  const resolvedItems = useMemo(
    () =>
      items.map((item) => {
        const patch = autoEnrichedMap[item.id];
        return patch ? { ...item, ...patch } : item;
      }),
    [items, autoEnrichedMap]
  );

  // Auto-generate missing product thumbnails & metadata right on dashboard load
  useEffect(() => {
    const TERMINAL_STATUSES = new Set(['verified', 'not_found', 'inactive', 'invalid_id', 'failed', 'processing']);
    const missing = items.filter((item) => {
      if (attemptedEnrichIdsRef.current.has(item.id)) return false;
      if (item.checkStatus && TERMINAL_STATUSES.has(item.checkStatus)) return false;
      const hasThumb = Boolean(String(item.thumb || '').trim());
      const hasPlaceholder =
        !item.name ||
        item.name.includes('(Auto-Render)') ||
        /^Produk TikTok Shop #\d+$/i.test(item.name);
      const canResolve =
        Boolean(item.shopUrl) ||
        Boolean(item.productUrl) ||
        /^\d{10,24}$/.test(item.id || '');
      return canResolve && (!hasThumb || hasPlaceholder);
    });
    if (missing.length === 0) return;

    const batch = missing.slice(0, 12);
    batch.forEach((b) => attemptedEnrichIdsRef.current.add(b.id));

    let cancelled = false;
    void (async () => {
      try {
        const res = await api.enrichMediaBatch(
          'products',
          batch as unknown as Array<Record<string, unknown>>
        );
        if (cancelled) return;
        const patchRecord: Record<string, Partial<ProductItem>> = {};
        for (const raw of res.items) {
          const item = raw as unknown as ProductItem;
          if (item.id && (item.thumb || (item.name && !item.name.includes('(Auto-Render)')))) {
            patchRecord[item.id] = item;
          }
        }
        if (Object.keys(patchRecord).length > 0) {
          setAutoEnrichedMap((prev) => ({ ...prev, ...patchRecord }));
        }
      } catch {
        // silent background enrichment failure
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [items]);

  const cascadeItems = useMemo(
    () =>
      resolvedItems.map((p) => ({
        cat: p.cat,
        subcat: p.subcat,
        subsubcat: p.subsubcat,
        tags: p.tags,
        __searchText: `${p.name} ${p.shop}`,
      })),
    [resolvedItems]
  );

  const countryOptions = useMemo(() => {
    const set = new Set<string>(COUNTRIES);
    resolvedItems.forEach((p) => {
      if (p.country) set.add(p.country);
    });
    return ['Semua', ...Array.from(set)];
  }, [resolvedItems]);

  const filtered = useMemo(() => {
    const list = resolvedItems.filter((p) => {
      if (tab === 'high-comm' && p.commPct < 15) return false;
      if (country !== 'Semua' && p.country !== country) return false;
      if (
        (mainCategory !== 'Semua' || subCategory !== 'Semua' || subSubCategory !== 'Semua') &&
        !matchesCategoryHierarchy(
          p,
          categoryNodes,
          { mainCat: mainCategory, subCat: subCategory, subSubCat: subSubCategory },
          `${p.name} ${p.shop}`
        )
      ) {
        return false;
      }
      if (minComm === 'lt5' && p.commPct >= 5) return false;
      if (minComm === '5to10' && (p.commPct < 5 || p.commPct > 10)) return false;
      if (minComm === '10to15' && (p.commPct < 10 || p.commPct > 15)) return false;
      if (minComm === 'gt15' && p.commPct <= 15) return false;
      if (priceRange === 'under100' && p.priceIdr >= 100_000) return false;
      if (priceRange === 'over100' && p.priceIdr < 100_000) return false;
      if (fromDate && toDate && (p.publishedAt < fromDate || p.publishedAt > toDate)) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sort === 'sold') {
        return b.publishedAt.localeCompare(a.publishedAt) || b.sold7d - a.sold7d;
      }
      if (sort === 'comm') {
        return b.commPct - a.commPct || b.publishedAt.localeCompare(a.publishedAt);
      }
      return b.gmvIdr - a.gmvIdr || b.publishedAt.localeCompare(a.publishedAt);
    });
  }, [
    resolvedItems,
    categoryNodes,
    tab,
    country,
    mainCategory,
    subCategory,
    subSubCategory,
    minComm,
    priceRange,
    fromDate,
    toDate,
    sort,
  ]);

  const activeFilterCount =
    (country !== 'Semua' ? 1 : 0) +
    (mainCategory !== 'Semua' ? 1 : 0) +
    (subCategory !== 'Semua' ? 1 : 0) +
    (subSubCategory !== 'Semua' ? 1 : 0) +
    (sort !== 'sold' ? 1 : 0) +
    (minComm !== 'all' ? 1 : 0) +
    (priceRange !== 'all' ? 1 : 0) +
    (fromDate && toDate ? 1 : 0);

  const resetFilters = () => {
    setTab('all');
    setCountry('Semua');
    setMainCategory('Semua');
    setSubCategory('Semua');
    setSubSubCategory('Semua');
    setMinComm('all');
    setPriceRange('all');
    setSort('sold');
    setFromDate('');
    setToDate('');
    setDraftFrom('');
    setDraftTo('');
    setCalPickingEnd(false);
    setOpenMenu(null);
  };

  const toggleLike = (id: string) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem('trenjual_product_likes', JSON.stringify(Array.from(next)));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSave = (p: ProductItem) => {
    onToggleSave({
      id: p.id,
      type: 'product',
      title: p.name,
      cat: p.cat,
      savedAt: new Date().toISOString().slice(0, 10),
      thumb: p.thumb,
      badge: `Komisi ${p.commPct}%`,
      price: formatRupiah(p.priceIdr),
      m1Label: 'Terjual',
      m1Val: formatCompact(p.sold7d),
      m2Label: 'Komisi',
      m2Val: `${p.commPct}%`,
      m3Label: 'GMV',
      m3Val: formatGmv(p.gmvIdr),
      link: p.shopUrl || `https://shop-id.tokopedia.com/pdp/${p.id}`,
    });
  };

  const copyProductLink = (p: ProductItem) => {
    const url = p.shopUrl || `https://shop-id.tokopedia.com/pdp/${p.id}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    onNotify('Link produk disalin', 'success');
  };

  const applyDatePreset = (days: number) => {
    const end = new Date(Date.UTC(2026, 11, 20));
    const start = new Date(Date.UTC(2026, 11, 20 - (days - 1)));
    const startIso = start.toISOString().slice(0, 10);
    const endIso = end.toISOString().slice(0, 10);
    setDraftFrom(startIso);
    setDraftTo(endIso);
    setFromDate(startIso);
    setToDate(endIso);
    setCalPickingEnd(false);
    setOpenMenu(null);
  };

  const handleCalendarDay = (iso: string) => {
    if (!calPickingEnd || !draftFrom) {
      setDraftFrom(iso);
      setDraftTo(iso);
      setCalPickingEnd(true);
    } else if (iso < draftFrom) {
      setDraftTo(draftFrom);
      setDraftFrom(iso);
      setCalPickingEnd(false);
    } else {
      setDraftTo(iso);
      setCalPickingEnd(false);
    }
  };

  const m2Date = new Date(Date.UTC(calYear, calMonth + 1, 1));
  const m2Year = m2Date.getUTCFullYear();
  const m2Month = m2Date.getUTCMonth();

  const pillCls = (active: boolean) =>
    `inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] border text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
      active
        ? 'bg-promo-container text-promo border-promo/30'
        : 'bg-surface text-on-surface-muted border-border-subtle hover:text-on-surface hover:bg-surface-elevated'
    }`;

  const renderOpt = (label: string, selected: boolean, onClick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      className={`w-full h-9 px-3 rounded-[8px] flex items-center justify-between text-left text-[12px] transition-colors cursor-pointer ${
        selected
          ? 'bg-surface-elevated text-on-surface font-semibold'
          : 'text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface'
      }`}
    >
      <span className="truncate">{label}</span>
      {selected && <span className="text-primary ml-2">✓</span>}
    </button>
  );

  const renderMonth = (yr: number, mo: number) => {
    const cells = buildCalendarCells(yr, mo);
    return (
      <div className="flex flex-col gap-1">
        <div className="grid grid-cols-7 text-center text-[11px] font-medium text-on-surface-muted pb-1">
          <span>Sen</span><span>Sel</span><span>Rab</span><span>Kam</span>
          <span>Jum</span><span>Sab</span><span>Min</span>
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center text-[11px] tabular-nums">
          {cells.map((c, idx) => {
            if (c.outside || !c.iso) {
              return (
                <span key={idx} className="h-8 flex items-center justify-center text-on-surface-muted/35 select-none">
                  {c.day}
                </span>
              );
            }
            const isStart = Boolean(draftFrom && c.iso === draftFrom);
            const isEnd = Boolean(draftTo && c.iso === draftTo);
            const inRange = Boolean(draftFrom && draftTo && c.iso > draftFrom && c.iso < draftTo);
            let cls = 'h-8 w-full flex items-center justify-center transition-colors cursor-pointer ';
            if (isStart || isEnd) cls += 'rounded-[8px] bg-on-surface text-canvas font-semibold';
            else if (inRange) cls += 'bg-surface-elevated text-on-surface font-medium rounded-none';
            else cls += 'rounded-[8px] text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface';
            return (
              <button key={c.iso} type="button" onClick={() => handleCalendarDay(c.iso!)} className={cls}>
                {c.day}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col">
      {/* 1. Centered PageHeading matching Stitch screenshot */}
      <section className="w-full pt-2 pb-6 flex flex-col items-center text-center">
        <h1 className="font-headline text-[24px] sm:text-[28px] leading-[36px] font-bold tracking-[-0.5px] text-on-canvas inline-flex items-center justify-center gap-3 flex-wrap">
          <span>Jelajahi produk jualan yang sedang tren di TikTok</span>
          <span
            className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] bg-surface border border-border-subtle text-promo"
            aria-hidden="true"
          >
            <TrendingUp className="w-4 h-4" />
          </span>
        </h1>
      </section>

      {/* 2. Toolbar: ContentTabs (kiri) + FilterBar 7 Pills (kanan) */}
      <section
        aria-label="Filter dan navigasi produk"
        className="w-full flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-border-subtle"
      >
        <div role="tablist" aria-label="Jenis produk" className="flex items-center gap-6 shrink-0">
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'all'}
            onClick={() => setTab('all')}
            className={`min-h-10 px-1 pb-2 border-b-2 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'all'
                ? 'border-primary text-on-surface'
                : 'border-transparent text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Semua
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'high-comm'}
            onClick={() => setTab('high-comm')}
            className={`min-h-10 px-1 pb-2 border-b-2 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'high-comm'
                ? 'border-primary text-on-surface'
                : 'border-transparent text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Komisi ≥ 15%
          </button>
        </div>

        {/* Desktop FilterBar */}
        <div
          ref={filterBarRef}
          className="hidden md:flex flex-wrap items-center justify-start lg:justify-end gap-2 relative"
        >
          {/* Country */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'country' ? null : 'country')}
              className={pillCls(country !== 'Semua')}
            >
              <span>{country === 'Semua' ? 'Indonesia' : country}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'country' && (
              <div className="absolute right-0 top-full mt-2 z-40 w-52 bg-surface border border-border-subtle rounded-[10px] p-1.5 flex flex-col gap-0.5 shadow-xl">
                {countryOptions.map((c) =>
                  renderOpt(c === 'Semua' ? 'Semua Negara' : c, country === c, () => {
                    setCountry(c);
                    setOpenMenu(null);
                  })
                )}
              </div>
            )}
          </div>

          <CategoryCascadeFilter
            nodes={categoryNodes}
            items={cascadeItems}
            mainCat={mainCategory}
            subCat={subCategory}
            subSubCat={subSubCategory}
            onChangeMain={setMainCategory}
            onChangeSub={setSubCategory}
            onChangeSubSub={setSubSubCategory}
            variant="desktop"
          />

          {/* Top Sales / Sort */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'sort' ? null : 'sort')}
              className={pillCls(sort !== 'sold')}
            >
              <span>{SORT_LABELS[sort]}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'sort' && (
              <div className="absolute right-0 top-full mt-2 z-40 w-56 bg-surface border border-border-subtle rounded-[10px] p-1.5 flex flex-col gap-0.5 shadow-xl">
                {renderOpt('Top Sales (Terjual Terbanyak)', sort === 'sold', () => {
                  setSort('sold');
                  setOpenMenu(null);
                })}
                {renderOpt('GMV Tertinggi', sort === 'gmv', () => {
                  setSort('gmv');
                  setOpenMenu(null);
                })}
                {renderOpt('Komisi Tertinggi', sort === 'comm', () => {
                  setSort('comm');
                  setOpenMenu(null);
                })}
              </div>
            )}
          </div>

          {/* Komisi */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'comm' ? null : 'comm')}
              className={pillCls(minComm !== 'all')}
            >
              <span>{COMM_LABELS[minComm]}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'comm' && (
              <div className="absolute right-0 top-full mt-2 z-40 w-52 bg-surface border border-border-subtle rounded-[10px] p-1.5 flex flex-col gap-0.5 shadow-xl">
                {renderOpt('Semua komisi', minComm === 'all', () => { setMinComm('all'); setOpenMenu(null); })}
                {renderOpt('< 5%', minComm === 'lt5', () => { setMinComm('lt5'); setOpenMenu(null); })}
                {renderOpt('5% - 10%', minComm === '5to10', () => { setMinComm('5to10'); setOpenMenu(null); })}
                {renderOpt('10% - 15%', minComm === '10to15', () => { setMinComm('10to15'); setOpenMenu(null); })}
                {renderOpt('> 15%', minComm === 'gt15', () => { setMinComm('gt15'); setOpenMenu(null); })}
              </div>
            )}
          </div>

          {/* Harga */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'price' ? null : 'price')}
              className={pillCls(priceRange !== 'all')}
            >
              <span>
                {priceRange === 'all' ? 'Harga' : priceRange === 'under100' ? '< Rp100 rb' : '≥ Rp100 rb'}
              </span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'price' && (
              <div className="absolute right-0 top-full mt-2 z-40 w-52 bg-surface border border-border-subtle rounded-[10px] p-1.5 flex flex-col gap-0.5 shadow-xl">
                {renderOpt('Semua harga', priceRange === 'all', () => { setPriceRange('all'); setOpenMenu(null); })}
                {renderOpt('< Rp 100.000', priceRange === 'under100', () => { setPriceRange('under100'); setOpenMenu(null); })}
                {renderOpt('≥ Rp 100.000', priceRange === 'over100', () => { setPriceRange('over100'); setOpenMenu(null); })}
              </div>
            )}
          </div>

          {/* Periode */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setDraftFrom(fromDate);
                setDraftTo(toDate);
                setOpenMenu(openMenu === 'date' ? null : 'date');
              }}
              className={pillCls(Boolean(fromDate && toDate))}
            >
              <span>
                {fromDate && toDate
                  ? `Periode: ${formatIndoDate(fromDate)} - ${formatIndoDate(toDate)}`
                  : 'Periode: Semua Tanggal'}
              </span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'date' && (
              <div className="absolute right-0 top-full mt-2 z-40 w-[560px] max-w-[92vw] bg-surface border border-border-subtle rounded-[10px] p-4 flex flex-col gap-3 shadow-2xl">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date(Date.UTC(calYear, calMonth - 1, 1));
                      setCalYear(d.getUTCFullYear());
                      setCalMonth(d.getUTCMonth());
                    }}
                    aria-label="Bulan sebelumnya"
                    className="w-8 h-8 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex-1 grid grid-cols-2 text-center text-[12px] font-semibold text-on-surface">
                    <span>{MONTHS_FULL_ID[calMonth]} {calYear}</span>
                    <span>{MONTHS_FULL_ID[m2Month]} {m2Year}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date(Date.UTC(calYear, calMonth + 1, 1));
                      setCalYear(d.getUTCFullYear());
                      setCalMonth(d.getUTCMonth());
                    }}
                    aria-label="Bulan berikutnya"
                    className="w-8 h-8 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {renderMonth(calYear, calMonth)}
                  {renderMonth(m2Year, m2Month)}
                </div>
                <div className="pt-3 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => applyDatePreset(7)} className="px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated cursor-pointer">7 hari</button>
                    <button type="button" onClick={() => applyDatePreset(15)} className="px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated cursor-pointer">15 hari</button>
                    <button type="button" onClick={() => applyDatePreset(30)} className="px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated cursor-pointer">30 hari</button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftFrom('');
                        setDraftTo('');
                        setFromDate('');
                        setToDate('');
                        setCalPickingEnd(false);
                        setOpenMenu(null);
                      }}
                      className="h-8 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[11px] font-medium text-on-surface hover:bg-surface-elevated cursor-pointer"
                    >
                      Kosongkan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (draftFrom && draftTo) {
                          setFromDate(draftFrom);
                          setToDate(draftTo);
                        }
                        setOpenMenu(null);
                      }}
                      className="h-8 px-3 rounded-[8px] bg-on-surface text-canvas text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                    >
                      Kirim
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Mobile Filter Trigger */}
        <div className="flex md:hidden items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-[8px] bg-surface-elevated text-on-surface border border-border-subtle text-[12px] font-medium cursor-pointer"
          >
            <Filter className="w-4 h-4" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-semibold">
                {activeFilterCount}
              </span>
            )}
          </button>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-10 px-3 rounded-[8px] text-[12px] font-medium text-on-surface-muted hover:text-on-surface cursor-pointer"
            >
              Reset filter
            </button>
          )}
        </div>
      </section>

      {/* 3. Result count & active sort summary */}
      <div className="flex items-center justify-between py-3 text-[12px] text-on-surface-muted">
        <span className="tabular-nums">
          Menampilkan {filtered.length} dari {items.length} produk
        </span>
        <span className="text-[11px] hidden sm:inline">Urutan: {SORT_LABELS[sort]}</span>
      </div>

      {/* 4. 6-Column ProductGrid matching Stitch screenshot */}
      {filtered.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-14 h-14 rounded-[10px] bg-surface border border-border-subtle flex items-center justify-center text-on-surface-muted">
            <Search className="w-6 h-6" />
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-[18px] font-semibold text-on-surface">
              Tidak ada produk yang cocok
            </h2>
            <p className="text-[13px] text-on-surface-muted max-w-md">
              Coba ubah atau reset filter untuk melihat produk jualan yang sedang tren lainnya.
            </p>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="h-10 px-4 rounded-[8px] bg-surface-elevated text-on-surface border border-border-subtle hover:bg-surface-hover text-[12px] font-medium cursor-pointer"
          >
            Reset filter
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 min-[900px]:grid-cols-4 min-[1100px]:grid-cols-6 gap-x-4 gap-y-5">
          {filtered.map((p) => {
            const isLiked = likedIds.has(p.id);
            const isBookmarked = savedIds.has(p.id);
            return (
              <article
                key={p.id}
                data-prod-menu-wrap=""
                className="bg-surface border border-border-subtle hover:border-promo/40 rounded-[10px] p-2 flex flex-col gap-2 relative transition-colors group"
              >
                {/* Thumbnail 2:3 */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveProduct(p)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveProduct(p);
                    }
                  }}
                  className="relative aspect-[2/3] w-full rounded-[10px] overflow-hidden bg-surface-elevated cursor-pointer"
                >
                  <SmartImage
                    src={p.thumb}
                    candidates={p.thumbCandidates}
                    alt={p.name}
                    fallbackLabel={p.name}
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                  />

                  {/* Top-left badges */}
                  <div className="absolute top-2 left-2 right-11 flex items-center gap-1 flex-wrap">
                    {p.commPct > 0 && (
                      <span className="px-1.5 py-0.5 rounded-[6px] bg-black/90 text-[#F4A261] border border-[#F4A261]/30 text-[10px] font-semibold tabular-nums">
                        Komisi {p.commPct}%
                      </span>
                    )}
                    {p.badge && (
                      <span className="px-1.5 py-0.5 rounded-[6px] bg-black/85 text-[#F8FAFC] text-[10px] font-medium">
                        {p.badge}
                      </span>
                    )}
                  </div>

                  {/* Top-right heart + count */}
                  <div className="absolute top-2 right-2 flex flex-col items-center gap-1 z-10">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleLike(p.id);
                      }}
                      aria-label="Suka produk"
                      className="w-8 h-8 rounded-full bg-black/60 text-[#F8FAFC] flex items-center justify-center hover:bg-black/80 cursor-pointer"
                    >
                      <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-error text-error' : ''}`} />
                    </button>
                    <span className="px-1.5 py-0.5 rounded-[6px] bg-black/60 text-[10px] text-[#F8FAFC] tabular-nums whitespace-nowrap">
                      {formatCompact(p.likes + (isLiked ? 1 : 0))}
                    </span>
                  </div>

                  {/* Bottom gradient + price pill + 2-line title */}
                  <div className="absolute inset-x-0 bottom-0 p-2 pt-7 bg-gradient-to-t from-black/95 via-black/80 to-transparent flex flex-col gap-1 pointer-events-none">
                    <span className="self-start px-1.5 py-0.5 rounded-[6px] bg-white/95 border border-black/10 text-[10px] font-semibold text-[#1F242A] tabular-nums">
                      {p.priceIdr > 0 ? formatRupiah(p.priceIdr) : '—'}
                    </span>
                    <h3 className="text-[11px] font-medium text-[#F8FAFC] line-clamp-2 leading-snug">
                      {p.name || `Produk ${p.id}`}
                    </h3>
                  </div>
                </div>

                {/* MetricRow (3 columns, single-line) */}
                <div className="grid grid-cols-3 gap-0.5 text-center py-1 border-b border-border-subtle">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[11px] font-semibold text-on-surface tabular-nums whitespace-nowrap truncate">
                      {p.sold7d > 0 ? formatCompact(p.sold7d) : '—'}
                    </span>
                    <span className="text-[10px] text-on-surface-muted truncate">Terjual</span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[11px] font-semibold text-promo tabular-nums whitespace-nowrap truncate">
                      {p.commPct > 0 ? `${p.commPct}%` : '—'}
                    </span>
                    <span className="text-[10px] text-on-surface-muted truncate">Komisi</span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[11px] font-semibold text-on-surface tabular-nums whitespace-nowrap truncate">
                      {p.gmvIdr > 0 ? formatGmv(p.gmvIdr) : '—'}
                    </span>
                    <span className="text-[10px] text-on-surface-muted truncate">GMV</span>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center gap-1 relative">
                  <button
                    type="button"
                    onClick={() => setActiveProduct(p)}
                    className="flex-1 h-9 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface text-[12px] font-medium cursor-pointer transition-colors"
                  >
                    Lihat
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSave(p)}
                    aria-label="Simpan produk"
                    className="w-9 h-9 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  >
                    {isBookmarked ? (
                      <BookmarkCheck className="w-4 h-4 text-promo" />
                    ) : (
                      <Bookmark className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenCardMenuId(openCardMenuId === p.id ? null : p.id);
                    }}
                    aria-label="Opsi lainnya"
                    className="w-9 h-9 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {openCardMenuId === p.id && (
                    <div className="absolute right-0 bottom-11 z-30 w-48 bg-surface border border-border-subtle rounded-[10px] p-1 flex flex-col gap-0.5 shadow-xl">
                      <button
                        type="button"
                        onClick={() => {
                          copyProductLink(p);
                          setOpenCardMenuId(null);
                        }}
                        className="w-full h-9 px-3 rounded-[8px] text-left text-[12px] font-medium text-on-surface hover:bg-surface-elevated cursor-pointer"
                      >
                        Salin link produk
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuId(null);
                          onNavigate('produk-view');
                        }}
                        className="w-full h-9 px-3 rounded-[8px] text-left text-[12px] font-medium text-on-surface hover:bg-surface-elevated cursor-pointer"
                      >
                        Analisis di Produk View
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {hasMoreCloud && onLoadMoreCloud && (
        <div className="w-full pt-6 flex items-center justify-center">
          <button
            type="button"
            disabled={loadingMoreCloud}
            onClick={onLoadMoreCloud}
            className="h-10 px-5 rounded-[8px] bg-surface-elevated text-on-surface border border-border-subtle hover:bg-surface-hover disabled:opacity-50 text-[12px] font-medium cursor-pointer transition-colors"
          >
            {loadingMoreCloud ? 'Memuat...' : 'Muat Lebih Banyak dari Cloud'}
          </button>
        </div>
      )}

      {/* ProductDetailModal matching Stitch (720px desktop, 2-col layout) */}
      {activeProduct && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-0 sm:p-4"
          onClick={() => setActiveProduct(null)}
        >
          <div
            className="w-full h-full sm:h-[85vh] sm:max-h-[640px] sm:max-w-[720px] bg-canvas border-0 sm:border sm:border-border-subtle rounded-none sm:rounded-[12px] overflow-y-auto sm:overflow-hidden flex flex-col sm:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left: Product Image (305px desktop) */}
            <div className="w-full aspect-[2/3] sm:aspect-auto sm:w-[305px] sm:h-full shrink-0 bg-canvas relative overflow-hidden">
              <SmartImage
                src={activeProduct.thumb}
                candidates={activeProduct.thumbCandidates}
                alt={activeProduct.name}
                className="w-full h-full object-cover"
              />
            </div>

            {/* Right: Details */}
            <div className="flex-1 min-w-0 p-4 flex flex-col gap-3 sm:overflow-y-auto">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <h2 className="text-[15px] font-bold text-on-surface truncate flex-1 min-w-0">
                  {activeProduct.name}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveProduct(null)}
                  aria-label="Tutup modal detail"
                  className="w-7 h-7 rounded-[8px] text-on-surface-muted hover:text-on-surface hover:bg-surface flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-muted min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="px-1.5 py-0.5 rounded-[6px] bg-surface border border-border-subtle text-on-surface-muted">
                    {[activeProduct.cat, activeProduct.subcat, activeProduct.subsubcat]
                      .filter((x) => x && x !== 'Umum')
                      .join(' › ')}
                  </span>
                  <span className="truncate text-on-surface font-medium">{activeProduct.shop}</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyProductLink(activeProduct)}
                  aria-label="Salin link produk"
                  title="Salin link produk"
                  className="w-7 h-7 rounded-[8px] bg-surface border border-border-subtle text-on-surface-muted hover:text-on-surface flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>

              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-promo-container text-promo text-[11px] font-semibold">
                  <ShoppingBag className="w-3 h-3" />
                  <span>Produk Trending TikTok Shop</span>
                </span>
              </div>

              {/* 2x2 Metrics Grid */}
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted">Harga Jual</span>
                  <p className="text-[18px] font-bold text-on-surface tabular-nums">
                    {activeProduct.priceIdr > 0 ? formatRupiah(activeProduct.priceIdr) : '—'}
                  </p>
                </div>
                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted">Komisi Affiliate</span>
                  <p className="text-[18px] font-bold text-promo tabular-nums">
                    {activeProduct.commPct > 0
                      ? activeProduct.priceIdr > 0
                        ? `${activeProduct.commPct}% (${formatRupiah(Math.round(activeProduct.priceIdr * (activeProduct.commPct / 100)))})`
                        : `${activeProduct.commPct}%`
                      : '—'}
                  </p>
                </div>
                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted">Terjual 7 Hari</span>
                  <p className="text-[18px] font-bold text-success tabular-nums">
                    {activeProduct.sold7d > 0 ? `${activeProduct.sold7d.toLocaleString('id-ID')} unit` : '—'}
                  </p>
                </div>
                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted">Estimasi GMV 7H</span>
                  <p className="text-[18px] font-bold text-on-surface tabular-nums">
                    {activeProduct.gmvIdr > 0 ? formatGmv(activeProduct.gmvIdr) : '—'}
                  </p>
                </div>
              </div>

              <div className="pt-1 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveProduct(null);
                    onNavigate('produk-view');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] bg-primary text-on-primary text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                >
                  Analisis di Produk View
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Filter Bottom Sheet */}
      {mobileSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Filter produk"
          className="fixed inset-0 z-50 bg-black/80 flex items-end md:hidden"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="w-full max-h-[85vh] bg-surface border-t border-border-subtle rounded-t-[10px] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-border-subtle">
              <h2 className="font-headline text-[16px] font-semibold text-on-surface">Filter produk</h2>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Tutup filter"
                className="w-9 h-9 rounded-[8px] bg-surface-elevated text-on-surface flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex flex-col gap-3">
              <CategoryCascadeFilter
                nodes={categoryNodes}
                items={cascadeItems}
                mainCat={mainCategory}
                subCat={subCategory}
                subSubCat={subSubCategory}
                onChangeMain={setMainCategory}
                onChangeSub={setSubCategory}
                onChangeSubSub={setSubSubCategory}
                variant="mobile"
              />
              <label className="flex flex-col gap-1">
                <span className="text-[12px] text-on-surface">Rentang Komisi</span>
                <select
                  value={minComm}
                  onChange={(e) => setMinComm(e.target.value as CommKey)}
                  className="h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface"
                >
                  <option value="all">Semua komisi</option>
                  <option value="lt5">&lt; 5%</option>
                  <option value="5to10">5% - 10%</option>
                  <option value="10to15">10% - 15%</option>
                  <option value="gt15">&gt; 15%</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] text-on-surface">Urutan</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                  className="h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface"
                >
                  <option value="sold">Top Sales (Terjual Terbanyak)</option>
                  <option value="gmv">GMV Tertinggi</option>
                  <option value="comm">Komisi Tertinggi</option>
                </select>
              </label>
            </div>
            <div className="p-4 border-t border-border-subtle flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  resetFilters();
                  setMobileSheetOpen(false);
                }}
                className="h-10 px-4 rounded-[8px] bg-surface-elevated text-on-surface text-[12px] font-medium inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="flex-1 h-10 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold"
              >
                Terapkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

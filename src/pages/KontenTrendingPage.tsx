import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  DollarSign,
  ExternalLink,
  Eye,
  Filter,
  Heart,
  MoreVertical,
  Play,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  X,
} from 'lucide-react';
import { SmartImage } from '../components/ui/SmartImage';
import { CategoryCascadeFilter } from '../components/filters/CategoryCascadeFilter';
import {
  COUNTRIES,
  formatCompact,
  formatDateShort,
  formatRupiah,
} from '../data/store';
import { api } from '../lib/api';
import { matchesCategoryHierarchy } from '../lib/categories';
import { extractProductIdFromRecord } from '../lib/media-parsers';
import { useWorkspace } from '../context/WorkspaceContext';
import type { CategoryNode, ContentItem, ProductItem, RouteId, SavedItem } from '../types';

interface KontenTrendingPageProps {
  items: ContentItem[];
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

type SortKey = 'top_sales' | 'views' | 'gmv' | 'latest';
type DurationKey = 'Semua' | '<15' | '15-30' | '31-60' | '>60';
type ViewsKey = 'Semua' | '100k' | '1m' | '5m' | '10m';
type PromoKey = 'all' | 'ad' | 'organic';
type SourceKey = 'all' | 'original' | 'ai';
type DropdownId =
  | null
  | 'country'
  | 'mainCategory'
  | 'subCategory'
  | 'sortBy'
  | 'duration'
  | 'views'
  | 'promo'
  | 'source'
  | 'date';

const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_FULL_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const SORT_LABELS: Record<SortKey, string> = {
  top_sales: 'Top Sales',
  views: 'Tayangan Tertinggi',
  gmv: 'GMV Tertinggi',
  latest: 'Terbaru',
};

const DURATION_LABELS: Record<DurationKey, string> = {
  Semua: 'Durasi',
  '<15': '<15 dtk',
  '15-30': '15-30 dtk',
  '31-60': '31-60 dtk',
  '>60': '>60 dtk',
};

const VIEW_LABELS: Record<ViewsKey, string> = {
  Semua: 'Jumlah tayangan',
  '100k': '>100 rb',
  '1m': '>1 jt',
  '5m': '>5 jt',
  '10m': '>10 jt',
};

const PROMO_LABELS: Record<PromoKey, string> = {
  all: 'Promosi',
  ad: 'Iklan',
  organic: 'Organik',
};

const SOURCE_LABELS: Record<SourceKey, string> = {
  all: 'Sumber',
  original: 'Asli',
  ai: 'AI',
};

function formatIndoDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS_SHORT_ID[(m || 1) - 1]} ${y}`;
}

function formatGmvCompact(idr: number): string {
  if (!Number.isFinite(idr) || idr <= 0) return '-';
  return `Rp${formatCompact(idr)}`;
}

function isAiContent(item: ContentItem): boolean {
  const b = (item.badge || '').toLowerCase();
  const t = `${item.title} ${item.handle}`.toLowerCase();
  return b === 'ai' || b.includes('ai ') || t.includes('#ai');
}

function isPhotoContent(item: ContentItem): boolean {
  return (item.durationLabel || '').toLowerCase() === 'foto' || item.durationSec === 0;
}

function buildCalendarCells(year: number, month: number) {
  const firstDow = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const prevDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<{ day: number; iso: string | null; outside: boolean }> = [];

  for (let i = firstDow - 1; i >= 0; i--) {
    cells.push({ day: prevDays - i, iso: null, outside: true });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, iso, outside: false });
  }
  while (cells.length < 42) {
    cells.push({ day: cells.length - (firstDow + daysInMonth) + 1, iso: null, outside: true });
  }
  return cells;
}

export function KontenTrendingPage({
  items,
  categoryNodes = [],
  savedIds,
  hasMoreCloud = false,
  loadingMoreCloud = false,
  onLoadMoreCloud,
  onToggleSave,
  onNotify,
  onNavigate,
}: KontenTrendingPageProps) {
  const { products, setSelectedProduct } = useWorkspace();
  const [country, setCountry] = useState('Semua');
  const [mainCategory, setMainCategory] = useState('Semua');
  const [subCategory, setSubCategory] = useState('Semua');
  const [subSubCategory, setSubSubCategory] = useState('Semua');
  const [sortBy, setSortBy] = useState<SortKey>('top_sales');
  const [duration, setDuration] = useState<DurationKey>('Semua');
  const [minViews, setMinViews] = useState<ViewsKey>('Semua');
  const [promo, setPromo] = useState<PromoKey>('all');
  const [source, setSource] = useState<SourceKey>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Calendar popover draft state
  const [calYear, setCalYear] = useState(2026);
  const [calMonth, setCalMonth] = useState(11); // December
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');
  const [calPickingEnd, setCalPickingEnd] = useState(false);

  // Dropdown & search state
  const [openDropdown, setOpenDropdown] = useState<DropdownId>(null);
  const filterWrapRef = useRef<HTMLDivElement | null>(null);

  // Interactive card / modal state
  const [likedIds, setLikedIds] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem('trenjual_likes');
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<ContentItem | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [playSec, setPlaySec] = useState(0);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [bugOpen, setBugOpen] = useState(false);
  const [bugSummary, setBugSummary] = useState('');
  const [bugDetail, setBugDetail] = useState('');
  const [visibleCount, setVisibleCount] = useState(24);

  // Close dropdowns / context menu on outside click or Escape
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (openDropdown && filterWrapRef.current && !filterWrapRef.current.contains(target)) {
        setOpenDropdown(null);
      }
      if (openMenuId && !target.closest('[data-card-menu-wrap]')) {
        setOpenMenuId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdown(null);
        setOpenMenuId(null);
        setPreviewItem(null);
        setBugOpen(false);
        setMobileSheetOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openDropdown, openMenuId]);

  // Modal preview timer
  useEffect(() => {
    if (!previewItem || !isPlayingPreview) return;
    const t = window.setInterval(() => setPlaySec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [previewItem, isPlayingPreview]);

  const [autoEnrichedMap, setAutoEnrichedMap] = useState<Record<string, Partial<ContentItem>>>({});
  const attemptedEnrichIdsRef = useRef<Set<string>>(new Set());

  const resolvedItems = useMemo(
    () =>
      items.map((item) => {
        const patch = autoEnrichedMap[item.id];
        return patch ? { ...item, ...patch } : item;
      }),
    [items, autoEnrichedMap]
  );

  // Auto-generate missing thumbnails & metadata on dashboard view (only unchecked items)
  useEffect(() => {
    const TERMINAL_STATUSES = new Set(['verified', 'not_found', 'inactive', 'invalid_id', 'failed', 'processing']);
    const missing = items.filter((item) => {
      if (attemptedEnrichIdsRef.current.has(item.id)) return false;
      if (item.checkStatus && TERMINAL_STATUSES.has(item.checkStatus)) return false;
      const hasThumb = Boolean(String(item.thumb || '').trim());
      const hasPlaceholder = !item.title || item.title.includes('(Auto-Render)') || /^Video TikTok #\d+$/i.test(item.title);
      const canResolve =
        Boolean(item.productId) ||
        /\/video\/\d+/.test(item.videoUrl || '') ||
        /^\d{10,24}$/.test(item.id || '') ||
        /\/pdp\/\d+/.test(item.shopUrl || '');
      return canResolve && (!hasThumb || hasPlaceholder);
    });
    if (missing.length === 0) return;

    const batch = missing.slice(0, 12);
    batch.forEach((b) => attemptedEnrichIdsRef.current.add(b.id));

    let cancelled = false;
    void (async () => {
      try {
        const res = await api.enrichMediaBatch(
          'content',
          batch as unknown as Array<Record<string, unknown>>
        );
        if (cancelled) return;
        const patchRecord: Record<string, Partial<ContentItem>> = {};
        for (const raw of res.items) {
          const item = raw as unknown as ContentItem;
          if (item.id && (item.thumb || (item.title && !item.title.includes('(Auto-Render)')))) {
            patchRecord[item.id] = item;
          }
        }
        if (Object.keys(patchRecord).length > 0) {
          setAutoEnrichedMap((prev) => ({ ...prev, ...patchRecord }));
        }
      } catch (err) {
        console.warn('[KontenTrendingPage] auto-enrich dilewati:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [items]);

  const cascadeItems = useMemo(
    () =>
      resolvedItems.map((v) => ({
        cat: v.cat,
        subcat: v.subcat,
        subsubcat: v.subsubcat,
        tags: v.tags,
        __searchText: `${v.title} ${v.productName}`,
      })),
    [resolvedItems]
  );

  const countryOptions = useMemo(() => {
    const set = new Set<string>(COUNTRIES);
    resolvedItems.forEach((i) => {
      if (i.country) set.add(i.country);
    });
    return ['Semua', ...Array.from(set)];
  }, [resolvedItems]);

  const filtered = useMemo(() => {
    let list = resolvedItems.slice();

    if (country !== 'Semua') {
      list = list.filter((v) => v.country === country);
    }
    if (mainCategory !== 'Semua' || subCategory !== 'Semua' || subSubCategory !== 'Semua') {
      list = list.filter((v) =>
        matchesCategoryHierarchy(
          v,
          categoryNodes,
          { mainCat: mainCategory, subCat: subCategory, subSubCat: subSubCategory },
          `${v.title} ${v.productName}`
        )
      );
    }
    if (duration !== 'Semua') {
      list = list.filter((v) => {
        if (isPhotoContent(v)) return false;
        if (duration === '<15') return v.durationSec < 15;
        if (duration === '15-30') return v.durationSec >= 15 && v.durationSec <= 30;
        if (duration === '31-60') return v.durationSec >= 31 && v.durationSec <= 60;
        if (duration === '>60') return v.durationSec > 60;
        return true;
      });
    }
    if (minViews !== 'Semua') {
      const minMap: Record<Exclude<ViewsKey, 'Semua'>, number> = {
        '100k': 100_000,
        '1m': 1_000_000,
        '5m': 5_000_000,
        '10m': 10_000_000,
      };
      const threshold = minMap[minViews];
      list = list.filter((v) => v.views >= threshold);
    }
    if (promo === 'ad') {
      list = list.filter((v) => Boolean(v.isAd) || (v.badge || '').toLowerCase() === 'iklan');
    } else if (promo === 'organic') {
      list = list.filter((v) => !v.isAd && (v.badge || '').toLowerCase() !== 'iklan');
    }
    if (source === 'ai') {
      list = list.filter((v) => isAiContent(v));
    } else if (source === 'original') {
      list = list.filter((v) => !isAiContent(v));
    }
    if (fromDate && toDate) {
      list = list.filter((v) => v.publishedAt >= fromDate && v.publishedAt <= toDate);
    }

    if (sortBy === 'top_sales') {
      list.sort(
        (a, b) =>
          b.publishedAt.localeCompare(a.publishedAt) || (b.sold || 0) - (a.sold || 0)
      );
    } else if (sortBy === 'gmv') {
      list.sort(
        (a, b) =>
          (b.sold * b.priceIdr || 0) - (a.sold * a.priceIdr || 0) ||
          b.publishedAt.localeCompare(a.publishedAt)
      );
    } else if (sortBy === 'latest') {
      list.sort(
        (a, b) =>
          b.publishedAt.localeCompare(a.publishedAt) || (b.sold || 0) - (a.sold || 0)
      );
    } else {
      list.sort(
        (a, b) =>
          b.views - a.views || b.publishedAt.localeCompare(a.publishedAt)
      );
    }

    return list;
  }, [
    resolvedItems,
    categoryNodes,
    country,
    mainCategory,
    subCategory,
    subSubCategory,
    duration,
    minViews,
    promo,
    source,
    fromDate,
    toDate,
    sortBy,
  ]);

  const visibleItems = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  const activeFilterCount =
    (country !== 'Semua' ? 1 : 0) +
    (mainCategory !== 'Semua' ? 1 : 0) +
    (subCategory !== 'Semua' ? 1 : 0) +
    (subSubCategory !== 'Semua' ? 1 : 0) +
    (sortBy !== 'top_sales' ? 1 : 0) +
    (duration !== 'Semua' ? 1 : 0) +
    (minViews !== 'Semua' ? 1 : 0) +
    (promo !== 'all' ? 1 : 0) +
    (source !== 'all' ? 1 : 0) +
    (fromDate && toDate ? 1 : 0);

  const isAnyFilterActive = activeFilterCount > 0;

  const resetFilters = () => {
    setCountry('Semua');
    setMainCategory('Semua');
    setSubCategory('Semua');
    setSubSubCategory('Semua');
    setSortBy('top_sales');
    setDuration('Semua');
    setMinViews('Semua');
    setPromo('all');
    setSource('all');
    setFromDate('');
    setToDate('');
    setDraftFrom('');
    setDraftTo('');
    setCalPickingEnd(false);
    setOpenDropdown(null);
    setVisibleCount(24);
  };

  const toggleLike = (id: string) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      const added = !next.has(id);
      if (added) next.add(id);
      else next.delete(id);
      try {
        window.localStorage.setItem('trenjual_likes', JSON.stringify(Array.from(next)));
      } catch {
        // ignore
      }
      onNotify(added ? 'Ditambahkan ke video yang disukai' : 'Dihapus dari video yang disukai');
      return next;
    });
  };

  const handleSave = (item: ContentItem) => {
    onToggleSave({
      id: item.id,
      type: 'content',
      title: item.title,
      cat: item.cat,
      savedAt: new Date().toISOString().slice(0, 10),
      thumb: item.thumb,
      badge: item.badge || (item.isAd ? 'Iklan' : 'Konten'),
      price: formatRupiah(item.priceIdr),
      m1Label: 'Views',
      m1Val: formatCompact(item.views),
      m2Label: 'Terjual',
      m2Val: formatCompact(item.sold),
      m3Label: 'ER',
      m3Val: `${item.engagementRate}%`,
      link: item.videoUrl,
    });
  };

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
    } catch {
      // ignore
    }
    onNotify(`${label} disalin`, 'success');
  };

  const openModal = (item: ContentItem) => {
    setPreviewItem(item);
    setIsPlayingPreview(false);
    setPlaySec(0);
    setOpenMenuId(null);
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
    setOpenDropdown(null);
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

  const datePillLabel =
    fromDate && toDate
      ? `Periode: ${formatIndoDate(fromDate)} - ${formatIndoDate(toDate)}`
      : 'Periode: Semua Tanggal';

  const filterBtnCls = (active: boolean) =>
    `inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] bg-surface-elevated hover:bg-surface-hover border text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
      active
        ? 'border-primary text-on-surface'
        : 'border-border-subtle text-on-surface-muted hover:text-on-surface'
    }`;

  const renderOptionBtn = (label: string, selected: boolean, onClick: () => void) => (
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
            if (isStart || isEnd) {
              cls += 'rounded-[8px] bg-on-surface text-canvas font-semibold';
            } else if (inRange) {
              cls += 'bg-surface-elevated text-on-surface font-medium rounded-none';
            } else {
              cls += 'rounded-[8px] text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface';
            }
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
          <span>Jelajahi konten jualan yang sedang tren di TikTok</span>
          <span
            className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] bg-surface border border-border-subtle text-promo"
            aria-hidden="true"
          >
            <TrendingUp className="w-4 h-4" />
          </span>
        </h1>
      </section>

      {/* 2. Toolbar: ContentTabs (kiri) + FilterBar 9 Pill Dropdowns (kanan) */}
      <section
        aria-label="Filter dan navigasi konten"
        className="w-full flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 pb-4 border-b border-border-subtle"
      >
        {/* ContentTabs */}
        <div role="tablist" aria-label="Jenis konten" className="flex items-center gap-6 shrink-0 pt-1">
          <button
            type="button"
            role="tab"
            aria-selected="true"
            className="min-h-9 px-1 pb-2 border-b-2 border-primary text-on-surface text-[13px] font-medium cursor-pointer"
          >
            Semua
          </button>
        </div>

        {/* Desktop FilterBar (exact 9 dropdown pills wrapping cleanly into 2 rows like screenshot) */}
        <div
          ref={filterWrapRef}
          className="hidden md:flex flex-wrap items-center justify-start lg:justify-end gap-2 relative"
        >
          {/* Country */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown(openDropdown === 'country' ? null : 'country')}
              className={filterBtnCls(country !== 'Semua')}
            >
              <span>{country === 'Semua' ? 'Indonesia' : country}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" />
            </button>
            {openDropdown === 'country' && (
              <div className="absolute right-0 top-full mt-2 z-40 min-w-[200px] bg-surface border border-border-subtle rounded-[10px] p-2 flex flex-col gap-0.5 shadow-xl">
                {countryOptions.map((c) =>
                  renderOptionBtn(c === 'Semua' ? 'Semua Negara' : c, country === c, () => {
                    setCountry(c);
                    setOpenDropdown(null);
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

          {/* Sort */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown(openDropdown === 'sortBy' ? null : 'sortBy')}
              className={filterBtnCls(sortBy !== 'top_sales')}
            >
              <span>{SORT_LABELS[sortBy]}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" />
            </button>
            {openDropdown === 'sortBy' && (
              <div className="absolute right-0 top-full mt-2 z-40 min-w-[230px] bg-surface border border-border-subtle rounded-[10px] p-2 flex flex-col gap-0.5 shadow-xl">
                {renderOptionBtn('Top Sales (Penjualan Tertinggi)', sortBy === 'top_sales', () => {
                  setSortBy('top_sales');
                  setOpenDropdown(null);
                })}
                {renderOptionBtn('Tayangan Tertinggi', sortBy === 'views', () => {
                  setSortBy('views');
                  setOpenDropdown(null);
                })}
                {renderOptionBtn('GMV Tertinggi', sortBy === 'gmv', () => {
                  setSortBy('gmv');
                  setOpenDropdown(null);
                })}
                {renderOptionBtn('Terbaru', sortBy === 'latest', () => {
                  setSortBy('latest');
                  setOpenDropdown(null);
                })}
              </div>
            )}
          </div>

          {/* Durasi */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown(openDropdown === 'duration' ? null : 'duration')}
              className={filterBtnCls(duration !== 'Semua')}
            >
              <span>{DURATION_LABELS[duration]}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" />
            </button>
            {openDropdown === 'duration' && (
              <div className="absolute right-0 top-full mt-2 z-40 min-w-[180px] bg-surface border border-border-subtle rounded-[10px] p-2 flex flex-col gap-0.5 shadow-xl">
                {(['Semua', '<15', '15-30', '31-60', '>60'] as DurationKey[]).map((d) =>
                  renderOptionBtn(d === 'Semua' ? 'Semua durasi' : DURATION_LABELS[d], duration === d, () => {
                    setDuration(d);
                    setOpenDropdown(null);
                  })
                )}
              </div>
            )}
          </div>

          {/* Jumlah tayangan */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown(openDropdown === 'views' ? null : 'views')}
              className={filterBtnCls(minViews !== 'Semua')}
            >
              <span>{VIEW_LABELS[minViews]}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" />
            </button>
            {openDropdown === 'views' && (
              <div className="absolute right-0 top-full mt-2 z-40 min-w-[190px] bg-surface border border-border-subtle rounded-[10px] p-2 flex flex-col gap-0.5 shadow-xl">
                {(['Semua', '100k', '1m', '5m', '10m'] as ViewsKey[]).map((v) =>
                  renderOptionBtn(v === 'Semua' ? 'Semua tayangan' : VIEW_LABELS[v], minViews === v, () => {
                    setMinViews(v);
                    setOpenDropdown(null);
                  })
                )}
              </div>
            )}
          </div>

          {/* Promosi */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown(openDropdown === 'promo' ? null : 'promo')}
              className={filterBtnCls(promo !== 'all')}
            >
              <span>{PROMO_LABELS[promo]}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" />
            </button>
            {openDropdown === 'promo' && (
              <div className="absolute right-0 top-full mt-2 z-40 min-w-[170px] bg-surface border border-border-subtle rounded-[10px] p-2 flex flex-col gap-0.5 shadow-xl">
                {(['all', 'ad', 'organic'] as PromoKey[]).map((p) =>
                  renderOptionBtn(p === 'all' ? 'Semua' : PROMO_LABELS[p], promo === p, () => {
                    setPromo(p);
                    setOpenDropdown(null);
                  })
                )}
              </div>
            )}
          </div>

          {/* Sumber */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown(openDropdown === 'source' ? null : 'source')}
              className={filterBtnCls(source !== 'all')}
            >
              <span>{SOURCE_LABELS[source]}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" />
            </button>
            {openDropdown === 'source' && (
              <div className="absolute right-0 top-full mt-2 z-40 min-w-[170px] bg-surface border border-border-subtle rounded-[10px] p-2 flex flex-col gap-0.5 shadow-xl">
                {(['all', 'original', 'ai'] as SourceKey[]).map((s) =>
                  renderOptionBtn(s === 'all' ? 'Semua' : SOURCE_LABELS[s], source === s, () => {
                    setSource(s);
                    setOpenDropdown(null);
                  })
                )}
              </div>
            )}
          </div>

          {/* Periode (2-Month Calendar Picker) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setDraftFrom(fromDate);
                setDraftTo(toDate);
                setOpenDropdown(openDropdown === 'date' ? null : 'date');
              }}
              className={filterBtnCls(Boolean(fromDate && toDate))}
            >
              <span>{datePillLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" />
            </button>
            {openDropdown === 'date' && (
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
                    <button
                      type="button"
                      onClick={() => applyDatePreset(7)}
                      className="px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated cursor-pointer"
                    >
                      7 hari
                    </button>
                    <button
                      type="button"
                      onClick={() => applyDatePreset(15)}
                      className="px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated cursor-pointer"
                    >
                      15 hari
                    </button>
                    <button
                      type="button"
                      onClick={() => applyDatePreset(30)}
                      className="px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated cursor-pointer"
                    >
                      30 hari
                    </button>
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
                        setOpenDropdown(null);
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
                        setOpenDropdown(null);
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

          {isAnyFilterActive && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] text-[12px] font-medium text-on-surface-muted hover:text-on-surface cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset filter</span>
            </button>
          )}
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
          {isAnyFilterActive && (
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
          Menampilkan {visibleItems.length} dari {filtered.length} konten
        </span>
        <span className="text-[11px] hidden sm:inline">Urutan: {SORT_LABELS[sortBy]}</span>
      </div>

      {/* 4. 6-Column VideoGrid matching Stitch screenshot */}
      {filtered.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-14 h-14 rounded-[10px] bg-surface border border-border-subtle flex items-center justify-center text-on-surface-muted">
            <Search className="w-6 h-6" />
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-[18px] font-semibold text-on-surface">
              Tidak ada konten yang cocok
            </h2>
            <p className="text-[13px] text-on-surface-muted max-w-md">
              Coba ubah atau reset filter untuk melihat video jualan yang sedang tren lainnya.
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
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 min-[900px]:grid-cols-4 min-[1100px]:grid-cols-6 gap-x-4 gap-y-5">
            {visibleItems.map((item) => {
              const isSaved = savedIds.has(item.id);
              const isLiked = likedIds.has(item.id);
              const isAd = Boolean(item.isAd) || (item.badge || '').toLowerCase() === 'iklan';
              const isAi = isAiContent(item);
              const gmvIdr = item.sold * item.priceIdr;

              return (
                <article
                  key={item.id}
                  data-card-menu-wrap=""
                  className="bg-surface border border-border-subtle hover:border-promo/40 rounded-[10px] p-2 flex flex-col gap-2 relative transition-colors"
                >
                  {/* A. Thumbnail 2:3 */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => openModal(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openModal(item);
                      }
                    }}
                    className="relative aspect-[2/3] w-full rounded-[10px] overflow-hidden bg-surface-elevated group cursor-pointer"
                  >
                    <SmartImage
                      src={item.thumb}
                      candidates={item.thumbCandidates}
                      alt={item.title}
                      fallbackLabel={item.productName}
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                    />

                    {/* Top-left badges */}
                    <div className="absolute top-2 left-2 flex items-center gap-1 flex-wrap pr-10">
                      <span className="px-1.5 py-0.5 rounded-[6px] bg-black/65 text-[#F8FAFC] text-[10px] font-medium tabular-nums">
                        {item.durationLabel || '00:15'}
                      </span>
                      {isAd && (
                        <span className="px-1.5 py-0.5 rounded-[6px] bg-black/65 text-[#F8FAFC] text-[10px] font-medium">
                          Iklan
                        </span>
                      )}
                      {isAi && (
                        <span className="px-1.5 py-0.5 rounded-[6px] bg-black/65 text-[#F8FAFC] text-[10px] font-medium">
                          AI
                        </span>
                      )}
                      {!isAd && !isAi && item.badge && (
                        <span className="px-1.5 py-0.5 rounded-[6px] bg-black/65 text-[#F8FAFC] text-[10px] font-medium">
                          {item.badge}
                        </span>
                      )}
                    </div>

                    {/* Top-right heart + count */}
                    <div className="absolute top-2 right-2 flex flex-col items-center gap-1 z-10">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleLike(item.id);
                        }}
                        aria-label={isLiked ? 'Batal suka video' : 'Suka video'}
                        aria-pressed={isLiked}
                        className="w-8 h-8 rounded-full bg-black/60 text-[#F8FAFC] flex items-center justify-center hover:bg-black/80 cursor-pointer transition-colors"
                      >
                        <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-error text-error' : ''}`} />
                      </button>
                      <span className="px-1.5 py-0.5 rounded-[6px] bg-black/60 text-[10px] text-[#F8FAFC] tabular-nums whitespace-nowrap">
                        {formatCompact(item.likes + (isLiked ? 1 : 0))}
                      </span>
                    </div>

                    {/* Center play button + hover Pratinjau pill */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none gap-1.5">
                      <span className="w-11 h-11 rounded-full bg-black/60 text-[#F8FAFC] flex items-center justify-center group-hover:bg-black/80 transition-colors">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                      <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 px-2 py-0.5 rounded-[6px] bg-black/75 text-[#F8FAFC] text-[10px] font-medium">
                        Pratinjau
                      </span>
                    </div>

                    {/* Bottom gradient + product thumbnail + 2-line title */}
                    <div className="absolute inset-x-0 bottom-0 p-2 pt-7 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex items-end gap-2 pointer-events-none">
                      <SmartImage
                        src={item.thumb}
                        candidates={item.thumbCandidates}
                        alt={item.productName}
                        className="w-9 h-9 rounded-[6px] object-cover shrink-0 border border-white/15 bg-surface-elevated"
                      />
                      <h3 className="text-[11px] font-medium text-[#F8FAFC] line-clamp-2 leading-snug">
                        {item.title || `Video ${item.id}`}
                      </h3>
                    </div>
                  </div>

                  {/* B. MetricRow (3 centered single-line columns) */}
                  <div className="grid grid-cols-3 gap-0.5 text-center py-1 border-b border-border-subtle">
                    <div className="flex flex-col min-w-0">
                      <span className="text-[11px] font-semibold text-on-surface tabular-nums whitespace-nowrap truncate">
                        {item.views > 0 ? formatCompact(item.views) : '—'}
                      </span>
                      <span className="text-[10px] text-on-surface-muted truncate">Tayangan</span>
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[11px] font-semibold text-on-surface tabular-nums whitespace-nowrap truncate">
                        {item.sold > 0 ? formatCompact(item.sold) : '—'}
                      </span>
                      <span className="text-[10px] text-on-surface-muted truncate">Penjualan</span>
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[11px] font-semibold text-on-surface tabular-nums whitespace-nowrap truncate">
                        {gmvIdr > 0 ? formatGmvCompact(gmvIdr) : '—'}
                      </span>
                      <span className="text-[10px] text-on-surface-muted truncate">GMV</span>
                    </div>
                  </div>

                  {/* C. Action Row: Lihat + Bookmark + More menu */}
                  <div className="flex items-center gap-1 relative">
                    <button
                      type="button"
                      onClick={() => openModal(item)}
                      className="flex-1 h-9 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface text-[12px] font-medium transition-colors cursor-pointer"
                    >
                      Lihat
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSave(item)}
                      aria-label={isSaved ? 'Hapus bookmark' : 'Simpan ke bookmark'}
                      aria-pressed={isSaved}
                      className="w-9 h-9 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      {isSaved ? (
                        <BookmarkCheck className="w-4 h-4 text-promo" />
                      ) : (
                        <Bookmark className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuId(openMenuId === item.id ? null : item.id);
                      }}
                      aria-label="Opsi lainnya"
                      className="w-9 h-9 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {openMenuId === item.id && (
                      <div className="absolute right-0 bottom-11 z-30 w-44 bg-surface border border-border-subtle rounded-[10px] p-1 flex flex-col gap-0.5 shadow-xl">
                        <button
                          type="button"
                          onClick={() => {
                            void copyText(item.videoUrl, 'Tautan video');
                            setOpenMenuId(null);
                          }}
                          className="w-full h-9 px-3 rounded-[8px] text-left text-[12px] font-medium text-on-surface hover:bg-surface-elevated cursor-pointer"
                        >
                          Salin link
                        </button>
                        <a
                          href={item.videoUrl || 'https://www.tiktok.com'}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setOpenMenuId(null)}
                          className="w-full h-9 px-3 rounded-[8px] flex items-center text-[12px] font-medium text-on-surface hover:bg-surface-elevated"
                        >
                          Buka di TikTok
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            setBugOpen(true);
                          }}
                          className="w-full h-9 px-3 rounded-[8px] text-left text-[12px] font-medium text-error hover:bg-surface-elevated cursor-pointer"
                        >
                          Laporkan
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {(hasMore || (hasMoreCloud && onLoadMoreCloud)) && (
            <div className="w-full pt-6 flex flex-wrap items-center justify-center gap-3">
              {hasMore && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 24)}
                  className="h-10 px-5 rounded-[8px] bg-surface-elevated text-on-surface border border-border-subtle hover:bg-surface-hover text-[12px] font-medium cursor-pointer transition-colors"
                >
                  Muat lebih banyak
                </button>
              )}
              {!hasMore && hasMoreCloud && onLoadMoreCloud && (
                <button
                  type="button"
                  disabled={loadingMoreCloud}
                  onClick={onLoadMoreCloud}
                  className="h-10 px-5 rounded-[8px] bg-surface-elevated text-on-surface border border-border-subtle hover:bg-surface-hover disabled:opacity-50 text-[12px] font-medium cursor-pointer transition-colors"
                >
                  {loadingMoreCloud ? 'Memuat...' : 'Muat Lebih Banyak dari Cloud'}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* VideoDetailModal matching Stitch */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-0 sm:p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-full h-full sm:h-[85vh] sm:max-h-[640px] sm:max-w-[720px] bg-canvas border-0 sm:border sm:border-border-subtle rounded-none sm:rounded-[12px] overflow-y-auto sm:overflow-hidden flex flex-col sm:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left: Player (305px desktop) */}
            <div className="w-full aspect-[2/3] sm:aspect-auto sm:w-[305px] sm:h-full shrink-0 bg-black relative overflow-hidden">
              <SmartImage
                src={previewItem.thumb}
                candidates={previewItem.thumbCandidates}
                alt={previewItem.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => {
                  if (isPlayingPreview) {
                    setIsPlayingPreview(false);
                  } else {
                    setPlaySec(0);
                    setIsPlayingPreview(true);
                  }
                }}
                aria-label="Putar atau jeda pratinjau"
                className="absolute inset-0 m-auto w-[60px] h-[60px] rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 transition-colors cursor-pointer"
              >
                <Play className="w-6 h-6 fill-current ml-0.5" />
              </button>
              {isPlayingPreview && (
                <div className="absolute inset-x-3 bottom-3 bg-black/75 rounded-[6px] px-3 py-1 flex items-center justify-between text-[10px] text-white">
                  <span>Memutar pratinjau tanpa suara</span>
                  <span className="tabular-nums">
                    {String(Math.floor(playSec / 60)).padStart(2, '0')}:{String(playSec % 60).padStart(2, '0')}
                  </span>
                </div>
              )}
            </div>

            {/* Right: Details (p-4) */}
            <div className="flex-1 min-w-0 p-4 flex flex-col gap-3 sm:overflow-y-auto">
              {/* 1. Title + X */}
              <div className="flex items-center justify-between gap-2 min-w-0">
                <h2 className="text-[15px] font-bold text-on-surface truncate flex-1 min-w-0">
                  {previewItem.title}
                </h2>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="Tutup modal detail"
                  className="w-8 h-8 rounded-[8px] bg-surface text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 2. Info row */}
              <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-muted min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{previewItem.durationLabel}</span>
                  </span>
                  <span className="truncate text-on-surface font-medium">{previewItem.handle || previewItem.creator}</span>
                  <span className="shrink-0">{formatDateShort(previewItem.publishedAt)}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={previewItem.videoUrl || 'https://www.tiktok.com'}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Buka di TikTok"
                    className="w-7 h-7 rounded-[8px] hover:bg-surface-elevated text-on-surface-muted hover:text-on-surface flex items-center justify-center"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyText(previewItem.videoUrl, 'Tautan video')}
                    aria-label="Salin link"
                    className="w-7 h-7 rounded-[8px] hover:bg-surface-elevated text-on-surface-muted hover:text-on-surface flex items-center justify-center cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 3. Status jualan chip */}
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-surface border border-border-subtle text-[11px] text-on-surface">
                  <ShoppingBag className="w-3.5 h-3.5 text-on-surface-muted" />
                  <span>
                    {[previewItem.cat, previewItem.subcat, previewItem.subsubcat]
                      .filter((x) => x && x !== 'Umum')
                      .join(' › ')}
                  </span>
                </span>
              </div>

              {/* 4. Grid 2x2 Metrik */}
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>Tayangan</span>
                  </span>
                  <p className="text-[18px] font-bold text-on-surface tabular-nums">
                    {previewItem.views > 0 ? formatCompact(previewItem.views) : '—'}
                  </p>
                  <span className="text-[11px] text-on-surface-muted flex items-center gap-1 tabular-nums">
                    <Heart className="w-3 h-3 shrink-0" />
                    <span>{previewItem.likes > 0 ? formatCompact(previewItem.likes) : '—'}</span>
                  </span>
                </div>

                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5 shrink-0" />
                    <span>Perkiraan GMV</span>
                  </span>
                  <p className="text-[18px] font-bold text-on-surface tabular-nums">
                    {previewItem.sold * previewItem.priceIdr > 0
                      ? formatGmvCompact(previewItem.sold * previewItem.priceIdr)
                      : previewItem.gmvIdr && previewItem.gmvIdr > 0
                      ? formatGmvCompact(previewItem.gmvIdr)
                      : '—'}
                  </p>
                  <span className="text-[11px] text-on-surface-muted tabular-nums">
                    {previewItem.views > 0 && previewItem.sold * previewItem.priceIdr > 0
                      ? `${formatRupiah(Math.round(((previewItem.sold * previewItem.priceIdr) / previewItem.views) * 1000))} per 1.000 tayangan`
                      : '—'}
                  </span>
                </div>

                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span>Tingkat interaksi</span>
                  </span>
                  <p className="text-[18px] font-bold text-on-surface tabular-nums">
                    {previewItem.engagementRate && previewItem.engagementRate > 0 ? `${previewItem.engagementRate}%` : '—'}
                  </p>
                </div>

                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted flex items-center gap-1.5">
                    <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                    <span>Perkiraan penjualan</span>
                  </span>
                  <p className="text-[18px] font-bold text-on-surface tabular-nums">
                    {previewItem.sold > 0 ? formatCompact(previewItem.sold) : '—'}
                  </p>
                </div>
              </div>

              {/* 5. Card Produk */}
              <div className="bg-surface border border-border-subtle rounded-[10px] p-3 flex items-center gap-3 min-w-0">
                <SmartImage
                  src={previewItem.thumb}
                  candidates={previewItem.thumbCandidates}
                  alt={previewItem.productName || previewItem.title}
                  className="w-12 h-12 rounded-[8px] object-cover border border-border-subtle bg-surface-elevated shrink-0"
                />
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <p className="text-[13px] font-medium text-on-surface truncate">
                    {previewItem.productName || (previewItem.productId ? `Produk ${previewItem.productId}` : '—')}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[13px] font-semibold text-error tabular-nums">
                      {previewItem.priceIdr > 0 ? formatRupiah(previewItem.priceIdr) : '—'}
                    </span>
                    <span className="text-[11px] text-on-surface-muted tabular-nums">
                      {previewItem.sold > 0 ? `${formatCompact(previewItem.sold)} terjual` : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 6. Aksi Integrasi */}
              <div className="mt-auto pt-1 flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSave(previewItem)}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover text-[11px] font-medium cursor-pointer"
                  >
                    {savedIds.has(previewItem.id) ? 'Tersimpan' : 'Simpan Video'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText(previewItem.videoUrl, 'Link Video TikTokShop')}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover text-[11px] font-medium cursor-pointer"
                  >
                    Salin Link Video TikTokShop
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText(previewItem.shopUrl, 'Link TikTokShop')}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] bg-promo-solid text-on-promo-solid text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                  >
                    Salin Link TikTokShop
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const prodId = extractProductIdFromRecord(previewItem);
                      const matchedProd = prodId
                        ? products.find((p) => p.id === prodId)
                        : products.find(
                            (p) =>
                              previewItem.productName &&
                              p.name.toLowerCase().includes(previewItem.productName.toLowerCase().slice(0, 18))
                          );
                      if (matchedProd) {
                        setSelectedProduct(matchedProd);
                      } else if (prodId || (previewItem.productUrl || previewItem.shopUrl)) {
                        const fallbackUrl =
                          previewItem.productUrl ||
                          (prodId ? `https://shop-id.tokopedia.com/pdp/${prodId}` : previewItem.shopUrl);
                        setSelectedProduct({
                          id: prodId || previewItem.id,
                          name: previewItem.productName || previewItem.title,
                          shop: previewItem.creator || 'TikTok Shop ID',
                          cat: previewItem.cat,
                          subcat: previewItem.subcat,
                          subsubcat: previewItem.subsubcat,
                          publishedAt: previewItem.publishedAt,
                          country: previewItem.country,
                          priceIdr: previewItem.priceIdr,
                          commPct: 0,
                          sold7d: previewItem.sold,
                          gmvIdr: previewItem.gmvIdr ?? previewItem.priceIdr * previewItem.sold,
                          likes: previewItem.likes,
                          thumb: previewItem.thumb,
                          shopUrl: fallbackUrl,
                          productUrl: fallbackUrl,
                        });
                      }
                      setPreviewItem(null);
                      onNavigate('produk-view');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover text-[11px] font-medium cursor-pointer"
                  >
                    Buka di Produk View
                  </button>
                </div>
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
          aria-label="Filter konten"
          className="fixed inset-0 z-50 bg-black/80 flex items-end md:hidden"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="w-full max-h-[85vh] bg-surface border-t border-border-subtle rounded-t-[10px] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-border-subtle">
              <h2 className="font-headline text-[16px] font-semibold text-on-surface">Filter konten</h2>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Tutup filter"
                className="w-9 h-9 rounded-[8px] bg-surface-elevated text-on-surface flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-medium text-on-surface">Negara</span>
                <div className="flex flex-wrap gap-1.5">
                  {countryOptions.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCountry(c)}
                      className={`h-9 px-3 rounded-[8px] border text-[12px] ${
                        country === c ? 'border-primary bg-surface-elevated text-on-surface' : 'border-border-subtle text-on-surface-muted'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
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
                variant="mobile"
              />
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-medium text-on-surface">Urutkan</span>
                <div className="flex flex-wrap gap-1.5">
                  {(['top_sales', 'views', 'gmv', 'latest'] as SortKey[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSortBy(s)}
                      className={`h-9 px-3 rounded-[8px] border text-[12px] ${
                        sortBy === s ? 'border-primary bg-surface-elevated text-on-surface' : 'border-border-subtle text-on-surface-muted'
                      }`}
                    >
                      {SORT_LABELS[s]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-medium text-on-surface">Durasi</span>
                <div className="flex flex-wrap gap-1.5">
                  {(['Semua', '<15', '15-30', '31-60', '>60'] as DurationKey[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDuration(d)}
                      className={`h-9 px-3 rounded-[8px] border text-[12px] ${
                        duration === d ? 'border-primary bg-surface-elevated text-on-surface' : 'border-border-subtle text-on-surface-muted'
                      }`}
                    >
                      {d === 'Semua' ? 'Semua' : DURATION_LABELS[d]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-medium text-on-surface">Promosi</span>
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'ad', 'organic'] as PromoKey[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPromo(p)}
                      className={`h-9 px-3 rounded-[8px] border text-[12px] ${
                        promo === p ? 'border-primary bg-surface-elevated text-on-surface' : 'border-border-subtle text-on-surface-muted'
                      }`}
                    >
                      {p === 'all' ? 'Semua' : PROMO_LABELS[p]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-border-subtle flex items-center gap-2">
              <button
                type="button"
                onClick={resetFilters}
                className="h-10 px-4 rounded-[8px] bg-surface-elevated text-on-surface text-[12px] font-medium"
              >
                Reset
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

      {/* Bug Report Modal */}
      {bugOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setBugOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!bugSummary.trim()) return;
              setBugSummary('');
              setBugDetail('');
              setBugOpen(false);
              onNotify('Terima kasih! Laporan bug telah dikirim.', 'success');
            }}
            className="w-full max-w-md bg-surface border border-border-subtle rounded-[10px] p-5 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-headline text-[16px] font-semibold text-on-surface">Laporkan bug</h2>
                <p className="text-[12px] text-on-surface-muted mt-0.5">Ceritakan kendala yang Anda alami di LarisData.</p>
              </div>
              <button
                type="button"
                onClick={() => setBugOpen(false)}
                aria-label="Tutup dialog"
                className="w-8 h-8 rounded-[8px] bg-surface-elevated text-on-surface hover:bg-surface-hover flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-on-surface">Ringkasan masalah</span>
                <input
                  type="text"
                  required
                  value={bugSummary}
                  onChange={(e) => setBugSummary(e.target.value)}
                  placeholder="Contoh: Filter kategori tidak menutup"
                  className="w-full h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-on-surface text-[13px] focus:outline-none focus:border-primary"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-on-surface">Detail tambahan</span>
                <textarea
                  rows={3}
                  value={bugDetail}
                  onChange={(e) => setBugDetail(e.target.value)}
                  placeholder="Langkah kejadian atau browser yang dipakai..."
                  className="w-full p-3 rounded-[8px] bg-canvas border border-border-subtle text-on-surface text-[13px] focus:outline-none focus:border-primary"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBugOpen(false)}
                className="h-9 px-4 rounded-[8px] bg-surface-elevated text-on-surface hover:bg-surface-hover text-[12px] font-medium cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-[8px] bg-primary text-on-primary hover:opacity-90 text-[12px] font-semibold cursor-pointer"
              >
                Kirim laporan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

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
  RotateCcw,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { SmartImage } from '../components/ui/SmartImage';
import { CategoryCascadeFilter } from '../components/filters/CategoryCascadeFilter';
import { formatCompact } from '../data/store';
import { matchesCategoryHierarchy } from '../lib/categories';
import type { CategoryNode, KeywordItem, SavedItem } from '../types';

interface KeywordVolumePageProps {
  items: KeywordItem[];
  categories: string[];
  categoryNodes?: CategoryNode[];
  subcategoriesMap: Record<string, string[]>;
  savedIds: Set<string>;
  hasMoreCloud?: boolean;
  loadingMoreCloud?: boolean;
  onLoadMoreCloud?: () => void;
  onToggleSave: (item: SavedItem) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'warning' | 'error') => void;
}

type SortKey = 'sales' | 'vol' | 'growth' | 'low';
type CompKey = 'Semua' | 'Low' | 'Medium' | 'High';
type MenuId = null | 'mainCategory' | 'subCategory' | 'sort' | 'comp' | 'minVol' | 'date';

const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_FULL_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const SORT_LABELS: Record<SortKey, string> = {
  sales: 'Top Sales',
  vol: 'Volume Tertinggi',
  growth: 'Pertumbuhan Tercepat',
  low: 'Kompetisi Terendah',
};

const COMP_LABEL: Record<KeywordItem['comp'], string> = {
  Low: 'Low',
  Medium: 'Sedang',
  High: 'Tinggi',
};

function formatIndoDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS_SHORT_ID[(m || 1) - 1]} ${y}`;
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

export function KeywordVolumePage({
  items,
  categoryNodes = [],
  savedIds,
  hasMoreCloud = false,
  loadingMoreCloud = false,
  onLoadMoreCloud,
  onToggleSave,
  onNotify,
}: KeywordVolumePageProps) {
  const [tab, setTab] = useState<'all' | 'low' | 'rising'>('all');
  const [query, setQuery] = useState('');
  const [mainCategory, setMainCategory] = useState('Semua');
  const [subCategory, setSubCategory] = useState('Semua');
  const [subSubCategory, setSubSubCategory] = useState('Semua');
  const [comp, setComp] = useState<CompKey>('Semua');
  const [minVol, setMinVol] = useState<'all' | '50000' | '100000'>('all');
  const [sort, setSort] = useState<SortKey>('sales');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Calendar state
  const [calYear, setCalYear] = useState(2026);
  const [calMonth, setCalMonth] = useState(11);
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');
  const [calPickingEnd, setCalPickingEnd] = useState(false);

  // Dropdown & modal state
  const [openMenu, setOpenMenu] = useState<MenuId>(null);
  const [selected, setSelected] = useState<KeywordItem | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [likedIds, setLikedIds] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem('trenjual_kw_likes');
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
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setSelected(null);
        setMobileSheetOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const cascadeItems = useMemo(
    () =>
      items.map((k) => ({
        cat: k.cat,
        subcat: k.subcat,
        subsubcat: k.subsubcat,
        tags: k.tags,
        __searchText: `${k.kw} ${k.related.join(' ')}`,
      })),
    [items]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((k) => {
      if (tab === 'low' && k.comp !== 'Low') return false;
      if (tab === 'rising' && k.growth < 100) return false;
      if (
        (mainCategory !== 'Semua' || subCategory !== 'Semua' || subSubCategory !== 'Semua') &&
        !matchesCategoryHierarchy(
          k,
          categoryNodes,
          { mainCat: mainCategory, subCat: subCategory, subSubCat: subSubCategory },
          `${k.kw} ${k.related.join(' ')}`
        )
      ) {
        return false;
      }
      if (comp !== 'Semua' && k.comp !== comp) return false;
      if (minVol !== 'all' && k.vol < Number(minVol)) return false;
      if (fromDate && k.publishedAt < fromDate) return false;
      if (toDate && k.publishedAt > toDate) return false;
      if (
        q &&
        !`${k.kw} ${k.cat} ${k.subcat} ${k.subsubcat || ''} ${k.related.join(' ')}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
    const compRank: Record<KeywordItem['comp'], number> = { Low: 0, Medium: 1, High: 2 };
    return [...list].sort((a, b) => {
      if (sort === 'sales') {
        return b.publishedAt.localeCompare(a.publishedAt) || b.sales - a.sales;
      }
      if (sort === 'growth') {
        return b.growth - a.growth || b.publishedAt.localeCompare(a.publishedAt);
      }
      if (sort === 'low') {
        return (
          compRank[a.comp] - compRank[b.comp] ||
          b.publishedAt.localeCompare(a.publishedAt) ||
          b.vol - a.vol
        );
      }
      return b.publishedAt.localeCompare(a.publishedAt) || b.vol - a.vol;
    });
  }, [
    items,
    categoryNodes,
    tab,
    query,
    mainCategory,
    subCategory,
    subSubCategory,
    comp,
    minVol,
    fromDate,
    toDate,
    sort,
  ]);

  const toggleLike = (id: string) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem('trenjual_kw_likes', JSON.stringify(Array.from(next)));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSave = (k: KeywordItem) => {
    onToggleSave({
      id: k.id,
      type: 'keyword',
      title: k.kw,
      cat: k.cat,
      savedAt: new Date().toISOString().slice(0, 10),
      thumb: k.thumb,
      badge: `Kompetisi ${COMP_LABEL[k.comp]}`,
      price: `+${k.growth}% tren`,
      m1Label: 'Volume',
      m1Val: formatCompact(k.vol),
      m2Label: 'Order',
      m2Val: formatCompact(k.sales),
      m3Label: 'Puncak',
      m3Val: k.peak,
      link: '#keyword-volume',
    });
  };

  const copyKw = (kw: string) => {
    navigator.clipboard?.writeText(kw).catch(() => {});
    onNotify(`"${kw}" disalin`, 'success');
  };

  const resetFilters = () => {
    setTab('all');
    setQuery('');
    setMainCategory('Semua');
    setSubCategory('Semua');
    setSubSubCategory('Semua');
    setComp('Semua');
    setMinVol('all');
    setSort('sales');
    setFromDate('');
    setToDate('');
    setDraftFrom('');
    setDraftTo('');
    setCalPickingEnd(false);
    setOpenMenu(null);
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

  const compBadgeClass = (c: KeywordItem['comp']) => {
    if (c === 'Low') return 'bg-surface/95 text-success border border-success/40';
    if (c === 'Medium') return 'bg-surface/95 text-warning border border-warning/40';
    return 'bg-surface/95 text-error border border-error/40';
  };

  const compTextClass = (c: KeywordItem['comp']) => {
    if (c === 'Low') return 'text-success';
    if (c === 'Medium') return 'text-warning';
    return 'text-error';
  };

  const pillCls = (active: boolean) =>
    `inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] border text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
      active
        ? 'bg-promo-container text-promo border-promo/30'
        : 'bg-surface text-on-surface-muted border-border-subtle hover:text-on-surface hover:bg-surface-elevated'
    }`;

  const renderOpt = (label: string, selectedOpt: boolean, onClick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      className={`w-full h-9 px-3 rounded-[8px] flex items-center justify-between text-left text-[12px] transition-colors cursor-pointer ${
        selectedOpt
          ? 'bg-surface-elevated text-on-surface font-semibold'
          : 'text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface'
      }`}
    >
      <span className="truncate">{label}</span>
      {selectedOpt && <span className="text-primary ml-2">✓</span>}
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
          <span>Jelajahi volume pencarian keyword yang sedang tren di TikTok</span>
          <span
            className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] bg-surface border border-border-subtle text-promo"
            aria-hidden="true"
          >
            <TrendingUp className="w-4 h-4" />
          </span>
        </h1>
      </section>

      {/* 2. Toolbar: ContentTabs (kiri) + FilterBar 6 Pills (kanan) */}
      <section
        aria-label="Filter dan navigasi keyword"
        className="w-full flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 pb-4 border-b border-border-subtle"
      >
        <div role="tablist" aria-label="Filter cepat keyword" className="flex items-center gap-5 shrink-0 overflow-x-auto no-scrollbar pt-1">
          {[
            { id: 'all' as const, label: 'Semua' },
            { id: 'low' as const, label: 'Kompetisi Low' },
            { id: 'rising' as const, label: 'Naik Cepat (>100%)' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-9 px-1 pb-2 border-b-2 text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-primary text-on-surface'
                  : 'border-transparent text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Desktop FilterBar */}
        <div
          ref={filterBarRef}
          className="hidden md:flex flex-wrap items-center justify-start lg:justify-end gap-2 relative"
        >
          {/* Search input inline */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-on-surface-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kata kunci..."
              className="h-9 w-44 pl-8 pr-3 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-promo"
            />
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
              onClick={() => setOpenMenu(openMenu === 'sort' ? null : 'sort')}
              className={pillCls(sort !== 'sales')}
            >
              <span>{SORT_LABELS[sort]}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'sort' && (
              <div className="absolute right-0 top-full mt-2 z-40 w-56 bg-surface border border-border-subtle rounded-[10px] p-1.5 flex flex-col gap-0.5 shadow-xl">
                {renderOpt('Top Sales', sort === 'sales', () => { setSort('sales'); setOpenMenu(null); })}
                {renderOpt('Volume Tertinggi', sort === 'vol', () => { setSort('vol'); setOpenMenu(null); })}
                {renderOpt('Pertumbuhan Tercepat', sort === 'growth', () => { setSort('growth'); setOpenMenu(null); })}
                {renderOpt('Kompetisi Terendah', sort === 'low', () => { setSort('low'); setOpenMenu(null); })}
              </div>
            )}
          </div>

          {/* Kompetisi */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'comp' ? null : 'comp')}
              className={pillCls(comp !== 'Semua')}
            >
              <span>{comp === 'Semua' ? 'Kompetisi' : `Kompetisi: ${COMP_LABEL[comp]}`}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'comp' && (
              <div className="absolute right-0 top-full mt-2 z-40 w-56 bg-surface border border-border-subtle rounded-[10px] p-1.5 flex flex-col gap-0.5 shadow-xl">
                {renderOpt('Semua', comp === 'Semua', () => { setComp('Semua'); setOpenMenu(null); })}
                {renderOpt('Low (Peluang Tinggi)', comp === 'Low', () => { setComp('Low'); setOpenMenu(null); })}
                {renderOpt('Sedang', comp === 'Medium', () => { setComp('Medium'); setOpenMenu(null); })}
                {renderOpt('Tinggi', comp === 'High', () => { setComp('High'); setOpenMenu(null); })}
              </div>
            )}
          </div>

          {/* Volume */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'minVol' ? null : 'minVol')}
              className={pillCls(minVol !== 'all')}
            >
              <span>{minVol === 'all' ? 'Volume' : `> ${Number(minVol) / 1000} rb`}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openMenu === 'minVol' && (
              <div className="absolute right-0 top-full mt-2 z-40 w-52 bg-surface border border-border-subtle rounded-[10px] p-1.5 flex flex-col gap-0.5 shadow-xl">
                {renderOpt('Semua volume', minVol === 'all', () => { setMinVol('all'); setOpenMenu(null); })}
                {renderOpt('> 50 rb / bln', minVol === '50000', () => { setMinVol('50000'); setOpenMenu(null); })}
                {renderOpt('> 100 rb / bln', minVol === '100000', () => { setMinVol('100000'); setOpenMenu(null); })}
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
          </button>
          <button
            type="button"
            onClick={resetFilters}
            className="h-10 px-3 rounded-[8px] text-[12px] font-medium text-on-surface-muted hover:text-on-surface cursor-pointer"
          >
            Reset
          </button>
        </div>
      </section>

      {/* 3. Result count & active sort summary */}
      <div className="flex items-center justify-between py-3 text-[12px] text-on-surface-muted">
        <span className="tabular-nums">
          Menampilkan {filtered.length} dari {items.length} keyword
        </span>
        <span className="text-[11px] hidden sm:inline">
          Urutan: {SORT_LABELS[sort]}
          {fromDate && toDate ? ` · ${formatIndoDate(fromDate)} - ${formatIndoDate(toDate)}` : ''}
        </span>
      </div>

      {/* 4. 6-Column Keyword Grid matching Stitch screenshot */}
      {filtered.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-14 h-14 rounded-[10px] bg-surface border border-border-subtle flex items-center justify-center text-on-surface-muted">
            <Search className="w-6 h-6" />
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-[18px] font-semibold text-on-surface">
              Tidak ada keyword yang cocok
            </h2>
            <p className="text-[13px] text-on-surface-muted max-w-md">
              Coba ubah kategori, tingkat kompetisi, atau periode waktu pencarian.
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
          {filtered.map((k) => {
            const isLiked = likedIds.has(k.id);
            const isBookmarked = savedIds.has(k.id);
            const bars = k.bars && k.bars.length > 0 ? k.bars : [30, 42, 50, 62, 78, 95];
            return (
              <article
                key={k.id}
                className="bg-surface border border-border-subtle hover:border-promo/40 rounded-[10px] p-2 flex flex-col gap-2 relative transition-colors group"
              >
                {/* Thumbnail 2:3 */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelected(k)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(k);
                    }
                  }}
                  className="relative aspect-[2/3] w-full rounded-[10px] overflow-hidden bg-canvas cursor-pointer"
                >
                  <SmartImage
                    src={k.thumb}
                    alt={k.kw}
                    fallbackLabel={k.cat}
                    className="w-full h-full object-cover opacity-55 transition-transform duration-200 group-hover:scale-[1.04]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/50" />

                  {/* Top-left badges */}
                  <div className="absolute top-2 left-2 right-11 flex items-center gap-1 flex-wrap">
                    <span className={`px-1.5 py-0.5 rounded-[6px] text-[10px] font-semibold ${compBadgeClass(k.comp)}`}>
                      {COMP_LABEL[k.comp]}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-[6px] bg-black/85 text-[#F8FAFC] text-[10px] font-medium tabular-nums">
                      {formatIndoDate(k.publishedAt).replace(/ \d{4}$/, '')}
                    </span>
                  </div>

                  {/* Top-right heart + count */}
                  <div className="absolute top-2 right-2 flex flex-col items-center gap-1 z-10">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleLike(k.id);
                      }}
                      aria-label="Favoritkan keyword"
                      className="w-8 h-8 rounded-full bg-black/60 text-[#F8FAFC] flex items-center justify-center hover:bg-black/80 cursor-pointer"
                    >
                      <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-error text-error' : ''}`} />
                    </button>
                    <span className="px-1.5 py-0.5 rounded-[6px] bg-black/60 text-[10px] text-[#F8FAFC] tabular-nums whitespace-nowrap">
                      {formatCompact(k.likes + (isLiked ? 1 : 0))}
                    </span>
                  </div>

                  {/* Mini trend bars in middle */}
                  <div className="absolute inset-x-2 bottom-20 h-10 flex items-end gap-1 px-0.5 pointer-events-none">
                    {bars.slice(0, 6).map((b, idx) => (
                      <div
                        key={idx}
                        className={`flex-1 rounded-t ${idx >= 4 ? 'bg-[#F4A261]' : 'bg-white/35'}`}
                        style={{ height: `${Math.max(12, Math.min(100, b))}%` }}
                      />
                    ))}
                  </div>

                  {/* Bottom category pill + 2-line keyword title */}
                  <div className="absolute inset-x-0 bottom-0 p-2 flex flex-col gap-1 pointer-events-none">
                    <span className="self-start px-1.5 py-0.5 rounded-[6px] bg-[#362518]/90 text-[#F4A261] text-[10px] font-semibold">
                      {k.cat}
                    </span>
                    <h3 className="text-[11px] font-medium text-[#F8FAFC] line-clamp-2 leading-snug">
                      {k.kw}
                    </h3>
                  </div>
                </div>

                {/* MetricRow (3 columns, single-line) */}
                <div className="grid grid-cols-3 gap-0.5 text-center py-1 border-b border-border-subtle">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[11px] font-semibold text-on-surface tabular-nums whitespace-nowrap truncate">
                      {k.vol > 0 ? formatCompact(k.vol) : '—'}
                    </span>
                    <span className="text-[10px] text-on-surface-muted truncate">Volume</span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[11px] font-semibold text-success tabular-nums whitespace-nowrap truncate">
                      {k.missingFields?.includes('growth') || k.growth === 0
                        ? '—'
                        : k.growth > 0
                        ? `+${k.growth}%`
                        : `${k.growth}%`}
                    </span>
                    <span className="text-[10px] text-on-surface-muted truncate">Tren</span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className={`text-[11px] font-semibold whitespace-nowrap truncate ${compTextClass(k.comp)}`}>
                      {COMP_LABEL[k.comp]}
                    </span>
                    <span className="text-[10px] text-on-surface-muted truncate">Kompetisi</span>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelected(k)}
                    className="flex-1 h-9 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface text-[12px] font-medium cursor-pointer transition-colors"
                  >
                    Lihat
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSave(k)}
                    aria-label="Simpan keyword"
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
                    onClick={() => copyKw(k.kw)}
                    aria-label="Salin keyword"
                    title="Salin keyword"
                    className="w-9 h-9 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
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

      {/* KeywordDetailModal matching Stitch (720px desktop, 2-col layout) */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-0 sm:p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full h-full sm:h-[85vh] sm:max-h-[640px] sm:max-w-[720px] bg-canvas border-0 sm:border sm:border-border-subtle rounded-none sm:rounded-[12px] overflow-y-auto sm:overflow-hidden flex flex-col sm:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left: Visual + 6-Month Bar Chart (305px desktop) */}
            <div className="w-full aspect-[2/3] sm:aspect-auto sm:w-[305px] sm:h-full shrink-0 bg-surface relative overflow-hidden flex flex-col justify-between p-4">
              <SmartImage
                src={selected.thumb}
                alt={selected.kw}
                className="absolute inset-0 w-full h-full object-cover opacity-35"
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="px-2.5 py-1 rounded-[6px] bg-black/70 text-[#F4A261] text-[10px] font-semibold">
                  {selected.cat}
                </span>
                <span className="px-2.5 py-1 rounded-[6px] bg-black/70 text-white text-[10px] tabular-nums">
                  {formatIndoDate(selected.publishedAt)}
                </span>
              </div>

              <div className="relative z-10 bg-black/80 backdrop-blur-sm border border-white/10 rounded-[10px] p-3 flex flex-col gap-2">
                <span className="text-[10px] text-white/70 uppercase tracking-wider">
                  Tren Pencarian 6 Bulan
                </span>
                <div className="h-20 flex items-end gap-1.5">
                  {(selected.bars && selected.bars.length > 0 ? selected.bars : [30, 42, 50, 62, 78, 95])
                    .slice(0, 6)
                    .map((b, idx) => (
                      <div
                        key={idx}
                        className={`flex-1 rounded-t ${idx >= 4 ? 'bg-[#F4A261]' : 'bg-white/40'}`}
                        style={{ height: `${Math.max(12, Math.min(100, b))}%` }}
                      />
                    ))}
                </div>
                <p className="text-[10px] text-white/75">
                  Jam ramai dicari: {selected.peak}
                </p>
              </div>
            </div>

            {/* Right: Details */}
            <div className="flex-1 min-w-0 p-4 flex flex-col gap-3 sm:overflow-y-auto">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <h2 className="text-[15px] font-bold text-on-surface truncate flex-1 min-w-0">
                  {selected.kw}
                </h2>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Tutup modal detail"
                  className="w-7 h-7 rounded-[8px] text-on-surface-muted hover:text-on-surface hover:bg-surface flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-muted">
                <span className="truncate">
                  Kategori:{' '}
                  {[selected.cat, selected.subcat, selected.subsubcat]
                    .filter((x) => x && x !== 'Umum')
                    .join(' › ')}
                </span>
                <button
                  type="button"
                  onClick={() => copyKw(selected.kw)}
                  className="px-2 py-1 rounded-[6px] bg-surface border border-border-subtle text-on-surface hover:border-promo/50 shrink-0 cursor-pointer"
                >
                  Salin Keyword
                </button>
              </div>

              <div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[11px] font-semibold ${
                    selected.comp === 'Low'
                      ? 'bg-success-bg/50 text-success'
                      : 'bg-promo-container text-promo'
                  }`}
                >
                  {selected.comp === 'Low'
                    ? 'Peluang Tinggi · Kompetisi Low'
                    : `Volume Tinggi · Kompetisi ${COMP_LABEL[selected.comp]}`}
                </span>
              </div>

              {/* 2x2 Metrics Grid */}
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted">Volume Pencarian</span>
                  <p className="text-[18px] font-bold text-on-surface tabular-nums">
                    {selected.vol > 0 ? `${selected.vol.toLocaleString('id-ID')} / bln` : '—'}
                  </p>
                </div>
                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted">Pertumbuhan</span>
                  <p className="text-[18px] font-bold text-success tabular-nums">
                    {selected.missingFields?.includes('growth') || selected.growth === 0
                      ? '—'
                      : selected.growth > 0
                      ? `+${selected.growth}%`
                      : `${selected.growth}%`}
                  </p>
                </div>
                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted">Tingkat Kompetisi</span>
                  <p className={`text-[18px] font-bold tabular-nums ${compTextClass(selected.comp)}`}>
                    {COMP_LABEL[selected.comp]}
                  </p>
                </div>
                <div className="bg-surface rounded-[10px] p-3 flex flex-col gap-1 border border-border-subtle">
                  <span className="text-[11px] text-on-surface-muted">Waktu Ramai Dicari</span>
                  <p className="text-[13px] font-semibold text-on-surface">{selected.windowLabel}</p>
                </div>
              </div>

              {/* Related Keywords */}
              {selected.related.length > 0 && (
                <div className="bg-surface border border-border-subtle rounded-[10px] p-3 flex flex-col gap-2">
                  <span className="text-[10px] text-on-surface-muted uppercase tracking-wider">
                    Kata Kunci Terkait
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {selected.related.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => copyKw(r)}
                        className="px-2 py-1 rounded-[6px] bg-canvas border border-border-subtle text-[11px] text-on-surface hover:border-promo/50 cursor-pointer"
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-auto pt-1 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => copyKw(selected.kw)}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] bg-promo text-on-primary text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                >
                  Salin Keyword
                </button>
                <button
                  type="button"
                  onClick={() => handleSave(selected)}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover text-[11px] font-medium cursor-pointer"
                >
                  {savedIds.has(selected.id) ? 'Tersimpan di Koleksi' : 'Simpan ke Koleksi'}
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
          aria-label="Filter keyword"
          className="fixed inset-0 z-50 bg-black/80 flex items-end md:hidden"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="w-full max-h-[85vh] bg-surface border-t border-border-subtle rounded-t-[10px] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-border-subtle">
              <h2 className="font-headline text-[16px] font-semibold text-on-surface">Filter keyword</h2>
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
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari kata kunci..."
                className="h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface"
              />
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
                <span className="text-[12px] text-on-surface">Urutan</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                  className="h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface"
                >
                  <option value="sales">Top Sales</option>
                  <option value="vol">Volume Tertinggi</option>
                  <option value="growth">Pertumbuhan Tercepat</option>
                  <option value="low">Kompetisi Terendah</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] text-on-surface">Tingkat Kompetisi</span>
                <select
                  value={comp}
                  onChange={(e) => setComp(e.target.value as CompKey)}
                  className="h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface"
                >
                  <option value="Semua">Semua</option>
                  <option value="Low">Low</option>
                  <option value="Medium">Sedang</option>
                  <option value="High">Tinggi</option>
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

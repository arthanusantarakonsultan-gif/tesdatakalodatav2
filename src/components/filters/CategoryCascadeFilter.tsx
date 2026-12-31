import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';
import {
  getCategoryDisplayLabel,
  getChildCategoryNodesBySelection,
  matchesCategoryHierarchy,
  type CategoryHierarchyFilterItem,
} from '../../lib/categories';
import type { CategoryNode } from '../../types';

interface CategoryCascadeFilterProps {
  nodes: CategoryNode[];
  items?: Array<CategoryHierarchyFilterItem & { __searchText?: string }>;
  mainCat: string;
  subCat: string;
  subSubCat: string;
  onChangeMain: (value: string) => void;
  onChangeSub: (value: string) => void;
  onChangeSubSub: (value: string) => void;
  onResetAll?: () => void;
  variant?: 'desktop' | 'mobile';
  className?: string;
}

type OpenMenu = 'main' | 'sub' | 'subsub' | null;

export function CategoryCascadeFilter({
  nodes,
  items = [],
  mainCat,
  subCat,
  subSubCat,
  onChangeMain,
  onChangeSub,
  onChangeSubSub,
  onResetAll,
  variant = 'desktop',
  className = '',
}: CategoryCascadeFilterProps) {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  const { roots, subs, subSubs, activeRoot, activeSub } = useMemo(
    () => getChildCategoryNodesBySelection(nodes, mainCat, subCat, false),
    [nodes, mainCat, subCat]
  );

  const activeLeaf = useMemo(() => {
    if (subSubCat === 'Semua' || !subSubCat) return null;
    return (
      subSubs.find(
        (n) =>
          n.name === subSubCat ||
          n.labelId === subSubCat ||
          n.slug === subSubCat
      ) || null
    );
  }, [subSubCat, subSubs]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  // Compute live item counts per option so users immediately see populated categories
  const countMap = useMemo(() => {
    const rootCounts = new Map<string, number>();
    const subCounts = new Map<string, number>();
    const leafCounts = new Map<string, number>();
    if (items.length === 0) return { rootCounts, subCounts, leafCounts };

    for (const r of roots) {
      let c = 0;
      for (const it of items) {
        if (matchesCategoryHierarchy(it, nodes, { mainCat: r.name }, it.__searchText)) c++;
      }
      rootCounts.set(r.id, c);
    }
    for (const s of subs) {
      let c = 0;
      for (const it of items) {
        if (
          matchesCategoryHierarchy(
            it,
            nodes,
            { mainCat: activeRoot?.name || mainCat, subCat: s.name },
            it.__searchText
          )
        ) {
          c++;
        }
      }
      subCounts.set(s.id, c);
    }
    for (const l of subSubs) {
      let c = 0;
      for (const it of items) {
        if (
          matchesCategoryHierarchy(
            it,
            nodes,
            {
              mainCat: activeRoot?.name || mainCat,
              subCat: activeSub?.name || subCat,
              subSubCat: l.name,
            },
            it.__searchText
          )
        ) {
          c++;
        }
      }
      leafCounts.set(l.id, c);
    }
    return { rootCounts, subCounts, leafCounts };
  }, [items, nodes, roots, subs, subSubs, activeRoot, activeSub, mainCat, subCat]);

  const filterNodes = (list: CategoryNode[]) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((n) =>
      `${n.name} ${n.labelId || ''} ${n.slug} ${(n.aliases || []).join(' ')}`.toLowerCase().includes(q)
    );
  };

  const hasSelection = mainCat !== 'Semua' || subCat !== 'Semua' || subSubCat !== 'Semua';

  const handleSelectMain = (val: string) => {
    onChangeMain(val);
    onChangeSub('Semua');
    onChangeSubSub('Semua');
    setSearchQuery('');
    setOpenMenu(null);
  };

  const handleSelectSub = (val: string) => {
    onChangeSub(val);
    onChangeSubSub('Semua');
    setSearchQuery('');
    setOpenMenu(null);
  };

  const handleSelectSubSub = (val: string) => {
    onChangeSubSub(val);
    setSearchQuery('');
    setOpenMenu(null);
  };

  const toggleMenu = (target: OpenMenu) => {
    setSearchQuery('');
    setOpenMenu((prev) => (prev === target ? null : target));
  };

  if (variant === 'mobile') {
    return (
      <div className={`flex flex-col gap-3 ${className}`}>
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-on-surface-muted flex items-center justify-between">
            <span>Main Kategori (Lv 1)</span>
            <span className="font-mono text-[10px]">{roots.length} kategori</span>
          </label>
          <select
            aria-label="Filter Main Kategori"
            value={mainCat}
            onChange={(e) => handleSelectMain(e.target.value)}
            className="h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface focus:outline-none focus:border-promo"
          >
            <option value="Semua">Semua Kategori ({items.length})</option>
            {roots.map((n) => {
              const cnt = countMap.rootCounts.get(n.id);
              const label = getCategoryDisplayLabel(n);
              return (
                <option key={n.id} value={n.name}>
                  {label}
                  {items.length > 0 && cnt !== undefined ? ` (${cnt})` : ''}
                </option>
              );
            })}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-on-surface-muted flex items-center justify-between">
            <span>Sub Kategori (Lv 2)</span>
            <span className="font-mono text-[10px]">
              {mainCat === 'Semua' ? 'Pilih Lv 1 dulu' : `${subs.length} sub`}
            </span>
          </label>
          <select
            aria-label="Filter Sub Kategori"
            value={subCat}
            disabled={mainCat === 'Semua' || subs.length === 0}
            onChange={(e) => handleSelectSub(e.target.value)}
            className="h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface focus:outline-none focus:border-promo disabled:opacity-50"
          >
            <option value="Semua">Semua Sub Kategori</option>
            {subs.map((n) => {
              const cnt = countMap.subCounts.get(n.id);
              const label = getCategoryDisplayLabel(n);
              return (
                <option key={n.id} value={n.name}>
                  {label}
                  {items.length > 0 && cnt !== undefined ? ` (${cnt})` : ''}
                </option>
              );
            })}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-on-surface-muted flex items-center justify-between">
            <span>Sub-Sub Kategori (Lv 3)</span>
            <span className="font-mono text-[10px]">
              {subCat === 'Semua' ? 'Pilih Lv 2 dulu' : `${subSubs.length} niche`}
            </span>
          </label>
          <select
            aria-label="Filter Sub-Sub Kategori"
            value={subSubCat}
            disabled={subCat === 'Semua' || subSubs.length === 0}
            onChange={(e) => handleSelectSubSub(e.target.value)}
            className="h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface focus:outline-none focus:border-promo disabled:opacity-50"
          >
            <option value="Semua">Semua Sub-Sub Kategori</option>
            {subSubs.map((n) => {
              const cnt = countMap.leafCounts.get(n.id);
              const label = getCategoryDisplayLabel(n);
              return (
                <option key={n.id} value={n.name}>
                  {label}
                  {items.length > 0 && cnt !== undefined ? ` (${cnt})` : ''}
                </option>
              );
            })}
          </select>
        </div>
      </div>
    );
  }

  const renderDropdown = (
    menu: Exclude<OpenMenu, null>,
    labelPrefix: string,
    activeLabel: string,
    isActive: boolean,
    disabled: boolean,
    list: CategoryNode[],
    selectedValue: string,
    counts: Map<string, number>,
    onPick: (value: string) => void,
    allLabel: string,
    searchPlaceholder: string
  ) => {
    const isOpen = openMenu === menu;
    const filtered = filterNodes(list);

    return (
      <div className="relative">
        <button
          type="button"
          disabled={disabled}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          onClick={() => toggleMenu(menu)}
          className={`h-9 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border transition-colors disabled:opacity-45 disabled:cursor-not-allowed max-w-[230px] ${
            isActive
              ? 'bg-promo-container text-promo border-promo/40 font-semibold'
              : 'bg-surface border-border-subtle text-on-surface hover:bg-surface-elevated'
          }`}
        >
          <span className="truncate">
            <span className="text-on-surface-muted font-normal">{labelPrefix}: </span>
            {activeLabel}
          </span>
          <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        {isOpen && (
          <div
            role="listbox"
            className="absolute z-40 left-0 mt-1.5 w-[280px] max-w-[90vw] bg-surface border border-border-subtle rounded-[12px] shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="p-2 border-b border-border-subtle bg-canvas/60">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-on-surface-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full h-8 pl-8 pr-2.5 rounded-[7px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
                />
              </div>
            </div>

            <div className="max-h-[270px] overflow-y-auto p-1.5 flex flex-col gap-0.5">
              {!searchQuery.trim() && (
                <button
                  type="button"
                  role="option"
                  aria-selected={selectedValue === 'Semua'}
                  onClick={() => onPick('Semua')}
                  className={`w-full px-2.5 py-2 rounded-[7px] text-[12px] text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    selectedValue === 'Semua'
                      ? 'bg-promo-container text-promo font-semibold'
                      : 'text-on-surface hover:bg-surface-elevated'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    {selectedValue === 'Semua' ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <span className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">{allLabel}</span>
                  </span>
                  {items.length > 0 && menu === 'main' && (
                    <span className="text-[10px] font-mono text-on-surface-muted tabular-nums">
                      {items.length}
                    </span>
                  )}
                </button>
              )}

              {filtered.length === 0 ? (
                <div className="px-3 py-5 text-center text-[11px] text-on-surface-muted">
                  Kategori tidak ditemukan.
                </div>
              ) : (
                filtered.map((node) => {
                  const selected =
                    selectedValue === node.name ||
                    selectedValue === node.labelId ||
                    selectedValue === node.slug;
                  const display = getCategoryDisplayLabel(node);
                  const showAlias = node.labelId && node.labelId.toLowerCase() !== node.name.toLowerCase();
                  const cnt = counts.get(node.id);
                  return (
                    <button
                      key={node.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => onPick(node.name)}
                      className={`w-full px-2.5 py-1.5 rounded-[7px] text-[12px] text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-promo-container text-promo font-semibold'
                          : 'text-on-surface hover:bg-surface-elevated'
                      }`}
                    >
                      <span className="flex items-start gap-2 min-w-0">
                        {selected ? (
                          <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        ) : (
                          <span className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span className="min-w-0 flex flex-col">
                          <span className="truncate leading-tight">{display}</span>
                          {showAlias && (
                            <span className="text-[10px] text-on-surface-muted font-normal truncate leading-tight">
                              {node.name}
                            </span>
                          )}
                        </span>
                      </span>
                      {items.length > 0 && cnt !== undefined && (
                        <span
                          className={`text-[10px] font-mono tabular-nums shrink-0 ${
                            cnt > 0 ? 'text-promo font-semibold' : 'text-on-surface-muted/60'
                          }`}
                        >
                          {cnt}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div ref={wrapperRef} className={`flex flex-wrap items-center gap-2 ${className}`}>
      {renderDropdown(
        'main',
        'Kategori',
        activeRoot ? getCategoryDisplayLabel(activeRoot) : mainCat === 'Semua' ? 'Semua' : mainCat,
        mainCat !== 'Semua',
        false,
        roots,
        mainCat,
        countMap.rootCounts,
        handleSelectMain,
        `Semua Kategori (${roots.length})`,
        'Cari main kategori...'
      )}

      {renderDropdown(
        'sub',
        'Sub',
        activeSub ? getCategoryDisplayLabel(activeSub) : subCat === 'Semua' ? 'Semua' : subCat,
        subCat !== 'Semua',
        mainCat === 'Semua' || subs.length === 0,
        subs,
        subCat,
        countMap.subCounts,
        handleSelectSub,
        `Semua Sub (${subs.length})`,
        'Cari sub kategori...'
      )}

      {renderDropdown(
        'subsub',
        'Sub-Sub',
        activeLeaf ? getCategoryDisplayLabel(activeLeaf) : subSubCat === 'Semua' ? 'Semua' : subSubCat,
        subSubCat !== 'Semua',
        subCat === 'Semua' || subSubs.length === 0,
        subSubs,
        subSubCat,
        countMap.leafCounts,
        handleSelectSubSub,
        `Semua Sub-Sub (${subSubs.length})`,
        'Cari sub-sub kategori...'
      )}

      {hasSelection && onResetAll && (
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onResetAll();
          }}
          className="h-8 px-2.5 rounded-full text-[11px] font-medium text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated inline-flex items-center gap-1 cursor-pointer transition-colors"
        >
          <X className="w-3 h-3" />
          <span>Reset</span>
        </button>
      )}
    </div>
  );
}

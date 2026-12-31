import { useMemo, useState, type FormEvent } from 'react';
import { Plus, Trash2, Eye, EyeOff, Search, Database } from 'lucide-react';
import {
  countCategoryNodesByLevel,
  getCategoryDisplayLabel,
  getChildCategories,
  getRootCategories,
} from '../../lib/categories';
import type { CategoryNode } from '../../types';

interface CategoryManagerPanelProps {
  categories: CategoryNode[];
  onCreate: (payload: { name: string; parentId: string | null }) => Promise<void>;
  onToggleActive: (id: string, isActive: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSeedDefaults?: () => Promise<void>;
}

export function CategoryManagerPanel({
  categories,
  onCreate,
  onToggleActive,
  onDelete,
  onSeedDefaults,
}: CategoryManagerPanelProps) {
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [parentId, setParentId] = useState<string>('');
  const [seeding, setSeeding] = useState(false);

  const roots = useMemo(() => getRootCategories(categories, true), [categories]);
  const level2Options = useMemo(
    () => categories.filter((c) => c.level === 2).sort((a, b) => a.name.localeCompare(b.name, 'id')),
    [categories]
  );

  const counts = useMemo(() => countCategoryNodesByLevel(categories), [categories]);

  const visibleRoots = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return roots;
    const matchNode = (n: CategoryNode) =>
      `${n.name} ${n.labelId || ''} ${n.slug} ${(n.aliases || []).join(' ')}`.toLowerCase().includes(q);
    return roots.filter((r) => {
      if (matchNode(r)) return true;
      const lv2 = getChildCategories(categories, r.id, true);
      return lv2.some((s) => {
        if (matchNode(s)) return true;
        return getChildCategories(categories, s.id, true).some((t) => matchNode(t));
      });
    });
  }, [categories, query, roots]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreate({ name: newName.trim(), parentId: parentId || null });
    setNewName('');
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Add Category Bar */}
      <form
        onSubmit={handleAdd}
        className="bg-surface border border-border-subtle rounded-[10px] p-4 grid grid-cols-1 md:grid-cols-12 gap-2.5"
      >
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nama kategori / subkategori baru..."
          className="md:col-span-5 h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface focus:outline-none focus:border-promo"
        />
        <select
          aria-label="Pilih parent kategori"
          value={parentId}
          onChange={(e) => setParentId(e.target.value)}
          className="md:col-span-4 h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface"
        >
          <option value="">Level 1 — Kategori Utama (Root)</option>
          {roots.map((r) => (
            <option key={r.id} value={r.id}>
              Level 2 di dalam: {r.name}
            </option>
          ))}
          {level2Options.map((s) => {
            const parentName = roots.find((r) => r.id === s.parentId)?.name || '';
            return (
              <option key={s.id} value={s.id}>
                Level 3 di dalam: {parentName} / {s.name}
              </option>
            );
          })}
        </select>
        <button
          type="submit"
          className="md:col-span-3 h-10 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Kategori</span>
        </button>
      </form>

      {/* Search & Seed Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari kategori 3 level..."
            className="w-full h-9 pl-9 pr-3 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
          />
        </div>
        <div className="flex items-center gap-2.5">
          {onSeedDefaults && (
            <button
              type="button"
              disabled={seeding}
              onClick={async () => {
                setSeeding(true);
                try {
                  await onSeedDefaults();
                } finally {
                  setSeeding(false);
                }
              }}
              className="h-8 px-3 rounded-[8px] bg-surface border border-border-subtle hover:border-promo/50 text-[11px] font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5 text-promo" />
              <span>{seeding ? 'Menyinkronkan...' : 'Seed Kategori Bawaan'}</span>
            </button>
          )}
          <span className="text-[11px] font-mono text-on-surface-muted tabular-nums">
            Lv1: {counts.l1} · Lv2: {counts.l2} · Lv3: {counts.l3} ({counts.total} total)
          </span>
        </div>
      </div>

      {/* Tree Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleRoots.map((lv1) => {
          const lv2List = getChildCategories(categories, lv1.id, true);
          return (
            <div
              key={lv1.id}
              className={`bg-surface border rounded-[10px] p-4 flex flex-col gap-3 ${
                lv1.isActive ? 'border-border-subtle' : 'border-border-subtle/50 opacity-65'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-2.5">
                <div className="min-w-0">
                  <h3 className="font-headline text-[14px] font-bold text-on-surface truncate">
                    {getCategoryDisplayLabel(lv1)}
                  </h3>
                  {lv1.labelId && lv1.labelId.toLowerCase() !== lv1.name.toLowerCase() && (
                    <div className="text-[10px] text-on-surface-muted truncate">{lv1.name}</div>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onToggleActive(lv1.id, !lv1.isActive)}
                    aria-label={lv1.isActive ? `Sembunyikan ${lv1.name}` : `Aktifkan ${lv1.name}`}
                    className="p-1.5 rounded-[6px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated cursor-pointer"
                  >
                    {lv1.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDelete(lv1.id)}
                    aria-label={`Hapus ${lv1.name}`}
                    className="p-1.5 rounded-[6px] text-on-surface-muted hover:text-error hover:bg-error-bg/40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {lv2List.length === 0 ? (
                  <p className="text-[11px] text-on-surface-muted">Belum ada subkategori.</p>
                ) : (
                  lv2List.map((lv2) => {
                    const lv3List = getChildCategories(categories, lv2.id, true);
                    return (
                      <div key={lv2.id} className="p-3 rounded-[8px] bg-canvas border border-border-subtle">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-semibold text-promo truncate">
                            {lv2.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => void onDelete(lv2.id)}
                            aria-label={`Hapus ${lv2.name}`}
                            className="p-1 text-on-surface-muted hover:text-error cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        {lv3List.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {lv3List.map((lv3) => (
                              <span
                                key={lv3.id}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[10px] border ${
                                  lv3.isActive
                                    ? 'bg-surface border-border-subtle text-on-surface-muted'
                                    : 'bg-surface/40 border-border-subtle/40 text-on-surface-muted/50 line-through'
                                }`}
                              >
                                <span>{lv3.name}</span>
                                <button
                                  type="button"
                                  onClick={() => void onToggleActive(lv3.id, !lv3.isActive)}
                                  aria-label={lv3.isActive ? `Sembunyikan ${lv3.name}` : `Aktifkan ${lv3.name}`}
                                  className="hover:text-on-surface cursor-pointer"
                                >
                                  {lv3.isActive ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onDelete(lv3.id)}
                                  aria-label={`Hapus ${lv3.name}`}
                                  className="hover:text-error cursor-pointer"
                                >
                                  <Trash2 className="w-2.5 h-2.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

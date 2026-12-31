import { useMemo, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Code2,
  Download,
  FileJson,
  FileSpreadsheet,
  History,
  Play,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { SmartImage } from '../ui/SmartImage';
import { downloadTextFile } from '../../data/store';
import { getChildCategories, getRootCategories } from '../../lib/categories';
import { formatIDR } from '../../lib/format';
import { analyzeRawImportInput, IMPORT_TEMPLATES } from '../../lib/import-engine';
import type {
  CategoryNode,
  ContentItem,
  ImportHistoryRecord,
  ImportPreviewResult,
  ImportSection,
  KeywordItem,
  ProductItem,
} from '../../types';

interface BulkImportPanelProps {
  categories: CategoryNode[];
  importHistory: ImportHistoryRecord[];
  syncVersion: number;
  onJumpToCategories: () => void;
  onImport: (payload: {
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
  }) => Promise<{
    preview?: ImportPreviewResult;
    record?: ImportHistoryRecord;
    error?: string;
  }>;
}

type DatePresetMode = 'auto' | 'today' | '7d' | '15d' | '30d' | 'single' | 'range';

function isoOffsetDays(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const SECTION_LABELS: Record<ImportSection, string> = {
  content: 'Konten Trending',
  products: 'Produk Trending',
  keywords: 'Keyword Volume',
};

export function BulkImportPanel({
  categories,
  importHistory,
  syncVersion,
  onJumpToCategories,
  onImport,
}: BulkImportPanelProps) {
  const [sourceName, setSourceName] = useState('');
  const [sectionMode, setSectionMode] = useState<'auto' | ImportSection>('auto');
  const [rawInput, setRawInput] = useState('');
  const [enrich, setEnrich] = useState(true);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [savedRecord, setSavedRecord] = useState<ImportHistoryRecord | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSchema, setShowSchema] = useState(false);

  // Batch 3-level category selectors derived from real workspace categories
  const [selectedRootId, setSelectedRootId] = useState('');
  const [selectedSubId, setSelectedSubId] = useState('');
  const [selectedSubSubId, setSelectedSubSubId] = useState('');
  const [customCategory, setCustomCategory] = useState('');

  // Batch date / date-range selector matching User Workspace filters (default: auto — never stamp fake dates)
  const [dateMode, setDateMode] = useState<DatePresetMode>('auto');
  const [singleDate, setSingleDate] = useState<string>(() => isoOffsetDays(0));
  const [rangeFrom, setRangeFrom] = useState<string>(() => isoOffsetDays(-6));
  const [rangeTo, setRangeTo] = useState<string>(() => isoOffsetDays(0));
  const [overwriteDates, setOverwriteDates] = useState(false);

  const rootCats = useMemo(() => getRootCategories(categories, false), [categories]);
  const subCats = useMemo(
    () => (selectedRootId ? getChildCategories(categories, selectedRootId, false) : []),
    [categories, selectedRootId]
  );
  const subSubCats = useMemo(
    () => (selectedSubId ? getChildCategories(categories, selectedSubId, false) : []),
    [categories, selectedSubId]
  );

  const liveAnalysis = useMemo(() => {
    if (!rawInput.trim()) return null;
    return analyzeRawImportInput(rawInput);
  }, [rawInput]);

  const effectiveSection: ImportSection =
    sectionMode === 'auto' ? liveAnalysis?.suggestedSection || 'content' : sectionMode;

  const currentStep = savedRecord ? 4 : preview ? 3 : busy ? 2 : 1;

  const buildBatchCategory = (): { cat?: string; subcat?: string; subsubcat?: string } | undefined => {
    const custom = customCategory.trim();
    const rootName = rootCats.find((c) => c.id === selectedRootId)?.name;
    const subName = subCats.find((c) => c.id === selectedSubId)?.name;
    const subSubName = subSubCats.find((c) => c.id === selectedSubSubId)?.name;
    const cat = custom || rootName || undefined;
    const subcat = subName || undefined;
    const subsubcat = subSubName || undefined;
    if (!cat && !subcat && !subsubcat) return undefined;
    return { cat, subcat, subsubcat };
  };

  const buildBatchDate = () => {
    if (dateMode === 'auto') return undefined;
    if (dateMode === 'today') {
      return { mode: 'single' as const, date: isoOffsetDays(0), overwrite: overwriteDates };
    }
    if (dateMode === 'single') {
      return { mode: 'single' as const, date: singleDate, overwrite: overwriteDates };
    }
    if (dateMode === '7d') {
      return { mode: 'range' as const, fromDate: isoOffsetDays(-6), toDate: isoOffsetDays(0), overwrite: overwriteDates };
    }
    if (dateMode === '15d') {
      return { mode: 'range' as const, fromDate: isoOffsetDays(-14), toDate: isoOffsetDays(0), overwrite: overwriteDates };
    }
    if (dateMode === '30d') {
      return { mode: 'range' as const, fromDate: isoOffsetDays(-29), toDate: isoOffsetDays(0), overwrite: overwriteDates };
    }
    return { mode: 'range' as const, fromDate: rangeFrom, toDate: rangeTo, overwrite: overwriteDates };
  };

  const applyDatePreset = (preset: DatePresetMode) => {
    setDateMode(preset);
    if (preset === 'today') setSingleDate(isoOffsetDays(0));
    if (preset === '7d') {
      setRangeFrom(isoOffsetDays(-6));
      setRangeTo(isoOffsetDays(0));
    }
    if (preset === '15d') {
      setRangeFrom(isoOffsetDays(-14));
      setRangeTo(isoOffsetDays(0));
    }
    if (preset === '30d') {
      setRangeFrom(isoOffsetDays(-29));
      setRangeTo(isoOffsetDays(0));
    }
    if (preset !== 'auto') setOverwriteDates(true);
    setPreview(null);
  };

  const buildDatedTemplate = (target: ImportSection, format: 'json' | 'csv', use7d: boolean) => {
    const start = use7d ? isoOffsetDays(-6) : isoOffsetDays(0);
    const end = isoOffsetDays(0);
    if (format === 'csv') {
      if (target === 'content') {
        return [
          'video_id,judul,produk,kreator,handle,kategori,harga,terjual,views,tanggal',
          `7713195567999913236,"Contoh konten trending terbaru",Serum Niacinamide,Kreator Demo,@kreatordemo,Kecantikan & Perawatan Diri,59000,4250,685000,${end}`,
          `7711921932425399573,"Contoh konten 7 hari lalu",Serum Niacinamide,Kreator Demo,@kreatordemo,Kecantikan & Perawatan Diri,59000,2280,420000,${start}`,
        ].join('\n');
      }
      if (target === 'products') {
        return [
          'product_id,nama_produk,toko,kategori,subkategori,harga,komisi,terjual_7h,tanggal',
          `1729645259941972446,"Produk terlaris terbaru",Official Store,Kecantikan & Perawatan Diri,Perawatan Wajah,103080,6,22885,${end}`,
          `1731587012500817062,"Produk periode 7 hari lalu",Official Store,Kecantikan & Perawatan Diri,Perawatan Wajah,38490,3,13739,${start}`,
        ].join('\n');
      }
      return [
        'keyword,kategori,subkategori,volume,penjualan,growth,kompetisi,tanggal',
        `"serum niacinamide lokal",Kecantikan & Perawatan Diri,Perawatan Wajah,185000,12400,42.5,Medium,${end}`,
        `"tws gaming murah",Elektronik,Audio & Earphone,98000,5200,31.2,Low,${start}`,
      ].join('\n');
    }
    const base = JSON.parse(IMPORT_TEMPLATES[target].json) as Array<Record<string, unknown>>;
    const stamped = base.map((row, idx) => ({
      ...row,
      publishedAt: idx === 0 ? end : start,
    }));
    return JSON.stringify(stamped, null, 2);
  };

  const activeDateSummary =
    dateMode === 'auto'
      ? 'Otomatis (pakai tanggal di file/JSON atau hari ini)'
      : dateMode === 'today'
      ? `Tanggal tunggal: ${isoOffsetDays(0)}`
      : dateMode === 'single'
      ? `Tanggal tunggal: ${singleDate}`
      : `Rentang: ${rangeFrom} s/d ${rangeTo} (terbaru → terlama)`;

  const handleReset = () => {
    setSourceName('');
    setSectionMode('auto');
    setRawInput('');
    setPreview(null);
    setSavedRecord(null);
    setError('');
    setSelectedRootId('');
    setSelectedSubId('');
    setSelectedSubSubId('');
    setCustomCategory('');
    setDateMode('auto');
    setSingleDate(isoOffsetDays(0));
    setRangeFrom(isoOffsetDays(-6));
    setRangeTo(isoOffsetDays(0));
    setOverwriteDates(false);
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!sourceName.trim()) setSourceName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setRawInput(String(reader.result || ''));
      setPreview(null);
      setSavedRecord(null);
      setError('');
    };
    reader.readAsText(file);
  };

  const handleDryRun = async () => {
    setBusy(true);
    setError('');
    setSavedRecord(null);
    try {
      const res = await onImport({
        section: effectiveSection,
        forceSection: sectionMode !== 'auto',
        rawInput,
        dryRun: true,
        enrich,
        batchCategory: buildBatchCategory(),
        batchDate: buildBatchDate(),
      });
      if (res.error) {
        setError(res.error);
        setPreview(null);
      } else if (res.preview) {
        setPreview(res.preview);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await onImport({
        section: effectiveSection,
        forceSection: sectionMode !== 'auto',
        rawInput,
        dryRun: false,
        enrich,
        batchCategory: buildBatchCategory(),
        batchDate: buildBatchDate(),
      });
      if (res.error) {
        setError(res.error);
      } else {
        setRawInput('');
        setPreview(null);
        setSavedRecord(res.record || null);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadFailedReport = (fmt: 'csv' | 'json') => {
    if (!preview) return;
    const failedRows = (preview.rowOutcomes || []).filter((o) => o.outcome === 'invalid');
    const issues = preview.issues.filter((i) => i.severity === 'error');
    const stamp = new Date().toISOString().slice(0, 10);
    if (fmt === 'json') {
      downloadTextFile(
        `laporan-impor-gagal-${stamp}.json`,
        JSON.stringify({ exportedAt: new Date().toISOString(), failedRows, issues }, null, 2),
        'application/json;charset=utf-8'
      );
      return;
    }
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      'rowIndex,section,entityId,outcome,sourcePath,reason',
      ...failedRows.map((r) =>
        [r.rowIndex, r.section, r.entityId || '', r.outcome, r.sourcePath || '', r.reason || ''].map(esc).join(',')
      ),
    ];
    downloadTextFile(`laporan-impor-gagal-${stamp}.csv`, lines.join('\n'), 'text/csv;charset=utf-8');
  };

  const steps = [
    { num: 1, title: '1. Tempel / Unggah', sub: 'TSV, CSV, Markdown, JSON' },
    { num: 2, title: '2. Periksa', sub: 'Deteksi skema, section & kategori' },
    { num: 3, title: '3. Tinjau', sub: 'Koreksi anomali & pilih update' },
    { num: 4, title: '4. Simpan', sub: 'Publikasi atomik ke katalog aktif' },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] sm:text-[26px] font-bold tracking-[-0.4px] text-on-canvas">
            Impor Massal
          </h1>
          <p className="text-[12px] text-on-surface-muted mt-0.5">
            Kelola data riset multi-format, deteksi otomatis section &amp; kategori 3 level, dan publikasi ke workspace user.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="h-8 px-3 rounded-full bg-success-bg/70 text-success text-[11px] font-mono font-semibold inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-success" />
            Auto-Sync · v{syncVersion}
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="h-8 px-3 rounded-[8px] bg-surface border border-border-subtle hover:bg-surface-elevated text-[12px] font-medium text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* 4-Step Wizard Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {steps.map((s) => {
          const isCurrent = currentStep === s.num;
          const isDone = currentStep > s.num;
          return (
            <div
              key={s.num}
              className={`rounded-[10px] border p-3 transition-colors ${
                isCurrent
                  ? 'border-promo bg-promo-container/35'
                  : isDone
                  ? 'border-success/40 bg-success-bg/20'
                  : 'border-border-subtle bg-surface'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`w-5 h-5 rounded-full text-[10px] font-bold inline-flex items-center justify-center shrink-0 ${
                    isCurrent
                      ? 'bg-promo-solid text-on-promo-solid'
                      : isDone
                      ? 'bg-success text-canvas'
                      : 'bg-surface-elevated text-on-surface-muted'
                  }`}
                >
                  {isDone ? '✓' : s.num}
                </span>
                <span className={`text-[12px] font-bold truncate ${isCurrent ? 'text-promo' : 'text-on-surface'}`}>
                  {s.title}
                </span>
              </div>
              <div className="text-[10px] text-on-surface-muted mt-1 truncate">{s.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Main Unified Importer Card */}
      <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-headline text-[16px] font-bold text-on-surface">
              Satu Pintu Impor Massal Multi-Format
            </h2>
            <p className="text-[12px] text-on-surface-muted mt-0.5">
              Tempel JSON datar/terkelompok, tabel Markdown, CSV/TSV, atau unggah file sekali. ID 19-digit dan kolom Indonesia/Inggris terdeteksi otomatis.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSectionMode('content');
                applyDatePreset('7d');
                setRawInput(buildDatedTemplate('content', 'json', true));
                setPreview(null);
                setSavedRecord(null);
                setError('');
              }}
              className="h-8 px-2.5 rounded-[8px] bg-promo-container text-promo border border-promo/30 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Template JSON 7 Hari</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const target = effectiveSection;
                applyDatePreset('7d');
                setRawInput(buildDatedTemplate(target, 'csv', true));
                setPreview(null);
                setSavedRecord(null);
                setError('');
              }}
              className="h-8 px-2.5 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-[11px] font-medium text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-success" />
              <span>Template CSV 7 Hari</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSchema((s) => !s)}
              className={`h-8 px-2.5 rounded-[8px] text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                showSchema ? 'bg-promo-container text-promo' : 'bg-surface-elevated hover:bg-surface-hover text-on-surface'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Skema</span>
            </button>
          </div>
        </div>

        {/* 3-col Metadata Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="imp-source-name" className="text-[11px] font-medium text-on-surface-muted">
              Nama Sumber Data
            </label>
            <input
              id="imp-source-name"
              type="text"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder="contoh: Kalodata / FastMoss / Export JSON"
              className="h-9 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="imp-section-mode" className="text-[11px] font-medium text-on-surface-muted">
              Mode Deteksi Section
            </label>
            <select
              id="imp-section-mode"
              value={sectionMode}
              onChange={(e) => {
                setSectionMode(e.target.value as 'auto' | ImportSection);
                setPreview(null);
              }}
              className="h-9 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
            >
              <option value="auto">Auto-Detek Semua Section</option>
              <option value="content">Konten Trending</option>
              <option value="products">Produk Trending</option>
              <option value="keywords">Keyword Volume</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-on-surface-muted">
              Unggah File (.csv, .tsv, .json, .md · maks. 5MB)
            </span>
            <label className="h-9 px-3 rounded-[8px] bg-canvas border border-border-subtle hover:border-promo/50 text-[12px] text-on-surface inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5 text-promo" />
              <span>Pilih File Tabel / JSON...</span>
              <input
                type="file"
                accept=".json,.jsonl,.csv,.tsv,.md,.txt"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* Batch 3-Level Category Selector */}
        <div className="p-3.5 rounded-[10px] bg-canvas/80 border border-border-subtle flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-on-surface">
              Kategori batch 3 Level (default untuk seluruh baris)
            </span>
            <button
              type="button"
              onClick={onJumpToCategories}
              className="text-[11px] font-semibold text-promo hover:underline cursor-pointer"
            >
              + Kelola Pohon Kategori
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <select
              aria-label="Main Kategori"
              value={selectedRootId}
              onChange={(e) => {
                setSelectedRootId(e.target.value);
                setSelectedSubId('');
                setSelectedSubSubId('');
              }}
              className="h-9 px-2.5 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface"
            >
              <option value="">Otomatis dari data</option>
              {rootCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Sub-Kategori"
              value={selectedSubId}
              disabled={!selectedRootId}
              onChange={(e) => {
                setSelectedSubId(e.target.value);
                setSelectedSubSubId('');
              }}
              className="h-9 px-2.5 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface disabled:opacity-50"
            >
              <option value="">Sub-Kategori (opsional)</option>
              {subCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Sub-Sub-Kategori"
              value={selectedSubSubId}
              disabled={!selectedSubId}
              onChange={(e) => setSelectedSubSubId(e.target.value)}
              className="h-9 px-2.5 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface disabled:opacity-50"
            >
              <option value="">Sub-Sub-Kategori (opsional)</option>
              {subSubCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              placeholder="Atau kategori baru (cth: Kriya)"
              className="h-9 px-2.5 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
            />
          </div>
          <div className="text-[10px] text-on-surface-muted">
            Prioritas kategori: kategori baru manual &gt; pilihan batch 3-level di atas &gt; kolom kategori di dalam file/JSON.
          </div>
        </div>

        {/* Batch Date / Date Range Selector */}
        <div className="p-3.5 rounded-[10px] bg-canvas/80 border border-border-subtle flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-on-surface inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-promo" />
              <span>Tanggal / Rentang Tanggal Data (sinkron filter user)</span>
            </span>
            <span className="text-[10px] font-mono text-promo">{activeDateSummary}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'auto', label: 'Otomatis' },
                { id: 'today', label: 'Hari Ini' },
                { id: '7d', label: '7 Hari Terakhir' },
                { id: '15d', label: '15 Hari Terakhir' },
                { id: '30d', label: '30 Hari Terakhir' },
                { id: 'single', label: 'Tanggal Tunggal' },
                { id: 'range', label: 'Custom Range' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => applyDatePreset(opt.id)}
                className={`h-7 px-2.5 rounded-[6px] text-[11px] font-medium cursor-pointer transition-colors ${
                  dateMode === opt.id
                    ? 'bg-promo-container text-promo border border-promo/40 font-semibold'
                    : 'bg-surface border border-border-subtle text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {dateMode === 'single' && (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="imp-single-date" className="text-[11px] text-on-surface-muted">
                Pilih Tanggal:
              </label>
              <input
                id="imp-single-date"
                type="date"
                value={singleDate}
                onChange={(e) => {
                  setSingleDate(e.target.value);
                  setPreview(null);
                }}
                className="h-8 px-2.5 rounded-[6px] bg-surface border border-border-subtle text-[12px] text-on-surface font-mono"
              />
            </div>
          )}

          {dateMode === 'range' && (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="imp-range-from" className="text-[11px] text-on-surface-muted">
                Dari:
              </label>
              <input
                id="imp-range-from"
                type="date"
                value={rangeFrom}
                onChange={(e) => {
                  setRangeFrom(e.target.value);
                  setPreview(null);
                }}
                className="h-8 px-2.5 rounded-[6px] bg-surface border border-border-subtle text-[12px] text-on-surface font-mono"
              />
              <span className="text-[11px] text-on-surface-muted">s/d</span>
              <input
                id="imp-range-to"
                type="date"
                value={rangeTo}
                onChange={(e) => {
                  setRangeTo(e.target.value);
                  setPreview(null);
                }}
                className="h-8 px-2.5 rounded-[6px] bg-surface border border-border-subtle text-[12px] text-on-surface font-mono"
              />
            </div>
          )}

          {dateMode !== 'auto' && (
            <label className="inline-flex items-center gap-2 text-[11px] text-on-surface-muted cursor-pointer select-none">
              <input
                type="checkbox"
                checked={overwriteDates}
                onChange={(e) => {
                  setOverwriteDates(e.target.checked);
                  setPreview(null);
                }}
                className="w-3.5 h-3.5 accent-[#F4A261] rounded cursor-pointer"
              />
              <span>
                Timpa tanggal yang sudah ada di file/JSON (jika tidak dicentang, hanya mengisi baris tanpa tanggal)
              </span>
            </label>
          )}
          <div className="text-[10px] text-on-surface-muted">
            Hasil impor otomatis diurutkan: <strong className="text-on-surface">tanggal terbaru paling atas</strong>, lalu <strong className="text-on-surface">sales tertinggi paling atas</strong>.
          </div>
        </div>

        {/* Textarea */}
        <label htmlFor="bulk-import-input" className="sr-only">
          Area input data JSON atau CSV untuk impor massal
        </label>
        <textarea
          id="bulk-import-input"
          value={rawInput}
          onChange={(e) => {
            setRawInput(e.target.value);
            if (preview) setPreview(null);
            if (savedRecord) setSavedRecord(null);
            if (error) setError('');
          }}
          rows={9}
          spellCheck={false}
          placeholder="Tempel JSON datar/terkelompok (ID 19-digit aman), tabel Markdown, salinan Excel/Sheets (TSV), CSV koma/titik koma, atau JSONL di sini..."
          className="w-full p-3.5 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] leading-relaxed text-on-surface focus:outline-none focus:border-promo"
        />

        {showSchema && (
          <div className="p-3.5 rounded-[8px] bg-canvas border border-border-subtle flex flex-col gap-2">
            <div className="text-[11px] font-semibold text-promo uppercase tracking-wider">
              Skema JSON Ideal ({SECTION_LABELS[effectiveSection]})
            </div>
            <pre className="text-[11px] font-mono text-on-surface-muted overflow-x-auto leading-relaxed">
              {IMPORT_TEMPLATES[effectiveSection].json}
            </pre>
          </div>
        )}

        {liveAnalysis?.ok && (
          <div className="px-3.5 py-2.5 rounded-[8px] bg-surface-elevated/70 border border-border-subtle flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-center gap-2 min-w-0">
              <Wand2 className="w-3.5 h-3.5 text-promo shrink-0" />
              <span className="text-on-surface">
                Terdeteksi <strong className="font-mono uppercase">{liveAnalysis.format}</strong> ·{' '}
                <strong className="tabular-nums">{liveAnalysis.rowCount}</strong> baris · Tujuan:{' '}
                <strong className="text-promo">{SECTION_LABELS[effectiveSection]}</strong>
              </span>
            </div>
            {sectionMode !== 'auto' && liveAnalysis.suggestedSection !== sectionMode && (
              <button
                type="button"
                onClick={() => {
                  setSectionMode(liveAnalysis.suggestedSection);
                  setPreview(null);
                }}
                className="px-2.5 py-1 rounded-[6px] bg-promo-container text-promo border border-promo/30 text-[11px] font-semibold cursor-pointer"
              >
                Gunakan {SECTION_LABELS[liveAnalysis.suggestedSection]}
              </button>
            )}
          </div>
        )}

        {error && (
          <div className="px-3.5 py-2.5 rounded-[8px] bg-error-bg text-error text-[12px] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {savedRecord && (
          <div className="px-4 py-3 rounded-[8px] bg-success-bg/70 border border-success/30 text-success text-[12px] flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Berhasil dipublikasikan ke <strong>{SECTION_LABELS[savedRecord.section]}</strong>: {savedRecord.summary}
              </span>
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-border-subtle">
          <div className="flex flex-col gap-1">
            {effectiveSection !== 'keywords' && (
              <label className="inline-flex items-center gap-2 text-[12px] text-on-surface cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enrich}
                  onChange={(e) => setEnrich(e.target.checked)}
                  className="w-4 h-4 accent-[#F4A261] rounded cursor-pointer"
                />
                <Sparkles className="w-3.5 h-3.5 text-promo shrink-0" />
                <span>Auto-render metadata, harga &amp; thumbnail dari URL</span>
              </label>
            )}
            <span className="text-[10px] text-on-surface-muted">
              Tahap Periksa TIDAK mengubah katalog aktif sampai Anda meninjau hasil deteksi dan menekan Simpan.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !rawInput.trim()}
              onClick={() => void handleDryRun()}
              className="h-9 px-3.5 rounded-[8px] bg-surface-elevated border border-border-subtle hover:bg-surface-hover text-[12px] font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5 text-promo" />
              <span>{busy ? 'Menganalisis...' : 'Periksa & Analisis Data'}</span>
            </button>
            <button
              type="button"
              disabled={busy || !rawInput.trim()}
              onClick={() => void handleCommit()}
              className="h-9 px-4 rounded-[8px] bg-promo-solid text-on-promo-solid text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{busy ? 'Menyimpan...' : 'Impor ke Katalog Live'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Dry-run preview panel */}
      {preview && (
        <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Hasil Tinjau ({preview.format.toUpperCase()})
              </h3>
              <p className="text-[12px] text-on-surface-muted mt-0.5">
                {preview.validCount} valid dari {preview.totalRows} baris
                {preview.sectionCounts ? (
                  <>
                    {' '}· Konten <strong className="text-on-surface">{preview.sectionCounts.content}</strong>
                    {' '}· Produk <strong className="text-on-surface">{preview.sectionCounts.products}</strong>
                    {' '}· Keyword <strong className="text-on-surface">{preview.sectionCounts.keywords}</strong>
                  </>
                ) : null}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded-[5px] bg-success-bg/70 text-success">
                  Baru: {preview.insertedCount ?? 0}
                </span>
                <span className="px-2 py-0.5 rounded-[5px] bg-surface-elevated text-on-surface">
                  Update: {preview.updatedCount ?? 0}
                </span>
                {(preview.duplicateVideoCount ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded-[5px] bg-warning-bg text-warning">
                    Duplikat Video: {preview.duplicateVideoCount}
                  </span>
                )}
                {(preview.mergedLinksCount ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded-[5px] bg-promo-container text-promo">
                    Link Produk Digabung: {preview.mergedLinksCount}
                  </span>
                )}
                {preview.errorCount > 0 && (
                  <span className="px-2 py-0.5 rounded-[5px] bg-error-bg text-error">
                    Invalid: {preview.errorCount}
                  </span>
                )}
                {preview.enrichedCount ? (
                  <span className="px-2 py-0.5 rounded-[5px] bg-promo-container text-promo">
                    Antre Cek: {preview.enrichedCount}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {preview.errorCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => handleDownloadFailedReport('csv')}
                    className="h-9 px-3 rounded-[8px] bg-canvas border border-error/40 text-error text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-error-bg/40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Gagal (CSV)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadFailedReport('json')}
                    className="h-9 px-3 rounded-[8px] bg-canvas border border-error/40 text-error text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-error-bg/40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Gagal (JSON)</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void handleCommit()}
                disabled={busy || preview.validCount === 0}
                className="h-9 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Konfirmasi &amp; Simpan {preview.validCount} Baris</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {preview.mappings.map((m) => (
              <span
                key={m.sourceHeader}
                className={`px-2 py-1 rounded-[6px] text-[11px] font-mono border ${
                  m.confidence === 'unmapped'
                    ? 'bg-canvas border-border-subtle text-on-surface-muted'
                    : 'bg-success-bg/50 border-success/30 text-success'
                }`}
              >
                {m.sourceHeader} → {m.targetField ?? 'abaikan'}
              </span>
            ))}
          </div>

          {preview.issues.length > 0 && (
            <div className="max-h-[150px] overflow-y-auto flex flex-col gap-1">
              {preview.issues.slice(0, 16).map((iss, idx) => (
                <div
                  key={`${iss.rowIndex}-${idx}`}
                  className={`px-3 py-1.5 rounded-[6px] text-[12px] font-mono ${
                    iss.severity === 'error' ? 'bg-error-bg text-error' : 'bg-warning-bg text-warning'
                  }`}
                >
                  Baris {iss.rowIndex} [{iss.field}]: {iss.message}
                </div>
              ))}
            </div>
          )}

          {preview.previewRows.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {preview.previewRows.map((row, i) => {
                const rowSec = (row.__section as ImportSection | undefined) || preview.section;
                const isProd = rowSec === 'products';
                const isContent = rowSec === 'content';
                const p = row as unknown as ProductItem;
                const c = row as unknown as ContentItem;
                const k = row as unknown as KeywordItem;
                const title = isProd
                  ? p.name || `ID Produk ${p.id}`
                  : isContent
                  ? c.title || `ID Video ${c.id}`
                  : k.kw || `Keyword ${k.id}`;
                const thumb = isProd ? p.thumb : isContent ? c.thumb : k.thumb;
                const catPath = (rowObj: { cat?: string; subcat?: string; subsubcat?: string }) =>
                  [rowObj.cat, rowObj.subcat, rowObj.subsubcat]
                    .filter((x) => x && x !== 'Umum')
                    .join(' › ');
                const sub = isProd
                  ? `${catPath(p)} · Komisi ${p.commPct > 0 ? `${p.commPct}%` : '—'}`
                  : isContent
                  ? `${catPath(c)} · ${c.handle || 'Menunggu cek'}`
                  : `${catPath(k)} · Vol ${k.vol > 0 ? k.vol.toLocaleString('id-ID') : '—'}`;
                const metric = isProd
                  ? p.priceIdr > 0
                    ? formatIDR(p.priceIdr)
                    : '—'
                  : isContent
                  ? c.priceIdr > 0
                    ? formatIDR(c.priceIdr)
                    : '—'
                  : k.growth !== 0
                  ? `${k.growth > 0 ? '+' : ''}${k.growth}%`
                  : '—';
                const rowDate = (isProd ? p.publishedAt : isContent ? c.publishedAt : k.publishedAt) || '—';
                return (
                  <div
                    key={`${rowSec}-${title}-${i}`}
                    className="p-2.5 rounded-[8px] bg-canvas border border-border-subtle flex items-center gap-3"
                  >
                    <div className="w-12 h-12 rounded-[8px] overflow-hidden bg-surface-elevated shrink-0">
                      <SmartImage src={thumb} alt={title} fallbackLabel={title} className="w-full h-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded-[4px] bg-surface-elevated text-[9px] font-mono uppercase text-promo shrink-0">
                          {rowSec === 'content' ? 'Konten' : rowSec === 'products' ? 'Produk' : 'Keyword'}
                        </span>
                        <div className="text-[12px] font-semibold text-on-surface truncate">{title}</div>
                      </div>
                      <div className="text-[11px] text-on-surface-muted truncate mt-0.5">{sub}</div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <span className="text-[11px] font-mono font-bold text-promo">{metric}</span>
                        <span className="text-[10px] font-mono text-on-surface-muted">{rowDate}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Riwayat Impor Massal */}
      <section className="bg-surface border border-border-subtle rounded-[12px] p-5 flex flex-col gap-3">
        <h2 className="font-headline text-[15px] font-bold text-on-surface inline-flex items-center gap-2">
          <History className="w-4 h-4 text-promo" />
          <span>Riwayat Impor Massal</span>
        </h2>
        {importHistory.length === 0 ? (
          <div className="py-6 text-center text-[12px] text-on-surface-muted">
            Belum ada riwayat impor massal tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-border-subtle text-[11px] text-on-surface-muted">
                  <th className="py-2 pr-3">Modul</th>
                  <th className="py-2 px-3">Format</th>
                  <th className="py-2 px-3">Ringkasan</th>
                  <th className="py-2 px-3 text-right">Total</th>
                  <th className="py-2 pl-3 text-right">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {importHistory.slice(0, 8).map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 pr-3 font-semibold text-on-surface">
                      {SECTION_LABELS[h.section]}
                    </td>
                    <td className="py-2.5 px-3 font-mono uppercase text-[11px] text-promo">
                      {h.format}
                    </td>
                    <td className="py-2.5 px-3 text-on-surface-muted">{h.summary}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-success">
                      +{h.inserted + h.updated}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono text-[11px] text-on-surface-muted whitespace-nowrap">
                      {new Date(h.createdAt).toLocaleDateString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

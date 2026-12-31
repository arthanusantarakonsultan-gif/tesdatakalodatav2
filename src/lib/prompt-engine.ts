import type { CategoryNode, PromptDataType } from '../types.ts';

export const PROMPT_PLACEHOLDERS = ['{KATEGORI}', '{HARI}', '{JUMLAH}', '{TANGGAL}'] as const;

export const DEFAULT_PROMPT_TEMPLATES: Record<
  PromptDataType,
  { name: string; body: string }
> = {
  konten_trending: {
    name: 'Konten Trending (Bawaan)',
    body: `Berikan data video trending kategori {KATEGORI} dalam {HARI} hari terakhir (dihitung dari {TANGGAL}), sebanyak {JUMLAH} video, urut dari total sales tertinggi. Pasar Indonesia. Data nyata saja, jangan mengarang. Jika data tidak ada isi null. Jika tidak bisa mengakses data nyata, keluarkan []. Tanpa duplikat. Output hanya JSON valid berupa array JSON, tanpa teks lain. Tiap objek berisi: video_id (string), total_sales, gmv (rupiah), product_id (string, dari link produk), komisi_persen, estimasi_komisi (rupiah).
Format tiap objek:
{"video_id":"<string>","total_sales":<angka|null>,"gmv":<angka|null>,"product_id":"<string|null>","komisi_persen":<angka|null>,"estimasi_komisi":<angka|null>}`,
  },
  produk_trending: {
    name: 'Produk Trending (Bawaan)',
    body: `Berikan data produk trending kategori {KATEGORI} dalam {HARI} hari terakhir (dihitung dari {TANGGAL}), sebanyak {JUMLAH} produk, urut dari total sales tertinggi. Pasar Indonesia. Data nyata saja, jangan mengarang. Jika data tidak ada isi null. Jika tidak bisa mengakses data nyata, keluarkan []. Tanpa duplikat. Output hanya JSON valid berupa array JSON, tanpa teks lain. Tiap objek berisi: product_id (string angka dari link produk), harga_produk_idr, komisi_persen, komisi_idr, total_sales, gmv_idr.
Format tiap objek:
{"product_id":"<string>","harga_produk_idr":<angka|null>,"komisi_persen":<angka|null>,"komisi_idr":<angka|null>,"total_sales":<angka|null>,"gmv_idr":<angka|null>}`,
  },
  keyword_volume: {
    name: 'Keyword Volume (Bawaan)',
    body: `Berikan data keyword volume kategori {KATEGORI} dalam {HARI} hari terakhir (dihitung dari {TANGGAL}), urut dari volume pencarian tertinggi. Jumlah keyword ditentukan sendiri sesuai data yang tersedia. Pasar Indonesia. Data nyata saja, jangan mengarang. Jika data tidak ada isi null. Jika tidak bisa mengakses data nyata, keluarkan []. Tanpa duplikat. Output hanya JSON valid berupa array JSON, tanpa teks lain. Tiap objek berisi: keyword, est_search_volume, growth_persen, competition (Low, Medium, atau High), content_count.`,
  },
};

export function getTodayJakartaIso(date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function buildCategoryPathLabel(
  nodes: CategoryNode[],
  categoryId: string
): string {
  const map = new Map(nodes.map((n) => [n.id, n]));
  const parts: string[] = [];
  let cur = map.get(categoryId);
  let guard = 0;
  while (cur && guard < 5) {
    parts.unshift(cur.name);
    cur = cur.parentId ? map.get(cur.parentId) : undefined;
    guard++;
  }
  return parts.join(' > ') || categoryId;
}

export function getCategoryPlaceholderValue(
  nodes: CategoryNode[],
  categoryId: string
): string {
  const node = nodes.find((n) => n.id === categoryId);
  if (node?.source_url && node.source_url.trim()) {
    return node.source_url.trim();
  }
  return buildCategoryPathLabel(nodes, categoryId);
}

export function renderPromptTemplate(params: {
  body: string;
  kategori: string;
  hari: number;
  jumlah?: number | null;
  tanggal?: string;
}): { text: string; unresolved: string[] } {
  const tanggal = params.tanggal || getTodayJakartaIso();
  const text = params.body
    .replaceAll('{KATEGORI}', params.kategori.trim())
    .replaceAll('{HARI}', String(params.hari))
    .replaceAll('{JUMLAH}', params.jumlah !== undefined && params.jumlah !== null ? String(params.jumlah) : '')
    .replaceAll('{TANGGAL}', tanggal);

  const unresolved = PROMPT_PLACEHOLDERS.filter((p) => text.includes(p));
  return { text, unresolved };
}

export function validateTemplateBody(
  type: PromptDataType,
  body: string
): { ok: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const trimmed = body.trim();
  if (!trimmed) errors.push('Isi template tidak boleh kosong.');
  if (!trimmed.includes('{KATEGORI}')) warnings.push('Placeholder {KATEGORI} tidak ditemukan.');
  if (!trimmed.includes('{HARI}')) warnings.push('Placeholder {HARI} tidak ditemukan.');
  if (!trimmed.includes('{TANGGAL}')) warnings.push('Placeholder {TANGGAL} tidak ditemukan.');
  if (type !== 'keyword_volume' && !trimmed.includes('{JUMLAH}')) {
    warnings.push('Placeholder {JUMLAH} tidak ditemukan untuk jenis ini.');
  }
  const unknownMatches = trimmed.match(/\{[A-Z0-9_]+\}/g) || [];
  const allowed = new Set<string>(PROMPT_PLACEHOLDERS);
  for (const m of unknownMatches) {
    if (!allowed.has(m)) {
      errors.push(`Placeholder tidak dikenal: ${m}`);
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Quote unquoted long numeric IDs (15-20 digits) in raw JSON text BEFORE JSON.parse
 * so 19-digit TikTok video_id / product_id values NEVER lose IEEE-754 precision.
 */
export function preserveLongNumericIds(raw: string): string {
  return raw.replace(
    /("(?:video_id|product_id|aweme_id|item_id|id)"\s*:\s*)(\d{15,20})(?=\s*[,}\]\n\r]|$)/gi,
    '$1"$2"'
  );
}

function stripOuterNoise(raw: string): string {
  let s = raw.replace(/^\uFEFF/, '').trim();
  // Strip ```json ... ``` markdown fences
  const fenceMatch = s.match(/```(?:json|jsonl|javascript|js)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    s = fenceMatch[1].trim();
  }

  // If valid JSON array exists inside surrounding prose, slice it out
  const firstBracket = s.indexOf('[');
  const lastBracket = s.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    const inside = s.slice(firstBracket, lastBracket + 1);
    const before = s.slice(0, firstBracket).trim();
    const after = s.slice(lastBracket + 1).trim();
    if (before.length > 0 || after.length > 0) {
      // Only slice if outer text isn't itself a JSON object start
      if (!before.startsWith('{')) {
        s = inside;
      }
    }
  }

  // Handle concatenated objects without array brackets: {...} {...} or {...}, {...}
  if (!s.startsWith('[') && s.includes('{') && s.includes('}')) {
    const firstObj = s.indexOf('{');
    const lastObj = s.lastIndexOf('}');
    const objChunk = s.slice(firstObj, lastObj + 1).trim();
    if (/}\s*,?\s*{/.test(objChunk)) {
      s = `[${objChunk.replace(/}\s*{/g, '},{')}]`;
    } else if (objChunk.startsWith('{') && objChunk.endsWith('}')) {
      s = `[${objChunk}]`;
    }
  }

  // Remove trailing commas before } or ]
  s = s.replace(/,\s*([}\]])/g, '$1');
  return s;
}

function locateJsonErrorLine(text: string, errMessage: string): number | null {
  const posMatch = errMessage.match(/position\s+(\d+)/i);
  if (posMatch) {
    const pos = Number(posMatch[1]);
    if (Number.isFinite(pos) && pos >= 0) {
      return text.slice(0, pos).split('\n').length;
    }
  }
  const lineMatch = errMessage.match(/line\s+(\d+)/i);
  if (lineMatch) {
    return Number(lineMatch[1]);
  }
  return null;
}

export interface ParsedPromptJsonResult {
  ok: boolean;
  emptyArray: boolean;
  rows: Array<Record<string, unknown>>;
  error?: string;
  errorLine?: number | null;
}

export function parsePromptResultJson(rawInput: string): ParsedPromptJsonResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, emptyArray: false, rows: [], error: 'Teks JSON masih kosong.' };
  }

  const cleaned = preserveLongNumericIds(stripOuterNoise(trimmed));
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (Array.isArray(parsed)) {
      if (parsed.length === 0) {
        return { ok: true, emptyArray: true, rows: [] };
      }
      const rows = parsed.filter(
        (x): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)
      );
      if (rows.length !== parsed.length) {
        return {
          ok: false,
          emptyArray: false,
          rows,
          error: 'Semua elemen di dalam array JSON harus berupa objek {...}.',
        };
      }
      return { ok: true, emptyArray: false, rows };
    }
    if (parsed && typeof parsed === 'object') {
      return { ok: true, emptyArray: false, rows: [parsed as Record<string, unknown>] };
    }
    return { ok: false, emptyArray: false, rows: [], error: 'JSON harus berupa array objek.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Syntax JSON tidak valid.';
    const errorLine = locateJsonErrorLine(cleaned, msg);
    return {
      ok: false,
      emptyArray: false,
      rows: [],
      error: errorLine ? `JSON tidak valid di baris ${errorLine}: ${msg}` : `JSON tidak valid: ${msg}`,
      errorLine,
    };
  }
}

export type PromptRowStatus = 'Baru' | 'Update' | 'Duplikat' | 'Bermasalah';

export interface ValidatedPromptRow {
  index: number;
  key: string;
  status: PromptRowStatus;
  raw: Record<string, unknown>;
  normalized: Record<string, unknown>;
  errors: string[];
  warnings: string[];
  selectedDefault: boolean;
}

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[Rp\s,]/gi, '').replace(/\./g, (m, offset, str) => {
      // keep single decimal point only if 1-2 trailing digits
      const rest = str.slice(offset + 1);
      return /^\d{1,2}$/.test(rest) && !str.includes(',') ? '.' : '';
    });
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function isValidDigitId(val: unknown): val is string {
  return typeof val === 'string' && /^\d{15,20}$/.test(val.trim());
}

function isMostlyRound(nums: number[]): boolean {
  const positive = nums.filter((n) => n >= 1000);
  if (positive.length < 4) return false;
  const roundCount = positive.filter((n) => n % 1000 === 0).length;
  return roundCount / positive.length >= 0.8;
}

function hasSequentialIds(ids: string[]): boolean {
  if (ids.length < 3) return false;
  let seq = 0;
  for (let i = 1; i < ids.length; i++) {
    try {
      const diff = BigInt(ids[i]) - BigInt(ids[i - 1]);
      if (diff === 1n || diff === -1n) seq++;
    } catch {
      // ignore non-bigint
    }
  }
  return seq >= 2;
}

export function validatePromptResultRows(params: {
  type: PromptDataType;
  rows: Array<Record<string, unknown>>;
  existingIds: Set<string>;
}): {
  validated: ValidatedPromptRow[];
  batchWarnings: string[];
  counts: { baru: number; update: number; duplikat: number; bermasalah: number };
} {
  const { type, rows, existingIds } = params;
  const seenKeys = new Set<string>();
  const validated: ValidatedPromptRow[] = [];
  const allNumbers: number[] = [];
  const allIds: string[] = [];

  rows.forEach((raw, idx) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    let key = '';
    const normalized: Record<string, unknown> = {};

    if (type === 'konten_trending') {
      const videoId = raw.video_id !== undefined && raw.video_id !== null ? String(raw.video_id).trim() : '';
      const productId =
        raw.product_id !== undefined && raw.product_id !== null && String(raw.product_id).trim() !== ''
          ? String(raw.product_id).trim()
          : null;
      const totalSales = toNumOrNull(raw.total_sales);
      const gmv = toNumOrNull(raw.gmv);
      const komisiPersen = toNumOrNull(raw.komisi_persen);
      const estimasiKomisi = toNumOrNull(raw.estimasi_komisi);

      if (!isValidDigitId(videoId)) {
        errors.push('video_id wajib string digit 15–20 karakter.');
      } else {
        allIds.push(videoId);
      }
      if (productId !== null && !isValidDigitId(productId)) {
        errors.push('product_id harus null atau string digit 15–20 karakter.');
      }
      if (totalSales !== null && totalSales < 0) errors.push('total_sales tidak boleh negatif.');
      if (gmv !== null && gmv < 0) errors.push('gmv tidak boleh negatif.');
      if (komisiPersen !== null && (komisiPersen < 0 || komisiPersen > 90)) {
        errors.push('komisi_persen harus 0–90.');
      }
      if (estimasiKomisi !== null && estimasiKomisi < 0) {
        errors.push('estimasi_komisi tidak boleh negatif.');
      }

      if (gmv !== null && komisiPersen !== null && estimasiKomisi !== null && gmv > 0) {
        const expected = (gmv * komisiPersen) / 100;
        const diffPct = expected > 0 ? Math.abs(estimasiKomisi - expected) / expected : estimasiKomisi > 0 ? 1 : 0;
        if (diffPct > 0.02) {
          warnings.push(
            `estimasi_komisi (${estimasiKomisi.toLocaleString('id-ID')}) ≠ gmv×komisi (${Math.round(expected).toLocaleString('id-ID')}, selisih >2%).`
          );
        }
      }

      if (totalSales !== null) allNumbers.push(totalSales);
      if (gmv !== null) allNumbers.push(gmv);

      key = videoId || `row_${idx + 1}`;
      Object.assign(normalized, {
        video_id: videoId,
        product_id: productId,
        total_sales: totalSales,
        gmv,
        komisi_persen: komisiPersen,
        estimasi_komisi: estimasiKomisi,
      });
    } else if (type === 'produk_trending') {
      const productId = raw.product_id !== undefined && raw.product_id !== null ? String(raw.product_id).trim() : '';
      const harga = toNumOrNull(raw.harga_produk_idr);
      const komisiPersen = toNumOrNull(raw.komisi_persen);
      const komisiIdr = toNumOrNull(raw.komisi_idr);
      const totalSales = toNumOrNull(raw.total_sales);
      const gmvIdr = toNumOrNull(raw.gmv_idr);

      if (!isValidDigitId(productId)) {
        errors.push('product_id wajib string digit 15–20 karakter.');
      } else {
        allIds.push(productId);
      }
      if (harga !== null && harga < 0) errors.push('harga_produk_idr tidak boleh negatif.');
      if (komisiPersen !== null && (komisiPersen < 0 || komisiPersen > 90)) {
        errors.push('komisi_persen harus 0–90.');
      }
      if (komisiIdr !== null && komisiIdr < 0) errors.push('komisi_idr tidak boleh negatif.');
      if (totalSales !== null && totalSales < 0) errors.push('total_sales tidak boleh negatif.');
      if (gmvIdr !== null && gmvIdr < 0) errors.push('gmv_idr tidak boleh negatif.');

      if (harga !== null && komisiPersen !== null && komisiIdr !== null && harga > 0) {
        const expected = (harga * komisiPersen) / 100;
        const diffPct = expected > 0 ? Math.abs(komisiIdr - expected) / expected : komisiIdr > 0 ? 1 : 0;
        if (diffPct > 0.02) {
          warnings.push(
            `komisi_idr (${komisiIdr.toLocaleString('id-ID')}) ≠ harga×komisi (${Math.round(expected).toLocaleString('id-ID')}, selisih >2%).`
          );
        }
      }
      if (harga !== null && totalSales !== null && gmvIdr !== null && harga > 0 && totalSales > 0) {
        const expectedGmv = harga * totalSales;
        const diffPct = Math.abs(gmvIdr - expectedGmv) / expectedGmv;
        if (diffPct > 0.25) {
          warnings.push(
            `gmv_idr (${gmvIdr.toLocaleString('id-ID')}) menyimpang >25% dari harga×sales (${Math.round(expectedGmv).toLocaleString('id-ID')}).`
          );
        }
      }

      if (gmvIdr !== null) allNumbers.push(gmvIdr);
      if (totalSales !== null) allNumbers.push(totalSales);

      key = productId || `row_${idx + 1}`;
      Object.assign(normalized, {
        product_id: productId,
        harga_produk_idr: harga,
        komisi_persen: komisiPersen,
        komisi_idr: komisiIdr,
        total_sales: totalSales,
        gmv_idr: gmvIdr,
      });
    } else {
      const keyword = raw.keyword !== undefined && raw.keyword !== null ? String(raw.keyword).trim() : '';
      const estVol = toNumOrNull(raw.est_search_volume);
      const growth = toNumOrNull(raw.growth_persen);
      const compRaw = raw.competition !== undefined && raw.competition !== null ? String(raw.competition).trim() : '';
      const contentCount = toNumOrNull(raw.content_count);

      if (!keyword) errors.push('keyword wajib diisi.');
      if (estVol !== null && estVol < 0) errors.push('est_search_volume tidak boleh negatif.');
      if (contentCount !== null && contentCount < 0) errors.push('content_count tidak boleh negatif.');
      const allowedComp = new Map([
        ['low', 'Low'],
        ['medium', 'Medium'],
        ['high', 'High'],
      ]);
      const normalizedComp = compRaw ? allowedComp.get(compRaw.toLowerCase()) : 'Medium';
      if (compRaw && !normalizedComp) {
        errors.push('competition hanya boleh Low, Medium, atau High.');
      }

      if (estVol !== null) allNumbers.push(estVol);
      key = keyword.toLowerCase() || `row_${idx + 1}`;
      Object.assign(normalized, {
        keyword,
        est_search_volume: estVol,
        growth_persen: growth,
        competition: normalizedComp || 'Medium',
        content_count: contentCount,
      });
    }

    let status: PromptRowStatus;
    if (errors.length > 0) {
      status = 'Bermasalah';
    } else if (seenKeys.has(key)) {
      status = 'Duplikat';
    } else if (existingIds.has(key)) {
      status = 'Update';
    } else {
      status = 'Baru';
    }
    seenKeys.add(key);

    validated.push({
      index: idx + 1,
      key,
      status,
      raw,
      normalized,
      errors,
      warnings,
      selectedDefault: status === 'Baru' || status === 'Update',
    });
  });

  const batchWarnings: string[] = [];
  if (isMostlyRound(allNumbers)) {
    batchWarnings.push('Pola mencurigakan: sebagian besar angka terlalu bulat (kelipatan 1.000).');
  }
  if (hasSequentialIds(allIds)) {
    batchWarnings.push('Pola mencurigakan: terdeteksi ID yang berurutan secara linear.');
  }

  return {
    validated,
    batchWarnings,
    counts: {
      baru: validated.filter((r) => r.status === 'Baru').length,
      update: validated.filter((r) => r.status === 'Update').length,
      duplikat: validated.filter((r) => r.status === 'Duplikat').length,
      bermasalah: validated.filter((r) => r.status === 'Bermasalah').length,
    },
  };
}

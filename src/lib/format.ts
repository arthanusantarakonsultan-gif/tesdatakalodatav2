/**
 * Single source of truth for Indonesian locale formatting across LarisData.
 * Mirrors Katalis's format utility design.
 */
const ID_LOCALE = 'id-ID';

function formatDecimal(value: number, maxDigits = 1): string {
  return new Intl.NumberFormat(ID_LOCALE, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits,
  }).format(value);
}

function compactParts(value: number): { amount: number; suffix: string } {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000_000) return { amount: value / 1_000_000_000_000, suffix: 'T' };
  if (abs >= 1_000_000_000) return { amount: value / 1_000_000_000, suffix: 'M' };
  if (abs >= 1_000_000) return { amount: value / 1_000_000, suffix: 'jt' };
  if (abs >= 1_000) return { amount: value / 1_000, suffix: 'rb' };
  return { amount: value, suffix: '' };
}

function promoteScale(rounded: number): { scaled: number; suffix: string } {
  let parts = compactParts(rounded);
  let scaled = Math.round(parts.amount * 10) / 10;
  if (Math.abs(scaled) >= 1000) {
    if (parts.suffix === 'rb') parts = { amount: rounded / 1_000_000, suffix: 'jt' };
    else if (parts.suffix === 'jt') parts = { amount: rounded / 1_000_000_000, suffix: 'M' };
    else if (parts.suffix === 'M') parts = { amount: rounded / 1_000_000_000_000, suffix: 'T' };
    scaled = Math.round(parts.amount * 10) / 10;
  }
  return { scaled, suffix: parts.suffix };
}

export function formatIDR(amount: number | null | undefined, nullValue = '-'): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return nullValue;
  return `Rp${Math.round(amount).toLocaleString(ID_LOCALE)}`;
}

export function formatCompactIDR(amount: number | null | undefined, nullValue = '-'): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return nullValue;
  const rounded = Math.round(amount);
  if (Math.abs(rounded) < 1_000) return `Rp${new Intl.NumberFormat(ID_LOCALE).format(rounded)}`;
  const { scaled, suffix } = promoteScale(rounded);
  return `Rp${formatDecimal(scaled, 1)} ${suffix}`.trim();
}

export function formatCompactNumber(value: number | null | undefined, nullValue = '-'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return nullValue;
  const rounded = Math.round(value);
  if (Math.abs(rounded) < 1_000) return new Intl.NumberFormat(ID_LOCALE).format(rounded);
  const { scaled, suffix } = promoteScale(rounded);
  return `${formatDecimal(scaled, 1)} ${suffix}`.trim();
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  return `${formatDecimal(value, digits)}%`;
}

export function formatGrowth(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  const sign = value > 0 ? '+' : '';
  return `${sign}${formatDecimal(value, 1)}%`;
}

export function formatCommission(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  return `${formatDecimal(value, 1)}%`;
}

export function formatDateShort(iso: string): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  const m = parseInt(parts[1], 10) - 1;
  return `${parseInt(parts[2], 10)} ${months[m] || parts[1]} ${parts[0]}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function slugifyCategory(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' dan ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

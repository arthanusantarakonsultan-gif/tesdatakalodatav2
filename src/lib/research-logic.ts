import type { ContentItem, KeywordItem, ProductItem } from '../types';

export interface ContentFilterParams {
  query: string;
  cat: string;
  subcat: string;
  country: string;
  period: '7' | '15' | '30' | 'all';
  sortBy: 'sold' | 'views' | 'likes' | 'eng' | 'newest';
  referenceIsoDate?: string;
}

export function filterAndSortContent(
  items: ContentItem[],
  params: ContentFilterParams
): ContentItem[] {
  const q = params.query.trim().toLowerCase();
  const refTime = new Date(params.referenceIsoDate ?? '2026-12-23T00:00:00Z').getTime();

  return items
    .filter((item) => {
      if (params.cat !== 'Semua' && item.cat !== params.cat) return false;
      if (params.subcat !== 'Semua' && item.subcat !== params.subcat) return false;
      if (params.country !== 'Semua' && item.country !== params.country) return false;
      if (params.period !== 'all') {
        const publishedTime = new Date(item.publishedAt).getTime();
        if (Number.isFinite(publishedTime)) {
          const diffDays = (refTime - publishedTime) / 86_400_000;
          if (diffDays > Number(params.period)) return false;
        }
      }
      if (q) {
        const hay = `${item.title} ${item.productName} ${item.creator} ${item.handle} ${item.cat} ${item.subcat}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      switch (params.sortBy) {
        case 'views':
          return b.views - a.views;
        case 'likes':
          return b.likes - a.likes;
        case 'eng':
          return b.engagementRate - a.engagementRate;
        case 'newest':
          return b.publishedAt.localeCompare(a.publishedAt);
        case 'sold':
        default:
          return b.sold - a.sold;
      }
    });
}

export type CommRangeFilter = 'all' | 'lt5' | '5-10' | '10-15' | 'gt15';

export interface ProductFilterParams {
  query: string;
  cat: string;
  subcat: string;
  commFilter: CommRangeFilter;
  sortBy: 'gmv' | 'sold' | 'comm' | 'price-asc' | 'price-desc';
}

export function filterAndSortProducts(
  items: ProductItem[],
  params: ProductFilterParams
): ProductItem[] {
  const q = params.query.trim().toLowerCase();

  return items
    .filter((p) => {
      if (params.cat !== 'Semua' && p.cat !== params.cat) return false;
      if (params.subcat !== 'Semua' && p.subcat !== params.subcat) return false;
      if (params.commFilter === 'lt5' && p.commPct >= 5) return false;
      if (params.commFilter === '5-10' && (p.commPct < 5 || p.commPct > 10)) return false;
      if (params.commFilter === '10-15' && (p.commPct < 10 || p.commPct > 15)) return false;
      if (params.commFilter === 'gt15' && p.commPct <= 15) return false;
      if (q) {
        const hay = `${p.name} ${p.shop} ${p.cat} ${p.subcat}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      switch (params.sortBy) {
        case 'sold':
          return b.sold7d - a.sold7d;
        case 'comm':
          return b.commPct - a.commPct;
        case 'price-asc':
          return a.priceIdr - b.priceIdr;
        case 'price-desc':
          return b.priceIdr - a.priceIdr;
        case 'gmv':
        default:
          return b.gmvIdr - a.gmvIdr;
      }
    });
}

export interface KeywordFilterParams {
  query: string;
  cat: string;
  subcat: string;
  comp: 'Semua' | 'Low' | 'Medium' | 'High';
  sortBy: 'vol' | 'sales' | 'growth';
}

export function filterAndSortKeywords(
  items: KeywordItem[],
  params: KeywordFilterParams
): KeywordItem[] {
  const q = params.query.trim().toLowerCase();

  return items
    .filter((k) => {
      if (params.cat !== 'Semua' && k.cat !== params.cat) return false;
      if (params.subcat !== 'Semua' && k.subcat !== params.subcat) return false;
      if (params.comp !== 'Semua' && k.comp !== params.comp) return false;
      if (q) {
        const hay = `${k.kw} ${k.cat} ${k.subcat} ${k.related.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      switch (params.sortBy) {
        case 'sales':
          return b.sales - a.sales;
        case 'growth':
          return b.growth - a.growth;
        case 'vol':
        default:
          return b.vol - a.vol;
      }
    });
}

export function computeProductSummary(items: ProductItem[]): {
  count: number;
  totalGmv: number;
  avgCommission: number;
  totalSold7d: number;
} {
  if (items.length === 0) {
    return { count: 0, totalGmv: 0, avgCommission: 0, totalSold7d: 0 };
  }
  const totalGmv = items.reduce((sum, p) => sum + p.gmvIdr, 0);
  const totalSold7d = items.reduce((sum, p) => sum + p.sold7d, 0);
  const avgCommission = Number(
    (items.reduce((sum, p) => sum + p.commPct, 0) / items.length).toFixed(1)
  );
  return { count: items.length, totalGmv, avgCommission, totalSold7d };
}

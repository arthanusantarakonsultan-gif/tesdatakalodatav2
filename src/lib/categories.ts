import type { CategoryNode } from '../types.ts';
import { slugifyCategory } from './format.ts';

/**
 * Pure 3-level Category Tree helpers mirroring Katalis's category module.
 * Level 1: Utama (parentId = null)
 * Level 2: Subkategori (parentId = level 1 id)
 * Level 3: Sub-subkategori / Tag Niche (parentId = level 2 id)
 */
export function buildCategoryNodesFromTree(
  tree: Record<string, Record<string, string[]>>,
  labelsId: Record<string, string> = {}
): CategoryNode[] {
  const nodes: CategoryNode[] = [];
  let sort = 1;

  for (const [lv1Name, lv2Map] of Object.entries(tree)) {
    const lv1Slug = slugifyCategory(lv1Name);
    const lv1Id = `cat_${lv1Slug}`;
    const labelId = labelsId[lv1Name];
    const lv1Aliases = [lv1Name.toLowerCase()];
    if (labelId) lv1Aliases.push(labelId.toLowerCase());
    nodes.push({
      id: lv1Id,
      parentId: null,
      name: lv1Name.trim(),
      labelId,
      slug: lv1Slug,
      level: 1,
      isActive: true,
      sortOrder: sort++,
      aliases: Array.from(new Set(lv1Aliases)),
    });

    if (!lv2Map || typeof lv2Map !== 'object') continue;
    let subSort = 1;
    for (const [lv2Name, lv3List] of Object.entries(lv2Map)) {
      const lv2Slug = slugifyCategory(lv2Name);
      const lv2Id = `cat_${lv1Slug}__${lv2Slug}`;
      nodes.push({
        id: lv2Id,
        parentId: lv1Id,
        name: lv2Name.trim(),
        slug: lv2Slug,
        level: 2,
        isActive: true,
        sortOrder: subSort++,
        aliases: [lv2Name.toLowerCase()],
      });

      if (!Array.isArray(lv3List)) continue;
      let leafSort = 1;
      for (const lv3Name of lv3List) {
        const clean = String(lv3Name).trim();
        if (!clean) continue;
        const lv3Slug = slugifyCategory(clean);
        nodes.push({
          id: `cat_${lv1Slug}__${lv2Slug}__${lv3Slug}`,
          parentId: lv2Id,
          name: clean,
          slug: lv3Slug,
          level: 3,
          isActive: true,
          sortOrder: leafSort++,
          aliases: [clean.toLowerCase()],
        });
      }
    }
  }
  return nodes;
}

export function getRootCategories(nodes: CategoryNode[], includeInactive = false): CategoryNode[] {
  return nodes
    .filter((n) => n.level === 1 && (includeInactive || n.isActive))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id'));
}

export function getChildCategories(
  nodes: CategoryNode[],
  parentId: string,
  includeInactive = false
): CategoryNode[] {
  return nodes
    .filter((n) => n.parentId === parentId && (includeInactive || n.isActive))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id'));
}

export function buildSubcategoriesMap(
  nodes: CategoryNode[],
  includeInactive = false
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  const roots = getRootCategories(nodes, includeInactive);
  for (const root of roots) {
    const children = getChildCategories(nodes, root.id, includeInactive);
    map[root.name] = children.map((c) => c.name);
  }
  return map;
}

export function buildNestedCategoryTree(
  nodes: CategoryNode[],
  includeInactive = true
): Record<string, Record<string, string[]>> {
  const tree: Record<string, Record<string, string[]>> = {};
  for (const lv1 of getRootCategories(nodes, includeInactive)) {
    tree[lv1.name] = {};
    for (const lv2 of getChildCategories(nodes, lv1.id, includeInactive)) {
      const lv3 = getChildCategories(nodes, lv2.id, includeInactive);
      tree[lv1.name][lv2.name] = lv3.map((n) => n.name);
    }
  }
  return tree;
}

export function collectDescendantIds(nodes: CategoryNode[], rootId: string): Set<string> {
  const result = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const node of nodes) {
      if (node.parentId && result.has(node.parentId) && !result.has(node.id)) {
        result.add(node.id);
        added = true;
      }
    }
  }
  return result;
}

export function matchCategoryByNameOrAlias(
  nodes: CategoryNode[],
  query: string,
  level?: 1 | 2 | 3
): CategoryNode | null {
  const normalized = slugifyCategory(query);
  if (!normalized) return null;
  return (
    nodes.find((n) => {
      if (level && n.level !== level) return false;
      if (n.slug === normalized) return true;
      if (slugifyCategory(n.name) === normalized) return true;
      if (n.labelId && slugifyCategory(n.labelId) === normalized) return true;
      return n.aliases.some((a) => slugifyCategory(a) === normalized);
    }) ?? null
  );
}

export function getCategoryDisplayLabel(node: CategoryNode): string {
  return node.labelId?.trim() || node.name;
}

export function countCategoryNodesByLevel(nodes: CategoryNode[]): {
  total: number;
  l1: number;
  l2: number;
  l3: number;
  active: number;
} {
  let l1 = 0;
  let l2 = 0;
  let l3 = 0;
  let active = 0;
  for (const n of nodes) {
    if (n.level === 1) l1++;
    else if (n.level === 2) l2++;
    else if (n.level === 3) l3++;
    if (n.isActive) active++;
  }
  return { total: nodes.length, l1, l2, l3, active };
}

export function getCategoryAncestors(
  nodes: CategoryNode[],
  nodeId: string
): CategoryNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const chain: CategoryNode[] = [];
  let cursor = byId.get(nodeId);
  let guard = 0;
  while (cursor && guard < 6) {
    chain.unshift(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
    guard++;
  }
  return chain;
}

export function getNodeTerms(node: CategoryNode): Set<string> {
  const terms = new Set<string>();
  const add = (val?: string) => {
    if (!val) return;
    const slug = slugifyCategory(val);
    if (slug) terms.add(slug);
  };
  add(node.name);
  add(node.labelId);
  add(node.slug);
  for (const alias of node.aliases || []) add(alias);
  return terms;
}

function isWildcardSelection(value?: string | null): boolean {
  if (!value) return true;
  const trimmed = value.trim().toLowerCase();
  return !trimmed || trimmed === 'semua' || trimmed === 'all' || trimmed === 'semua kategori';
}

export function findCategoryNodeForSelection(
  nodes: CategoryNode[],
  query: string,
  level: 1 | 2 | 3,
  parentId?: string | null
): CategoryNode | null {
  const normalized = slugifyCategory(query);
  if (!normalized) return null;
  if (parentId) {
    const scoped = nodes.find(
      (n) => n.level === level && n.parentId === parentId && getNodeTerms(n).has(normalized)
    );
    if (scoped) return scoped;
  }
  return matchCategoryByNameOrAlias(nodes, query, level);
}

/**
 * Merges live Firestore CategoryNodes with any custom cat / subcat / subsubcat values
 * present in live catalog items (content, products, keywords) so Admin imports sync
 * automatically into User Workspace 3-level filters without manual re-seeding.
 */
export function buildSyncedCategoryNodes(
  baseNodes: CategoryNode[],
  records: Array<{ cat?: string; subcat?: string; subsubcat?: string }>
): CategoryNode[] {
  const merged = [...baseNodes];
  const byId = new Map(merged.map((n) => [n.id, n]));
  const rootSortBase = merged.filter((n) => n.level === 1).length + 1;
  let dynamicRootSort = rootSortBase;

  const findOrCreateChild = (
    parent: CategoryNode | null,
    level: 1 | 2 | 3,
    rawName: string
  ): CategoryNode | null => {
    const clean = String(rawName || '').trim();
    if (!clean) return null;
    if (level >= 2 && /^(umum|lainnya|general|other|-)$/i.test(clean)) return null;
    const slug = slugifyCategory(clean);
    if (!slug) return null;

    const existing = merged.find(
      (n) =>
        n.level === level &&
        (parent ? n.parentId === parent.id : n.parentId === null) &&
        getNodeTerms(n).has(slug)
    );
    if (existing) return existing;

    // Also avoid duplicating an existing L1 node across alias differences
    if (level === 1) {
      const globalRoot = merged.find((n) => n.level === 1 && getNodeTerms(n).has(slug));
      if (globalRoot) return globalRoot;
    }

    const id = parent ? `${parent.id}__${slug}` : `cat_${slug}`;
    if (byId.has(id)) return byId.get(id)!;

    const sortOrder =
      level === 1
        ? dynamicRootSort++
        : merged.filter((n) => n.parentId === (parent?.id ?? null)).length + 1;

    const created: CategoryNode = {
      id,
      parentId: parent ? parent.id : null,
      name: clean,
      slug,
      level,
      isActive: true,
      sortOrder,
      aliases: [clean.toLowerCase()],
    };
    merged.push(created);
    byId.set(id, created);
    return created;
  };

  for (const rec of records) {
    const l1 = findOrCreateChild(null, 1, rec.cat || '');
    if (!l1) continue;
    const l2 = rec.subcat ? findOrCreateChild(l1, 2, rec.subcat) : null;
    if (l2 && rec.subsubcat) {
      findOrCreateChild(l2, 3, rec.subsubcat);
    }
  }

  return merged.sort(
    (a, b) => a.level - b.level || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id')
  );
}

export function buildSubSubCategoriesMap(
  nodes: CategoryNode[],
  includeInactive = false
): Record<string, Record<string, string[]>> {
  return buildNestedCategoryTree(nodes, includeInactive);
}

export function getChildCategoryNodesBySelection(
  nodes: CategoryNode[],
  mainCat?: string,
  subCat?: string,
  includeInactive = false
): {
  roots: CategoryNode[];
  subs: CategoryNode[];
  subSubs: CategoryNode[];
  activeRoot: CategoryNode | null;
  activeSub: CategoryNode | null;
} {
  const roots = getRootCategories(nodes, includeInactive);
  const activeRoot = !isWildcardSelection(mainCat)
    ? findCategoryNodeForSelection(nodes, mainCat!, 1)
    : null;
  const subs = activeRoot ? getChildCategories(nodes, activeRoot.id, includeInactive) : [];
  const activeSub =
    !isWildcardSelection(subCat) && activeRoot
      ? findCategoryNodeForSelection(nodes, subCat!, 2, activeRoot.id)
      : !isWildcardSelection(subCat)
      ? findCategoryNodeForSelection(nodes, subCat!, 2)
      : null;
  const subSubs = activeSub ? getChildCategories(nodes, activeSub.id, includeInactive) : [];
  return { roots, subs, subSubs, activeRoot, activeSub };
}

export interface CategoryHierarchyFilterItem {
  cat?: string;
  subcat?: string;
  subsubcat?: string;
  tags?: string[];
}

export interface CategoryHierarchySelection {
  mainCat?: string;
  subCat?: string;
  subSubCat?: string;
}

/**
 * Alias-, slug-, and Indonesian/English label-aware 3-level category matcher.
 * Keeps backward compatibility with legacy items that store Level 3 names in `subcat` or `tags`.
 */
export function matchesCategoryHierarchy(
  item: CategoryHierarchyFilterItem,
  nodes: CategoryNode[],
  selection: CategoryHierarchySelection,
  searchableText?: string
): boolean {
  const itemCatSlug = slugifyCategory(item.cat || '');
  const itemSubSlug = slugifyCategory(item.subcat || '');
  const itemSubSubSlug = slugifyCategory(item.subsubcat || '');
  const itemTagSlugs = new Set((item.tags || []).map((t) => slugifyCategory(t)).filter(Boolean));

  let activeRoot: CategoryNode | null = null;
  if (!isWildcardSelection(selection.mainCat)) {
    activeRoot = findCategoryNodeForSelection(nodes, selection.mainCat!, 1);
    const targetTerms = activeRoot ? getNodeTerms(activeRoot) : new Set([slugifyCategory(selection.mainCat!)]);
    if (!itemCatSlug || !targetTerms.has(itemCatSlug)) {
      return false;
    }
  }

  let activeSub: CategoryNode | null = null;
  if (!isWildcardSelection(selection.subCat)) {
    activeSub = findCategoryNodeForSelection(nodes, selection.subCat!, 2, activeRoot?.id ?? null);
    const subTerms = activeSub ? getNodeTerms(activeSub) : new Set([slugifyCategory(selection.subCat!)]);
    const directMatch = Boolean(itemSubSlug && subTerms.has(itemSubSlug));
    const subChildMatch =
      !directMatch &&
      activeSub !== null &&
      nodes.some(
        (n) =>
          n.level === 3 &&
          n.parentId === activeSub!.id &&
          ((itemSubSubSlug && getNodeTerms(n).has(itemSubSubSlug)) ||
            (itemSubSlug && getNodeTerms(n).has(itemSubSlug)))
      );
    const tagMatch = !directMatch && !subChildMatch && Array.from(subTerms).some((t) => itemTagSlugs.has(t));
    if (!directMatch && !subChildMatch && !tagMatch) {
      return false;
    }
  }

  if (!isWildcardSelection(selection.subSubCat)) {
    const activeLeaf = findCategoryNodeForSelection(
      nodes,
      selection.subSubCat!,
      3,
      activeSub?.id ?? null
    );
    const leafTerms = activeLeaf
      ? getNodeTerms(activeLeaf)
      : new Set([slugifyCategory(selection.subSubCat!)]);

    const directLeaf = Boolean(itemSubSubSlug && leafTerms.has(itemSubSubSlug));
    const legacySub = Boolean(itemSubSlug && leafTerms.has(itemSubSlug));
    const tagLeaf = Array.from(leafTerms).some((t) => itemTagSlugs.has(t));

    if (!directLeaf && !legacySub && !tagLeaf) {
      if (searchableText) {
        const lower = searchableText.toLowerCase();
        const phraseMatch = Array.from(leafTerms).some((slug) => {
          const phrase = slug.replace(/-/g, ' ').trim();
          return phrase.length >= 3 && lower.includes(phrase);
        });
        if (!phraseMatch) return false;
      } else {
        return false;
      }
    }
  }

  return true;
}


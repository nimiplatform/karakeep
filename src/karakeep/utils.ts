import type {
  BookmarkItem,
  BookmarkList,
  BookmarkType,
  CoverAccent,
  EnrichedHighlight,
  HighlightColor,
  KarakeepNavSection,
  KarakeepState,
  SortOrder,
  TagStat,
} from './types';

const COVER_ACCENTS: readonly CoverAccent[] = [
  'indigo',
  'emerald',
  'amber',
  'rose',
  'cyan',
  'violet',
  'slate',
];

export function createEntityId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function extractDomain(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return undefined;
  }
}

export function normalizeUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function deriveTitleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    const last = segments[segments.length - 1];
    if (last && last.length >= 2) {
      const cleaned = decodeURIComponent(last)
        .replace(/\.[a-z0-9]{1,5}$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      if (cleaned.length >= 2) {
        return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
      }
    }
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return url.slice(0, 80);
  }
}

export function pickCoverAccent(seed: string): CoverAccent {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return COVER_ACCENTS[hash % COVER_ACCENTS.length];
}

export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9\u4e00-\u9fff._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

export function normalizeTags(rawTags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawTags) {
    const tag = normalizeTag(raw);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

export function parseTagString(input: string): string[] {
  return normalizeTags(input.split(/[,#\n]+/));
}

export function estimateReadingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export function formatShortDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(parsed));
}

export function detectQuickCaptureUrl(text: string): string | null {
  const trimmed = text.trim();
  const match = /^https?:\/\/[^\s]+$/i.exec(trimmed);
  return match ? match[0] : null;
}

export interface BookmarkFilterOptions {
  readonly section: KarakeepNavSection;
  readonly activeListId?: string | null;
  readonly searchQuery?: string;
  readonly activeTag?: string | null;
  readonly typeFilter?: BookmarkType | 'all';
  readonly sortBy?: SortOrder;
}

export function matchesBookmarkQuery(item: BookmarkItem, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  const tokens = query.split(/\s+/).filter(Boolean);
  const haystack = [
    item.title,
    item.url ?? '',
    item.domain ?? '',
    item.summary,
    item.content,
    item.personalNote,
    item.language ?? '',
    ...item.tags,
    ...item.highlights.flatMap((hl) => [hl.quote, hl.note]),
  ]
    .join(' ')
    .toLowerCase();

  return tokens.every((token) => haystack.includes(token));
}

export function filterAndSortBookmarks(
  items: readonly BookmarkItem[],
  options: BookmarkFilterOptions,
): BookmarkItem[] {
  const {
    section,
    activeListId = null,
    searchQuery = '',
    activeTag = null,
    typeFilter = 'all',
    sortBy = 'newest',
  } = options;

  const normalizedActiveTag = activeTag ? normalizeTag(activeTag) : null;

  const filtered = items.filter((item) => {
    if (section === 'archive') {
      if (!item.archived) return false;
    } else {
      if (item.archived) return false;
    }

    if (section === 'favourites' && !item.favourite) return false;
    if (section === 'list' && activeListId && !item.listIds.includes(activeListId)) {
      return false;
    }
    if (normalizedActiveTag && !item.tags.includes(normalizedActiveTag)) {
      return false;
    }
    if (typeFilter !== 'all' && item.type !== typeFilter) {
      return false;
    }
    if (searchQuery && !matchesBookmarkQuery(item, searchQuery)) {
      return false;
    }

    return true;
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'oldest') {
      return a.createdAt.localeCompare(b.createdAt);
    }
    if (sortBy === 'title') {
      return a.title.localeCompare(b.title);
    }
    if (sortBy === 'highlights') {
      const diff = b.highlights.length - a.highlights.length;
      return diff !== 0 ? diff : b.createdAt.localeCompare(a.createdAt);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function collectTagStats(
  items: readonly BookmarkItem[],
  includeArchived = false,
): TagStat[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!includeArchived && item.archived) continue;
    for (const tag of item.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function collectAllHighlights(
  items: readonly BookmarkItem[],
  options: {
    readonly color?: HighlightColor | 'all';
    readonly query?: string;
    readonly tag?: string;
    readonly bookmarkId?: string;
    readonly includeArchived?: boolean;
  } = {},
): EnrichedHighlight[] {
  const {
    color = 'all',
    query = '',
    tag,
    bookmarkId,
    includeArchived = false,
  } = options;
  const normalizedTag = tag ? normalizeTag(tag) : '';
  const queryLower = query.trim().toLowerCase();

  const all: EnrichedHighlight[] = [];
  for (const item of items) {
    if (!includeArchived && item.archived) continue;
    if (bookmarkId && item.id !== bookmarkId) continue;
    if (normalizedTag && !item.tags.includes(normalizedTag)) continue;

    for (const hl of item.highlights) {
      if (color !== 'all' && hl.color !== color) continue;
      if (queryLower) {
        const hay = `${hl.quote} ${hl.note} ${item.title} ${item.domain ?? ''} ${item.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(queryLower)) continue;
      }
      all.push({
        ...hl,
        bookmarkId: item.id,
        bookmarkTitle: item.title,
        bookmarkUrl: item.url,
        bookmarkDomain: item.domain,
        bookmarkTags: item.tags,
      });
    }
  }

  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ============================================================================
// Netscape Bookmark HTML Import / Export
// ============================================================================

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function unescapeHtml(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function exportNetscapeBookmarksHtml(
  items: readonly BookmarkItem[],
  lists: readonly BookmarkList[],
): string {
  const listById = new Map(lists.map((list) => [list.id, list]));
  const grouped = new Map<string, BookmarkItem[]>();
  const unfiled: BookmarkItem[] = [];

  for (const item of items) {
    if (item.archived) continue;
    const primaryListId = item.listIds.find((id) => listById.has(id));
    if (primaryListId) {
      const bucket = grouped.get(primaryListId) ?? [];
      bucket.push(item);
      grouped.set(primaryListId, bucket);
    } else {
      unfiled.push(item);
    }
  }

  const lines: string[] = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file exported from Karakeep. -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Karakeep Bookmarks</TITLE>',
    '<H1>Karakeep Bookmarks</H1>',
    '<DL><p>',
  ];

  const renderLink = (item: BookmarkItem, indent: string) => {
    const href = item.url ?? `https://karakeep.local/items/${encodeURIComponent(item.id)}`;
    const addDate = Math.floor((Date.parse(item.createdAt) || Date.now()) / 1000);
    const tagsAttr = item.tags.length > 0 ? ` TAGS="${escapeHtml(item.tags.join(','))}"` : '';
    lines.push(
      `${indent}<DT><A HREF="${escapeHtml(href)}" ADD_DATE="${addDate}"${tagsAttr}>${escapeHtml(item.title)}</A>`,
    );
    const description = item.summary || item.personalNote;
    if (description) {
      lines.push(`${indent}<DD>${escapeHtml(description)}`);
    }
  };

  for (const list of lists) {
    const bucket = grouped.get(list.id);
    if (!bucket || bucket.length === 0) continue;
    const addDate = Math.floor((Date.parse(list.createdAt) || Date.now()) / 1000);
    lines.push(`    <DT><H3 ADD_DATE="${addDate}">${escapeHtml(list.name)}</H3>`);
    lines.push('    <DL><p>');
    for (const item of bucket) {
      renderLink(item, '        ');
    }
    lines.push('    </DL><p>');
  }

  for (const item of unfiled) {
    renderLink(item, '    ');
  }

  lines.push('</DL><p>');
  return lines.join('\n');
}

export interface NetscapeImportResult {
  readonly items: readonly BookmarkItem[];
  readonly newLists: readonly BookmarkList[];
  readonly skippedDuplicates: number;
}

export function importNetscapeBookmarksHtml(
  html: string,
  existingItems: readonly BookmarkItem[],
  existingLists: readonly BookmarkList[],
): NetscapeImportResult {
  const existingUrlSet = new Set(
    existingItems.map((item) => item.url?.toLowerCase()).filter(Boolean),
  );
  const listByLowerName = new Map(existingLists.map((list) => [list.name.toLowerCase(), list]));
  const newLists: BookmarkList[] = [];
  const importedItems: BookmarkItem[] = [];
  let skippedDuplicates = 0;

  const ensureList = (folderName: string): string | null => {
    const trimmed = folderName.trim();
    if (!trimmed || /^bookmarks(\s+bar|\s+menu)?$/i.test(trimmed)) return null;
    const key = trimmed.toLowerCase();
    const existing = listByLowerName.get(key);
    if (existing) return existing.id;
    const created: BookmarkList = {
      id: createEntityId('list'),
      name: trimmed.slice(0, 48),
      icon: '📁',
      description: `Imported folder "${trimmed}"`,
      createdAt: new Date().toISOString(),
    };
    listByLowerName.set(key, created);
    newLists.push(created);
    return created.id;
  };

  // Tokenize H3 folders, DL open/close, A links, and DD descriptions sequentially.
  const folderStack: string[] = [];
  let pendingFolder: string | null = null;
  let lastCreatedIndex = -1;

  const tokenRe =
    /<H3\b[^>]*>([\s\S]*?)<\/H3>|<DL\b[^>]*>|<\/DL>|<A\b([^>]*)>([\s\S]*?)<\/A>|<DD>([^\n<]*)/gi;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(html)) !== null) {
    const full = match[0];
    if (/^<H3\b/i.test(full)) {
      pendingFolder = unescapeHtml(match[1].replace(/<[^>]+>/g, '').trim());
    } else if (/^<DL\b/i.test(full)) {
      folderStack.push(pendingFolder ?? '');
      pendingFolder = null;
    } else if (/^<\/DL>/i.test(full)) {
      folderStack.pop();
      lastCreatedIndex = -1;
    } else if (/^<A\b/i.test(full)) {
      const attrs = match[2] ?? '';
      const rawTitle = unescapeHtml((match[3] ?? '').replace(/<[^>]+>/g, '').trim());
      const hrefMatch = /\bHREF\s*=\s*"([^"]+)"|\bHREF\s*=\s*'([^']+)'/i.exec(attrs);
      const rawHref = unescapeHtml((hrefMatch?.[1] ?? hrefMatch?.[2] ?? '').trim());
      const normalized = normalizeUrl(rawHref);
      if (!normalized) {
        lastCreatedIndex = -1;
        continue;
      }

      if (existingUrlSet.has(normalized.toLowerCase())) {
        skippedDuplicates += 1;
        lastCreatedIndex = -1;
        continue;
      }

      const addDateMatch = /\bADD_DATE\s*=\s*"?(\d+)"?/i.exec(attrs);
      const epochSec = addDateMatch ? Number.parseInt(addDateMatch[1], 10) : NaN;
      const createdAt =
        Number.isFinite(epochSec) && epochSec > 0
          ? new Date(epochSec * 1000).toISOString()
          : new Date().toISOString();

      const tagsMatch = /\bTAGS\s*=\s*"([^"]*)"|\bTAGS\s*=\s*'([^']*)'/i.exec(attrs);
      const rawTags = unescapeHtml(tagsMatch?.[1] ?? tagsMatch?.[2] ?? '');
      const tags = rawTags ? parseTagString(rawTags) : [];

      const activeFolder = [...folderStack].reverse().find((f) => f.length > 0) ?? '';
      const listId = activeFolder ? ensureList(activeFolder) : null;
      const title = rawTitle || deriveTitleFromUrl(normalized);
      const domain = extractDomain(normalized);

      const newItem: BookmarkItem = {
        id: createEntityId('bk'),
        type: 'link',
        title,
        url: normalized,
        domain,
        summary: '',
        content: '',
        personalNote: '',
        coverAccent: pickCoverAccent(title + normalized),
        tags,
        listIds: listId ? [listId] : [],
        favourite: false,
        archived: false,
        highlights: [],
        createdAt,
        updatedAt: createdAt,
      };

      existingUrlSet.add(normalized.toLowerCase());
      importedItems.push(newItem);
      lastCreatedIndex = importedItems.length - 1;
    } else if (/^<DD>/i.test(full) && lastCreatedIndex >= 0) {
      const desc = unescapeHtml((match[4] ?? '').trim());
      if (desc) {
        const target = importedItems[lastCreatedIndex];
        importedItems[lastCreatedIndex] = {
          ...target,
          summary: desc,
          content: target.content || desc,
        };
      }
      lastCreatedIndex = -1;
    }
  }

  return {
    items: importedItems,
    newLists,
    skippedDuplicates,
  };
}

// ============================================================================
// Markdown Highlights Export
// ============================================================================

const HIGHLIGHT_COLOR_LABELS: Record<HighlightColor, string> = {
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
};

export function exportHighlightsMarkdown(
  items: readonly BookmarkItem[],
  title = 'Karakeep Reading Highlights',
): string {
  const itemsWithHighlights = items.filter((item) => item.highlights.length > 0);
  const totalCount = itemsWithHighlights.reduce((sum, item) => sum + item.highlights.length, 0);

  const lines: string[] = [
    `# ${title}`,
    '',
    `Exported ${totalCount} highlight${totalCount === 1 ? '' : 's'} across ${itemsWithHighlights.length} source${itemsWithHighlights.length === 1 ? '' : 's'}.`,
    '',
  ];

  for (const item of itemsWithHighlights) {
    lines.push(`## ${item.title}`);
    const metaParts: string[] = [];
    if (item.url) metaParts.push(`Source: ${item.url}`);
    if (item.tags.length > 0) metaParts.push(`Tags: ${item.tags.map((t) => `#${t}`).join(' ')}`);
    if (metaParts.length > 0) {
      lines.push(metaParts.join(' · '));
    }
    lines.push('');

    for (const hl of item.highlights) {
      lines.push(`> ${hl.quote.replace(/\r?\n/g, '\n> ')}`);
      const noteParts = [`[${HIGHLIGHT_COLOR_LABELS[hl.color]}]`];
      if (hl.note.trim()) {
        noteParts.push(hl.note.trim());
      }
      lines.push(`— ${noteParts.join(' ')}`);
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

// ============================================================================
// Workspace JSON Backup & Restore
// ============================================================================

const VALID_TYPES: readonly BookmarkType[] = ['link', 'note', 'snippet', 'highlight'];
const VALID_COLORS: readonly HighlightColor[] = ['yellow', 'green', 'blue', 'pink'];

export function exportWorkspaceJson(state: KarakeepState): string {
  return JSON.stringify(state, null, 2);
}

export function parseWorkspaceJson(raw: string): KarakeepState | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (!Array.isArray(obj.items) || !Array.isArray(obj.lists)) return null;

    const lists: BookmarkList[] = [];
    for (const rawList of obj.lists) {
      if (!rawList || typeof rawList !== 'object') continue;
      const l = rawList as Record<string, unknown>;
      if (typeof l.id !== 'string' || typeof l.name !== 'string' || !l.name.trim()) continue;
      lists.push({
        id: l.id,
        name: l.name.trim(),
        icon: typeof l.icon === 'string' && l.icon.trim() ? l.icon.trim() : '📁',
        description: typeof l.description === 'string' ? l.description : '',
        createdAt: typeof l.createdAt === 'string' ? l.createdAt : new Date().toISOString(),
      });
    }

    const items: BookmarkItem[] = [];
    for (const rawItem of obj.items) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const it = rawItem as Record<string, unknown>;
      if (typeof it.id !== 'string' || typeof it.title !== 'string' || !it.title.trim()) continue;
      const type = VALID_TYPES.includes(it.type as BookmarkType)
        ? (it.type as BookmarkType)
        : 'link';
      const url = typeof it.url === 'string' ? normalizeUrl(it.url) : undefined;
      const highlights = Array.isArray(it.highlights)
        ? it.highlights
            .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
            .map((h) => ({
              id: typeof h.id === 'string' ? h.id : createEntityId('hl'),
              quote: typeof h.quote === 'string' ? h.quote.trim() : '',
              note: typeof h.note === 'string' ? h.note.trim() : '',
              color: VALID_COLORS.includes(h.color as HighlightColor)
                ? (h.color as HighlightColor)
                : 'yellow',
              createdAt:
                typeof h.createdAt === 'string' ? h.createdAt : new Date().toISOString(),
            }))
            .filter((h) => h.quote.length > 0)
        : [];

      const createdAt =
        typeof it.createdAt === 'string' ? it.createdAt : new Date().toISOString();

      items.push({
        id: it.id,
        type,
        title: it.title.trim(),
        url,
        domain: url ? extractDomain(url) : typeof it.domain === 'string' ? it.domain : undefined,
        summary: typeof it.summary === 'string' ? it.summary : '',
        content: typeof it.content === 'string' ? it.content : '',
        personalNote: typeof it.personalNote === 'string' ? it.personalNote : '',
        language: typeof it.language === 'string' ? it.language : undefined,
        coverAccent: COVER_ACCENTS.includes(it.coverAccent as CoverAccent)
          ? (it.coverAccent as CoverAccent)
          : pickCoverAccent(it.title),
        tags: Array.isArray(it.tags)
          ? normalizeTags(it.tags.filter((t): t is string => typeof t === 'string'))
          : [],
        listIds: Array.isArray(it.listIds)
          ? it.listIds.filter((id): id is string => typeof id === 'string')
          : [],
        favourite: Boolean(it.favourite),
        archived: Boolean(it.archived),
        highlights,
        createdAt,
        updatedAt: typeof it.updatedAt === 'string' ? it.updatedAt : createdAt,
      });
    }

    return {
      version: 1,
      items,
      lists,
      viewMode: obj.viewMode === 'list' ? 'list' : 'grid',
      sortBy:
        obj.sortBy === 'oldest' || obj.sortBy === 'title' || obj.sortBy === 'highlights'
          ? obj.sortBy
          : 'newest',
      theme: obj.theme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return null;
  }
}

import type {
  ConnectedKarakeepSession,
  KarakeepBookmark,
  KarakeepHostBridge,
  KarakeepList,
  KarakeepPaginatedBookmarks,
  KarakeepTag,
  KarakeepUserProfile,
} from './karakeep-types';

export function getKarakeepHostBridge(): KarakeepHostBridge | null {
  if (typeof window === 'undefined' || !window.karakeepNimiHost) {
    return null;
  }
  return window.karakeepNimiHost;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown; message?: unknown };
    if (typeof body?.error === 'string' && body.error.trim()) {
      return body.error.trim();
    }
    if (typeof body?.message === 'string' && body.message.trim()) {
      return body.message.trim();
    }
  } catch {
    // Fall back to HTTP status text.
  }
  if (response.status === 401 || response.status === 403) {
    return `Karakeep server rejected credentials (${response.status}). Check your API key.`;
  }
  return `Karakeep API error (${response.status}${response.statusText ? ` ${response.statusText}` : ''}).`;
}

async function karakeepJsonRequest<T>(
  url: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('accept')) {
    headers.set('accept', 'application/json');
  }
  const response = await fetchImpl(url, {
    ...init,
    headers,
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  return (await response.json()) as T;
}

export async function verifyCurrentUser(
  proxyBaseUrl: string,
  apiKey: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<KarakeepUserProfile> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('Enter a Karakeep Bearer API key.');
  }
  const data = await karakeepJsonRequest<KarakeepUserProfile>(
    `${proxyBaseUrl}/api/v1/users/me`,
    {
      method: 'GET',
      headers: {
        authorization: `Bearer ${trimmedKey}`,
      },
    },
    fetchImpl,
  );
  if (!data || typeof data.id !== 'string' || !data.id.trim()) {
    throw new Error('Unexpected response from Karakeep /api/v1/users/me.');
  }
  return data;
}

export interface FetchBookmarksOptions {
  readonly archived?: boolean;
  readonly favourited?: boolean;
  readonly sortOrder?: 'asc' | 'desc';
  readonly limit?: number;
  readonly cursor?: string;
  readonly includeContent?: boolean;
}

export async function fetchBookmarks(
  session: ConnectedKarakeepSession,
  options: FetchBookmarksOptions = {},
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<KarakeepPaginatedBookmarks> {
  const params = new URLSearchParams();
  if (options.archived !== undefined) {
    params.set('archived', String(options.archived));
  }
  if (options.favourited !== undefined) {
    params.set('favourited', String(options.favourited));
  }
  params.set('sortOrder', options.sortOrder ?? 'desc');
  params.set('limit', String(options.limit ?? 30));
  params.set('includeContent', String(options.includeContent ?? false));
  if (options.cursor) {
    params.set('cursor', options.cursor);
  }
  return karakeepJsonRequest<KarakeepPaginatedBookmarks>(
    `${session.proxyBaseUrl}/api/v1/bookmarks?${params.toString()}`,
    { method: 'GET' },
    fetchImpl,
  );
}

export interface SearchBookmarksOptions {
  readonly query: string;
  readonly sortOrder?: 'asc' | 'desc';
  readonly limit?: number;
  readonly cursor?: string;
  readonly includeContent?: boolean;
}

export async function searchBookmarks(
  session: ConnectedKarakeepSession,
  options: SearchBookmarksOptions,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<KarakeepPaginatedBookmarks> {
  const query = options.query.trim();
  if (!query) {
    return { bookmarks: [], nextCursor: null };
  }
  const params = new URLSearchParams({
    q: query,
    sortOrder: options.sortOrder ?? 'desc',
    limit: String(options.limit ?? 30),
    includeContent: String(options.includeContent ?? false),
  });
  if (options.cursor) {
    params.set('cursor', options.cursor);
  }
  return karakeepJsonRequest<KarakeepPaginatedBookmarks>(
    `${session.proxyBaseUrl}/api/v1/bookmarks/search?${params.toString()}`,
    { method: 'GET' },
    fetchImpl,
  );
}

export async function fetchBookmarkDetail(
  session: ConnectedKarakeepSession,
  bookmarkId: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<KarakeepBookmark> {
  return karakeepJsonRequest<KarakeepBookmark>(
    `${session.proxyBaseUrl}/api/v1/bookmarks/${encodeURIComponent(bookmarkId)}?includeContent=true`,
    { method: 'GET' },
    fetchImpl,
  );
}

export interface CreateLinkBookmarkInput {
  readonly url: string;
  readonly title?: string;
  readonly note?: string;
  readonly favourited?: boolean;
  readonly archived?: boolean;
}

export async function createLinkBookmark(
  session: ConnectedKarakeepSession,
  input: CreateLinkBookmarkInput,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<KarakeepBookmark> {
  const payload: Record<string, unknown> = {
    type: 'link',
    url: input.url.trim(),
    source: 'api',
  };
  if (input.title?.trim()) {
    payload.title = input.title.trim();
  }
  if (input.note?.trim()) {
    payload.note = input.note.trim();
  }
  if (input.favourited !== undefined) {
    payload.favourited = input.favourited;
  }
  if (input.archived !== undefined) {
    payload.archived = input.archived;
  }
  return karakeepJsonRequest<KarakeepBookmark>(
    `${session.proxyBaseUrl}/api/v1/bookmarks`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    },
    fetchImpl,
  );
}

export interface CreateTextBookmarkInput {
  readonly text: string;
  readonly title?: string;
  readonly note?: string;
  readonly sourceUrl?: string;
  readonly favourited?: boolean;
  readonly archived?: boolean;
}

export async function createTextBookmark(
  session: ConnectedKarakeepSession,
  input: CreateTextBookmarkInput,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<KarakeepBookmark> {
  const payload: Record<string, unknown> = {
    type: 'text',
    text: input.text.trim(),
    source: 'api',
  };
  if (input.title?.trim()) {
    payload.title = input.title.trim();
  }
  if (input.note?.trim()) {
    payload.note = input.note.trim();
  }
  if (input.sourceUrl?.trim()) {
    payload.sourceUrl = input.sourceUrl.trim();
  }
  if (input.favourited !== undefined) {
    payload.favourited = input.favourited;
  }
  if (input.archived !== undefined) {
    payload.archived = input.archived;
  }
  return karakeepJsonRequest<KarakeepBookmark>(
    `${session.proxyBaseUrl}/api/v1/bookmarks`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    },
    fetchImpl,
  );
}

export interface UpdateBookmarkPatch {
  readonly title?: string | null;
  readonly note?: string;
  readonly summary?: string | null;
  readonly archived?: boolean;
  readonly favourited?: boolean;
}

export async function updateBookmark(
  session: ConnectedKarakeepSession,
  bookmarkId: string,
  patch: UpdateBookmarkPatch,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<Partial<KarakeepBookmark> & { readonly id: string }> {
  return karakeepJsonRequest<Partial<KarakeepBookmark> & { readonly id: string }>(
    `${session.proxyBaseUrl}/api/v1/bookmarks/${encodeURIComponent(bookmarkId)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    },
    fetchImpl,
  );
}

export async function fetchLists(
  session: ConnectedKarakeepSession,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<readonly KarakeepList[]> {
  const data = await karakeepJsonRequest<{ readonly lists?: readonly KarakeepList[] }>(
    `${session.proxyBaseUrl}/api/v1/lists`,
    { method: 'GET' },
    fetchImpl,
  );
  return Array.isArray(data.lists) ? data.lists : [];
}

export async function fetchListBookmarks(
  session: ConnectedKarakeepSession,
  listId: string,
  options: { readonly sortOrder?: 'asc' | 'desc'; readonly limit?: number; readonly cursor?: string } = {},
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<KarakeepPaginatedBookmarks> {
  const params = new URLSearchParams({
    sortOrder: options.sortOrder ?? 'desc',
    limit: String(options.limit ?? 30),
    includeContent: 'false',
  });
  if (options.cursor) {
    params.set('cursor', options.cursor);
  }
  return karakeepJsonRequest<KarakeepPaginatedBookmarks>(
    `${session.proxyBaseUrl}/api/v1/lists/${encodeURIComponent(listId)}/bookmarks?${params.toString()}`,
    { method: 'GET' },
    fetchImpl,
  );
}

export async function fetchTags(
  session: ConnectedKarakeepSession,
  options: { readonly limit?: number; readonly cursor?: string } = {},
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ readonly tags: readonly KarakeepTag[]; readonly nextCursor: string | null }> {
  const params = new URLSearchParams({
    limit: String(options.limit ?? 100),
    sort: 'usage',
  });
  if (options.cursor) {
    params.set('cursor', options.cursor);
  }
  const data = await karakeepJsonRequest<{
    readonly tags?: readonly KarakeepTag[];
    readonly nextCursor?: string | null;
  }>(
    `${session.proxyBaseUrl}/api/v1/tags?${params.toString()}`,
    { method: 'GET' },
    fetchImpl,
  );
  return {
    tags: Array.isArray(data.tags) ? data.tags : [],
    nextCursor: typeof data.nextCursor === 'string' ? data.nextCursor : null,
  };
}

export async function fetchTagBookmarks(
  session: ConnectedKarakeepSession,
  tagId: string,
  options: { readonly sortOrder?: 'asc' | 'desc'; readonly limit?: number; readonly cursor?: string } = {},
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<KarakeepPaginatedBookmarks> {
  const params = new URLSearchParams({
    sortOrder: options.sortOrder ?? 'desc',
    limit: String(options.limit ?? 30),
    includeContent: 'false',
  });
  if (options.cursor) {
    params.set('cursor', options.cursor);
  }
  return karakeepJsonRequest<KarakeepPaginatedBookmarks>(
    `${session.proxyBaseUrl}/api/v1/tags/${encodeURIComponent(tagId)}/bookmarks?${params.toString()}`,
    { method: 'GET' },
    fetchImpl,
  );
}

export function getAssetUrl(session: ConnectedKarakeepSession, assetId: string): string {
  return `${session.proxyBaseUrl}/api/v1/assets/${encodeURIComponent(assetId)}`;
}

export function getBookmarkDisplayTitle(bookmark: KarakeepBookmark): string {
  if (bookmark.title?.trim()) {
    return bookmark.title.trim();
  }
  if (bookmark.content.type === 'link') {
    if (bookmark.content.title?.trim()) {
      return bookmark.content.title.trim();
    }
    return bookmark.content.url;
  }
  if (bookmark.content.type === 'text') {
    const firstLine = bookmark.content.text
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .find(Boolean);
    return firstLine ? firstLine.slice(0, 96) : 'Untitled Note';
  }
  if (bookmark.content.type === 'asset') {
    return bookmark.content.fileName?.trim() || `${bookmark.content.assetType.toUpperCase()} Asset`;
  }
  return 'Untitled Bookmark';
}

export function getBookmarkUrl(bookmark: KarakeepBookmark): string | null {
  if (bookmark.content.type === 'link') {
    return bookmark.content.url;
  }
  if (bookmark.content.type === 'text' || bookmark.content.type === 'asset') {
    return bookmark.content.sourceUrl?.trim() || null;
  }
  return null;
}

export function getBookmarkHostname(bookmark: KarakeepBookmark): string | null {
  const rawUrl = getBookmarkUrl(bookmark);
  if (!rawUrl) {
    return null;
  }
  try {
    return new URL(rawUrl).hostname.replace(/^www\./u, '');
  } catch {
    return null;
  }
}

export function getBookmarkPreviewAssetId(bookmark: KarakeepBookmark): string | null {
  if (bookmark.content.type === 'link') {
    if (bookmark.content.imageAssetId) {
      return bookmark.content.imageAssetId;
    }
    if (bookmark.content.screenshotAssetId) {
      return bookmark.content.screenshotAssetId;
    }
  }
  if (bookmark.content.type === 'asset' && bookmark.content.assetType === 'image') {
    return bookmark.content.assetId;
  }
  const imageAsset = bookmark.assets?.find(
    (asset) =>
      asset.assetType === 'linkBannerImage'
      || asset.assetType === 'screenshot'
      || asset.assetType === 'assetScreenshot'
      || asset.assetType === 'bannerImage',
  );
  return imageAsset?.id ?? null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/giu, ' ')
    .replace(/&amp;/giu, '&')
    .replace(/&lt;/giu, '<')
    .replace(/&gt;/giu, '>')
    .replace(/&quot;/giu, '"')
    .replace(/&#39;|&apos;/giu, "'")
    .replace(/&#x([0-9a-f]+);/giu, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/gu, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    });
}

/**
 * Converts archived HTML from Karakeep into safe plain-text paragraphs
 * without ever evaluating scripts or injecting raw HTML into the DOM.
 */
export function extractReadableParagraphsFromHtml(html: string): readonly string[] {
  const withoutDangerousBlocks = html
    .replace(/<(script|style|noscript|svg|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/giu, ' ')
    .replace(/<!--[\s\S]*?-->/gu, ' ')
    .replace(/<\/(p|div|h[1-6]|li|blockquote|pre|article|section|tr)>/giu, '\n\n')
    .replace(/<br\s*\/?>/giu, '\n')
    .replace(/<[^>]+>/gu, ' ');

  const decoded = decodeHtmlEntities(withoutDangerousBlocks);
  return decoded
    .split(/\n{2,}/u)
    .map((block) => block.replace(/[ \t\r\n]+/gu, ' ').trim())
    .filter((block) => block.length > 0);
}

export function getBookmarkPlainBody(bookmark: KarakeepBookmark): string {
  if (bookmark.content.type === 'text') {
    return bookmark.content.text.trim();
  }
  if (bookmark.content.type === 'link') {
    if (bookmark.content.htmlContent?.trim()) {
      return extractReadableParagraphsFromHtml(bookmark.content.htmlContent).join('\n\n');
    }
    if (bookmark.content.description?.trim()) {
      return bookmark.content.description.trim();
    }
    return '';
  }
  if (bookmark.content.type === 'asset') {
    return bookmark.content.content?.trim() || '';
  }
  return '';
}

export function getBookmarkExcerpt(bookmark: KarakeepBookmark): string {
  if (bookmark.summary?.trim()) {
    return bookmark.summary.trim();
  }
  if (bookmark.content.type === 'link') {
    if (bookmark.content.description?.trim()) {
      return bookmark.content.description.trim();
    }
    if (bookmark.content.htmlContent?.trim()) {
      const first = extractReadableParagraphsFromHtml(bookmark.content.htmlContent)[0];
      if (first) return first;
    }
  }
  if (bookmark.content.type === 'text') {
    return bookmark.content.text.trim();
  }
  if (bookmark.note?.trim()) {
    return bookmark.note.trim();
  }
  return '';
}

export function formatRelativeDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  const diffMs = Date.now() - parsed.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

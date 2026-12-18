import {
  getNimiShell,
  waitForNimiShell,
  type NimiAppScope,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import { loadKarakeepState } from '../karakeep/storage';
import type {
  BookmarkType,
  HighlightColor,
  KarakeepState,
} from '../karakeep/types';
import {
  collectAllHighlights,
  matchesBookmarkQuery,
  normalizeTag,
} from '../karakeep/utils';

export const KARAKEEP_BOOKMARKS_INTEGRATION_ID =
  'io.github.nimiplatform.karakeep.bookmarks.v1';
export const KARAKEEP_BOOKMARKS_DISPLAY_NAME = 'Karakeep · Bookmarks & Highlights';
export const KARAKEEP_SEARCH_BOOKMARKS_OP = 'bookmarks.search';
export const KARAKEEP_LIST_HIGHLIGHTS_OP = 'bookmarks.list_highlights';

export interface SearchBookmarksInput {
  readonly query?: string;
  readonly tag?: string;
  readonly listId?: string;
  readonly listName?: string;
  readonly type?: BookmarkType;
  readonly favouriteOnly?: boolean;
  readonly includeArchived?: boolean;
  readonly limit?: number;
}

export interface ExportedBookmarkSummary {
  readonly id: string;
  readonly type: BookmarkType;
  readonly title: string;
  readonly url?: string;
  readonly domain?: string;
  readonly summary: string;
  readonly tags: readonly string[];
  readonly listNames: readonly string[];
  readonly favourite: boolean;
  readonly archived: boolean;
  readonly highlightCount: number;
  readonly createdAt: string;
}

export interface SearchBookmarksOutput {
  readonly totalMatched: number;
  readonly items: readonly ExportedBookmarkSummary[];
}

export interface ListHighlightsInput {
  readonly query?: string;
  readonly color?: HighlightColor;
  readonly bookmarkId?: string;
  readonly tag?: string;
  readonly includeArchived?: boolean;
  readonly limit?: number;
}

export interface ExportedHighlightItem {
  readonly id: string;
  readonly bookmarkId: string;
  readonly bookmarkTitle: string;
  readonly bookmarkUrl?: string;
  readonly bookmarkDomain?: string;
  readonly quote: string;
  readonly note: string;
  readonly color: HighlightColor;
  readonly tags: readonly string[];
  readonly createdAt: string;
}

export interface ListHighlightsOutput {
  readonly totalHighlights: number;
  readonly highlights: readonly ExportedHighlightItem[];
}

const BOOKMARKS_SEARCH_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    query: { type: 'string', maxLength: 200 },
    tag: { type: 'string', maxLength: 64 },
    listId: { type: 'string', maxLength: 64 },
    listName: { type: 'string', maxLength: 64 },
    type: { type: 'string', enum: ['link', 'note', 'snippet', 'highlight'] },
    favouriteOnly: { type: 'boolean' },
    includeArchived: { type: 'boolean' },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
  },
});

const BOOKMARKS_SEARCH_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    totalMatched: { type: 'integer' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string', enum: ['link', 'note', 'snippet', 'highlight'] },
          title: { type: 'string' },
          url: { type: 'string' },
          domain: { type: 'string' },
          summary: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          listNames: { type: 'array', items: { type: 'string' } },
          favourite: { type: 'boolean' },
          archived: { type: 'boolean' },
          highlightCount: { type: 'integer' },
          createdAt: { type: 'string' },
        },
        required: [
          'id',
          'type',
          'title',
          'summary',
          'tags',
          'listNames',
          'favourite',
          'archived',
          'highlightCount',
          'createdAt',
        ],
      },
    },
  },
  required: ['totalMatched', 'items'],
});

const LIST_HIGHLIGHTS_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    query: { type: 'string', maxLength: 200 },
    color: { type: 'string', enum: ['yellow', 'green', 'blue', 'pink'] },
    bookmarkId: { type: 'string', maxLength: 64 },
    tag: { type: 'string', maxLength: 64 },
    includeArchived: { type: 'boolean' },
    limit: { type: 'integer', minimum: 1, maximum: 200 },
  },
});

const LIST_HIGHLIGHTS_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    totalHighlights: { type: 'integer' },
    highlights: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          bookmarkId: { type: 'string' },
          bookmarkTitle: { type: 'string' },
          bookmarkUrl: { type: 'string' },
          bookmarkDomain: { type: 'string' },
          quote: { type: 'string' },
          note: { type: 'string' },
          color: { type: 'string', enum: ['yellow', 'green', 'blue', 'pink'] },
          tags: { type: 'array', items: { type: 'string' } },
          createdAt: { type: 'string' },
        },
        required: [
          'id',
          'bookmarkId',
          'bookmarkTitle',
          'quote',
          'note',
          'color',
          'tags',
          'createdAt',
        ],
      },
    },
  },
  required: ['totalHighlights', 'highlights'],
});

export const KARAKEEP_BOOKMARKS_OPERATIONS: readonly NimiIntegrationProviderOperation[] =
  Object.freeze([
    {
      name: KARAKEEP_SEARCH_BOOKMARKS_OP,
      displayName: 'Search saved bookmarks & notes',
      description:
        'Search Karakeep bookmarks, notes, code snippets, and reading items by keyword, tag, list, type, or favourite status.',
      inputSchemaJson: BOOKMARKS_SEARCH_INPUT_SCHEMA,
      outputSchemaJson: BOOKMARKS_SEARCH_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
    {
      name: KARAKEEP_LIST_HIGHLIGHTS_OP,
      displayName: 'List reading highlights & annotations',
      description:
        'List colored reading highlights and personal annotations across Karakeep articles, optionally filtered by keyword, highlight color, tag, or source bookmark.',
      inputSchemaJson: LIST_HIGHLIGHTS_INPUT_SCHEMA,
      outputSchemaJson: LIST_HIGHLIGHTS_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
  ]);

const VALID_TYPES: readonly BookmarkType[] = ['link', 'note', 'snippet', 'highlight'];
const VALID_COLORS: readonly HighlightColor[] = ['yellow', 'green', 'blue', 'pink'];

export function selectBookmarksSearchPayload(
  state: KarakeepState,
  input: SearchBookmarksInput = {},
): SearchBookmarksOutput {
  const listById = new Map(state.lists.map((l) => [l.id, l]));
  const normalizedTag = input.tag ? normalizeTag(input.tag) : '';
  const listNameNeedle = input.listName?.trim().toLowerCase() ?? '';
  const rawLimit =
    typeof input.limit === 'number' && Number.isFinite(input.limit)
      ? Math.trunc(input.limit)
      : 30;
  const limit = Math.max(1, Math.min(100, rawLimit));

  const matched = state.items
    .filter((item) => {
      if (!input.includeArchived && item.archived) return false;
      if (input.favouriteOnly && !item.favourite) return false;
      if (input.type && item.type !== input.type) return false;
      if (normalizedTag && !item.tags.includes(normalizedTag)) return false;
      if (input.listId && !item.listIds.includes(input.listId)) return false;
      if (listNameNeedle) {
        const hasMatchingList = item.listIds.some((id) =>
          (listById.get(id)?.name ?? '').toLowerCase().includes(listNameNeedle),
        );
        if (!hasMatchingList) return false;
      }
      if (input.query && !matchesBookmarkQuery(item, input.query)) return false;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const items: ExportedBookmarkSummary[] = matched.slice(0, limit).map((item) => ({
    id: item.id,
    type: item.type,
    title: item.title,
    ...(item.url ? { url: item.url } : {}),
    ...(item.domain ? { domain: item.domain } : {}),
    summary: item.summary,
    tags: [...item.tags],
    listNames: item.listIds
      .map((id) => listById.get(id)?.name)
      .filter((name): name is string => Boolean(name)),
    favourite: item.favourite,
    archived: item.archived,
    highlightCount: item.highlights.length,
    createdAt: item.createdAt,
  }));

  return {
    totalMatched: matched.length,
    items,
  };
}

export function selectHighlightsListPayload(
  state: KarakeepState,
  input: ListHighlightsInput = {},
): ListHighlightsOutput {
  const rawLimit =
    typeof input.limit === 'number' && Number.isFinite(input.limit)
      ? Math.trunc(input.limit)
      : 50;
  const limit = Math.max(1, Math.min(200, rawLimit));

  const all = collectAllHighlights(state.items, {
    color: input.color ?? 'all',
    query: input.query ?? '',
    tag: input.tag,
    bookmarkId: input.bookmarkId,
    includeArchived: input.includeArchived ?? false,
  });

  const highlights: ExportedHighlightItem[] = all.slice(0, limit).map((hl) => ({
    id: hl.id,
    bookmarkId: hl.bookmarkId,
    bookmarkTitle: hl.bookmarkTitle,
    ...(hl.bookmarkUrl ? { bookmarkUrl: hl.bookmarkUrl } : {}),
    ...(hl.bookmarkDomain ? { bookmarkDomain: hl.bookmarkDomain } : {}),
    quote: hl.quote,
    note: hl.note,
    color: hl.color,
    tags: [...hl.bookmarkTags],
    createdAt: hl.createdAt,
  }));

  return {
    totalHighlights: all.length,
    highlights,
  };
}

export function dispatchKarakeepBookmarksOperation(
  readState: () => KarakeepState,
  operation: string,
  inputJson: string,
): unknown {
  let parsed: unknown = {};
  if (inputJson && inputJson.trim().length > 0) {
    try {
      parsed = JSON.parse(inputJson) as unknown;
    } catch {
      throw new Error('KARAKEEP_INVALID_INPUT');
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('KARAKEEP_INVALID_INPUT');
  }

  const obj = parsed as Record<string, unknown>;

  if (operation === KARAKEEP_SEARCH_BOOKMARKS_OP) {
    const rawType = typeof obj.type === 'string' ? obj.type.trim().toLowerCase() : undefined;
    const type =
      rawType && VALID_TYPES.includes(rawType as BookmarkType)
        ? (rawType as BookmarkType)
        : undefined;

    return selectBookmarksSearchPayload(readState(), {
      query: typeof obj.query === 'string' ? obj.query : undefined,
      tag: typeof obj.tag === 'string' ? obj.tag : undefined,
      listId: typeof obj.listId === 'string' ? obj.listId : undefined,
      listName: typeof obj.listName === 'string' ? obj.listName : undefined,
      type,
      favouriteOnly:
        typeof obj.favouriteOnly === 'boolean' ? obj.favouriteOnly : undefined,
      includeArchived:
        typeof obj.includeArchived === 'boolean' ? obj.includeArchived : undefined,
      limit: typeof obj.limit === 'number' ? obj.limit : undefined,
    });
  }

  if (operation === KARAKEEP_LIST_HIGHLIGHTS_OP) {
    const rawColor =
      typeof obj.color === 'string' ? obj.color.trim().toLowerCase() : undefined;
    const color =
      rawColor && VALID_COLORS.includes(rawColor as HighlightColor)
        ? (rawColor as HighlightColor)
        : undefined;

    return selectHighlightsListPayload(readState(), {
      query: typeof obj.query === 'string' ? obj.query : undefined,
      color,
      bookmarkId: typeof obj.bookmarkId === 'string' ? obj.bookmarkId : undefined,
      tag: typeof obj.tag === 'string' ? obj.tag : undefined,
      includeArchived:
        typeof obj.includeArchived === 'boolean' ? obj.includeArchived : undefined,
      limit: typeof obj.limit === 'number' ? obj.limit : undefined,
    });
  }

  throw new Error('KARAKEEP_UNSUPPORTED_OPERATION');
}

export async function serveKarakeepBookmarksScope(
  provider: NimiAppIntegrationProvider,
  readState: () => KarakeepState,
  signal: AbortSignal,
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: KARAKEEP_BOOKMARKS_INTEGRATION_ID,
    displayName: KARAKEEP_BOOKMARKS_DISPLAY_NAME,
    skill:
      'Search saved Karakeep bookmarks, notes, and snippets, and list colored reading highlights with annotations.',
    operations: [...KARAKEEP_BOOKMARKS_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('KARAKEEP_TARGET_MISMATCH');
          }
          const payload = dispatchKarakeepBookmarksOperation(
            readState,
            call.operation,
            call.inputJson,
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^KARAKEEP_[A-Z_]+$/.test(cause.message)
              ? cause.message
              : 'KARAKEEP_OPERATION_FAILED';
        }

        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

/**
 * Passively attaches to `<nimi-shell>` and registers `io.github.nimiplatform.karakeep.bookmarks.v1`
 * via direct `scope.client.integration` whenever a connected Runtime scope is active.
 * Never opens Nimi Center or clears local bookmarks on disconnect.
 */
export function attachKarakeepBookmarksProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly readState?: () => KarakeepState;
  } = {},
): () => void {
  const readState = options.readState ?? (() => loadKarakeepState());
  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const candidate = (
      scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
    ).integration;
    if (
      !candidate ||
      typeof candidate.registerProvider !== 'function' ||
      typeof candidate.pollProvider !== 'function' ||
      typeof candidate.completeProvider !== 'function' ||
      typeof candidate.unregisterProvider !== 'function'
    ) {
      return;
    }

    const provider = candidate as NimiAppIntegrationProvider;
    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveKarakeepBookmarksScope(provider, readState, controller.signal)
      .catch(() => {
        // Provider unavailable or integration.provide not active on this session.
      })
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}

import type { NimiElectronAppBusinessServices } from '@nimiplatform/kit/shell/electron/main';
import type { NimiIntegrationProviderCall } from '@nimiplatform/sdk/app';
import {
  encodeKarakeepProxyBaseUrl,
  handleKarakeepProxyRequest,
  INTERNAL_KARAKEEP_COMPANION_ORIGIN,
  KARAKEEP_CONNECTION_ID_HEADER,
  type KarakeepConnectionProfile,
  type KarakeepConnectionStore,
  type KarakeepServerOriginAllowlist,
} from './karakeep-proxy.js';

export interface KarakeepCompletedCallRecord {
  readonly resultJson: string;
  readonly errorCode: string;
}

const MAX_COMPLETED_CALL_CACHE = 256;

export type KarakeepBookmarksIntegrationClient = Pick<
  NimiElectronAppBusinessServices['integration'],
  'registerProvider' | 'pollProvider' | 'completeProvider' | 'unregisterProvider'
>;

export const KARAKEEP_BOOKMARKS_INTEGRATION_ID = 'io.github.nimiplatform.karakeep.bookmarks.v1';
export const KARAKEEP_BOOKMARKS_INTEGRATION_DISPLAY_NAME =
  'Karakeep · Connected Bookmark Server';
export const BOOKMARKS_LIST_OP = 'bookmarks.list';
export const BOOKMARKS_SEARCH_OP = 'bookmarks.search';
export const BOOKMARKS_SAVE_LINK_OP = 'bookmarks.save_link';

const INTERNAL_COMPANION_ORIGIN = INTERNAL_KARAKEEP_COMPANION_ORIGIN;

export const KARAKEEP_BOOKMARK_OPERATIONS = [
  {
    name: BOOKMARKS_LIST_OP,
    displayName: 'List Karakeep bookmarks',
    description:
      'Reads live bookmarks from your connected Karakeep server with optional archived, favourited, listId, tagId, and pagination filters.',
    effect: 'read' as const,
    supportsCancel: false,
    retryPolicy: 'none' as const,
    inputSchemaJson: JSON.stringify({
      type: 'object',
      properties: {
        archived: { type: 'boolean' },
        favourited: { type: 'boolean' },
        listId: { type: 'string', minLength: 1, maxLength: 128 },
        tagId: { type: 'string', minLength: 1, maxLength: 128 },
        sortOrder: { type: 'string', enum: ['asc', 'desc'] },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
        cursor: { type: 'string', minLength: 1, maxLength: 256 },
      },
      required: [],
      additionalProperties: false,
    }),
    outputSchemaJson: JSON.stringify({ type: 'object' }),
  },
  {
    name: BOOKMARKS_SEARCH_OP,
    displayName: 'Search connected Karakeep server',
    description:
      'Searches bookmarks live on your connected Karakeep server via GET /api/v1/bookmarks/search.',
    effect: 'read' as const,
    supportsCancel: false,
    retryPolicy: 'none' as const,
    inputSchemaJson: JSON.stringify({
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 200 },
        sortOrder: { type: 'string', enum: ['asc', 'desc'] },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
        cursor: { type: 'string', minLength: 1, maxLength: 256 },
      },
      required: ['query'],
      additionalProperties: false,
    }),
    outputSchemaJson: JSON.stringify({ type: 'object' }),
  },
  {
    name: BOOKMARKS_SAVE_LINK_OP,
    displayName: 'Save link to Karakeep',
    description:
      'Saves a validated HTTP(S) URL with optional title and note directly to your connected Karakeep server via POST /api/v1/bookmarks.',
    effect: 'write' as const,
    supportsCancel: false,
    retryPolicy: 'none' as const,
    inputSchemaJson: JSON.stringify({
      type: 'object',
      properties: {
        url: { type: 'string', minLength: 8, maxLength: 2048 },
        title: { type: 'string', maxLength: 500 },
        note: { type: 'string', maxLength: 10000 },
        favourited: { type: 'boolean' },
        archived: { type: 'boolean' },
      },
      required: ['url'],
      additionalProperties: false,
    }),
    outputSchemaJson: JSON.stringify({ type: 'object' }),
  },
] as const;

export type KarakeepBookmarkOperationName =
  (typeof KARAKEEP_BOOKMARK_OPERATIONS)[number]['name'];
const OPERATION_NAMES = new Set<string>(KARAKEEP_BOOKMARK_OPERATIONS.map((op) => op.name));

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function parseJsonObjectInput(rawInputJson: string): Record<string, unknown> {
  const trimmed = rawInputJson.trim();
  if (!trimmed) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('KARAKEEP_INVALID_INPUT');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('KARAKEEP_INVALID_INPUT');
  }
  return parsed as Record<string, unknown>;
}

function assertOnlyAllowedKeys(input: Record<string, unknown>, allowed: readonly string[]): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(input)) {
    if (!allowedSet.has(key)) {
      throw new Error('KARAKEEP_INVALID_INPUT');
    }
  }
}

function parseOptionalLimit(raw: unknown, defaultLimit: number): number {
  if (raw === undefined) {
    return defaultLimit;
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 1 || raw > 50) {
    throw new Error('KARAKEEP_INVALID_INPUT');
  }
  return raw;
}

function parseOptionalBoolean(raw: unknown): boolean | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'boolean') {
    throw new Error('KARAKEEP_INVALID_INPUT');
  }
  return raw;
}

function parseOptionalSortOrder(raw: unknown): 'asc' | 'desc' | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (raw !== 'asc' && raw !== 'desc') {
    throw new Error('KARAKEEP_INVALID_INPUT');
  }
  return raw;
}

function parseOptionalId(raw: unknown, maxLength = 128): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new Error('KARAKEEP_INVALID_INPUT');
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLength || hasControlChars(trimmed)) {
    throw new Error('KARAKEEP_INVALID_INPUT');
  }
  return trimmed;
}

export function validateBookmarkSaveUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') {
    throw new Error('KARAKEEP_INVALID_URL');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new Error('KARAKEEP_INVALID_URL');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('KARAKEEP_INVALID_URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('KARAKEEP_INVALID_URL');
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    throw new Error('KARAKEEP_INVALID_URL');
  }
  return parsed.toString();
}

function mapBookmarkSummary(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const item = raw as Record<string, unknown>;
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  if (!id) {
    return null;
  }
  const content =
    item.content && typeof item.content === 'object' && !Array.isArray(item.content)
      ? (item.content as Record<string, unknown>)
      : {};
  const contentType = typeof content.type === 'string' ? content.type : 'unknown';
  const url =
    contentType === 'link' && typeof content.url === 'string'
      ? content.url
      : typeof content.sourceUrl === 'string'
        ? content.sourceUrl
        : null;
  const contentTitle = typeof content.title === 'string' && content.title.trim() ? content.title.trim() : null;
  const explicitTitle = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : null;
  const title = explicitTitle ?? contentTitle ?? url ?? 'Untitled Bookmark';
  const tags = Array.isArray(item.tags)
    ? item.tags
        .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object')
        .map((t) => (typeof t.name === 'string' ? t.name.trim() : ''))
        .filter(Boolean)
    : [];
  const snippetSource =
    typeof item.summary === 'string' && item.summary.trim()
      ? item.summary.trim()
      : typeof content.description === 'string' && content.description.trim()
        ? content.description.trim()
        : typeof content.text === 'string' && content.text.trim()
          ? content.text.trim()
          : '';

  return {
    id,
    type: contentType,
    title,
    url,
    summary: typeof item.summary === 'string' ? item.summary.slice(0, 600) : null,
    snippet: snippetSource.slice(0, 400),
    note: typeof item.note === 'string' ? item.note.slice(0, 1000) : null,
    archived: Boolean(item.archived),
    favourited: Boolean(item.favourited),
    tags,
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : null,
    modifiedAt: typeof item.modifiedAt === 'string' ? item.modifiedAt : null,
  };
}

export class KarakeepBookmarksCompanion {
  private readonly lifetime = new AbortController();
  private target?: string;
  private readonly active = new Map<string, AbortController>();

  constructor(
    private readonly integration: KarakeepBookmarksIntegrationClient,
    private readonly connectionStore: KarakeepConnectionStore,
    private readonly allowlist: KarakeepServerOriginAllowlist,
    private readonly fetchImpl?: typeof fetch,
    private readonly completedCalls: Map<string, KarakeepCompletedCallRecord> = new Map(),
  ) {}

  getTargetRef(): string | undefined {
    return this.target;
  }

  async serve(): Promise<void> {
    const registration = await this.integration.registerProvider({
      integrationId: KARAKEEP_BOOKMARKS_INTEGRATION_ID,
      displayName: KARAKEEP_BOOKMARKS_INTEGRATION_DISPLAY_NAME,
      operations: [...KARAKEEP_BOOKMARK_OPERATIONS],
      skill:
        'List, search, and save real HTTP(S) link bookmarks live against your connected Karakeep server. Fails closed when disconnected or given invalid inputs/URLs.',
    });
    this.target = registration.targetRef;

    try {
      while (!this.lifetime.signal.aborted) {
        const batch = await this.integration.pollProvider({ waitMs: 25_000 });
        if (this.lifetime.signal.aborted) {
          break;
        }
        for (const canceledCallId of batch.canceledCallIds) {
          this.active.get(canceledCallId)?.abort();
        }
        for (const call of batch.calls) {
          void this.handleCall(call).catch(() => {
            // Invalidated sessions cannot deliver completions.
          });
        }
      }
    } finally {
      this.stop();
      if (this.target) {
        try {
          await this.integration.unregisterProvider({ targetRef: this.target });
        } catch {
          // Ignore unregister failure after session invalidation or shutdown.
        }
      }
    }
  }

  stop(): void {
    this.lifetime.abort();
    for (const controller of this.active.values()) {
      controller.abort();
    }
  }

  private async requestConnectedKarakeep<T>(options: {
    readonly profile: KarakeepConnectionProfile;
    readonly apiPathWithQuery: string;
    readonly method: 'GET' | 'POST';
    readonly body?: Record<string, unknown>;
    readonly signal: AbortSignal;
  }): Promise<{
    readonly serverLabel: string;
    readonly data: T;
  }> {
    const { profile } = options;
    if (this.connectionStore.getActiveConnectionId() !== profile.connectionId) {
      throw new Error('KARAKEEP_CONNECTION_CHANGED');
    }

    const proxyBase = encodeKarakeepProxyBaseUrl(profile.serverUrl, INTERNAL_COMPANION_ORIGIN);
    const normalizedPath = options.apiPathWithQuery.startsWith('/')
      ? options.apiPathWithQuery
      : `/${options.apiPathWithQuery}`;
    const requestUrl = `${proxyBase}${normalizedPath}`;

    const headers: Record<string, string> = {
      accept: 'application/json',
      origin: INTERNAL_COMPANION_ORIGIN,
      [KARAKEEP_CONNECTION_ID_HEADER]: profile.connectionId,
    };
    let serializedBody: string | undefined;
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
      serializedBody = JSON.stringify(options.body);
    }

    const req = new Request(requestUrl, {
      method: options.method,
      headers,
      ...(serializedBody !== undefined ? { body: serializedBody } : {}),
      signal: options.signal,
    });

    const resp = await handleKarakeepProxyRequest(req, {
      allowlist: this.allowlist,
      fetchImpl: this.fetchImpl,
      getActiveAuthHeaders: (origin) => this.connectionStore.getAuthHeadersForOrigin(origin),
      getActiveConnectionId: () => this.connectionStore.getActiveConnectionId(),
      getActiveServerBasePath: (origin) => this.connectionStore.getBasePathnameForOrigin(origin),
      rendererOrigin: INTERNAL_COMPANION_ORIGIN,
      signal: options.signal,
      timeoutMs: 15_000,
    });

    if (resp.status === 409) {
      throw new Error('KARAKEEP_CONNECTION_CHANGED');
    }
    if (!resp.ok) {
      throw new Error(`KARAKEEP_UPSTREAM_${resp.status}`);
    }

    const data = (await resp.json()) as T;
    return {
      serverLabel: profile.serverLabel,
      data,
    };
  }

  async executeOperation(
    operation: KarakeepBookmarkOperationName,
    rawInputJson: string,
    signal: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const input = parseJsonObjectInput(rawInputJson);
    signal.throwIfAborted();

    const profile = this.connectionStore.get();
    if (!profile) {
      throw new Error('KARAKEEP_NOT_CONNECTED');
    }

    switch (operation) {
      case BOOKMARKS_LIST_OP: {
        assertOnlyAllowedKeys(input, [
          'archived',
          'favourited',
          'listId',
          'tagId',
          'sortOrder',
          'limit',
          'cursor',
        ]);
        const archived = parseOptionalBoolean(input.archived);
        const favourited = parseOptionalBoolean(input.favourited);
        const listId = parseOptionalId(input.listId);
        const tagId = parseOptionalId(input.tagId);
        if (listId && tagId) {
          throw new Error('KARAKEEP_INVALID_INPUT');
        }
        const sortOrder = parseOptionalSortOrder(input.sortOrder);
        const limit = parseOptionalLimit(input.limit, 25);
        const cursor = parseOptionalId(input.cursor, 256);

        const params = new URLSearchParams({
          limit: String(limit),
          includeContent: 'false',
        });
        if (sortOrder) {
          params.set('sortOrder', sortOrder);
        }
        if (cursor) {
          params.set('cursor', cursor);
        }

        let apiPath = '/api/v1/bookmarks';
        if (listId) {
          apiPath = `/api/v1/lists/${encodeURIComponent(listId)}/bookmarks`;
        } else if (tagId) {
          apiPath = `/api/v1/tags/${encodeURIComponent(tagId)}/bookmarks`;
        } else {
          if (archived !== undefined) {
            params.set('archived', String(archived));
          }
          if (favourited !== undefined) {
            params.set('favourited', String(favourited));
          }
        }

        const { serverLabel, data } = await this.requestConnectedKarakeep<{
          readonly bookmarks?: unknown;
          readonly nextCursor?: unknown;
        }>({
          profile,
          apiPathWithQuery: `${apiPath}?${params.toString()}`,
          method: 'GET',
          signal,
        });

        const rawBookmarks = Array.isArray(data.bookmarks) ? data.bookmarks : [];
        const bookmarks = rawBookmarks
          .map(mapBookmarkSummary)
          .filter((entry): entry is Record<string, unknown> => entry !== null);

        return {
          serverLabel,
          totalReturned: bookmarks.length,
          nextCursor: typeof data.nextCursor === 'string' ? data.nextCursor : null,
          bookmarks,
        };
      }

      case BOOKMARKS_SEARCH_OP: {
        assertOnlyAllowedKeys(input, ['query', 'sortOrder', 'limit', 'cursor']);
        if (typeof input.query !== 'string') {
          throw new Error('KARAKEEP_INVALID_INPUT');
        }
        const query = input.query.trim();
        if (!query || query.length > 200 || hasControlChars(query)) {
          throw new Error('KARAKEEP_INVALID_INPUT');
        }
        const sortOrder = parseOptionalSortOrder(input.sortOrder);
        const limit = parseOptionalLimit(input.limit, 25);
        const cursor = parseOptionalId(input.cursor, 256);

        const params = new URLSearchParams({
          q: query,
          limit: String(limit),
          includeContent: 'false',
        });
        if (sortOrder) {
          params.set('sortOrder', sortOrder);
        }
        if (cursor) {
          params.set('cursor', cursor);
        }

        const { serverLabel, data } = await this.requestConnectedKarakeep<{
          readonly bookmarks?: unknown;
          readonly nextCursor?: unknown;
        }>({
          profile,
          apiPathWithQuery: `/api/v1/bookmarks/search?${params.toString()}`,
          method: 'GET',
          signal,
        });

        const rawBookmarks = Array.isArray(data.bookmarks) ? data.bookmarks : [];
        const bookmarks = rawBookmarks
          .map(mapBookmarkSummary)
          .filter((entry): entry is Record<string, unknown> => entry !== null);

        return {
          serverLabel,
          query,
          totalReturned: bookmarks.length,
          nextCursor: typeof data.nextCursor === 'string' ? data.nextCursor : null,
          bookmarks,
        };
      }

      case BOOKMARKS_SAVE_LINK_OP: {
        assertOnlyAllowedKeys(input, ['url', 'title', 'note', 'favourited', 'archived']);
        const url = validateBookmarkSaveUrl(input.url);

        let title: string | undefined;
        if (input.title !== undefined) {
          if (typeof input.title !== 'string' || input.title.length > 500) {
            throw new Error('KARAKEEP_INVALID_INPUT');
          }
          const trimmed = input.title.trim();
          if (trimmed) {
            title = trimmed;
          }
        }

        let note: string | undefined;
        if (input.note !== undefined) {
          if (typeof input.note !== 'string' || input.note.length > 10_000) {
            throw new Error('KARAKEEP_INVALID_INPUT');
          }
          note = input.note.trim();
        }

        const favourited = parseOptionalBoolean(input.favourited);
        const archived = parseOptionalBoolean(input.archived);

        const payload: Record<string, unknown> = {
          type: 'link',
          url,
          source: 'api',
        };
        if (title !== undefined) {
          payload.title = title;
        }
        if (note !== undefined && note.length > 0) {
          payload.note = note;
        }
        if (favourited !== undefined) {
          payload.favourited = favourited;
        }
        if (archived !== undefined) {
          payload.archived = archived;
        }

        const { serverLabel, data } = await this.requestConnectedKarakeep<Record<string, unknown>>({
          profile,
          apiPathWithQuery: '/api/v1/bookmarks',
          method: 'POST',
          body: payload,
          signal,
        });

        const saved = mapBookmarkSummary(data);
        if (!saved) {
          throw new Error('KARAKEEP_UPSTREAM_INVALID_RESPONSE');
        }

        return {
          serverLabel,
          saved: true,
          bookmark: saved,
        };
      }
    }
  }

  private async dispatch(
    call: NimiIntegrationProviderCall,
    signal: AbortSignal,
  ): Promise<Record<string, unknown>> {
    if (call.targetRef !== this.target || !call.consumerRef || !OPERATION_NAMES.has(call.operation)) {
      throw new Error('KARAKEEP_OPERATION_UNAVAILABLE');
    }
    return this.executeOperation(
      call.operation as KarakeepBookmarkOperationName,
      call.inputJson,
      signal,
    );
  }

  private recordCompletedCall(callId: string, outcome: KarakeepCompletedCallRecord): void {
    if (this.completedCalls.size >= MAX_COMPLETED_CALL_CACHE) {
      const oldestKey = this.completedCalls.keys().next().value;
      if (oldestKey !== undefined) {
        this.completedCalls.delete(oldestKey);
      }
    }
    this.completedCalls.set(callId, outcome);
  }

  private async handleCall(call: NimiIntegrationProviderCall): Promise<void> {
    if (this.active.has(call.callId)) {
      return;
    }

    const previous = this.completedCalls.get(call.callId);
    if (previous) {
      if (!this.lifetime.signal.aborted) {
        await this.integration.completeProvider({
          callId: call.callId,
          resultJson: previous.resultJson,
          errorCode: previous.errorCode,
        });
      }
      return;
    }

    const controller = new AbortController();
    this.active.set(call.callId, controller);
    try {
      let resultJson = '';
      let errorCode = '';
      try {
        resultJson = JSON.stringify(await this.dispatch(call, controller.signal));
      } catch (error) {
        errorCode =
          error instanceof Error && /^KARAKEEP_[A-Z0-9_]+$/u.test(error.message)
            ? error.message
            : 'KARAKEEP_REQUEST_FAILED';
      }
      if (!controller.signal.aborted) {
        this.recordCompletedCall(call.callId, { resultJson, errorCode });
      }
      if (controller.signal.aborted || this.lifetime.signal.aborted) {
        return;
      }
      await this.integration.completeProvider({
        callId: call.callId,
        resultJson,
        errorCode,
      });
    } finally {
      this.active.delete(call.callId);
    }
  }
}

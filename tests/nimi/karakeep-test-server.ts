import http from 'node:http';
import type {
  KarakeepBookmark,
  KarakeepList,
  KarakeepTag,
  KarakeepUserProfile,
} from '../../src/core/karakeep-types';

export interface TestKarakeepServerHandle {
  readonly origin: string;
  readonly validApiKey: string;
  readonly user: KarakeepUserProfile;
  readonly assetPngBytes: Buffer;
  readonly recordedAuthHeaders: string[];
  readonly recordedPatchBodies: Array<{ readonly id: string; readonly body: Record<string, unknown> }>;
  readonly recordedCreatedBookmarks: KarakeepBookmark[];
  requestCount: () => number;
  getBookmarkById: (id: string) => KarakeepBookmark | undefined;
  close: () => Promise<void>;
}

const SAMPLE_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cf000000020101e221bc330000000049454e44ae426082',
  'hex',
);

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>);
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

export interface TestKarakeepServerOptions {
  readonly validApiKey?: string;
  readonly user?: Partial<KarakeepUserProfile>;
}

export async function startTestKarakeepServer(
  options: TestKarakeepServerOptions = {},
): Promise<TestKarakeepServerHandle> {
  const validApiKey = options.validApiKey ?? 'ak2_test_karakeep_secret_token_9f3c';
  const user: KarakeepUserProfile = {
    id: options.user?.id ?? 'usr_karakeep_01',
    name: options.user?.name ?? 'Ada Lovelace',
    email: options.user?.email ?? 'ada@karakeep.test',
    image: options.user?.image ?? null,
    localUser: options.user?.localUser ?? true,
  };

  let totalRequests = 0;
  let nextCreatedId = 100;
  const recordedAuthHeaders: string[] = [];
  const recordedPatchBodies: Array<{ readonly id: string; readonly body: Record<string, unknown> }> =
    [];
  const recordedCreatedBookmarks: KarakeepBookmark[] = [];

  const lists: KarakeepList[] = [
    {
      id: 'list_systems',
      name: 'Distributed Systems',
      description: 'Core engineering papers and architecture posts',
      icon: '🧠',
      parentId: null,
      type: 'manual',
      query: null,
      public: false,
      hasCollaborators: false,
      userRole: 'owner',
    },
    {
      id: 'list_readlater',
      name: 'Weekend Reading',
      description: 'Longform essays and design notes',
      icon: '📚',
      parentId: null,
      type: 'manual',
      query: null,
      public: false,
      hasCollaborators: false,
      userRole: 'owner',
    },
  ];

  const tags: KarakeepTag[] = [
    {
      id: 'tag_sqlite',
      name: 'sqlite',
      numBookmarks: 2,
      numBookmarksByAttachedType: { ai: 1, human: 1 },
    },
    {
      id: 'tag_localfirst',
      name: 'local-first',
      numBookmarks: 1,
      numBookmarksByAttachedType: { ai: 0, human: 1 },
    },
  ];

  const bookmarks = new Map<string, KarakeepBookmark>([
    [
      'bm_sqlite_wal',
      {
        id: 'bm_sqlite_wal',
        createdAt: '2026-12-18T10:00:00.000Z',
        modifiedAt: '2026-12-18T12:00:00.000Z',
        title: 'Write-Ahead Logging in SQLite Explained',
        archived: false,
        favourited: true,
        taggingStatus: 'success',
        summarizationStatus: 'success',
        note: 'Compare checkpoint thresholds with our desktop cache.',
        summary:
          'Explains how SQLite WAL mode enables concurrent readers alongside a single writer without blocking.',
        source: 'extension',
        userId: user.id,
        tags: [
          { id: 'tag_sqlite', name: 'sqlite', attachedBy: 'human' },
          { id: 'tag_localfirst', name: 'local-first', attachedBy: 'ai' },
        ],
        content: {
          type: 'link',
          url: 'https://sqlite.org/wal.html',
          title: 'Write-Ahead Logging in SQLite Explained',
          description: 'Technical guide to SQLite WAL concurrency and checkpointing.',
          imageAssetId: 'asset_wal_banner',
          screenshotAssetId: 'asset_wal_shot',
          author: 'D. Richard Hipp',
          publisher: 'SQLite Consortium',
          htmlContent:
            '<article><h1>Write-Ahead Logging</h1><script>alert("xss")</script><p>WAL mode appends changes to a separate log file so readers never block writers.</p><p>Checkpointing transfers committed frames back into the primary database file.</p></article>',
          crawlStatus: 'success',
        },
        assets: [
          { id: 'asset_wal_banner', assetType: 'linkBannerImage', fileName: 'wal.png' },
          { id: 'asset_wal_shot', assetType: 'screenshot', fileName: 'shot.png' },
        ],
      },
    ],
    [
      'bm_crdt_note',
      {
        id: 'bm_crdt_note',
        createdAt: '2026-12-17T08:30:00.000Z',
        modifiedAt: null,
        title: 'Local-First Sync Checklist',
        archived: false,
        favourited: false,
        taggingStatus: 'success',
        summarizationStatus: null,
        note: null,
        summary: null,
        source: 'api',
        userId: user.id,
        tags: [{ id: 'tag_localfirst', name: 'local-first', attachedBy: 'human' }],
        content: {
          type: 'text',
          text: 'Keep user data portable, validate inputs at trust boundaries, and avoid hidden remote dependencies.',
          sourceUrl: null,
        },
        assets: [],
      },
    ],
    [
      'bm_archived_rfc',
      {
        id: 'bm_archived_rfc',
        createdAt: '2026-12-10T15:00:00.000Z',
        modifiedAt: '2026-12-12T09:00:00.000Z',
        title: 'HTTP Semantics RFC 9110 Reference',
        archived: true,
        favourited: false,
        taggingStatus: 'success',
        summarizationStatus: 'success',
        note: 'Section 15.4 defines 307/308 redirect method and body preservation.',
        summary: 'Authoritative specification of HTTP methods, headers, and redirect semantics.',
        source: 'web',
        userId: user.id,
        tags: [{ id: 'tag_sqlite', name: 'sqlite', attachedBy: 'ai' }],
        content: {
          type: 'link',
          url: 'https://www.rfc-editor.org/rfc/rfc9110.html',
          title: 'HTTP Semantics RFC 9110',
          description: 'Core HTTP semantics including 307 and 308 redirect rules.',
          htmlContent:
            '<p>Status codes 307 and 308 preserve both request method and body when redirecting.</p>',
          crawlStatus: 'success',
        },
        assets: [],
      },
    ],
  ]);

  const listMembers = new Map<string, string[]>([
    ['list_systems', ['bm_sqlite_wal', 'bm_archived_rfc']],
    ['list_readlater', ['bm_crdt_note']],
  ]);

  const server = http.createServer(async (req, res) => {
    totalRequests += 1;
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const method = (req.method ?? 'GET').toUpperCase();
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    recordedAuthHeaders.push(authHeader);

    if (authHeader !== `Bearer ${validApiKey}`) {
      sendJson(res, 401, { error: 'Unauthorized: invalid or missing Karakeep Bearer API key.' });
      return;
    }

    // GET /api/v1/users/me
    if (method === 'GET' && url.pathname === '/api/v1/users/me') {
      sendJson(res, 200, user);
      return;
    }

    // GET /api/v1/lists
    if (method === 'GET' && url.pathname === '/api/v1/lists') {
      sendJson(res, 200, { lists });
      return;
    }

    // GET /api/v1/lists/:listId/bookmarks
    const listBmMatch = /^\/api\/v1\/lists\/([^/]+)\/bookmarks$/u.exec(url.pathname);
    if (method === 'GET' && listBmMatch) {
      const listId = decodeURIComponent(listBmMatch[1]!);
      const ids = listMembers.get(listId) ?? [];
      const items = ids
        .map((id) => bookmarks.get(id))
        .filter((item): item is KarakeepBookmark => Boolean(item));
      sendJson(res, 200, { bookmarks: items, nextCursor: null });
      return;
    }

    // GET /api/v1/tags
    if (method === 'GET' && url.pathname === '/api/v1/tags') {
      sendJson(res, 200, { tags, nextCursor: null });
      return;
    }

    // GET /api/v1/tags/:tagId/bookmarks
    const tagBmMatch = /^\/api\/v1\/tags\/([^/]+)\/bookmarks$/u.exec(url.pathname);
    if (method === 'GET' && tagBmMatch) {
      const tagId = decodeURIComponent(tagBmMatch[1]!);
      const items = [...bookmarks.values()].filter((bm) =>
        bm.tags.some((t) => t.id === tagId),
      );
      sendJson(res, 200, { bookmarks: items, nextCursor: null });
      return;
    }

    // GET /api/v1/assets/:assetId
    const assetMatch = /^\/api\/v1\/assets\/([^/]+)$/u.exec(url.pathname);
    if (method === 'GET' && assetMatch) {
      const assetId = decodeURIComponent(assetMatch[1]!);
      if (assetId === 'asset_wal_banner' || assetId === 'asset_wal_shot') {
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Content-Length': String(SAMPLE_PNG_BYTES.length),
          'Cache-Control': 'private, max-age=600',
        });
        res.end(SAMPLE_PNG_BYTES);
        return;
      }
      sendJson(res, 404, { error: 'Asset not found' });
      return;
    }

    // GET /api/v1/bookmarks/search
    if (method === 'GET' && url.pathname === '/api/v1/bookmarks/search') {
      const query = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      if (!query) {
        sendJson(res, 400, { error: 'Missing query parameter q' });
        return;
      }
      const limit = Number(url.searchParams.get('limit') ?? 50);
      const matched = [...bookmarks.values()]
        .filter((bm) => {
          const hay = [
            bm.title ?? '',
            bm.summary ?? '',
            bm.note ?? '',
            bm.content.type === 'link'
              ? `${bm.content.url} ${bm.content.title ?? ''} ${bm.content.description ?? ''} ${bm.content.htmlContent ?? ''}`
              : bm.content.type === 'text'
                ? bm.content.text
                : '',
            bm.tags.map((t) => t.name).join(' '),
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(query);
        })
        .slice(0, Number.isFinite(limit) && limit > 0 ? limit : 50);
      sendJson(res, 200, { bookmarks: matched, nextCursor: null });
      return;
    }

    // GET /api/v1/bookmarks
    if (method === 'GET' && url.pathname === '/api/v1/bookmarks') {
      const archivedParam = url.searchParams.get('archived');
      const favouritedParam = url.searchParams.get('favourited');
      const limit = Number(url.searchParams.get('limit') ?? 50);
      const items = [...bookmarks.values()]
        .filter((bm) => {
          if (archivedParam === 'true' && !bm.archived) return false;
          if (archivedParam === 'false' && bm.archived) return false;
          if (favouritedParam === 'true' && !bm.favourited) return false;
          if (favouritedParam === 'false' && bm.favourited) return false;
          return true;
        })
        .slice(0, Number.isFinite(limit) && limit > 0 ? limit : 50);
      sendJson(res, 200, { bookmarks: items, nextCursor: null });
      return;
    }

    // POST /api/v1/bookmarks
    if (method === 'POST' && url.pathname === '/api/v1/bookmarks') {
      const body = await readJsonBody(req);
      const type = body.type;
      const id = `bm_created_${nextCreatedId++}`;
      const now = new Date().toISOString();

      if (type === 'link' && typeof body.url === 'string' && body.url.trim()) {
        const created: KarakeepBookmark = {
          id,
          createdAt: now,
          modifiedAt: null,
          title: typeof body.title === 'string' ? body.title : null,
          archived: Boolean(body.archived),
          favourited: Boolean(body.favourited),
          taggingStatus: 'pending',
          summarizationStatus: 'pending',
          note: typeof body.note === 'string' ? body.note : null,
          summary: null,
          source: typeof body.source === 'string' ? body.source : 'api',
          userId: user.id,
          tags: [],
          content: {
            type: 'link',
            url: body.url.trim(),
            title: typeof body.title === 'string' ? body.title : null,
            crawlStatus: 'pending',
          },
          assets: [],
        };
        bookmarks.set(id, created);
        recordedCreatedBookmarks.push(created);
        sendJson(res, 201, created);
        return;
      }

      if (type === 'text' && typeof body.text === 'string' && body.text.trim()) {
        const created: KarakeepBookmark = {
          id,
          createdAt: now,
          modifiedAt: null,
          title: typeof body.title === 'string' ? body.title : null,
          archived: Boolean(body.archived),
          favourited: Boolean(body.favourited),
          taggingStatus: 'pending',
          summarizationStatus: null,
          note: typeof body.note === 'string' ? body.note : null,
          summary: null,
          source: typeof body.source === 'string' ? body.source : 'api',
          userId: user.id,
          tags: [],
          content: {
            type: 'text',
            text: body.text.trim(),
            sourceUrl: typeof body.sourceUrl === 'string' ? body.sourceUrl : null,
          },
          assets: [],
        };
        bookmarks.set(id, created);
        recordedCreatedBookmarks.push(created);
        sendJson(res, 201, created);
        return;
      }

      sendJson(res, 400, { error: 'Invalid bookmark payload' });
      return;
    }

    // POST / DELETE /api/v1/bookmarks/:bookmarkId/tags
    const bookmarkTagsMatch = /^\/api\/v1\/bookmarks\/([^/]+)\/tags$/u.exec(url.pathname);
    if (bookmarkTagsMatch) {
      const id = decodeURIComponent(bookmarkTagsMatch[1]!);
      const existing = bookmarks.get(id);
      if (!existing) {
        sendJson(res, 404, { error: 'Bookmark not found' });
        return;
      }
      const body = await readJsonBody(req);
      const tagEntries = Array.isArray(body.tags) ? body.tags : [];
      if (method === 'POST') {
        const attached: string[] = [];
        const nextTags = [...existing.tags];
        for (const entry of tagEntries) {
          if (!entry || typeof entry !== 'object') continue;
          const tagName = typeof (entry as { tagName?: unknown }).tagName === 'string'
            ? (entry as { tagName: string }).tagName.trim()
            : '';
          if (!tagName) continue;
          let tagObj = tags.find((t) => t.name.toLowerCase() === tagName.toLowerCase());
          if (!tagObj) {
            tagObj = {
              id: `tag_${tagName.toLowerCase().replace(/[^a-z0-9]+/gu, '_')}`,
              name: tagName,
              numBookmarks: 0,
              numBookmarksByAttachedType: { ai: 0, human: 0 },
            };
            tags.push(tagObj);
          }
          if (!nextTags.some((t) => t.id === tagObj.id)) {
            nextTags.push({ id: tagObj.id, name: tagObj.name, attachedBy: 'human' });
            attached.push(tagObj.id);
          }
        }
        bookmarks.set(id, { ...existing, tags: nextTags });
        sendJson(res, 200, { attached });
        return;
      }
      if (method === 'DELETE') {
        const detached: string[] = [];
        const idsToRemove = new Set<string>();
        for (const entry of tagEntries) {
          if (!entry || typeof entry !== 'object') continue;
          const tagId = typeof (entry as { tagId?: unknown }).tagId === 'string'
            ? (entry as { tagId: string }).tagId.trim()
            : '';
          if (tagId) {
            idsToRemove.add(tagId);
          }
        }
        const nextTags = existing.tags.filter((t) => {
          if (idsToRemove.has(t.id)) {
            detached.push(t.id);
            return false;
          }
          return true;
        });
        bookmarks.set(id, { ...existing, tags: nextTags });
        sendJson(res, 200, { detached });
        return;
      }
    }

    // GET / PATCH /api/v1/bookmarks/:bookmarkId
    const bookmarkMatch = /^\/api\/v1\/bookmarks\/([^/]+)$/u.exec(url.pathname);
    if (bookmarkMatch) {
      const id = decodeURIComponent(bookmarkMatch[1]!);
      const existing = bookmarks.get(id);
      if (!existing) {
        sendJson(res, 404, { error: 'Bookmark not found' });
        return;
      }
      if (method === 'GET') {
        sendJson(res, 200, existing);
        return;
      }
      if (method === 'PATCH') {
        const patch = await readJsonBody(req);
        recordedPatchBodies.push({ id, body: patch });
        const updated: KarakeepBookmark = {
          ...existing,
          modifiedAt: new Date().toISOString(),
          ...(Object.hasOwn(patch, 'title')
            ? { title: typeof patch.title === 'string' ? patch.title : null }
            : {}),
          ...(Object.hasOwn(patch, 'note')
            ? { note: typeof patch.note === 'string' ? patch.note : null }
            : {}),
          ...(Object.hasOwn(patch, 'summary')
            ? { summary: typeof patch.summary === 'string' ? patch.summary : null }
            : {}),
          ...(typeof patch.archived === 'boolean' ? { archived: patch.archived } : {}),
          ...(typeof patch.favourited === 'boolean' ? { favourited: patch.favourited } : {}),
        };
        bookmarks.set(id, updated);
        sendJson(res, 200, updated);
        return;
      }
    }

    sendJson(res, 404, { error: `Unhandled route: ${method} ${url.pathname}` });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  return {
    origin: `http://127.0.0.1:${port}`,
    validApiKey,
    user,
    assetPngBytes: SAMPLE_PNG_BYTES,
    recordedAuthHeaders,
    recordedPatchBodies,
    recordedCreatedBookmarks,
    requestCount: () => totalRequests,
    getBookmarkById: (id) => bookmarks.get(id),
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

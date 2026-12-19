import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createLinkBookmark,
  createTextBookmark,
  extractReadableParagraphsFromHtml,
  fetchBookmarkDetail,
  fetchBookmarks,
  fetchListBookmarks,
  fetchLists,
  fetchTagBookmarks,
  fetchTags,
  getAssetUrl,
  searchBookmarks,
  updateBookmark,
  verifyCurrentUser,
} from '../../src/core/karakeep-api';
import {
  encodeKarakeepProxyBaseUrl,
  handleKarakeepProxyRequest,
  KarakeepConnectionStore,
  KarakeepServerOriginAllowlist,
  normalizeKarakeepServerUrl,
  parseKarakeepProxyRequestUrl,
  validateKarakeepServerOrigin,
} from '../../src-electron/karakeep-proxy';
import { startTestKarakeepServer } from './karakeep-test-server';

const RENDERER_ORIGIN = 'https://karakeep.invalid';

describe('Karakeep scoped main-process proxy & official /api/v1/* wire protocol', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('validates Karakeep server origins and blocks non-HTTP schemes, cloud metadata, credentials, and control chars', () => {
    expect(validateKarakeepServerOrigin('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
    expect(validateKarakeepServerOrigin('http://192.168.1.50:3000/karakeep/')).toBe(
      'http://192.168.1.50:3000',
    );
    expect(validateKarakeepServerOrigin('https://karakeep.example.com')).toBe(
      'https://karakeep.example.com',
    );
    expect(validateKarakeepServerOrigin('http://[::1]:3000')).toBe('http://[::1]:3000');

    expect(normalizeKarakeepServerUrl('https://karakeep.example.com/api/v1/')).toBe(
      'https://karakeep.example.com',
    );
    expect(normalizeKarakeepServerUrl('http://192.168.1.50:3000/hoarder/')).toBe(
      'http://192.168.1.50:3000/hoarder',
    );

    expect(() => validateKarakeepServerOrigin('file:///C:/Windows/win.ini')).toThrow();
    expect(() => validateKarakeepServerOrigin('ftp://192.168.1.10:21')).toThrow();
    expect(() =>
      validateKarakeepServerOrigin('http://169.254.169.254/latest/meta-data'),
    ).toThrow(/blocked/i);
    expect(() => validateKarakeepServerOrigin('http://[fd00:ec2::254]/latest')).toThrow(
      /blocked/i,
    );
    expect(() =>
      validateKarakeepServerOrigin('http://metadata.google.internal/computeMetadata/v1/'),
    ).toThrow(/blocked/i);
    expect(() => validateKarakeepServerOrigin('http://user:pass@127.0.0.1:3000')).toThrow(
      /credentials/i,
    );
    expect(() => validateKarakeepServerOrigin('http://127.0.0.1:3000/\u0000evil')).toThrow();
    expect(() => validateKarakeepServerOrigin('https://karakeep.invalid/')).toThrow(/blocked/i);
  });

  it('round-trips encoded proxy URLs including reverse-proxy subpaths and IPv6 loopback', () => {
    const encoded = encodeKarakeepProxyBaseUrl(
      'http://192.168.1.50:3000/hoarder/',
      RENDERER_ORIGIN,
    );
    expect(encoded).toBe(
      'https://karakeep.invalid/_karakeep_proxy/http/192.168.1.50:3000/hoarder',
    );
    expect(encodeKarakeepProxyBaseUrl(encoded, RENDERER_ORIGIN)).toBe(encoded);

    const parsed = parseKarakeepProxyRequestUrl(
      new URL(`${encoded}/api/v1/bookmarks/search?q=sqlite`),
    );
    expect(parsed.targetOrigin).toBe('http://192.168.1.50:3000');
    expect(parsed.targetUrl.href).toBe(
      'http://192.168.1.50:3000/hoarder/api/v1/bookmarks/search?q=sqlite',
    );

    const ipv6Encoded = encodeKarakeepProxyBaseUrl('http://[::1]:3000', RENDERER_ORIGIN);
    const ipv6Parsed = parseKarakeepProxyRequestUrl(new URL(`${ipv6Encoded}/api/v1/users/me`));
    expect(ipv6Parsed.targetOrigin).toBe('http://[::1]:3000');
    expect(ipv6Parsed.targetUrl.href).toBe('http://[::1]:3000/api/v1/users/me');
  });

  it('exercises full Karakeep /api/v1/* wire protocol through scoped proxy: users/me, bookmarks list/search/detail/POST/PATCH, lists, tags, and assets/{id}', async () => {
    const kkServer = await startTestKarakeepServer();
    cleanups.push(() => kkServer.close());

    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'karakeep-companion-test-'));
    cleanups.push(() => rm(tempDir, { force: true, recursive: true }));

    const allowlistPath = path.join(tempDir, 'karakeep-companion', 'proxy-allowlist.json');
    const connectionPath = path.join(tempDir, 'karakeep-companion', 'connection.json');
    const allowlist = new KarakeepServerOriginAllowlist(allowlistPath);
    const store = new KarakeepConnectionStore(connectionPath, allowlist);
    await allowlist.syncOrigins([kkServer.origin]);

    const proxyBaseUrl = encodeKarakeepProxyBaseUrl(kkServer.origin, RENDERER_ORIGIN);
    const proxyFetch: typeof fetch = (input, init) => {
      const req = new Request(input, init);
      return handleKarakeepProxyRequest(req, {
        allowlist,
        getActiveAuthHeaders: (origin) => store.getAuthHeadersForOrigin(origin),
        rendererOrigin: RENDERER_ORIGIN,
      });
    };

    // 1. GET /api/v1/users/me rejects wrong key and accepts valid Bearer API key
    await expect(verifyCurrentUser(proxyBaseUrl, 'wrong-key', proxyFetch)).rejects.toThrow(
      /Unauthorized/i,
    );
    const me = await verifyCurrentUser(proxyBaseUrl, kkServer.validApiKey, proxyFetch);
    expect(me.id).toBe('usr_karakeep_01');
    expect(me.name).toBe('Ada Lovelace');
    expect(me.email).toBe('ada@karakeep.test');

    // 2. Persist connection under userData/karakeep-companion/connection.json and verify reload + no apiKey leak in public profile
    await store.save({
      serverUrl: kkServer.origin,
      serverOrigin: kkServer.origin,
      serverLabel: new URL(kkServer.origin).host,
      userId: me.id,
      userName: me.name ?? 'Ada',
      userEmail: me.email ?? null,
      localUser: me.localUser,
      apiKey: kkServer.validApiKey,
      connectedAt: '2026-12-19T12:00:00Z',
    });

    const rawSaved = JSON.parse(await readFile(connectionPath, 'utf8')) as {
      serverOrigin: string;
      apiKey: string;
    };
    expect(rawSaved.serverOrigin).toBe(kkServer.origin);
    expect(rawSaved.apiKey).toBe(kkServer.validApiKey);

    const reloadedAllowlist = new KarakeepServerOriginAllowlist(allowlistPath);
    const reloadedStore = new KarakeepConnectionStore(connectionPath, reloadedAllowlist);
    await reloadedStore.load();
    const publicProfile = reloadedStore.getPublicProfile()!;
    expect('apiKey' in publicProfile).toBe(false);
    expect(reloadedAllowlist.isAllowed(kkServer.origin)).toBe(true);

    const session = {
      ...publicProfile,
      proxyBaseUrl,
    };

    // 3. GET /api/v1/bookmarks (all active, favourites, archived) — Bearer injected automatically by proxy!
    const activePage = await fetchBookmarks(session, { archived: false }, proxyFetch);
    expect(activePage.bookmarks.map((b) => b.id)).toEqual(['bm_sqlite_wal', 'bm_crdt_note']);

    const favPage = await fetchBookmarks(session, { favourited: true }, proxyFetch);
    expect(favPage.bookmarks.map((b) => b.id)).toEqual(['bm_sqlite_wal']);

    const archivedPage = await fetchBookmarks(session, { archived: true }, proxyFetch);
    expect(archivedPage.bookmarks.map((b) => b.id)).toEqual(['bm_archived_rfc']);

    // 4. GET /api/v1/bookmarks/search?q=...
    const searchPage = await searchBookmarks(session, { query: 'checkpoint' }, proxyFetch);
    expect(searchPage.bookmarks.map((b) => b.id)).toEqual(['bm_sqlite_wal']);

    // 5. GET /api/v1/bookmarks/{bookmarkId}?includeContent=true + safe script stripping
    const detail = await fetchBookmarkDetail(session, 'bm_sqlite_wal', proxyFetch);
    expect(detail.content.type).toBe('link');
    if (detail.content.type === 'link') {
      const paragraphs = extractReadableParagraphsFromHtml(detail.content.htmlContent ?? '');
      expect(paragraphs.join(' ')).toContain('WAL mode appends changes');
      expect(paragraphs.join(' ')).not.toContain('alert("xss")');
    }

    // 6. POST /api/v1/bookmarks (link & text note)
    const createdLink = await createLinkBookmark(
      session,
      {
        url: 'https://docs.karakeep.app/api/karakeep-api',
        title: 'Karakeep Official REST API Docs',
        note: 'Primary wire protocol reference.',
      },
      proxyFetch,
    );
    expect(createdLink.id).toMatch(/^bm_created_/);
    expect(createdLink.content.type).toBe('link');
    expect(kkServer.getBookmarkById(createdLink.id)?.note).toBe('Primary wire protocol reference.');

    const createdNote = await createTextBookmark(
      session,
      {
        text: 'Verify 307/308 cross-origin redirects fail closed with zero forwarded bytes.',
        title: 'Proxy Security Reminder',
      },
      proxyFetch,
    );
    expect(createdNote.content.type).toBe('text');
    expect(kkServer.getBookmarkById(createdNote.id)?.title).toBe('Proxy Security Reminder');

    // 7. PATCH /api/v1/bookmarks/{bookmarkId} (title, note, archived, favourited)
    await updateBookmark(
      session,
      'bm_crdt_note',
      {
        title: 'Local-First Sync Checklist (Updated)',
        note: 'Reviewed and verified.',
        favourited: true,
        archived: true,
      },
      proxyFetch,
    );
    const patchedOnServer = kkServer.getBookmarkById('bm_crdt_note')!;
    expect(patchedOnServer.title).toBe('Local-First Sync Checklist (Updated)');
    expect(patchedOnServer.note).toBe('Reviewed and verified.');
    expect(patchedOnServer.favourited).toBe(true);
    expect(patchedOnServer.archived).toBe(true);

    // 8. GET /api/v1/lists, /lists/{id}/bookmarks, /tags, /tags/{id}/bookmarks
    const lists = await fetchLists(session, proxyFetch);
    expect(lists.map((l) => l.name)).toEqual(['Distributed Systems', 'Weekend Reading']);

    const listBms = await fetchListBookmarks(session, 'list_systems', {}, proxyFetch);
    expect(listBms.bookmarks.map((b) => b.id)).toEqual(['bm_sqlite_wal', 'bm_archived_rfc']);

    const tagsResp = await fetchTags(session, {}, proxyFetch);
    expect(tagsResp.tags.map((t) => t.name)).toEqual(['sqlite', 'local-first']);

    const tagBms = await fetchTagBookmarks(session, 'tag_localfirst', {}, proxyFetch);
    expect(tagBms.bookmarks.map((b) => b.id)).toEqual(['bm_sqlite_wal', 'bm_crdt_note']);

    // 9. GET /api/v1/assets/{assetId} (proxied binary PNG with Bearer injected, nosniff, no sandbox CSP)
    const assetRes = await proxyFetch(getAssetUrl(session, 'asset_wal_banner'));
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers.get('content-type')).toBe('image/png');
    expect(assetRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(assetRes.headers.get('content-security-policy')).toBeNull();
    expect(Buffer.from(await assetRes.arrayBuffer()).equals(kkServer.assetPngBytes)).toBe(true);

    // 10. Disconnect revokes allowlist and deletes connection.json -> proxy rejects with 403
    await store.clear();
    expect(allowlist.isAllowed(kkServer.origin)).toBe(false);
    const afterDisconnect = await proxyFetch(`${proxyBaseUrl}/api/v1/users/me`);
    expect(afterDisconnect.status).toBe(403);
  });

  it('rejects arbitrary unconfigured origins, cross-site requests, and SSRF redirects with 403', async () => {
    const allowlist = new KarakeepServerOriginAllowlist(null, ['http://127.0.0.1:3000']);

    const unconfiguredRes = await handleKarakeepProxyRequest(
      new Request(
        'https://karakeep.invalid/_karakeep_proxy/http/127.0.0.1:9999/api/v1/bookmarks',
      ),
      { allowlist, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(unconfiguredRes.status).toBe(403);

    const crossSiteRes = await handleKarakeepProxyRequest(
      new Request(
        'https://karakeep.invalid/_karakeep_proxy/http/127.0.0.1:3000/api/v1/bookmarks',
        {
          headers: {
            origin: 'https://evil.example',
            'sec-fetch-site': 'cross-site',
          },
        },
      ),
      { allowlist, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(crossSiteRes.status).toBe(403);

    const redirector = http.createServer((req, res) => {
      if (req.url === '/to-metadata') {
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
        res.end();
        return;
      }
      if (req.url === '/to-unconfigured') {
        res.writeHead(302, { Location: 'http://127.0.0.1:65432/secret' });
        res.end();
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => redirector.listen(0, '127.0.0.1', () => resolve()));
    cleanups.push(() => new Promise<void>((resolve) => redirector.close(() => resolve())));
    const port = (redirector.address() as { port: number }).port;
    const redirOrigin = `http://127.0.0.1:${port}`;
    const localAllowlist = new KarakeepServerOriginAllowlist(null, [redirOrigin]);
    const proxyBase = encodeKarakeepProxyBaseUrl(redirOrigin, RENDERER_ORIGIN);

    const metaRes = await handleKarakeepProxyRequest(new Request(`${proxyBase}/to-metadata`), {
      allowlist: localAllowlist,
      rendererOrigin: RENDERER_ORIGIN,
    });
    expect(metaRes.status).toBe(403);

    const unconfRedirRes = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/to-unconfigured`),
      { allowlist: localAllowlist, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(unconfRedirRes.status).toBe(403);
  });

  it('fails closed (403, 0 bytes forwarded) on cross-origin 307/308 POST redirects carrying a body and strips Authorization/Cookie on bodyless cross-origin redirects', async () => {
    let targetHitCount = 0;
    let lastTargetMethod: string | undefined;
    let lastTargetBody = '';
    let seenHeaders: Record<string, string | undefined> = {};

    const targetServer = http.createServer((req, res) => {
      targetHitCount += 1;
      lastTargetMethod = req.method;
      seenHeaders = {
        authorization: req.headers.authorization,
        cookie: req.headers.cookie,
      };
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        lastTargetBody = Buffer.concat(chunks).toString('utf8');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
    });
    await new Promise<void>((resolve) => targetServer.listen(0, '127.0.0.1', () => resolve()));
    cleanups.push(() => new Promise<void>((resolve) => targetServer.close(() => resolve())));
    const targetPort = (targetServer.address() as { port: number }).port;
    const targetOrigin = `http://127.0.0.1:${targetPort}`;

    const sourceServer = http.createServer((req, res) => {
      if (req.url === '/redirect-307') {
        res.writeHead(307, { Location: `${targetOrigin}/api/v1/bookmarks` });
        res.end();
        return;
      }
      if (req.url === '/redirect-308') {
        res.writeHead(308, { Location: `${targetOrigin}/api/v1/bookmarks` });
        res.end();
        return;
      }
      if (req.url === '/redirect-302-get') {
        res.writeHead(302, { Location: `${targetOrigin}/api/v1/users/me` });
        res.end();
        return;
      }
      if (req.url === '/redirect-303-post') {
        res.writeHead(303, { Location: `${targetOrigin}/api/v1/users/me` });
        res.end();
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => sourceServer.listen(0, '127.0.0.1', () => resolve()));
    cleanups.push(() => new Promise<void>((resolve) => sourceServer.close(() => resolve())));
    const sourcePort = (sourceServer.address() as { port: number }).port;
    const sourceOrigin = `http://127.0.0.1:${sourcePort}`;

    const allowlist = new KarakeepServerOriginAllowlist(null, [sourceOrigin, targetOrigin]);
    const proxyBase = encodeKarakeepProxyBaseUrl(sourceOrigin, RENDERER_ORIGIN);

    // 1. Cross-origin 307 POST with JSON body -> 403, 0 hits / 0 bytes forwarded to targetServer
    const res307 = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/redirect-307`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ak2_secret_key',
          'content-type': 'application/json',
          cookie: 'session=secret-cookie',
          origin: RENDERER_ORIGIN,
        },
        body: JSON.stringify({ type: 'text', text: 'sensitive private note' }),
      }),
      { allowlist, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(res307.status).toBe(403);
    expect(((await res307.json()) as { error: string }).error).toBe(
      'Upstream cross-origin redirect with request body is forbidden.',
    );
    expect(targetHitCount).toBe(0);

    // 2. Cross-origin 308 POST with JSON body -> 403, 0 hits / 0 bytes forwarded
    const res308 = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/redirect-308`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ak2_secret_key',
          'content-type': 'application/json',
          origin: RENDERER_ORIGIN,
        },
        body: JSON.stringify({ type: 'link', url: 'https://private.internal/doc' }),
      }),
      { allowlist, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(res308.status).toBe(403);
    expect(targetHitCount).toBe(0);

    // 3. Bodyless cross-origin 302 GET -> strips Authorization & Cookie
    const res302 = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/redirect-302-get`, {
        method: 'GET',
        headers: {
          authorization: 'Bearer ak2_secret_key',
          cookie: 'session=secret-cookie',
        },
      }),
      { allowlist, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(res302.status).toBe(200);
    expect(targetHitCount).toBe(1);
    expect(lastTargetMethod).toBe('GET');
    expect(seenHeaders.authorization).toBeUndefined();
    expect(seenHeaders.cookie).toBeUndefined();

    // 3b. Auto-injected Bearer token from getActiveAuthHeaders is ALSO stripped on cross-origin 302!
    const res302Injected = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/redirect-302-get`, { method: 'GET' }),
      {
        allowlist,
        getActiveAuthHeaders: (origin) =>
          origin === sourceOrigin ? { authorization: 'Bearer ak2_auto_injected' } : null,
        rendererOrigin: RENDERER_ORIGIN,
      },
    );
    expect(res302Injected.status).toBe(200);
    expect(targetHitCount).toBe(2);
    expect(seenHeaders.authorization).toBeUndefined();

    // 4. Cross-origin 303 POST converts to bodyless GET and strips auth headers + body
    const res303 = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/redirect-303-post`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ak2_secret_key',
          'content-type': 'application/json',
          cookie: 'session=secret-cookie',
          origin: RENDERER_ORIGIN,
        },
        body: JSON.stringify({ type: 'text', text: 'do not forward' }),
      }),
      { allowlist, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(res303.status).toBe(200);
    expect(targetHitCount).toBe(3);
    expect(lastTargetMethod).toBe('GET');
    expect(lastTargetBody).toBe('');
    expect(seenHeaders.authorization).toBeUndefined();
    expect(seenHeaders.cookie).toBeUndefined();
  });
});

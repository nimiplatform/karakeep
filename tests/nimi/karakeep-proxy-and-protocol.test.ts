import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  attachBookmarkTags,
  createLinkBookmark,
  createTextBookmark,
  detachBookmarkTags,
  extractReadableParagraphsFromHtml,
  fetchBookmarkDetail,
  fetchBookmarks,
  fetchListBookmarks,
  fetchLists,
  fetchTagBookmarks,
  fetchTags,
  getAssetUrl,
  mergeBookmarksById,
  searchBookmarks,
  updateBookmark,
} from '../../src/core/karakeep-api';
import {
  encodeKarakeepProxyBaseUrl,
  handleKarakeepProxyRequest,
  INTERNAL_KARAKEEP_COMPANION_ORIGIN,
  KarakeepConnectionStore,
  KarakeepServerOriginAllowlist,
  normalizeKarakeepServerUrl,
  parseCanonicalPathSegments,
  parseKarakeepProxyRequestUrl,
  validateKarakeepServerOrigin,
  verifyKarakeepServerConnection,
  type KarakeepSecretCipher,
} from '../../src-electron/karakeep-proxy';
import { startTestKarakeepServer } from './karakeep-test-server';

const RENDERER_ORIGIN = INTERNAL_KARAKEEP_COMPANION_ORIGIN;

function createMockCipher(available: boolean): KarakeepSecretCipher {
  return {
    isAvailable: () => available,
    encrypt: (plaintext) => {
      if (!available) {
        throw new Error('safeStorage unavailable');
      }
      return `enc:${Buffer.from(plaintext, 'utf8').toString('base64')}`;
    },
    decrypt: (ciphertext) => {
      if (!available) {
        throw new Error('safeStorage unavailable');
      }
      if (!ciphertext.startsWith('enc:')) {
        throw new Error('Invalid ciphertext');
      }
      return Buffer.from(ciphertext.slice(4), 'base64').toString('utf8');
    },
  };
}

describe('Karakeep scoped main-process proxy, credential protection & /api/v1/* wire protocol', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('validates Karakeep server origins, canonical paths, and blocks non-HTTP schemes, cloud metadata, link-local, credentials, and control chars', () => {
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
    expect(() => validateKarakeepServerOrigin('http://[fe80::1]:3000')).toThrow(/blocked/i);
    expect(() => validateKarakeepServerOrigin('http://user:pass@127.0.0.1:3000')).toThrow(
      /credentials/i,
    );
    expect(() => validateKarakeepServerOrigin('http://127.0.0.1:3000/\u0000evil')).toThrow();
    expect(() => validateKarakeepServerOrigin('https://karakeep.invalid/')).toThrow(/blocked/i);

    expect(() => parseCanonicalPathSegments('/api/v1/../admin')).toThrow();
    expect(() => parseCanonicalPathSegments('/api/v1/%2e%2e/admin')).toThrow();
    expect(() => parseCanonicalPathSegments('/api/v1/bookmarks%2f1')).toThrow();
    expect(() => parseCanonicalPathSegments('/api\\v1/bookmarks')).toThrow();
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

  it('exercises full Karakeep /api/v1/* wire protocol with safeStorage encryption: verification, bookmarking, tagging, library search, lists, and assets', async () => {
    const kkServer = await startTestKarakeepServer();
    cleanups.push(() => kkServer.close());

    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'karakeep-companion-test-'));
    cleanups.push(() => rm(tempDir, { force: true, recursive: true }));

    const allowlistPath = path.join(tempDir, 'karakeep-companion', 'proxy-allowlist.json');
    const connectionPath = path.join(tempDir, 'karakeep-companion', 'connection.json');
    const cipher = createMockCipher(true);
    const allowlist = new KarakeepServerOriginAllowlist(allowlistPath);
    const store = new KarakeepConnectionStore(connectionPath, allowlist, cipher);

    // 1. Main-process verification rejects wrong key without mutating persistent allowlist
    await expect(
      verifyKarakeepServerConnection({
        serverUrl: kkServer.origin,
        apiKey: 'wrong-key',
      }),
    ).rejects.toThrow(/401|rejected/i);
    expect(allowlist.list()).toEqual([]);

    const verified = await verifyKarakeepServerConnection({
      serverUrl: kkServer.origin,
      apiKey: kkServer.validApiKey,
    });
    expect(verified.userId).toBe('usr_karakeep_01');
    expect(verified.userName).toBe('Ada Lovelace');
    expect(verified.userEmail).toBe('ada@karakeep.test');

    // 2. Persist connection via safeStorage -> ZERO plaintext apiKey on disk; public profile never leaks apiKey
    await store.save({
      ...verified,
      apiKey: kkServer.validApiKey,
      connectedAt: '2026-12-19T12:00:00Z',
    });

    const rawDiskText = await readFile(connectionPath, 'utf8');
    expect(rawDiskText).not.toContain(kkServer.validApiKey);
    const rawSaved = JSON.parse(rawDiskText) as Record<string, unknown>;
    expect(typeof rawSaved.apiKeyEncrypted).toBe('string');
    expect('apiKey' in rawSaved).toBe(false);

    const reloadedAllowlist = new KarakeepServerOriginAllowlist(allowlistPath);
    const reloadedStore = new KarakeepConnectionStore(connectionPath, reloadedAllowlist, cipher);
    await reloadedStore.load();
    const publicProfile = reloadedStore.getPublicProfile()!;
    expect('apiKey' in publicProfile).toBe(false);
    expect(publicProfile.sessionOnly).toBe(false);
    expect(publicProfile.connectionId).toBeTruthy();
    expect(reloadedAllowlist.isAllowed(kkServer.origin)).toBe(true);

    const proxyBaseUrl = encodeKarakeepProxyBaseUrl(kkServer.origin, RENDERER_ORIGIN);
    const proxyFetch: typeof fetch = (input, init) => {
      const req = new Request(input, init);
      return handleKarakeepProxyRequest(req, {
        allowlist: reloadedAllowlist,
        getActiveAuthHeaders: (origin) => reloadedStore.getAuthHeadersForOrigin(origin),
        getActiveConnectionId: () => reloadedStore.getActiveConnectionId(),
        getActiveServerBasePath: (origin) => reloadedStore.getBasePathnameForOrigin(origin),
        rendererOrigin: RENDERER_ORIGIN,
      });
    };

    const session = {
      ...publicProfile,
      proxyBaseUrl,
    };

    // 3. GET /api/v1/bookmarks (all active, favourites, archived) — Bearer injected automatically by proxy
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

    // 8. Tagging & lists: GET /lists, /lists/{id}/bookmarks, /tags, /tags/{id}/bookmarks, POST/DELETE /bookmarks/{id}/tags
    const lists = await fetchLists(session, proxyFetch);
    expect(lists.map((l) => l.name)).toEqual(['Distributed Systems', 'Weekend Reading']);

    const listBms = await fetchListBookmarks(session, 'list_systems', {}, proxyFetch);
    expect(listBms.bookmarks.map((b) => b.id)).toEqual(['bm_sqlite_wal', 'bm_archived_rfc']);

    const tagsResp = await fetchTags(session, {}, proxyFetch);
    expect(tagsResp.tags.map((t) => t.name)).toEqual(['sqlite', 'local-first']);

    const tagBms = await fetchTagBookmarks(session, 'tag_localfirst', {}, proxyFetch);
    expect(tagBms.bookmarks.map((b) => b.id)).toEqual(['bm_sqlite_wal', 'bm_crdt_note']);

    const attached = await attachBookmarkTags(session, createdLink.id, ['security-audit'], proxyFetch);
    expect(attached.attached).toEqual(['tag_security_audit']);
    expect(kkServer.getBookmarkById(createdLink.id)?.tags.map((t) => t.name)).toContain(
      'security-audit',
    );

    const detached = await detachBookmarkTags(session, createdLink.id, ['tag_security_audit'], proxyFetch);
    expect(detached.detached).toEqual(['tag_security_audit']);
    expect(kkServer.getBookmarkById(createdLink.id)?.tags).toEqual([]);

    // 9. GET /api/v1/assets/{assetId} (proxied binary PNG with Bearer injected, nosniff, no sandbox CSP)
    const assetRes = await proxyFetch(getAssetUrl(session, 'asset_wal_banner'));
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers.get('content-type')).toBe('image/png');
    expect(assetRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(assetRes.headers.get('content-security-policy')).toBeNull();
    expect(Buffer.from(await assetRes.arrayBuffer()).equals(kkServer.assetPngBytes)).toBe(true);

    // 10. Deduplication helper prevents duplicate bookmark entries across pagination/reconnect/quick-add
    const merged = mergeBookmarksById(
      [createdLink, patchedOnServer],
      [createdLink, createdNote],
      'append',
    );
    expect(merged.map((b) => b.id)).toEqual([createdLink.id, 'bm_crdt_note', createdNote.id]);

    // 11. Disconnect revokes allowlist and deletes connection.json -> proxy rejects with 403
    await reloadedStore.clear();
    expect(reloadedAllowlist.isAllowed(kkServer.origin)).toBe(false);
    await expect(access(connectionPath)).rejects.toThrow();
    const afterDisconnect = await proxyFetch(`${proxyBaseUrl}/api/v1/users/me`);
    expect(afterDisconnect.status).toBe(403);
  });

  it('fails closed to session-only memory when safeStorage is unavailable (zero plaintext on disk) and purges legacy plaintext credentials on load/migration', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'karakeep-safestorage-test-'));
    cleanups.push(() => rm(tempDir, { force: true, recursive: true }));

    const companionDir = path.join(tempDir, 'karakeep-companion');
    const allowlistPath = path.join(companionDir, 'proxy-allowlist.json');
    const connectionPath = path.join(companionDir, 'connection.json');

    const unavailableCipher = createMockCipher(false);

    // 1. Pre-seed a legacy plaintext connection.json to prove save() overwrites & wipes it
    await mkdir(companionDir, { recursive: true });
    await writeFile(
      connectionPath,
      JSON.stringify({
        serverUrl: 'http://127.0.0.1:3000',
        serverOrigin: 'http://127.0.0.1:3000',
        serverLabel: '127.0.0.1:3000',
        userId: 'usr_old',
        userName: 'Legacy User',
        apiKey: 'ak2_legacy_plaintext_must_be_wiped',
      }),
      'utf8',
    );

    const allowlist = new KarakeepServerOriginAllowlist(allowlistPath);
    const store = new KarakeepConnectionStore(connectionPath, allowlist, unavailableCipher);

    const saved = await store.save({
      serverUrl: 'http://127.0.0.1:3000',
      userId: 'usr_session',
      userName: 'Session User',
      apiKey: 'ak2_session_only_secret_key_456',
    });

    // Active in process memory only, flagged sessionOnly
    expect(saved.sessionOnly).toBe(true);
    expect(store.getPublicProfile()?.sessionOnly).toBe(true);
    expect(store.getAuthHeadersForOrigin('http://127.0.0.1:3000')).toEqual({
      authorization: 'Bearer ak2_session_only_secret_key_456',
    });

    // Disk file MUST NOT contain the new key, old plaintext key, apiKey, or apiKeyEncrypted
    const diskAfterSave = await readFile(connectionPath, 'utf8');
    expect(diskAfterSave).not.toContain('ak2_session_only_secret_key_456');
    expect(diskAfterSave).not.toContain('ak2_legacy_plaintext_must_be_wiped');
    const parsedAfterSave = JSON.parse(diskAfterSave) as Record<string, unknown>;
    expect('apiKey' in parsedAfterSave).toBe(false);
    expect('apiKeyEncrypted' in parsedAfterSave).toBe(false);
    expect(parsedAfterSave.serverUrl).toBe('http://127.0.0.1:3000');

    // Simulating restart: load() returns null, clears allowlist, and provides reconnectHint
    const nextAllowlist = new KarakeepServerOriginAllowlist(allowlistPath);
    await nextAllowlist.load();
    expect(nextAllowlist.isAllowed('http://127.0.0.1:3000')).toBe(true);
    const nextStore = new KarakeepConnectionStore(connectionPath, nextAllowlist, unavailableCipher);
    const reloaded = await nextStore.load();
    expect(reloaded).toBeNull();
    expect(nextStore.get()).toBeNull();
    expect(nextAllowlist.isAllowed('http://127.0.0.1:3000')).toBe(false);
    expect(nextStore.getReconnectHint()).toEqual({
      serverUrl: 'http://127.0.0.1:3000',
      serverLabel: '127.0.0.1:3000',
      userName: 'Session User',
      reason: 'session-only-reconnect',
    });

    // 2. Legacy plaintext apiKey on disk is REFUSED & PURGED on load() even when safeStorage IS available
    const availableCipher = createMockCipher(true);
    await writeFile(
      connectionPath,
      JSON.stringify({
        serverUrl: 'http://127.0.0.1:3000',
        userId: 'usr_legacy',
        userName: 'Legacy User',
        apiKey: 'ak2_legacy_plaintext_secret_999',
      }),
      'utf8',
    );
    await writeFile(
      allowlistPath,
      JSON.stringify({ origins: ['http://127.0.0.1:3000'] }),
      'utf8',
    );

    const legacyAllowlist = new KarakeepServerOriginAllowlist(allowlistPath);
    await legacyAllowlist.load();
    const legacyStore = new KarakeepConnectionStore(
      connectionPath,
      legacyAllowlist,
      availableCipher,
    );
    const loadedLegacy = await legacyStore.load();
    expect(loadedLegacy).toBeNull();
    expect(legacyStore.get()).toBeNull();
    expect(legacyAllowlist.isAllowed('http://127.0.0.1:3000')).toBe(false);
    expect(legacyStore.getReconnectHint()?.reason).toBe('legacy-plaintext-purged');

    const purgedDiskText = await readFile(connectionPath, 'utf8');
    expect(purgedDiskText).not.toContain('ak2_legacy_plaintext_secret_999');
    expect('apiKey' in (JSON.parse(purgedDiskText) as Record<string, unknown>)).toBe(false);
    const syncedAllowlistDisk = JSON.parse(await readFile(allowlistPath, 'utf8')) as {
      origins: string[];
    };
    expect(syncedAllowlistDisk.origins).toEqual([]);
  });

  it('enforces selected-server origin binding, blocks client-supplied auth headers, clears allowlist on load failure, and revokes old server/token on server switch', async () => {
    const serverA = await startTestKarakeepServer({
      validApiKey: 'ak2_server_a_secret',
      user: { id: 'usr_a', name: 'Alice A' },
    });
    cleanups.push(() => serverA.close());

    const serverB = await startTestKarakeepServer({
      validApiKey: 'ak2_server_b_secret',
      user: { id: 'usr_b', name: 'Bob B' },
    });
    cleanups.push(() => serverB.close());

    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'karakeep-binding-test-'));
    cleanups.push(() => rm(tempDir, { force: true, recursive: true }));

    const companionDir = path.join(tempDir, 'karakeep-companion');
    const allowlistPath = path.join(companionDir, 'proxy-allowlist.json');
    const connectionPath = path.join(companionDir, 'connection.json');

    // 1. Corrupt connection.json on load() clears stale allowlist AND deletes corrupt plaintext
    await mkdir(companionDir, { recursive: true });
    await writeFile(allowlistPath, JSON.stringify({ origins: [serverA.origin] }), 'utf8');
    await writeFile(connectionPath, '{"apiKey":"ak2_corrupt_leaked",broken', 'utf8');

    const allowlist = new KarakeepServerOriginAllowlist(allowlistPath);
    await allowlist.load();
    expect(allowlist.isAllowed(serverA.origin)).toBe(true);

    const store = new KarakeepConnectionStore(connectionPath, allowlist, createMockCipher(true));
    expect(await store.load()).toBeNull();
    expect(allowlist.isAllowed(serverA.origin)).toBe(false);
    await expect(access(connectionPath)).rejects.toThrow();

    // 2. Disconnected proxy fails closed (401, 0 upstream hits) even if client forges Authorization/Cookie/x-api-key
    const tempAllowlist = new KarakeepServerOriginAllowlist(null, [serverA.origin]);
    const proxyBaseA = encodeKarakeepProxyBaseUrl(serverA.origin, RENDERER_ORIGIN);
    const disconnectedRes = await handleKarakeepProxyRequest(
      new Request(`${proxyBaseA}/api/v1/bookmarks`, {
        method: 'GET',
        headers: {
          authorization: `Bearer ${serverA.validApiKey}`,
          cookie: 'session=attacker-cookie',
          'x-api-key': serverA.validApiKey,
        },
      }),
      {
        allowlist: tempAllowlist,
        getActiveAuthHeaders: () => null,
        rendererOrigin: RENDERER_ORIGIN,
      },
    );
    expect(disconnectedRes.status).toBe(401);
    expect(serverA.requestCount()).toBe(0);

    // 3. Connect to Server A; verify client-forged headers are ignored and ONLY main-process token is injected
    const savedA = await store.save({
      serverUrl: serverA.origin,
      userId: 'usr_a',
      userName: 'Alice A',
      apiKey: serverA.validApiKey,
    });
    const proxyFetch: typeof fetch = (input, init) => {
      const req = new Request(input, init);
      return handleKarakeepProxyRequest(req, {
        allowlist,
        getActiveAuthHeaders: (origin) => store.getAuthHeadersForOrigin(origin),
        getActiveConnectionId: () => store.getActiveConnectionId(),
        getActiveServerBasePath: (origin) => store.getBasePathnameForOrigin(origin),
        rendererOrigin: RENDERER_ORIGIN,
      });
    };

    const resA = await proxyFetch(`${proxyBaseA}/api/v1/users/me`, {
      headers: {
        authorization: 'Bearer forged_client_key',
        cookie: 'session=forged',
        'x-api-key': 'forged_api_key',
        'x-karakeep-connection-id': savedA.connectionId,
      },
    });
    expect(resA.status).toBe(200);
    expect(serverA.recordedAuthHeaders.at(-1)).toBe(`Bearer ${serverA.validApiKey}`);

    // 4. Switch server A -> B: Server A origin & token are immediately revoked; stale sessionA cannot write to A or B
    const savedB = await store.save({
      serverUrl: serverB.origin,
      userId: 'usr_b',
      userName: 'Bob B',
      apiKey: serverB.validApiKey,
    });
    expect(allowlist.isAllowed(serverA.origin)).toBe(false);
    expect(allowlist.isAllowed(serverB.origin)).toBe(true);
    expect(store.getAuthHeadersForOrigin(serverA.origin)).toBeNull();
    expect(store.getAuthHeadersForOrigin(serverB.origin)).toEqual({
      authorization: `Bearer ${serverB.validApiKey}`,
    });

    const staleSessionA = {
      ...savedA,
      proxyBaseUrl: proxyBaseA,
    };
    const beforeHitsA = serverA.requestCount();
    const beforeHitsB = serverB.requestCount();
    await expect(
      createLinkBookmark(
        staleSessionA,
        { url: 'https://example.org/must-not-land-on-wrong-server' },
        proxyFetch,
      ),
    ).rejects.toThrow(/not authorized|403/i);
    expect(serverA.requestCount()).toBe(beforeHitsA);
    expect(serverB.requestCount()).toBe(beforeHitsB);

    // 5. Same-origin reconnect / account switch rejects stale connectionId with 409 (0 upstream hits)
    const proxyBaseB = encodeKarakeepProxyBaseUrl(serverB.origin, RENDERER_ORIGIN);
    const staleConnectionIdRes = await proxyFetch(`${proxyBaseB}/api/v1/bookmarks`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-karakeep-connection-id': savedA.connectionId,
      },
      body: JSON.stringify({ type: 'link', url: 'https://example.org/stale-session' }),
    });
    expect(staleConnectionIdRes.status).toBe(409);
    expect(serverB.recordedCreatedBookmarks).toHaveLength(0);

    // Active Server B session succeeds cleanly
    const activeSessionB = { ...savedB, proxyBaseUrl: proxyBaseB };
    const createdOnB = await createLinkBookmark(
      activeSessionB,
      { url: 'https://example.org/valid-server-b-item' },
      proxyFetch,
    );
    expect(createdOnB.id).toMatch(/^bm_created_/);
    expect(serverB.recordedCreatedBookmarks).toHaveLength(1);
    expect(serverA.recordedCreatedBookmarks).toHaveLength(0);
  });

  it('rejects arbitrary unconfigured origins, cross-site requests, and SSRF/credential-embedding redirects with 403', async () => {
    const allowlist = new KarakeepServerOriginAllowlist(null, ['http://127.0.0.1:3000']);
    const auth = (origin: string) =>
      origin === 'http://127.0.0.1:3000' ? { authorization: 'Bearer ak2_test' } : null;

    const unconfiguredRes = await handleKarakeepProxyRequest(
      new Request(
        'https://karakeep.invalid/_karakeep_proxy/http/127.0.0.1:9999/api/v1/bookmarks',
      ),
      { allowlist, getActiveAuthHeaders: auth, rendererOrigin: RENDERER_ORIGIN },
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
      { allowlist, getActiveAuthHeaders: auth, rendererOrigin: RENDERER_ORIGIN },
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
      if (req.url === '/to-embedded-creds') {
        res.writeHead(302, { Location: `http://user:pass@${req.headers.host}/api/v1/users/me` });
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
    const localAuth = (origin: string) =>
      origin === redirOrigin ? { authorization: 'Bearer ak2_local' } : null;

    const metaRes = await handleKarakeepProxyRequest(new Request(`${proxyBase}/to-metadata`), {
      allowlist: localAllowlist,
      getActiveAuthHeaders: localAuth,
      rendererOrigin: RENDERER_ORIGIN,
    });
    expect(metaRes.status).toBe(403);

    const unconfRedirRes = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/to-unconfigured`),
      { allowlist: localAllowlist, getActiveAuthHeaders: localAuth, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(unconfRedirRes.status).toBe(403);

    const embeddedCredsRes = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/to-embedded-creds`),
      { allowlist: localAllowlist, getActiveAuthHeaders: localAuth, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(embeddedCredsRes.status).toBe(403);
  });

  it('rejects cross-origin 307/308 redirects with bodies (403, 0 bytes) and strips Authorization, Cookie, x-api-key, and credential query params on bodyless cross-origin redirects', async () => {
    let targetHitCount = 0;
    let totalTargetBytes = 0;
    let lastTargetMethod: string | undefined;
    let lastTargetUrl = '';
    let lastTargetBody = '';
    let seenHeaders: Record<string, string | undefined> = {};

    const targetServer = http.createServer((req, res) => {
      targetHitCount += 1;
      lastTargetMethod = req.method;
      lastTargetUrl = req.url ?? '';
      seenHeaders = {
        authorization: req.headers.authorization,
        cookie: req.headers.cookie,
        'x-api-key': req.headers['x-api-key'] as string | undefined,
      };
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
        totalTargetBytes += chunk.byteLength;
      });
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
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (reqUrl.pathname === '/redirect-307') {
        res.writeHead(307, { Location: `${targetOrigin}/api/v1/bookmarks` });
        res.end();
        return;
      }
      if (reqUrl.pathname === '/redirect-308') {
        res.writeHead(308, { Location: `${targetOrigin}/api/v1/bookmarks` });
        res.end();
        return;
      }
      if (reqUrl.pathname === '/redirect-302-get') {
        res.writeHead(302, {
          Location: `${targetOrigin}/api/v1/assets/asset_1?id=asset_1&limit=10&api_key=leaked_key&apiKey=leaked_key2&token=leaked_tok&access_token=leaked_access&x-api-key=leaked_xkey&session=leaked_sess`,
        });
        res.end();
        return;
      }
      if (reqUrl.pathname === '/redirect-303-post') {
        res.writeHead(303, { Location: `${targetOrigin}/api/v1/users/me?token=leaked_303&ok=1` });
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
    const activeAuth = (origin: string) =>
      origin === sourceOrigin
        ? {
            authorization: 'Bearer ak2_auto_injected',
            cookie: 'session=injected-cookie',
            'x-api-key': 'ak2_x_api_key_injected',
          }
        : null;

    // 1. Cross-origin 307 POST with JSON body -> 403, 0 hits / 0 bytes forwarded to targetServer
    const res307 = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/redirect-307`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: RENDERER_ORIGIN,
        },
        body: JSON.stringify({ type: 'text', text: 'sensitive private note' }),
      }),
      { allowlist, getActiveAuthHeaders: activeAuth, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(res307.status).toBe(403);
    expect(((await res307.json()) as { error: string }).error).toBe(
      'Upstream cross-origin redirect with request body is forbidden.',
    );
    expect(targetHitCount).toBe(0);
    expect(totalTargetBytes).toBe(0);

    // 2. Cross-origin 308 PATCH with JSON body -> 403, 0 hits / 0 bytes forwarded
    const res308 = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/redirect-308`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          origin: RENDERER_ORIGIN,
        },
        body: JSON.stringify({ note: 'confidential note' }),
      }),
      { allowlist, getActiveAuthHeaders: activeAuth, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(res308.status).toBe(403);
    expect(targetHitCount).toBe(0);
    expect(totalTargetBytes).toBe(0);

    // 3. Bodyless cross-origin 302 GET -> strips Authorization, Cookie, x-api-key, AND credential query params
    const res302 = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/redirect-302-get?id=asset_1&api_key=leaked_key&token=leaked_tok`, {
        method: 'GET',
      }),
      { allowlist, getActiveAuthHeaders: activeAuth, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(res302.status).toBe(200);
    expect(targetHitCount).toBe(1);
    expect(lastTargetMethod).toBe('GET');
    expect(seenHeaders.authorization).toBeUndefined();
    expect(seenHeaders.cookie).toBeUndefined();
    expect(seenHeaders['x-api-key']).toBeUndefined();

    const parsedTargetUrl = new URL(lastTargetUrl, targetOrigin);
    expect(parsedTargetUrl.searchParams.get('id')).toBe('asset_1');
    expect(parsedTargetUrl.searchParams.get('limit')).toBe('10');
    expect(parsedTargetUrl.searchParams.get('api_key')).toBeNull();
    expect(parsedTargetUrl.searchParams.get('apiKey')).toBeNull();
    expect(parsedTargetUrl.searchParams.get('token')).toBeNull();
    expect(parsedTargetUrl.searchParams.get('access_token')).toBeNull();
    expect(parsedTargetUrl.searchParams.get('x-api-key')).toBeNull();
    expect(parsedTargetUrl.searchParams.get('session')).toBeNull();

    // 4. Cross-origin 303 POST converts to bodyless GET and strips auth headers, credential query params & body
    const res303 = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/redirect-303-post`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: RENDERER_ORIGIN,
        },
        body: JSON.stringify({ type: 'text', text: 'do not forward' }),
      }),
      { allowlist, getActiveAuthHeaders: activeAuth, rendererOrigin: RENDERER_ORIGIN },
    );
    expect(res303.status).toBe(200);
    expect(targetHitCount).toBe(2);
    expect(lastTargetMethod).toBe('GET');
    expect(lastTargetBody).toBe('');
    expect(totalTargetBytes).toBe(0);
    expect(seenHeaders.authorization).toBeUndefined();
    expect(seenHeaders.cookie).toBeUndefined();
    expect(seenHeaders['x-api-key']).toBeUndefined();
    const parsed303Url = new URL(lastTargetUrl, targetOrigin);
    expect(parsed303Url.searchParams.get('ok')).toBe('1');
    expect(parsed303Url.searchParams.get('token')).toBeNull();
  });

  it('serializes concurrent same-ms save(), syncOrigins(), and save()/clear() races with zero EPERM and zero credential resurrection', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'karakeep-concurrency-test-'));
    cleanups.push(() => rm(tempDir, { force: true, recursive: true }));

    const companionDir = path.join(tempDir, 'karakeep-companion');
    const allowlistPath = path.join(companionDir, 'proxy-allowlist.json');
    const connectionPath = path.join(companionDir, 'connection.json');
    const cipher = createMockCipher(true);
    const allowlist = new KarakeepServerOriginAllowlist(allowlistPath);
    const store = new KarakeepConnectionStore(connectionPath, allowlist, cipher);

    // (a) 20 parallel same-ms store.save(...) calls -> 0 EPERM, deterministic final state matching disk
    const savePromises = Array.from({ length: 20 }, (_, idx) =>
      store.save({
        serverUrl: `http://127.0.0.1:${3100 + idx}`,
        userId: `usr_${idx}`,
        userName: `User ${idx}`,
        apiKey: `ak2_parallel_secret_${idx}`,
        connectedAt: `2026-12-20T00:00:${String(idx).padStart(2, '0')}Z`,
      }),
    );
    const saveResults = await Promise.all(savePromises);
    expect(saveResults).toHaveLength(20);
    expect(store.get()?.serverOrigin).toBe('http://127.0.0.1:3119');
    expect(store.get()?.userId).toBe('usr_19');
    expect(allowlist.list()).toEqual(['http://127.0.0.1:3119']);

    const savedDiskConn = JSON.parse(await readFile(connectionPath, 'utf8')) as {
      serverUrl: string;
      userId: string;
      apiKeyEncrypted?: string;
    };
    const savedDiskAllowlist = JSON.parse(await readFile(allowlistPath, 'utf8')) as {
      origins: string[];
    };
    expect(savedDiskConn.serverUrl).toBe('http://127.0.0.1:3119');
    expect(savedDiskConn.userId).toBe('usr_19');
    expect(typeof savedDiskConn.apiKeyEncrypted).toBe('string');
    expect(savedDiskAllowlist.origins).toEqual(['http://127.0.0.1:3119']);

    // (b) 20 parallel allowlist.syncOrigins(...) calls -> 0 EPERM, memory === disk
    const syncPromises = Array.from({ length: 20 }, (_, idx) =>
      allowlist.syncOrigins([`http://127.0.0.1:${4100 + idx}`]),
    );
    await Promise.all(syncPromises);
    expect(allowlist.list()).toEqual(['http://127.0.0.1:4119']);
    const syncedDiskAllowlist = JSON.parse(await readFile(allowlistPath, 'utf8')) as {
      origins: string[];
    };
    expect(syncedDiskAllowlist.origins).toEqual(allowlist.list());

    // (c) 20 rounds of racing store.save(...) + store.clear() -> 0% credential or allowlist resurrection
    for (let round = 0; round < 20; round += 1) {
      const saveTask = store.save({
        serverUrl: `http://127.0.0.1:${5100 + round}`,
        userId: `usr_race_${round}`,
        userName: `Race ${round}`,
        apiKey: `ak2_race_secret_${round}`,
      });
      const clearTask = store.clear();
      await Promise.all([saveTask, clearTask]);

      expect(store.get()).toBeNull();
      expect(allowlist.list()).toEqual([]);
      await expect(access(connectionPath)).rejects.toThrow();
      const diskAllow = JSON.parse(await readFile(allowlistPath, 'utf8')) as { origins: string[] };
      expect(diskAllow.origins).toEqual([]);
    }

    // Zero leftover temp files after all concurrent atomic writes/removals
    const remainingFiles = await readdir(companionDir);
    expect(remainingFiles.filter((name) => name.includes('.tmp-'))).toEqual([]);
  });

  it('requires x-karakeep-connection-id on mutating proxy requests when getActiveConnectionId is configured and blocks same-origin redirects escaping configured basePath', async () => {
    let outsideBaseHits = 0;
    let insideBaseHits = 0;
    let mutateHits = 0;

    const subpathServer = http.createServer((req, res) => {
      if (req.url === '/hoarder/api/v1/redirect-escape') {
        res.writeHead(302, { Location: '/sibling-app/secret' });
        res.end();
        return;
      }
      if (req.url === '/hoarder/api/v1/redirect-prefix-escape') {
        res.writeHead(302, { Location: '/hoarder-evil/secret' });
        res.end();
        return;
      }
      if (req.url === '/hoarder/api/v1/redirect-dotdot-escape') {
        res.writeHead(302, { Location: '/hoarder/../sibling-app/secret' });
        res.end();
        return;
      }
      if (req.url === '/hoarder/api/v1/redirect-stay') {
        res.writeHead(302, { Location: '/hoarder/api/v1/users/me' });
        res.end();
        return;
      }
      if (req.url === '/hoarder/api/v1/users/me') {
        insideBaseHits += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ id: 'usr_subpath', ok: true }));
        return;
      }
      if (
        req.url === '/hoarder/api/v1/bookmarks'
        && (req.method === 'POST'
          || req.method === 'PUT'
          || req.method === 'PATCH'
          || req.method === 'DELETE')
      ) {
        mutateHits += 1;
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 'bm_ok' }));
        return;
      }
      if (req.url?.startsWith('/sibling-app/') || req.url?.startsWith('/hoarder-evil/')) {
        outsideBaseHits += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ leakedAuth: req.headers.authorization ?? null }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => subpathServer.listen(0, '127.0.0.1', () => resolve()));
    cleanups.push(() => new Promise<void>((resolve) => subpathServer.close(() => resolve())));
    const origin = `http://127.0.0.1:${(subpathServer.address() as { port: number }).port}`;
    const serverUrl = `${origin}/hoarder`;

    const allowlist = new KarakeepServerOriginAllowlist(null);
    const store = new KarakeepConnectionStore(null, allowlist);
    const saved = await store.save({
      serverUrl,
      userId: 'usr_subpath',
      userName: 'Subpath User',
      apiKey: 'ak2_subpath_secret',
    });

    const proxyBase = encodeKarakeepProxyBaseUrl(serverUrl, RENDERER_ORIGIN);
    const handlerOpts = {
      allowlist,
      getActiveAuthHeaders: (o: string) => store.getAuthHeadersForOrigin(o),
      getActiveConnectionId: () => store.getActiveConnectionId(),
      getActiveServerBasePath: (o: string) => store.getBasePathnameForOrigin(o),
      rendererOrigin: RENDERER_ORIGIN,
    };

    // 1. All mutating methods (POST, PUT, PATCH, DELETE) without x-karakeep-connection-id MUST fail closed with 409 (0 upstream hits)
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const missingConnIdRes = await handleKarakeepProxyRequest(
        new Request(`${proxyBase}/api/v1/bookmarks`, {
          method,
          headers: { 'content-type': 'application/json', origin: RENDERER_ORIGIN },
          body: JSON.stringify({ type: 'text', text: `missing connection id ${method}` }),
        }),
        handlerOpts,
      );
      expect(missingConnIdRes.status).toBe(409);
    }
    expect(mutateHits).toBe(0);

    // Mutating POST WITH matching x-karakeep-connection-id succeeds
    const validConnIdPost = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/api/v1/bookmarks`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: RENDERER_ORIGIN,
          'x-karakeep-connection-id': saved.connectionId,
        },
        body: JSON.stringify({ type: 'text', text: 'valid connection id' }),
      }),
      handlerOpts,
    );
    expect(validConnIdPost.status).toBe(201);
    expect(mutateHits).toBe(1);

    // 2. GET and HEAD without x-karakeep-connection-id (e.g. <img> asset tags) still succeed
    //    AND same-origin redirect staying inside /hoarder succeeds
    const stayRes = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/api/v1/redirect-stay`, { method: 'GET' }),
      handlerOpts,
    );
    expect(stayRes.status).toBe(200);
    const headRes = await handleKarakeepProxyRequest(
      new Request(`${proxyBase}/api/v1/users/me`, { method: 'HEAD' }),
      handlerOpts,
    );
    expect(headRes.status).toBe(200);
    expect(insideBaseHits).toBe(2);

    // 3. Same-origin redirects escaping configured /hoarder basePath -> 403 (0 hits outside /hoarder)
    for (const escapePath of [
      '/api/v1/redirect-escape',
      '/api/v1/redirect-prefix-escape',
      '/api/v1/redirect-dotdot-escape',
    ]) {
      const escapeRes = await handleKarakeepProxyRequest(
        new Request(`${proxyBase}${escapePath}`, { method: 'GET' }),
        handlerOpts,
      );
      expect(escapeRes.status).toBe(403);
    }
    expect(outsideBaseHits).toBe(0);

    // 4. Verify src-electron/main.ts guards karakeep:connect and karakeep:disconnect with monotonic connectionMutationEpoch
    const mainSource = await readFile(
      path.resolve(process.cwd(), 'src-electron', 'main.ts'),
      'utf8',
    );
    const connectBlock = mainSource.match(
      /ipcMain\.handle\(\s*'karakeep:connect'[\s\S]*?\n  \);/u,
    )?.[0];
    const disconnectBlock = mainSource.match(
      /ipcMain\.handle\(\s*'karakeep:disconnect'[\s\S]*?\n  \);/u,
    )?.[0];
    expect(connectBlock).toBeTruthy();
    expect(disconnectBlock).toBeTruthy();
    expect(connectBlock).toContain('const connectEpoch = ++connectionMutationEpoch;');
    expect(connectBlock?.match(/connectEpoch !== connectionMutationEpoch/gu)?.length).toBeGreaterThanOrEqual(2);
    expect(disconnectBlock).toContain('connectionMutationEpoch += 1;');
    expect(
      disconnectBlock!.indexOf('connectionMutationEpoch += 1;'),
    ).toBeLessThan(disconnectBlock!.indexOf('connectionStore.clear()'));
  });
});

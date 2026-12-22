import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NimiRequireRuntimeResult, NimiShellElement } from '@nimiplatform/app-shell';
import type { NimiIntegrationProviderCall } from '@nimiplatform/sdk/app';
import {
  buildReadingDigestMessages,
  DIGEST_SLOT_ID,
  runReadingDigestStream,
  type ReadingDigestContext,
} from '../../src/nimi/reading-digest-copilot';
import {
  attachPassiveNimiLifecycle,
  registerActiveNimiOperation,
} from '../../src/nimi/runtime';
import {
  BOOKMARKS_LIST_OP,
  BOOKMARKS_SAVE_LINK_OP,
  BOOKMARKS_SEARCH_OP,
  KARAKEEP_BOOKMARKS_INTEGRATION_ID,
  KarakeepBookmarksCompanion,
  type KarakeepBookmarksIntegrationClient,
  type KarakeepCompletedCallRecord,
} from '../../src-electron/karakeep-bookmarks-companion';
import {
  KarakeepConnectionStore,
  KarakeepServerOriginAllowlist,
} from '../../src-electron/karakeep-proxy';
import { startTestKarakeepServer } from './karakeep-test-server';

describe('Karakeep cross-app bookmarks integration & Reading Digest Copilot', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('serves live bookmarks.list, bookmarks.search, and bookmarks.save_link and fails closed when disconnected or given invalid inputs/URLs', async () => {
    const kkServer = await startTestKarakeepServer();
    cleanups.push(() => kkServer.close());

    const allowlist = new KarakeepServerOriginAllowlist(null);
    const store = new KarakeepConnectionStore(null, allowlist);

    const completedCalls: Array<{ callId: string; resultJson: string; errorCode: string }> = [];
    const registeredSpecs: Array<{
      integrationId: string;
      operations: readonly { name: string; effect: string }[];
    }> = [];
    const unregisteredRefs: string[] = [];

    let pollCount = 0;
    const queuedCalls: NimiIntegrationProviderCall[] = [
      {
        callId: 'call-list',
        targetRef: 'target-kk-1',
        consumerRef: 'consumer-home',
        consumerDisplayName: 'Nimi Home',
        operation: BOOKMARKS_LIST_OP,
        inputJson: JSON.stringify({ archived: false, limit: 10 }),
        inputAssets: [],
      },
      {
        callId: 'call-search',
        targetRef: 'target-kk-1',
        consumerRef: 'consumer-home',
        consumerDisplayName: 'Nimi Home',
        operation: BOOKMARKS_SEARCH_OP,
        inputJson: JSON.stringify({ query: 'SQLite', limit: 5 }),
        inputAssets: [],
      },
      {
        callId: 'call-save',
        targetRef: 'target-kk-1',
        consumerRef: 'consumer-home',
        consumerDisplayName: 'Nimi Home',
        operation: BOOKMARKS_SAVE_LINK_OP,
        inputJson: JSON.stringify({
          url: 'https://example.org/karakeep-saved-from-nimi',
          title: 'Saved From Nimi Integration',
          note: 'Cross-app bookmark capture test.',
          favourited: true,
        }),
        inputAssets: [],
      },
      {
        callId: 'call-bad-url',
        targetRef: 'target-kk-1',
        consumerRef: 'consumer-home',
        consumerDisplayName: 'Nimi Home',
        operation: BOOKMARKS_SAVE_LINK_OP,
        inputJson: JSON.stringify({ url: 'javascript:alert(1)' }),
        inputAssets: [],
      },
    ];

    let companionRef: KarakeepBookmarksCompanion | null = null;
    const mockIntegration: KarakeepBookmarksIntegrationClient = {
      registerProvider: vi.fn(async (spec) => {
        registeredSpecs.push({
          integrationId: spec.integrationId,
          operations: spec.operations.map((op: { readonly name: string; readonly effect: string }) => ({
            name: op.name,
            effect: op.effect,
          })),
        });
        return {
          targetRef: 'target-kk-1',
          integrationId: spec.integrationId,
          displayName: spec.displayName ?? 'Karakeep',
          kind: 'app' as const,
          accountLabel: '',
          available: true,
          skill: spec.skill ?? '',
          operations: [...spec.operations],
          permittedOperations: [],
        };
      }),
      pollProvider: vi.fn(async () => {
        pollCount += 1;
        if (pollCount === 1) {
          return { calls: queuedCalls, canceledCallIds: [] };
        }
        await new Promise((resolve) => setTimeout(resolve, 60));
        companionRef?.stop();
        return { calls: [], canceledCallIds: [] };
      }),
      completeProvider: vi.fn(async (payload) => {
        completedCalls.push({
          callId: payload.callId,
          resultJson: payload.resultJson ?? '',
          errorCode: payload.errorCode ?? '',
        });
        return { accepted: true };
      }),
      unregisterProvider: vi.fn(async ({ targetRef }) => {
        unregisteredRefs.push(targetRef);
        return { removed: true };
      }),
    };

    const companion = new KarakeepBookmarksCompanion(mockIntegration, store, allowlist);
    companionRef = companion;

    // 1. Fail closed when NO Karakeep server is connected (0 upstream HTTP calls!)
    await expect(
      companion.executeOperation(BOOKMARKS_LIST_OP, '{}', new AbortController().signal),
    ).rejects.toThrow('KARAKEEP_NOT_CONNECTED');
    await expect(
      companion.executeOperation(
        BOOKMARKS_SEARCH_OP,
        JSON.stringify({ query: 'SQLite' }),
        new AbortController().signal,
      ),
    ).rejects.toThrow('KARAKEEP_NOT_CONNECTED');
    await expect(
      companion.executeOperation(
        BOOKMARKS_SAVE_LINK_OP,
        JSON.stringify({ url: 'https://example.org/test' }),
        new AbortController().signal,
      ),
    ).rejects.toThrow('KARAKEEP_NOT_CONNECTED');
    expect(kkServer.requestCount()).toBe(0);

    // 2. Connect to real test Karakeep server and verify invalid inputs / invalid URLs still fail closed
    await store.save({
      serverUrl: kkServer.origin,
      serverOrigin: kkServer.origin,
      serverLabel: 'home-karakeep.lan:3000',
      userId: kkServer.user.id,
      userName: kkServer.user.name ?? 'Ada',
      userEmail: kkServer.user.email ?? null,
      localUser: true,
      apiKey: kkServer.validApiKey,
      connectedAt: '2026-12-19T12:00:00Z',
    });

    await expect(
      companion.executeOperation(BOOKMARKS_LIST_OP, '{bad-json', new AbortController().signal),
    ).rejects.toThrow('KARAKEEP_INVALID_INPUT');
    await expect(
      companion.executeOperation(
        BOOKMARKS_LIST_OP,
        JSON.stringify({ limit: 500 }),
        new AbortController().signal,
      ),
    ).rejects.toThrow('KARAKEEP_INVALID_INPUT');
    await expect(
      companion.executeOperation(
        BOOKMARKS_SEARCH_OP,
        JSON.stringify({ query: '   ' }),
        new AbortController().signal,
      ),
    ).rejects.toThrow('KARAKEEP_INVALID_INPUT');
    await expect(
      companion.executeOperation(
        BOOKMARKS_SAVE_LINK_OP,
        JSON.stringify({ url: 'file:///etc/passwd' }),
        new AbortController().signal,
      ),
    ).rejects.toThrow('KARAKEEP_INVALID_URL');
    await expect(
      companion.executeOperation(
        BOOKMARKS_SAVE_LINK_OP,
        JSON.stringify({ url: 'not-a-valid-url' }),
        new AbortController().signal,
      ),
    ).rejects.toThrow('KARAKEEP_INVALID_URL');
    await expect(
      companion.executeOperation(
        BOOKMARKS_SAVE_LINK_OP,
        JSON.stringify({ url: 'https://user:pass@example.org/secret' }),
        new AbortController().signal,
      ),
    ).rejects.toThrow('KARAKEEP_INVALID_URL');
    expect(kkServer.recordedCreatedBookmarks).toHaveLength(0);

    // 3. Run full serve() provider loop against real test Karakeep server
    await companion.serve();

    expect(registeredSpecs).toHaveLength(1);
    expect(registeredSpecs[0]?.integrationId).toBe(KARAKEEP_BOOKMARKS_INTEGRATION_ID);
    expect(registeredSpecs[0]?.operations).toEqual([
      { name: BOOKMARKS_LIST_OP, effect: 'read' },
      { name: BOOKMARKS_SEARCH_OP, effect: 'read' },
      { name: BOOKMARKS_SAVE_LINK_OP, effect: 'write' },
    ]);
    expect(unregisteredRefs).toEqual(['target-kk-1']);

    const byId = new Map(completedCalls.map((c) => [c.callId, c]));

    const listRes = byId.get('call-list');
    expect(listRes?.errorCode).toBe('');
    const listPayload = JSON.parse(listRes!.resultJson) as {
      serverLabel: string;
      bookmarks: Array<{ id: string; title: string }>;
    };
    expect(listPayload.serverLabel).toBe('home-karakeep.lan:3000');
    expect(listPayload.bookmarks.map((b) => b.id)).toEqual(['bm_sqlite_wal', 'bm_crdt_note']);

    const searchRes = byId.get('call-search');
    expect(searchRes?.errorCode).toBe('');
    const searchPayload = JSON.parse(searchRes!.resultJson) as {
      query: string;
      bookmarks: Array<{ id: string }>;
    };
    expect(searchPayload.query).toBe('SQLite');
    expect(searchPayload.bookmarks.map((b) => b.id)).toContain('bm_sqlite_wal');

    const saveRes = byId.get('call-save');
    expect(saveRes?.errorCode).toBe('');
    const savePayload = JSON.parse(saveRes!.resultJson) as {
      saved: boolean;
      bookmark: { id: string; url: string; title: string; favourited: boolean };
    };
    expect(savePayload.saved).toBe(true);
    expect(savePayload.bookmark.url).toBe('https://example.org/karakeep-saved-from-nimi');
    expect(savePayload.bookmark.title).toBe('Saved From Nimi Integration');
    expect(savePayload.bookmark.favourited).toBe(true);
    expect(kkServer.getBookmarkById(savePayload.bookmark.id)).toBeDefined();

    const badUrlRes = byId.get('call-bad-url');
    expect(badUrlRes?.errorCode).toBe('KARAKEEP_INVALID_URL');
    expect(badUrlRes?.resultJson).toBe('');
  });

  it('builds grounded Reading Digest Copilot prompts and streams responses via the digest slot', async () => {
    const context: ReadingDigestContext = {
      serverLabel: 'karakeep.home.lan:3000',
      lists: [
        {
          id: 'list_systems',
          name: 'Distributed Systems',
          icon: '🧠',
          public: false,
          hasCollaborators: false,
          userRole: 'owner',
        },
      ],
      tags: [
        { id: 'tag_sqlite', name: 'sqlite', numBookmarks: 4 },
        { id: 'tag_localfirst', name: 'local-first', numBookmarks: 2 },
      ],
      activeBookmark: {
        id: 'bm_sqlite_wal',
        createdAt: '2026-12-18T10:00:00.000Z',
        title: 'Write-Ahead Logging in SQLite Explained',
        archived: false,
        favourited: true,
        note: 'Compare checkpoint thresholds with our desktop cache.',
        summary: 'Explains concurrent reads and single-writer WAL checkpoints.',
        userId: 'usr_1',
        tags: [{ id: 'tag_sqlite', name: 'sqlite', attachedBy: 'human' }],
        content: {
          type: 'link',
          url: 'https://sqlite.org/wal.html',
          htmlContent:
            '<p>WAL mode appends changes to a separate log file so readers never block writers.</p>',
        },
      },
      selectedBookmarks: [
        {
          id: 'bm_sqlite_wal',
          createdAt: '2026-12-18T10:00:00.000Z',
          title: 'Write-Ahead Logging in SQLite Explained',
          archived: false,
          favourited: true,
          userId: 'usr_1',
          tags: [{ id: 'tag_sqlite', name: 'sqlite', attachedBy: 'human' }],
          content: {
            type: 'link',
            url: 'https://sqlite.org/wal.html',
            description: 'Technical guide to SQLite WAL concurrency.',
          },
        },
        {
          id: 'bm_crdt_note',
          createdAt: '2026-12-17T08:30:00.000Z',
          title: 'Local-First Sync Checklist',
          archived: false,
          favourited: false,
          userId: 'usr_1',
          tags: [{ id: 'tag_localfirst', name: 'local-first', attachedBy: 'human' }],
          content: {
            type: 'text',
            text: 'Keep user data portable and validate inputs at trust boundaries.',
          },
        },
      ],
      visibleBookmarks: [],
    };

    // 1. Grounded prompt verification across all 3 modes
    const summaryMsgs = buildReadingDigestMessages({
      mode: 'article-summary',
      prompt: 'Summarize the key SQLite WAL trade-offs',
      context,
    });
    expect(summaryMsgs[0]?.role).toBe('system');
    expect(summaryMsgs[0]?.text).toContain('karakeep.home.lan:3000');
    expect(summaryMsgs[0]?.text).toContain('Write-Ahead Logging in SQLite Explained');
    expect(summaryMsgs[0]?.text).toContain('https://sqlite.org/wal.html');
    expect(summaryMsgs[0]?.text).toContain('WAL mode appends changes');
    expect(summaryMsgs[0]?.text).toContain('NEVER fabricate');

    const synthMsgs = buildReadingDigestMessages({
      mode: 'cross-synthesis',
      prompt: 'Connect WAL concurrency with local-first sync principles',
      context,
    });
    expect(synthMsgs[0]?.text).toContain('Selected Bookmarks (2 live items)');
    expect(synthMsgs[0]?.text).toContain('Local-First Sync Checklist');

    const tagMsgs = buildReadingDigestMessages({
      mode: 'tags-and-notes',
      prompt: '',
      context,
    });
    expect(tagMsgs[0]?.text).toContain('#sqlite');
    expect(tagMsgs[0]?.text).toContain('#local-first');
    expect(tagMsgs[1]?.text).toContain('Suggest canonical tags');

    // 2. Streaming execution via digest slot
    const capturedTurnInputs: unknown[] = [];
    const deltas: string[] = [];
    const scopeController = new AbortController();

    const streamTurn = vi.fn(async (input: unknown) => {
      capturedTurnInputs.push(input);
      async function* events() {
        yield { type: 'delta' as const, text: 'TL;DR: ' };
        yield {
          type: 'delta' as const,
          text: 'SQLite WAL mode lets readers run concurrently without blocking writers.',
        };
        yield { type: 'completed' as const, finishReason: 'stop' as const };
      }
      const iterator = events();
      return {
        cancel: vi.fn(async () => undefined),
        [Symbol.asyncIterator]: () => iterator,
      };
    });

    const outcome = await runReadingDigestStream({
      mode: 'article-summary',
      prompt: 'Summarize this SQLite article',
      context,
      onDelta: (delta) => deltas.push(delta),
      requireRuntimeFn: async (opts) => {
        expect(opts?.slotId).toBe(DIGEST_SLOT_ID);
        expect(opts?.action).toBe('ai');
        return {
          ok: true,
          scope: {
            signal: scopeController.signal,
            client: {
              ai: {
                text: { streamTurn },
              },
            },
          },
        } as unknown as NimiRequireRuntimeResult;
      },
    });

    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.text).toBe(
        'TL;DR: SQLite WAL mode lets readers run concurrently without blocking writers.',
      );
    }
    expect(deltas).toEqual([
      'TL;DR: ',
      'SQLite WAL mode lets readers run concurrently without blocking writers.',
    ]);
    expect((capturedTurnInputs[0] as { selection: { slotId: string } }).selection.slotId).toBe(
      'digest',
    );

    // 3. Connection-required passthrough when Nimi Runtime is not connected
    const blocked = await runReadingDigestStream({
      mode: 'cross-synthesis',
      prompt: 'Synthesize selected bookmarks',
      context,
      requireRuntimeFn: async () =>
        ({
          ok: false,
          reason: 'connection-required',
        }) as unknown as NimiRequireRuntimeResult,
    });
    expect(blocked.status).toBe('connection-required');

    // 4. Cancellation aborts active stream cleanly
    const callerAbort = new AbortController();
    const cancelSpy = vi.fn(async () => undefined);
    const cancelled = await runReadingDigestStream({
      mode: 'tags-and-notes',
      prompt: 'Suggest tags',
      context,
      signal: callerAbort.signal,
      requireRuntimeFn: async () =>
        ({
          ok: true,
          scope: {
            signal: scopeController.signal,
            client: {
              ai: {
                text: {
                  streamTurn: vi.fn(async () => {
                    async function* events() {
                      yield { type: 'delta' as const, text: 'Suggested tags: ' };
                      callerAbort.abort();
                      yield { type: 'delta' as const, text: 'should not be appended' };
                    }
                    const iterator = events();
                    return {
                      cancel: cancelSpy,
                      [Symbol.asyncIterator]: () => iterator,
                    };
                  }),
                },
              },
            },
          },
        }) as unknown as NimiRequireRuntimeResult,
    });
    expect(cancelled.status).toBe('cancelled');
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('does not duplicate bookmarks across reconnects and blocks cross-server bookmark writes after server switch', async () => {
    const serverA = await startTestKarakeepServer({
      validApiKey: 'ak2_reconnect_a',
      user: { id: 'usr_a', name: 'Alice A' },
    });
    cleanups.push(() => serverA.close());

    const serverB = await startTestKarakeepServer({
      validApiKey: 'ak2_reconnect_b',
      user: { id: 'usr_b', name: 'Bob B' },
    });
    cleanups.push(() => serverB.close());

    const allowlist = new KarakeepServerOriginAllowlist(null);
    const store = new KarakeepConnectionStore(null, allowlist);
    await store.save({
      serverUrl: serverA.origin,
      serverOrigin: serverA.origin,
      serverLabel: 'server-a.lan:3000',
      userId: 'usr_a',
      userName: 'Alice A',
      userEmail: null,
      localUser: true,
      apiKey: serverA.validApiKey,
      connectedAt: '2026-12-20T00:00:00Z',
    });

    const sharedCompletedCalls = new Map<string, KarakeepCompletedCallRecord>();
    const redeliveredCall: NimiIntegrationProviderCall = {
      callId: 'call-save-idempotent-1',
      targetRef: 'target-kk-reconnect',
      consumerRef: 'consumer-home',
      consumerDisplayName: 'Nimi Home',
      operation: BOOKMARKS_SAVE_LINK_OP,
      inputJson: JSON.stringify({
        url: 'https://example.org/no-duplicates-on-reconnect',
        title: 'Reconnect Idempotency Check',
      }),
      inputAssets: [],
    };

    const runSingleCallSession = async (call: NimiIntegrationProviderCall) => {
      const completed: Array<{ callId: string; resultJson: string; errorCode: string }> = [];
      let pollCount = 0;
      let ref: KarakeepBookmarksCompanion | null = null;
      const client: KarakeepBookmarksIntegrationClient = {
        registerProvider: vi.fn(async (spec) => ({
          targetRef: call.targetRef,
          integrationId: spec.integrationId,
          displayName: spec.displayName ?? 'Karakeep',
          kind: 'app' as const,
          accountLabel: '',
          available: true,
          skill: spec.skill ?? '',
          operations: [...spec.operations],
          permittedOperations: [],
        })),
        pollProvider: vi.fn(async () => {
          pollCount += 1;
          if (pollCount === 1) {
            return { calls: [call], canceledCallIds: [] };
          }
          await new Promise((resolve) => setTimeout(resolve, 40));
          ref?.stop();
          return { calls: [], canceledCallIds: [] };
        }),
        completeProvider: vi.fn(async (payload) => {
          completed.push({
            callId: payload.callId,
            resultJson: payload.resultJson ?? '',
            errorCode: payload.errorCode ?? '',
          });
          return { accepted: true };
        }),
        unregisterProvider: vi.fn(async () => ({ removed: true })),
      };
      const instance = new KarakeepBookmarksCompanion(
        client,
        store,
        allowlist,
        undefined,
        sharedCompletedCalls,
      );
      ref = instance;
      await instance.serve();
      return completed;
    };

    // Session 1 saves the link on Server A
    const firstCompletions = await runSingleCallSession(redeliveredCall);
    expect(firstCompletions).toHaveLength(1);
    expect(firstCompletions[0]?.errorCode).toBe('');
    expect(serverA.recordedCreatedBookmarks).toHaveLength(1);

    // Session 2 (after reconnect) receives the same callId again -> MUST NOT duplicate POST to Server A
    const secondCompletions = await runSingleCallSession(redeliveredCall);
    expect(secondCompletions).toHaveLength(1);
    expect(secondCompletions[0]?.resultJson).toBe(firstCompletions[0]?.resultJson);
    expect(serverA.recordedCreatedBookmarks).toHaveLength(1);

    // Switch active server from A -> B
    await store.save({
      serverUrl: serverB.origin,
      serverOrigin: serverB.origin,
      serverLabel: 'server-b.lan:3000',
      userId: 'usr_b',
      userName: 'Bob B',
      userEmail: null,
      localUser: true,
      apiKey: serverB.validApiKey,
      connectedAt: '2026-12-20T01:00:00Z',
    });

    // Replayed callId from Server A MUST NOT create a duplicate on Server B either
    const afterSwitchReplay = await runSingleCallSession(redeliveredCall);
    expect(afterSwitchReplay).toHaveLength(1);
    expect(serverB.recordedCreatedBookmarks).toHaveLength(0);
    expect(serverA.recordedCreatedBookmarks).toHaveLength(1);

    // New call on Server B saves strictly to Server B (0 new items on Server A)
    const serverBCall: NimiIntegrationProviderCall = {
      ...redeliveredCall,
      callId: 'call-save-server-b-2',
      inputJson: JSON.stringify({
        url: 'https://example.org/server-b-only',
        title: 'Server B Item',
      }),
    };
    const serverBCompletions = await runSingleCallSession(serverBCall);
    expect(serverBCompletions[0]?.errorCode).toBe('');
    expect(serverB.recordedCreatedBookmarks).toHaveLength(1);
    expect(serverA.recordedCreatedBookmarks).toHaveLength(1);

    // Disconnecting clears credentials & allowlist; subsequent companion writes fail closed with 0 hits
    await store.clear();
    const afterDisconnectCall: NimiIntegrationProviderCall = {
      ...redeliveredCall,
      callId: 'call-save-after-disconnect-3',
      inputJson: JSON.stringify({
        url: 'https://example.org/must-not-save-when-disconnected',
      }),
    };
    const disconnectedCompletions = await runSingleCallSession(afterDisconnectCall);
    expect(disconnectedCompletions[0]?.errorCode).toBe('KARAKEEP_NOT_CONNECTED');
    expect(serverA.recordedCreatedBookmarks).toHaveLength(1);
    expect(serverB.recordedCreatedBookmarks).toHaveLength(1);
  });

  it('enforces unconditional onSessionInvalidated handling in src-electron/main.ts without retryable retention', async () => {
    const mainSource = await readFile(
      path.resolve(process.cwd(), 'src-electron', 'main.ts'),
      'utf8',
    );
    const invalidatedBlock = mainSource.match(/onSessionInvalidated:\s*\([^)]*\)\s*=>\s*\{[\s\S]*?\},/u);
    expect(invalidatedBlock).not.toBeNull();
    expect(invalidatedBlock?.[0]).not.toMatch(/retryable/i);
    expect(invalidatedBlock?.[0]).toContain('companion?.stop()');
    expect(invalidatedBlock?.[0]).toContain('resetAccountScopedRenderer()');
  });

  it('tracks Shell 0.28 snapshot/viewKey lifecycle independently from Karakeep server auth and aborts in-flight digest turns on account switch', async () => {
    const kkServer = await startTestKarakeepServer();
    cleanups.push(() => kkServer.close());

    const allowlist = new KarakeepServerOriginAllowlist(null);
    const store = new KarakeepConnectionStore(null, allowlist);
    await store.save({
      serverUrl: kkServer.origin,
      serverOrigin: kkServer.origin,
      serverLabel: 'karakeep.home.lan',
      userId: kkServer.user.id,
      userName: kkServer.user.name ?? 'Ada',
      userEmail: kkServer.user.email ?? null,
      localUser: true,
      apiKey: kkServer.validApiKey,
      connectedAt: '2026-12-22T00:00:00Z',
    });

    const fakeShell = Object.assign(new EventTarget(), {
      snapshot: { revoked: false, view: null },
    }) as unknown as NimiShellElement;
    const onAbortInFlightWork = vi.fn();
    const onTransientDisconnect = vi.fn();
    let sessionEpoch = 0;
    const onAccountSessionCleared = vi.fn(() => {
      sessionEpoch += 1;
    });

    const detach = attachPassiveNimiLifecycle({
      shell: fakeShell,
      onAbortInFlightWork,
      onTransientDisconnect,
      onAccountSessionCleared,
    });
    // view === null on mount must NOT be treated as revocation
    expect(onAccountSessionCleared).not.toHaveBeenCalled();

    const cancelOp1 = vi.fn();
    const unregisterOp1 = registerActiveNimiOperation(cancelOp1);

    // 1. Transient disconnect (retained: true): aborts AI op, preserves account state & Karakeep credentials
    fakeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: {
          scope: null,
          viewKey: 'view-account-a',
          retained: true,
          reason: 'transient-disconnect',
        },
      }),
    );
    expect(cancelOp1).toHaveBeenCalledTimes(1);
    expect(onAbortInFlightWork).toHaveBeenCalledTimes(1);
    expect(onTransientDisconnect).toHaveBeenCalledTimes(1);
    expect(onAccountSessionCleared).not.toHaveBeenCalled();
    expect(store.get()?.apiKey).toBe(kkServer.validApiKey);
    expect(allowlist.isAllowed(kkServer.origin)).toBe(true);

    // 2. Reconnect to SAME viewKey with new ephemeral scope.viewKey preserves state
    fakeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: {
          scope: { viewKey: 'ephemeral-scope-2' },
          viewKey: 'view-account-a',
          retained: false,
          reason: 'connected',
        },
      }),
    );
    expect(onAccountSessionCleared).not.toHaveBeenCalled();

    // 3. Direct connected viewKey switch aborts in-flight Reading Digest stream immediately
    const cancelSpy = vi.fn(async () => undefined);
    let firstChunkDelivered!: () => void;
    const firstChunkReady = new Promise<void>((resolve) => {
      firstChunkDelivered = resolve;
    });
    let releaseSecondChunk!: () => void;
    const secondChunkGate = new Promise<void>((resolve) => {
      releaseSecondChunk = resolve;
    });
    const scopeController = new AbortController();
    const capturedEpoch = sessionEpoch;
    const deltas: string[] = [];

    const digestPromise = runReadingDigestStream({
      mode: 'article-summary',
      prompt: 'Summarize active bookmark',
      context: {
        serverLabel: 'karakeep.home.lan',
        selectedBookmarks: [],
        visibleBookmarks: [],
      },
      onDelta: (delta) => {
        if (sessionEpoch === capturedEpoch) {
          deltas.push(delta);
        }
      },
      requireRuntimeFn: async () =>
        ({
          ok: true,
          scope: {
            signal: scopeController.signal,
            client: {
              ai: {
                text: {
                  streamTurn: async () => {
                    async function* events() {
                      yield { type: 'delta' as const, text: 'TL;DR: WAL ' };
                      firstChunkDelivered();
                      await secondChunkGate;
                      yield { type: 'delta' as const, text: 'stale-after-switch' };
                      yield { type: 'completed' as const, finishReason: 'stop' as const };
                    }
                    const iterator = events();
                    return {
                      cancel: cancelSpy,
                      [Symbol.asyncIterator]: () => iterator,
                    };
                  },
                },
              },
            },
          },
        }) as unknown as NimiRequireRuntimeResult,
    });

    await firstChunkReady;
    fakeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: {
          scope: { viewKey: 'ephemeral-scope-3' },
          viewKey: 'view-account-b',
          retained: false,
          reason: 'connected',
        },
      }),
    );
    releaseSecondChunk();
    const outcome = await digestPromise;
    expect(outcome.status).toBe('cancelled');
    expect(cancelSpy).toHaveBeenCalled();
    expect(deltas).toEqual(['TL;DR: WAL ']);
    expect(onAccountSessionCleared).toHaveBeenCalledTimes(1);
    expect(store.get()?.apiKey).toBe(kkServer.validApiKey);

    // 4. reason === 'session-changed' with non-null scope aborts & clears Nimi state
    const cancelOp2 = vi.fn();
    const unregisterOp2 = registerActiveNimiOperation(cancelOp2);
    fakeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: {
          scope: { viewKey: 'ephemeral-scope-4' },
          viewKey: 'view-account-b',
          retained: false,
          reason: 'session-changed',
        },
      }),
    );
    expect(cancelOp2).toHaveBeenCalledTimes(1);
    expect(onAccountSessionCleared).toHaveBeenCalledTimes(2);

    // 5. Explicit signed-out & revoked clear Nimi state while preserving Karakeep credentials
    fakeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, viewKey: null, retained: false, reason: 'signed-out' },
      }),
    );
    expect(onAccountSessionCleared).toHaveBeenCalledTimes(3);
    fakeShell.dispatchEvent(new CustomEvent('nimi:revoked'));
    expect(onAccountSessionCleared).toHaveBeenCalledTimes(4);
    expect(store.get()?.apiKey).toBe(kkServer.validApiKey);
    expect(allowlist.isAllowed(kkServer.origin)).toBe(true);

    unregisterOp2();
    unregisterOp1();
    detach();
  });

  it('handles late-mount snapshot.revoked and initial snapshot.view.viewKey without treating view === null as revocation', () => {
    const revokedShell = Object.assign(new EventTarget(), {
      snapshot: { revoked: true, view: null },
    }) as unknown as NimiShellElement;
    const onClearedRevoked = vi.fn();
    const stopRevoked = attachPassiveNimiLifecycle({
      shell: revokedShell,
      onAccountSessionCleared: onClearedRevoked,
    });
    expect(onClearedRevoked).toHaveBeenCalledTimes(1);
    stopRevoked();

    const guestShell = Object.assign(new EventTarget(), {
      snapshot: { revoked: false, view: null },
    }) as unknown as NimiShellElement;
    const onClearedGuest = vi.fn();
    const stopGuest = attachPassiveNimiLifecycle({
      shell: guestShell,
      onAccountSessionCleared: onClearedGuest,
    });
    expect(onClearedGuest).not.toHaveBeenCalled();
    stopGuest();

    const mountedViewShell = Object.assign(new EventTarget(), {
      snapshot: { revoked: false, view: { viewKey: 'view-initial-a', scope: null } },
    }) as unknown as NimiShellElement;
    const onClearedSwitch = vi.fn();
    const stopMounted = attachPassiveNimiLifecycle({
      shell: mountedViewShell,
      onAccountSessionCleared: onClearedSwitch,
    });
    expect(onClearedSwitch).not.toHaveBeenCalled();
    mountedViewShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: {
          scope: { viewKey: 'ephemeral-scope-9' },
          viewKey: 'view-switched-b',
          retained: false,
          reason: 'connected',
        },
      }),
    );
    expect(onClearedSwitch).toHaveBeenCalledTimes(1);
    stopMounted();
  });
});

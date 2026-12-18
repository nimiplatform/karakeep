import { describe, expect, it, vi } from 'vitest';
import type { NimiAppIntegrationProvider } from '@nimiplatform/sdk/app';
import { createStarterKarakeepState } from '../../karakeep/starterData';
import {
  attachKarakeepBookmarksProvider,
  dispatchKarakeepBookmarksOperation,
  KARAKEEP_BOOKMARKS_INTEGRATION_ID,
  KARAKEEP_BOOKMARKS_OPERATIONS,
  KARAKEEP_LIST_HIGHLIGHTS_OP,
  KARAKEEP_SEARCH_BOOKMARKS_OP,
  serveKarakeepBookmarksScope,
  type ListHighlightsOutput,
  type SearchBookmarksOutput,
} from '../bookmarks-provider';
import { guardNimiIntegrationRuntime, setRequireRuntimeOverride } from '../runtime';

describe('Karakeep integration.provide (io.github.nimiplatform.karakeep.bookmarks.v1)', () => {
  const starter = createStarterKarakeepState();

  it('declares bookmarks.search and bookmarks.list_highlights with retryPolicy="none" and supportsCancel=false', () => {
    expect(KARAKEEP_BOOKMARKS_OPERATIONS).toHaveLength(2);
    expect(KARAKEEP_BOOKMARKS_OPERATIONS.map((op) => op.name)).toEqual([
      KARAKEEP_SEARCH_BOOKMARKS_OP,
      KARAKEEP_LIST_HIGHLIGHTS_OP,
    ]);
    for (const op of KARAKEEP_BOOKMARKS_OPERATIONS) {
      expect(op.effect).toBe('read');
      expect(op.retryPolicy).toBe('none');
      expect(op.supportsCancel).toBe(false);
      expect(() => JSON.parse(op.inputSchemaJson)).not.toThrow();
      expect(() => JSON.parse(op.outputSchemaJson)).not.toThrow();
    }
  });

  it('dispatches bookmarks.search by query, tag, listName, type, and favouriteOnly', () => {
    const byQuery = dispatchKarakeepBookmarksOperation(
      () => starter,
      KARAKEEP_SEARCH_BOOKMARKS_OP,
      JSON.stringify({ query: 'CRDT', favouriteOnly: true }),
    ) as SearchBookmarksOutput;

    expect(byQuery.totalMatched).toBe(1);
    expect(byQuery.items[0].id).toBe('bk-local-first');
    expect(byQuery.items[0].listNames).toContain('Systems & Engineering');

    const byType = dispatchKarakeepBookmarksOperation(
      () => starter,
      KARAKEEP_SEARCH_BOOKMARKS_OP,
      JSON.stringify({ type: 'snippet', limit: 5 }),
    ) as SearchBookmarksOutput;

    expect(byType.totalMatched).toBe(2);
    expect(byType.items.every((item) => item.type === 'snippet')).toBe(true);
  });

  it('dispatches bookmarks.list_highlights filtered by color, tag, and bookmarkId', () => {
    const pinkOnly = dispatchKarakeepBookmarksOperation(
      () => starter,
      KARAKEEP_LIST_HIGHLIGHTS_OP,
      JSON.stringify({ color: 'pink' }),
    ) as ListHighlightsOutput;

    expect(pinkOnly.totalHighlights).toBeGreaterThanOrEqual(2);
    expect(pinkOnly.highlights.every((hl) => hl.color === 'pink')).toBe(true);

    const byBookmark = dispatchKarakeepBookmarksOperation(
      () => starter,
      KARAKEEP_LIST_HIGHLIGHTS_OP,
      JSON.stringify({ bookmarkId: 'bk-local-first' }),
    ) as ListHighlightsOutput;

    expect(byBookmark.totalHighlights).toBe(2);
    expect(byBookmark.highlights.every((hl) => hl.bookmarkId === 'bk-local-first')).toBe(true);
  });

  it('rejects malformed input JSON and unknown operations with structured KARAKEEP_* error codes', () => {
    expect(() =>
      dispatchKarakeepBookmarksOperation(() => starter, KARAKEEP_SEARCH_BOOKMARKS_OP, '{bad-json'),
    ).toThrow('KARAKEEP_INVALID_INPUT');

    expect(() =>
      dispatchKarakeepBookmarksOperation(() => starter, 'bookmarks.delete_all', '{}'),
    ).toThrow('KARAKEEP_UNSUPPORTED_OPERATION');
  });

  it('serves polled calls via direct scope.client.integration and unregisters cleanly on abort', async () => {
    const abortController = new AbortController();
    let pollCount = 0;

    const completeProvider = vi.fn(
      async (_input: { callId: string; resultJson: string; errorCode: string }) => undefined,
    );
    const unregisterProvider = vi.fn(async () => undefined);
    const registerProvider = vi.fn(async () => ({ targetRef: 'target-kk-1' }));
    const pollProvider = vi.fn(async () => {
      pollCount += 1;
      if (pollCount === 1) {
        return {
          calls: [
            {
              callId: 'call-1',
              targetRef: 'target-kk-1',
              operation: KARAKEEP_SEARCH_BOOKMARKS_OP,
              inputJson: JSON.stringify({ tag: 'typography' }),
            },
          ],
        };
      }
      abortController.abort();
      return { calls: [] };
    });

    const provider: NimiAppIntegrationProvider = {
      registerProvider,
      pollProvider,
      completeProvider,
      unregisterProvider,
    } as unknown as NimiAppIntegrationProvider;

    await serveKarakeepBookmarksScope(provider, () => starter, abortController.signal);

    expect(registerProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: KARAKEEP_BOOKMARKS_INTEGRATION_ID,
      }),
    );
    expect(completeProvider).toHaveBeenCalledTimes(1);
    const completedArg = completeProvider.mock.calls[0][0];
    expect(completedArg.callId).toBe('call-1');
    expect(completedArg.errorCode).toBe('');
    const parsed = JSON.parse(completedArg.resultJson) as SearchBookmarksOutput;
    expect(parsed.totalMatched).toBeGreaterThanOrEqual(2);
    expect(unregisterProvider).toHaveBeenCalledWith({ targetRef: 'target-kk-1' });
  });

  it('omits action in requireNimiRuntime for integration calls and attaches passively to shell scope', async () => {
    const spy = vi.fn(async (_options?: Record<string, unknown>) => ({
      ok: false as const,
      reason: 'disconnected' as const,
      reasonCode: 'NIMI_CONNECTION_REQUIRED' as const,
      prompted: true,
    }));
    setRequireRuntimeOverride(spy as never);
    try {
      await guardNimiIntegrationRuntime({ feature: 'Bookmark Provider Check', silent: true });
      const passedOptions = spy.mock.calls[0][0] ?? {};
      expect(passedOptions.feature).toBe('Bookmark Provider Check');
      expect('action' in passedOptions).toBe(false);
    } finally {
      setRequireRuntimeOverride(null);
    }

    // Verify passive attachment reacts to direct scope.client.integration
    const fakeShell = new EventTarget() as unknown as {
      scope: unknown;
      addEventListener: EventTarget['addEventListener'];
      removeEventListener: EventTarget['removeEventListener'];
      dispatchEvent: EventTarget['dispatchEvent'];
    };
    const registerProvider = vi.fn(async () => ({ targetRef: 'target-live' }));
    const unregisterProvider = vi.fn(async () => undefined);
    const pollProvider = vi.fn(() => new Promise<{ calls: [] }>(() => undefined));
    const completeProvider = vi.fn(
      async (_input: { callId: string; resultJson: string; errorCode: string }) => undefined,
    );
    const scopeController = new AbortController();

    fakeShell.scope = {
      signal: scopeController.signal,
      client: {
        integration: {
          registerProvider,
          pollProvider,
          completeProvider,
          unregisterProvider,
        },
      },
    };

    const detach = attachKarakeepBookmarksProvider({
      shell: fakeShell as never,
      readState: () => starter,
    });
    await Promise.resolve();
    expect(registerProvider).toHaveBeenCalledTimes(1);
    detach();
  });
});

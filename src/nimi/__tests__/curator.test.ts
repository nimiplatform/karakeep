import { describe, expect, it, vi } from 'vitest';
import { createStarterKarakeepState } from '../../karakeep/starterData';
import {
  CURATOR_SLOT_ID,
  extractCitedIndices,
  parseSmartClipOutput,
  SAMPLE_CLIP_TEXT,
  selectRelevantBookmarksForQuery,
  streamLibraryQa,
  streamSmartClip,
} from '../curator';
import {
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  type RequireRuntimeFn,
} from '../runtime';

function createMockRuntimeForText(chunks: readonly string[]): {
  readonly requireRuntimeFn: RequireRuntimeFn;
  readonly streamTurnSpy: ReturnType<typeof vi.fn>;
} {
  const streamTurnSpy = vi.fn(async () => ({
    cancel: vi.fn(async () => undefined),
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) {
        yield { type: 'delta' as const, text: chunk };
      }
      yield { type: 'completed' as const };
    },
  }));

  const controller = new AbortController();
  const requireRuntimeFn: RequireRuntimeFn = vi.fn(async () => ({
    ok: true as const,
    scope: {
      signal: controller.signal,
      client: {
        ai: {
          text: {
            streamTurn: streamTurnSpy,
          },
        },
      },
    } as never,
  }));

  return { requireRuntimeFn, streamTurnSpy };
}

describe('Karakeep AI Knowledge Curator', () => {
  const starter = createStarterKarakeepState();

  it('parses clean structured JSON smart-clip output and maps to existing list IDs', () => {
    const raw = JSON.stringify({
      title: 'Write-Ahead Log (WAL) in Storage Engines',
      url: 'https://martinfowler.com/articles/patterns-of-distributed-systems/wal.html',
      type: 'link',
      summary:
        'A Write-Ahead Log appends state transitions sequentially before acknowledging writes so crashes never corrupt committed state. Replaying from the last clean snapshot reconstructs exact database state rapidly.',
      tags: ['WAL', 'Storage Engine', 'Distributed Systems', 'local-first'],
      highlights: [
        {
          quote: 'Sequential appends are orders of magnitude faster than random page writes',
          note: 'Core reason WAL underpins SQLite and Postgres.',
          color: 'yellow',
        },
      ],
      suggestedList: 'Systems & Engineering',
    });

    const draft = parseSmartClipOutput(raw, SAMPLE_CLIP_TEXT, starter.lists);
    expect(draft).not.toBeNull();
    expect(draft?.title).toBe('Write-Ahead Log (WAL) in Storage Engines');
    expect(draft?.domain).toBe('martinfowler.com');
    expect(draft?.tags).toEqual([
      'wal',
      'storage-engine',
      'distributed-systems',
      'local-first',
    ]);
    expect(draft?.suggestedListId).toBe('list-engineering');
    expect(draft?.highlights).toHaveLength(1);
    expect(draft?.highlights[0].color).toBe('yellow');
  });

  it('unwraps fenced JSON blocks and preamble chatter cleanly', () => {
    const fenced = `Here is your structured bookmark card:\n\`\`\`json\n{"title":"SQLite WAL Mode","summary":"WAL enables concurrent readers with a single writer.","tags":["sqlite","wal","concurrency"],"highlights":["Readers do not block writers in WAL mode."],"suggestedList":"Reading Queue"}\n\`\`\``;
    const draft = parseSmartClipOutput(fenced, 'https://sqlite.org/wal.html', starter.lists);

    expect(draft).not.toBeNull();
    expect(draft?.title).toBe('SQLite WAL Mode');
    expect(draft?.url).toBe('https://sqlite.org/wal.html');
    expect(draft?.suggestedListId).toBe('list-reading');
    expect(draft?.highlights[0].quote).toBe('Readers do not block writers in WAL mode.');
  });

  it('falls back gracefully when a model replies with labeled prose instead of JSON', () => {
    const prose = `Title: Calm Software Principles
Summary: Keep chrome quiet until the user explicitly reaches for a tool.
Tags: minimalism, ux, craft
Suggested List: Design & Craft`;

    const draft = parseSmartClipOutput(prose, 'Some raw notes on calm UI', starter.lists);
    expect(draft).not.toBeNull();
    expect(draft?.title).toBe('Calm Software Principles');
    expect(draft?.tags).toEqual(['minimalism', 'ux', 'craft']);
    expect(draft?.suggestedListId).toBe('list-design');
  });

  it('streams smart-clip through curator slot with action="ai" and parses streamed JSON', async () => {
    const jsonText = JSON.stringify({
      title: 'Write-Ahead Log Pattern',
      url: 'https://martinfowler.com/articles/patterns-of-distributed-systems/wal.html',
      type: 'link',
      summary: 'Sequential append-only logs ensure crash durability without random I/O.',
      tags: ['wal', 'databases', 'durability'],
      highlights: [
        { quote: 'replays the log from the last clean snapshot', note: 'Recovery model', color: 'blue' },
      ],
      suggestedList: 'Systems & Engineering',
    });
    const { requireRuntimeFn, streamTurnSpy } = createMockRuntimeForText([
      jsonText.slice(0, 80),
      jsonText.slice(80),
    ]);

    const deltas: string[] = [];
    const outcome = await streamSmartClip({
      rawClipText: SAMPLE_CLIP_TEXT,
      existingLists: starter.lists,
      existingTags: ['local-first', 'sqlite'],
      onDelta: (d) => deltas.push(d),
      requireRuntimeFn,
    });

    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.data.title).toBe('Write-Ahead Log Pattern');
      expect(outcome.data.suggestedListId).toBe('list-engineering');
    }
    expect(deltas).toHaveLength(2);
    expect(requireRuntimeFn).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ai',
        slotId: CURATOR_SLOT_ID,
      }),
    );
    expect(streamTurnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        selection: { slotId: CURATOR_SLOT_ID },
      }),
    );
  });

  it('returns connection-required cleanly when runtime guard blocks', async () => {
    const blockedGuard: RequireRuntimeFn = vi.fn(async () => ({
      ok: false as const,
      reason: 'disconnected' as const,
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
    }));

    const outcome = await streamSmartClip({
      rawClipText: SAMPLE_CLIP_TEXT,
      existingLists: starter.lists,
      existingTags: [],
      requireRuntimeFn: blockedGuard as never,
    });

    expect(outcome.status).toBe('connection-required');
  });

  it('ranks relevant bookmarks for Library Q&A and extracts cited source indices', async () => {
    const relevant = selectRelevantBookmarksForQuery(
      'How does typography line length improve reading interfaces?',
      starter.items,
      4,
    );
    expect(relevant[0].id).toBe('bk-editorial-typo');

    const { requireRuntimeFn } = createMockRuntimeForText([
      'Keep reading columns around 60–75 characters wide [1] and avoid visual clutter by relying on clear hierarchy [2].',
    ]);

    const qaOutcome = await streamLibraryQa({
      question: 'What do my bookmarks say about typography and visual clutter?',
      items: starter.items,
      requireRuntimeFn,
    });

    expect(qaOutcome.status).toBe('completed');
    if (qaOutcome.status === 'completed') {
      expect(qaOutcome.data.citedIndices).toEqual([1, 2]);
      expect(qaOutcome.data.citations.length).toBeGreaterThanOrEqual(2);
    }

    expect(extractCitedIndices('See [2], [1], [2], and invalid [99].', 3)).toEqual([1, 2]);
  });
});

import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import {
  getBookmarkDisplayTitle,
  getBookmarkPlainBody,
  getBookmarkUrl,
} from '@/core/karakeep-api';
import type { KarakeepBookmark, KarakeepList, KarakeepTag } from '@/core/karakeep-types';
import {
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  requireNimiRuntime,
  type NimiRequireRuntimeBlockedResult,
  type RequireRuntimeFn,
} from './runtime';

export const DIGEST_SLOT_ID = 'digest';
export const DIGEST_MAX_TOKENS = 1800;

export type ReadingDigestMode = 'article-summary' | 'cross-synthesis' | 'tags-and-notes';

export interface ReadingDigestContext {
  readonly serverLabel: string;
  readonly activeBookmark?: KarakeepBookmark | null;
  readonly selectedBookmarks: readonly KarakeepBookmark[];
  readonly visibleBookmarks: readonly KarakeepBookmark[];
  readonly lists?: readonly KarakeepList[];
  readonly tags?: readonly KarakeepTag[];
}

export type ReadingDigestOutcome =
  | {
      readonly status: 'completed';
      readonly text: string;
    }
  | {
      readonly status: 'cancelled';
      readonly partialText: string;
    }
  | {
      readonly status: 'connection-required';
      readonly blocked: NimiRequireRuntimeBlockedResult;
    }
  | {
      readonly status: 'failed';
      readonly message: string;
      readonly partialText: string;
    };

function formatCompactBookmark(bookmark: KarakeepBookmark, maxBodyChars: number): string {
  const title = getBookmarkDisplayTitle(bookmark);
  const url = getBookmarkUrl(bookmark);
  const tags = bookmark.tags.map((t) => `#${t.name}`).join(' ');
  const flags = [
    bookmark.content.type,
    bookmark.favourited ? 'favourited' : null,
    bookmark.archived ? 'archived' : null,
  ]
    .filter(Boolean)
    .join(', ');

  const lines = [`- "${title}" [${flags}]${url ? ` (${url})` : ''}`];
  if (tags) {
    lines.push(`  Tags: ${tags}`);
  }
  if (bookmark.summary?.trim()) {
    lines.push(`  Server Summary: ${bookmark.summary.trim().slice(0, 360)}`);
  }
  if (bookmark.note?.trim()) {
    lines.push(`  User Note: ${bookmark.note.trim().slice(0, 360)}`);
  }
  const plainBody = getBookmarkPlainBody(bookmark);
  if (plainBody) {
    lines.push(`  Content Excerpt: ${plainBody.slice(0, maxBodyChars)}`);
  }
  return lines.join('\n');
}

export function buildReadingDigestMessages(options: {
  readonly mode: ReadingDigestMode;
  readonly prompt: string;
  readonly context: ReadingDigestContext;
}): readonly NimiLocalAppTextMessage[] {
  const { mode, context } = options;

  const existingTagsLine =
    context.tags && context.tags.length > 0
      ? context.tags
          .slice(0, 30)
          .map((t) => `#${t.name}`)
          .join(', ')
      : '(none loaded)';

  const listsLine =
    context.lists && context.lists.length > 0
      ? context.lists
          .slice(0, 20)
          .map((l) => `${l.icon} ${l.name}`)
          .join(', ')
      : '(none loaded)';

  const synthesisPool =
    context.selectedBookmarks.length > 0
      ? context.selectedBookmarks
      : context.visibleBookmarks.slice(0, 12);

  const activeSection: string[] = [];
  if (context.activeBookmark) {
    activeSection.push('Active Bookmark (Live Karakeep Server Detail):');
    activeSection.push(formatCompactBookmark(context.activeBookmark, 3600));
  }

  const synthesisSection: string[] = [];
  if (synthesisPool.length > 0) {
    const label =
      context.selectedBookmarks.length > 0
        ? `Selected Bookmarks (${synthesisPool.length} live items):`
        : `Current Feed Bookmarks (${synthesisPool.length} live items):`;
    synthesisSection.push(label);
    for (const bm of synthesisPool.slice(0, 12)) {
      synthesisSection.push(formatCompactBookmark(bm, 700));
    }
  } else {
    synthesisSection.push('Connected Bookmarks: (no bookmarks currently loaded)');
  }

  const modeInstructions: Record<ReadingDigestMode, string> = {
    'article-summary': [
      'Mode: Grounded Article Executive Summary.',
      'Produce a sharp, scannable executive summary of the Active Bookmark (or the primary selected bookmark if none is open) using ONLY the live Karakeep payload below.',
      'Structure the output with: 1) TL;DR (2-3 sentences), 2) Key Takeaways (3-5 bullets), and 3) Follow-up Questions or Action Items.',
      'NEVER fabricate quotes, statistics, or URLs that are not present in the Karakeep bookmark data below.',
    ].join('\n'),
    'cross-synthesis': [
      'Mode: Cross-Bookmark Synthesis.',
      'Synthesize shared themes, contrasting viewpoints, and actionable takeaways across the live Karakeep bookmarks provided below.',
      'Cite the exact bookmark titles from the connected Karakeep server when attributing claims.',
      'NEVER invent bookmarks, authors, or links not listed in the live context below.',
    ].join('\n'),
    'tags-and-notes': [
      'Mode: Tag & Study Note Suggestions.',
      'Based strictly on the Active Bookmark (or top selected bookmark) and the user\'s existing Karakeep taxonomy below:',
      '1) Suggest 3 to 5 concise kebab-case tags (preferring existing tags when appropriate).',
      '2) Draft a compact, save-ready personal note (under 150 words) capturing why this bookmark matters and its core reference facts.',
      'NEVER invent details not grounded in the live Karakeep bookmark payload.',
    ].join('\n'),
  };

  const defaultPrompts: Record<ReadingDigestMode, string> = {
    'article-summary':
      'Write a concise executive summary and key takeaways for the active Karakeep bookmark.',
    'cross-synthesis':
      'Synthesize the main themes, agreements, and next steps across my selected Karakeep bookmarks.',
    'tags-and-notes':
      'Suggest canonical tags and a concise personal note I can save directly to this Karakeep bookmark.',
  };

  const systemText = [
    `You are Karakeep Reading Digest Copilot connected to the user's real Karakeep server "${context.serverLabel}".`,
    'Respond in the same language as the user prompt. Keep output crisp, factual, and strictly grounded in the live Karakeep API data below.',
    modeInstructions[mode],
    '',
    `Server Lists: ${listsLine}`,
    `Server Tags: ${existingTagsLine}`,
    ...(activeSection.length > 0 ? ['', ...activeSection] : []),
    '',
    ...synthesisSection,
  ].join('\n');

  const userPrompt = options.prompt.trim().slice(0, 1600) || defaultPrompts[mode];

  return [
    { role: 'system', text: systemText },
    { role: 'user', text: userPrompt },
  ];
}

export async function runReadingDigestStream(options: {
  readonly mode: ReadingDigestMode;
  readonly prompt: string;
  readonly context: ReadingDigestContext;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly signal?: AbortSignal;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<ReadingDigestOutcome> {
  const requireFn = options.requireRuntimeFn ?? requireNimiRuntime;
  const runtime = await requireFn({
    feature: 'Reading Digest Copilot',
    action: 'ai',
    slotId: DIGEST_SLOT_ID,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required', blocked: runtime };
  }

  const { scope } = runtime;
  if (scope.signal.aborted || options.signal?.aborted) {
    return { status: 'cancelled', partialText: '' };
  }

  const messages = buildReadingDigestMessages({
    mode: options.mode,
    prompt: options.prompt,
    context: options.context,
  });

  let cancelled = false;
  let cancelStreamFn: (() => Promise<void>) | null = null;
  const triggerCancel = () => {
    if (cancelled) return;
    cancelled = true;
    void cancelStreamFn?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(triggerCancel);
  options.signal?.addEventListener('abort', triggerCancel, { once: true });
  scope.signal.addEventListener('abort', triggerCancel, { once: true });

  let accumulated = '';
  try {
    const turnInput: NimiLocalAppTextTurnInput = {
      selection: { slotId: DIGEST_SLOT_ID },
      messages: [...messages],
      maxTokens: DIGEST_MAX_TOKENS,
      temperature: options.mode === 'tags-and-notes' ? 0.3 : 0.4,
    };

    const stream = await scope.client.ai.text.streamTurn(turnInput);
    cancelStreamFn = () => stream.cancel();

    if (cancelled || scope.signal.aborted || options.signal?.aborted) {
      await stream.cancel().catch(() => undefined);
      return { status: 'cancelled', partialText: accumulated };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (cancelled || scope.signal.aborted || options.signal?.aborted) {
        await stream.cancel().catch(() => undefined);
        return { status: 'cancelled', partialText: accumulated };
      }

      if (event.type === 'delta' && event.text) {
        accumulated += event.text;
        options.onDelta?.(event.text, accumulated);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'Reading Digest Copilot request failed'}${hint}`,
          partialText: accumulated,
        };
      } else if (event.type === 'completed') {
        break;
      }
    }

    if (cancelled || scope.signal.aborted || options.signal?.aborted) {
      return { status: 'cancelled', partialText: accumulated };
    }

    if (!accumulated.trim()) {
      return {
        status: 'failed',
        message: 'Reading Digest Copilot finished without returning any text.',
        partialText: accumulated,
      };
    }

    return {
      status: 'completed',
      text: accumulated.trim(),
    };
  } catch (error) {
    if (cancelled || scope.signal.aborted || options.signal?.aborted) {
      return { status: 'cancelled', partialText: accumulated };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      partialText: accumulated,
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', triggerCancel);
    scope.signal?.removeEventListener('abort', triggerCancel);
  }
}

import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import type {
  BookmarkItem,
  BookmarkList,
  BookmarkType,
  HighlightColor,
} from '../karakeep/types';
import {
  deriveTitleFromUrl,
  extractDomain,
  normalizeTags,
  normalizeUrl,
} from '../karakeep/utils';
import {
  guardNimiRuntime,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  type NimiRequireRuntimeBlockedResult,
  type RequireRuntimeFn,
} from './runtime';

export const CURATOR_SLOT_ID = 'curator';

export const SAMPLE_CLIP_TEXT = `https://martinfowler.com/articles/patterns-of-distributed-systems/wal.html

Write-Ahead Log (WAL) in Local & Distributed Storage Engines

Every durable database needs a way to guarantee that committed changes survive sudden power loss or process crashes without rewriting entire data pages on every mutation. A Write-Ahead Log solves this by appending each state transition sequentially to an immutable log file on disk before acknowledging the write.

Sequential appends are orders of magnitude faster than random page writes, especially when batched with fsync checkpoints. On restart, the storage engine simply replays the log from the last clean snapshot to reconstruct exact state.

Personal note: Great explanation of why append-only logs also unlock time-travel debugging, deterministic replication, and clean local-first sync.`;

export interface SmartClipHighlightDraft {
  readonly quote: string;
  readonly note: string;
  readonly color: HighlightColor;
}

export interface SmartClipDraft {
  readonly title: string;
  readonly url?: string;
  readonly domain?: string;
  readonly type: BookmarkType;
  readonly summary: string;
  readonly tags: readonly string[];
  readonly highlights: readonly SmartClipHighlightDraft[];
  readonly suggestedListName: string;
  readonly suggestedListId: string | null;
  readonly rawText: string;
}

export interface LibraryQaCitation {
  readonly index: number;
  readonly bookmarkId: string;
  readonly title: string;
  readonly domain?: string;
  readonly url?: string;
  readonly summary: string;
}

export interface LibraryQaAnswer {
  readonly answer: string;
  readonly citations: readonly LibraryQaCitation[];
  readonly citedIndices: readonly number[];
}

export type CuratorStreamResult<T> =
  | { readonly status: 'completed'; readonly data: T }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

type RawStreamOutcome =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

const VALID_BOOKMARK_TYPES: readonly BookmarkType[] = ['link', 'note', 'snippet', 'highlight'];
const VALID_HIGHLIGHT_COLORS: readonly HighlightColor[] = ['yellow', 'green', 'blue', 'pink'];

async function runCuratorTextStream(input: {
  readonly feature: string;
  readonly messages: readonly NimiLocalAppTextMessage[];
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<RawStreamOutcome> {
  const guardFn = input.requireRuntimeFn ?? guardNimiRuntime;
  const guard = await guardFn({
    feature: input.feature,
    action: 'ai',
    slotId: CURATOR_SLOT_ID,
    ...(input.signal ? { signal: input.signal } : {}),
  });

  if (isNimiConnectionRequiredResult(guard) || !guard.ok) {
    return { status: 'connection-required', blocked: guard };
  }

  const scope = guard.scope;
  if (scope.signal.aborted || input.signal?.aborted) {
    return { status: 'cancelled', partialText: '' };
  }

  let cancelled = false;
  let streamCancel: (() => Promise<void>) | null = null;
  const triggerCancel = () => {
    if (cancelled) return;
    cancelled = true;
    void streamCancel?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(triggerCancel);
  const onAbort = () => triggerCancel();
  input.signal?.addEventListener('abort', onAbort, { once: true });
  scope.signal.addEventListener('abort', onAbort, { once: true });

  let accumulated = '';
  let sawTerminal = false;

  try {
    const turnInput: NimiLocalAppTextTurnInput = {
      selection: { slotId: CURATOR_SLOT_ID },
      messages: [...input.messages],
      ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
      ...(input.maxTokens !== undefined ? { maxTokens: input.maxTokens } : {}),
    };

    const stream = await scope.client.ai.text.streamTurn(turnInput);
    streamCancel = () => stream.cancel();

    if (cancelled || scope.signal.aborted || input.signal?.aborted) {
      await stream.cancel().catch(() => undefined);
      return { status: 'cancelled', partialText: accumulated };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (cancelled || scope.signal.aborted || input.signal?.aborted) {
        await stream.cancel().catch(() => undefined);
        return { status: 'cancelled', partialText: accumulated };
      }

      if (event.type === 'delta' && event.text) {
        accumulated += event.text;
        input.onDelta?.(event.text, accumulated);
      } else if (event.type === 'completed') {
        sawTerminal = true;
        return { status: 'completed', text: accumulated };
      } else if (event.type === 'failed') {
        sawTerminal = true;
        const message = event.actionHint
          ? `${event.reasonCode}: ${event.actionHint}`
          : `AI generation failed (${event.reasonCode || 'unknown'})`;
        return { status: 'failed', message, partialText: accumulated };
      }
    }

    if (!sawTerminal) {
      if (cancelled) {
        return { status: 'cancelled', partialText: accumulated };
      }
      if (accumulated.trim().length > 0) {
        return { status: 'completed', text: accumulated };
      }
      return {
        status: 'failed',
        message: 'Stream ended before returning text.',
        partialText: accumulated,
      };
    }

    return { status: 'completed', text: accumulated };
  } catch (error) {
    if (cancelled || scope.signal.aborted || input.signal?.aborted) {
      return { status: 'cancelled', partialText: accumulated };
    }
    if (isNimiConnectionRequiredResult(error)) {
      return { status: 'connection-required', blocked: error };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      partialText: accumulated,
    };
  } finally {
    unregister();
    input.signal?.removeEventListener('abort', onAbort);
    scope.signal.removeEventListener('abort', onAbort);
  }
}

function extractJsonBlock(rawText: string): unknown | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as unknown;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function extractFirstUrlFromText(text: string): string | undefined {
  const match = /https?:\/\/[^\s"'<>)\]]+/i.exec(text);
  return match ? normalizeUrl(match[0].replace(/[.,;:!?]+$/, '')) : undefined;
}

function matchSuggestedList(
  suggestedName: string,
  existingLists: readonly BookmarkList[],
): { readonly listId: string | null; readonly listName: string } {
  const cleaned = suggestedName.trim();
  if (!cleaned) {
    const fallback = existingLists[0];
    return { listId: fallback?.id ?? null, listName: fallback?.name ?? 'Reading Queue' };
  }
  const lower = cleaned.toLowerCase();
  const exact = existingLists.find((l) => l.name.toLowerCase() === lower);
  if (exact) return { listId: exact.id, listName: exact.name };

  const partial = existingLists.find(
    (l) => l.name.toLowerCase().includes(lower) || lower.includes(l.name.toLowerCase()),
  );
  if (partial) return { listId: partial.id, listName: partial.name };

  return { listId: null, listName: cleaned.slice(0, 48) };
}

export function buildSmartClipMessages(input: {
  readonly rawClipText: string;
  readonly existingLists: readonly BookmarkList[];
  readonly existingTags: readonly string[];
}): readonly NimiLocalAppTextMessage[] {
  const listNames = input.existingLists.map((l) => l.name).join(', ') || 'Reading Queue';
  const sampleTags = input.existingTags.slice(0, 24).join(', ');

  const systemPrompt = [
    'You are Karakeep AI Knowledge Curator. Turn raw pasted articles, URLs, notes, or code snippets into a clean structured JSON bookmark card.',
    'Respond ONLY with valid JSON matching this exact schema (no extra commentary):',
    '{"title":"Clean concise title","url":"https://... or empty string","type":"link|note|snippet|highlight","summary":"Exactly 2 crisp TL;DR sentences summarizing the key insight.","tags":["tag-one","tag-two","tag-three"],"highlights":[{"quote":"Key takeaway verbatim or crisp sentence","note":"Why this matters","color":"yellow|green|blue|pink"}],"suggestedList":"Best matching list name"}',
    'Rules:',
    '- Produce 3 to 5 canonical lowercase kebab-case tags.',
    '- Reuse existing list names when relevant; otherwise propose a concise new list name.',
    '- Include 1 to 3 high-signal takeaway highlights.',
  ].join('\n');

  const userPrompt = [
    `Existing lists: ${listNames}`,
    sampleTags ? `Existing library tags: ${sampleTags}` : '',
    `Raw content to clip:\n${input.rawClipText.trim()}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userPrompt },
  ];
}

export function parseSmartClipOutput(
  rawModelOutput: string,
  fallbackInputText: string,
  existingLists: readonly BookmarkList[],
): SmartClipDraft | null {
  const fallbackUrl = extractFirstUrlFromText(fallbackInputText);
  const parsed = extractJsonBlock(rawModelOutput);

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const rawUrl = typeof obj.url === 'string' ? normalizeUrl(obj.url) : undefined;
    const finalUrl = rawUrl ?? fallbackUrl;

    const rawTitle = typeof obj.title === 'string' ? obj.title.trim() : '';
    const title =
      rawTitle ||
      (finalUrl ? deriveTitleFromUrl(finalUrl) : '') ||
      fallbackInputText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 3 && !/^https?:\/\//i.test(line))
        ?.slice(0, 90) ||
      'Saved Bookmark';

    const rawType = typeof obj.type === 'string' ? obj.type.toLowerCase().trim() : '';
    const type: BookmarkType = VALID_BOOKMARK_TYPES.includes(rawType as BookmarkType)
      ? (rawType as BookmarkType)
      : finalUrl
        ? 'link'
        : 'note';

    const summary =
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim()
        : fallbackInputText.trim().slice(0, 220);

    const rawTags = Array.isArray(obj.tags)
      ? obj.tags.filter((t): t is string => typeof t === 'string')
      : typeof obj.tags === 'string'
        ? obj.tags.split(',')
        : [];
    let tags = normalizeTags(rawTags).slice(0, 5);
    if (tags.length === 0) {
      tags = [type === 'snippet' ? 'snippet' : 'reading', 'curated', 'knowledge'];
    }

    const highlights: SmartClipHighlightDraft[] = [];
    if (Array.isArray(obj.highlights)) {
      const palette: readonly HighlightColor[] = ['yellow', 'blue', 'green', 'pink'];
      obj.highlights.slice(0, 4).forEach((entry, idx) => {
        if (typeof entry === 'string' && entry.trim()) {
          highlights.push({
            quote: entry.trim(),
            note: '',
            color: palette[idx % palette.length],
          });
        } else if (entry && typeof entry === 'object') {
          const h = entry as Record<string, unknown>;
          const quote =
            typeof h.quote === 'string'
              ? h.quote.trim()
              : typeof h.text === 'string'
                ? h.text.trim()
                : '';
          if (!quote) return;
          const colorRaw = typeof h.color === 'string' ? h.color.toLowerCase().trim() : '';
          const color: HighlightColor = VALID_HIGHLIGHT_COLORS.includes(
            colorRaw as HighlightColor,
          )
            ? (colorRaw as HighlightColor)
            : palette[idx % palette.length];
          highlights.push({
            quote,
            note: typeof h.note === 'string' ? h.note.trim() : '',
            color,
          });
        }
      });
    }

    const suggestedRaw =
      typeof obj.suggestedList === 'string'
        ? obj.suggestedList
        : typeof obj.list === 'string'
          ? obj.list
          : '';
    const listMatch = matchSuggestedList(suggestedRaw, existingLists);

    return {
      title,
      url: finalUrl,
      domain: extractDomain(finalUrl),
      type,
      summary,
      tags,
      highlights,
      suggestedListName: listMatch.listName,
      suggestedListId: listMatch.listId,
      rawText: rawModelOutput.trim(),
    };
  }

  // Fallback for labeled markdown/prose responses when a model skips JSON formatting.
  const trimmed = rawModelOutput.trim();
  if (!trimmed) return null;

  const pickField = (re: RegExp): string => {
    const match = re.exec(trimmed);
    return match ? match[1].replace(/^\*\*|\*\*$/g, '').trim() : '';
  };

  const title =
    pickField(/^(?:\*\*)?Title(?:\*\*)?\s*:\s*(.+)$/im) ||
    (fallbackUrl ? deriveTitleFromUrl(fallbackUrl) : '') ||
    fallbackInputText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 4 && !/^https?:\/\//i.test(l))
      ?.slice(0, 90) ||
    'Curated Clip';

  const summary =
    pickField(/^(?:\*\*)?(?:Summary|TL;DR)(?:\*\*)?\s*:\s*(.+)$/im) ||
    trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 20 && !/^(title|tags|list|url)\s*:/i.test(l))
      .slice(0, 2)
      .join(' ')
      .slice(0, 320);

  if (!summary) return null;

  const tagsLine = pickField(/^(?:\*\*)?Tags(?:\*\*)?\s*:\s*(.+)$/im);
  const parsedTags = normalizeTags(tagsLine ? tagsLine.split(/[,#\s]+/) : []).slice(0, 5);
  const tags = parsedTags.length > 0 ? parsedTags : ['reading', 'curated', 'notes'];

  const listLine = pickField(/^(?:\*\*)?(?:Suggested\s*List|List)(?:\*\*)?\s*:\s*(.+)$/im);
  const listMatch = matchSuggestedList(listLine, existingLists);

  return {
    title,
    url: fallbackUrl,
    domain: extractDomain(fallbackUrl),
    type: fallbackUrl ? 'link' : 'note',
    summary,
    tags,
    highlights: [],
    suggestedListName: listMatch.listName,
    suggestedListId: listMatch.listId,
    rawText: trimmed,
  };
}

export async function streamSmartClip(input: {
  readonly rawClipText: string;
  readonly existingLists: readonly BookmarkList[];
  readonly existingTags: readonly string[];
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<CuratorStreamResult<SmartClipDraft>> {
  const trimmed = input.rawClipText.trim();
  if (!trimmed) {
    return {
      status: 'failed',
      message: 'Paste an article excerpt, URL + notes, or snippet first.',
      partialText: '',
    };
  }

  const messages = buildSmartClipMessages({
    rawClipText: trimmed,
    existingLists: input.existingLists,
    existingTags: input.existingTags,
  });

  const result = await runCuratorTextStream({
    feature: 'Smart Auto-Tag, Summarize & Clip',
    messages,
    temperature: 0.25,
    maxTokens: 900,
    signal: input.signal,
    onDelta: input.onDelta,
    requireRuntimeFn: input.requireRuntimeFn,
  });

  if (result.status !== 'completed') return result;

  const draft = parseSmartClipOutput(result.text, trimmed, input.existingLists);
  if (!draft) {
    return {
      status: 'failed',
      message: 'Could not extract a structured bookmark card from the model response.',
      partialText: result.text,
    };
  }

  return { status: 'completed', data: draft };
}

// ============================================================================
// Library Topic Synthesis & Grounded Q&A
// ============================================================================

function tokenizeForScoring(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

export function selectRelevantBookmarksForQuery(
  question: string,
  items: readonly BookmarkItem[],
  maxItems = 6,
): BookmarkItem[] {
  const activeItems = items.filter((item) => !item.archived);
  const queryTokens = [...new Set(tokenizeForScoring(question))];

  const scored = activeItems.map((item) => {
    const titleLower = item.title.toLowerCase();
    const tagsJoined = item.tags.join(' ').toLowerCase();
    const highlightsJoined = item.highlights
      .map((hl) => `${hl.quote} ${hl.note}`)
      .join(' ')
      .toLowerCase();
    const bodyLower = `${item.summary} ${item.content} ${item.personalNote}`.toLowerCase();

    let score = 0;
    for (const token of queryTokens) {
      if (titleLower.includes(token)) score += 6;
      if (tagsJoined.includes(token)) score += 5;
      if (highlightsJoined.includes(token)) score += 4;
      if (bodyLower.includes(token)) score += 2;
    }
    if (item.highlights.length > 0) score += 0.5;
    if (item.favourite) score += 0.25;

    return { item, score };
  });

  scored.sort(
    (a, b) => b.score - a.score || b.item.createdAt.localeCompare(a.item.createdAt),
  );

  const positive = scored.filter((entry) => entry.score >= 2).slice(0, maxItems);
  if (positive.length > 0) {
    return positive.map((entry) => entry.item);
  }
  return scored.slice(0, Math.min(maxItems, activeItems.length)).map((entry) => entry.item);
}

export function buildLibraryQaMessages(
  question: string,
  sources: readonly BookmarkItem[],
): readonly NimiLocalAppTextMessage[] {
  const systemPrompt = [
    'You are Karakeep AI Library Curator answering a question grounded STRICTLY in the user’s saved bookmarks and highlights below.',
    'Cite sources inline using bracketed numbers like [1], [2] matching the numbered items provided.',
    'Synthesize insights cleanly across multiple bookmarks when relevant. If the saved library does not cover part of the question, say so candidly instead of inventing facts.',
  ].join('\n');

  const formattedSources = sources
    .map((item, idx) => {
      const num = idx + 1;
      const lines = [
        `[${num}] ${item.title} (${item.type}${item.domain ? ` · ${item.domain}` : ''})`,
        item.tags.length > 0 ? `Tags: ${item.tags.join(', ')}` : '',
        item.summary ? `Summary: ${item.summary}` : '',
        item.highlights.length > 0
          ? `Highlights:\n${item.highlights
              .map((hl) => `  - "${hl.quote}"${hl.note ? ` (Note: ${hl.note})` : ''}`)
              .join('\n')}`
          : '',
        item.personalNote ? `Personal note: ${item.personalNote}` : '',
        item.content ? `Excerpt: ${item.content.slice(0, 520)}` : '',
      ].filter(Boolean);
      return lines.join('\n');
    })
    .join('\n\n---\n\n');

  return [
    { role: 'system', text: systemPrompt },
    {
      role: 'user',
      text: `Saved Karakeep Library Sources:\n\n${formattedSources}\n\nQuestion:\n${question.trim()}`,
    },
  ];
}

export function extractCitedIndices(answerText: string, maxIndex: number): number[] {
  const found = new Set<number>();
  const re = /\[(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(answerText)) !== null) {
    const num = Number.parseInt(match[1], 10);
    if (Number.isFinite(num) && num >= 1 && num <= maxIndex) {
      found.add(num);
    }
  }
  return [...found].sort((a, b) => a - b);
}

export async function streamLibraryQa(input: {
  readonly question: string;
  readonly items: readonly BookmarkItem[];
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<CuratorStreamResult<LibraryQaAnswer>> {
  const trimmed = input.question.trim();
  if (!trimmed) {
    return {
      status: 'failed',
      message: 'Enter a question to synthesize across your saved library.',
      partialText: '',
    };
  }

  const sources = selectRelevantBookmarksForQuery(trimmed, input.items, 6);
  if (sources.length === 0) {
    return {
      status: 'failed',
      message: 'Your active library is empty. Save a bookmark or note first.',
      partialText: '',
    };
  }

  const messages = buildLibraryQaMessages(trimmed, sources);
  const result = await runCuratorTextStream({
    feature: 'Library Topic Synthesis & Q&A',
    messages,
    temperature: 0.35,
    maxTokens: 1000,
    signal: input.signal,
    onDelta: input.onDelta,
    requireRuntimeFn: input.requireRuntimeFn,
  });

  if (result.status !== 'completed') return result;

  const citations: LibraryQaCitation[] = sources.map((item, idx) => ({
    index: idx + 1,
    bookmarkId: item.id,
    title: item.title,
    domain: item.domain,
    url: item.url,
    summary: item.summary,
  }));

  return {
    status: 'completed',
    data: {
      answer: result.text.trim(),
      citations,
      citedIndices: extractCitedIndices(result.text, citations.length),
    },
  };
}

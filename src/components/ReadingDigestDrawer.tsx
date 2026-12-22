import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Layers,
  Loader2,
  Save,
  Sparkles,
  Square,
  Tags,
  X,
} from 'lucide-react';
import { getBookmarkDisplayTitle, updateBookmark } from '@/core/karakeep-api';
import type { ConnectedKarakeepSession, KarakeepBookmark } from '@/core/karakeep-types';
import {
  runReadingDigestStream,
  type ReadingDigestContext,
  type ReadingDigestMode,
} from '@/nimi/reading-digest-copilot';

interface ReadingDigestDrawerProps {
  readonly open: boolean;
  readonly initialMode: ReadingDigestMode;
  readonly session: ConnectedKarakeepSession;
  readonly context: ReadingDigestContext;
  readonly resetNonce?: number;
  readonly sessionEpochRef?: React.RefObject<number>;
  readonly onBookmarkUpdated: (bookmark: KarakeepBookmark) => void;
  readonly onClose: () => void;
}

const MODE_META: Record<
  ReadingDigestMode,
  {
    readonly label: string;
    readonly icon: React.ReactNode;
    readonly placeholder: string;
    readonly presets: readonly string[];
  }
> = {
  'article-summary': {
    label: 'Article Summary',
    icon: <BookOpen className="h-3.5 w-3.5" />,
    placeholder:
      'Ask for an executive summary, key arguments, or follow-up questions grounded in the active bookmark...',
    presets: [
      'Executive summary + 5 concrete takeaways',
      'Explain the core technical trade-offs in this article',
      'Extract actionable checklists from this bookmark',
    ],
  },
  'cross-synthesis': {
    label: 'Synthesis',
    icon: <Layers className="h-3.5 w-3.5" />,
    placeholder:
      'Ask to compare viewpoints, find recurring themes, or synthesize research across your selected bookmarks...',
    presets: [
      'Synthesize common themes across these bookmarks',
      'Compare contrasting opinions and cite exact titles',
      'Build a structured reading brief from these items',
    ],
  },
  'tags-and-notes': {
    label: 'Tags & Note',
    icon: <Tags className="h-3.5 w-3.5" />,
    placeholder:
      'Ask for canonical Karakeep tags and a concise personal study note grounded in this bookmark...',
    presets: [
      'Suggest 4 tags and a save-ready personal note',
      'Draft a concise reference note capturing key facts',
      'Map this bookmark to my existing Karakeep tags',
    ],
  },
};

export const ReadingDigestDrawer: React.FC<ReadingDigestDrawerProps> = ({
  open,
  initialMode,
  session,
  context,
  resetNonce = 0,
  sessionEpochRef,
  onBookmarkUpdated,
  onClose,
}) => {
  const [mode, setMode] = useState<ReadingDigestMode>(initialMode);
  const [prompt, setPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [savedToNote, setSavedToNote] = useState(false);
  const [notice, setNotice] = useState<{ readonly text: string; readonly isError: boolean } | null>(
    null,
  );
  const abortRef = useRef<AbortController | null>(null);
  const requestEpochRef = useRef(0);
  const outputRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!open) {
      requestEpochRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      setRunning(false);
    }
  }, [open]);

  useEffect(() => {
    if (resetNonce === 0) return;
    requestEpochRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    setOutput('');
    setSavedToNote(false);
    setNotice(null);
  }, [resetNonce]);

  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [output]);

  useEffect(() => {
    return () => {
      requestEpochRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  if (!open) {
    return null;
  }

  const activeMeta = MODE_META[mode];
  const synthesisCount =
    context.selectedBookmarks.length > 0
      ? context.selectedBookmarks.length
      : Math.min(context.visibleBookmarks.length, 12);

  const handleGenerate = async () => {
    if (running || abortRef.current) return;
    setNotice(null);
    setOutput('');
    setSavedToNote(false);
    setRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;
    const capturedSessionEpoch = sessionEpochRef?.current ?? 0;
    const capturedRequestEpoch = ++requestEpochRef.current;
    const isStale = () =>
      abortRef.current !== controller
      || requestEpochRef.current !== capturedRequestEpoch
      || (sessionEpochRef !== undefined && sessionEpochRef.current !== capturedSessionEpoch);

    try {
      const outcome = await runReadingDigestStream({
        mode,
        prompt,
        context,
        signal: controller.signal,
        onDelta: (_delta, accumulated) => {
          if (!isStale()) {
            setOutput(accumulated);
          }
        },
      });

      if (isStale()) {
        return;
      }

      if (outcome.status === 'completed') {
        setOutput(outcome.text);
      } else if (outcome.status === 'connection-required') {
        setNotice({
          text: 'Connect to Nimi Runtime and configure the Reading Digest Copilot (digest) model in Nimi Center to generate summaries. Your Karakeep server session stays active.',
          isError: false,
        });
      } else if (outcome.status === 'cancelled') {
        setNotice({ text: 'Generation stopped.', isError: false });
      } else {
        setNotice({ text: outcome.message, isError: true });
      }
    } catch (error) {
      if (isStale()) {
        return;
      }
      setNotice({
        text: error instanceof Error ? error.message : 'Reading Digest Copilot request failed.',
        isError: true,
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setRunning(false);
      }
    }
  };

  const handleSaveToBookmarkNote = async () => {
    const target = context.activeBookmark;
    if (!target || !output.trim() || savingNote) {
      return;
    }
    setSavingNote(true);
    setNotice(null);
    try {
      const existing = target.note?.trim() ?? '';
      const stamped = `[AI Reading Digest]\n${output.trim()}`;
      const nextNote = existing ? `${existing}\n\n${stamped}` : stamped;
      await updateBookmark(session, target.id, { note: nextNote });
      onBookmarkUpdated({
        ...target,
        note: nextNote,
      });
      setSavedToNote(true);
    } catch (error) {
      setNotice({
        text:
          error instanceof Error
            ? error.message
            : 'Unable to save digest to bookmark note on Karakeep server.',
        isError: true,
      });
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kk-digest-title"
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside className="flex h-full w-full max-w-lg flex-col border-l border-[var(--kk-border)] bg-[var(--kk-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--kk-border)] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--kk-accent)]" />
              <h2 id="kk-digest-title" className="m-0 text-base font-bold text-[var(--kk-text)]">
                Reading Digest Copilot
              </h2>
              <kbd className="rounded border border-[var(--kk-border-strong)] bg-[var(--kk-surface-muted)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--kk-text-muted)]">
                Alt+K
              </kbd>
            </div>
            <p className="mt-1 mb-0 text-xs text-[var(--kk-text-muted)]">
              AI-generated reading assistance grounded strictly in live data from{' '}
              <strong className="text-[var(--kk-text)]">{context.serverLabel}</strong> (
              {synthesisCount} bookmark{synthesisCount === 1 ? '' : 's'} in context).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Reading Digest Copilot"
            className="rounded-lg p-1.5 text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--kk-surface-muted)] p-1">
            {(Object.keys(MODE_META) as ReadingDigestMode[]).map((key) => {
              const entry = MODE_META[key];
              const active = mode === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMode(key)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--kk-surface)] text-[var(--kk-text)] shadow-sm'
                      : 'text-[var(--kk-text-muted)] hover:text-[var(--kk-text)]'
                  }`}
                >
                  {entry.icon}
                  <span className="truncate">{entry.label}</span>
                </button>
              );
            })}
          </div>

          {context.activeBookmark ? (
            <div className="rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--kk-text-muted)]">
              Focused bookmark:{' '}
              <span className="font-semibold text-[var(--kk-text)]">
                {getBookmarkDisplayTitle(context.activeBookmark)}
              </span>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--kk-text-muted)]">
              {context.selectedBookmarks.length > 0
                ? `Synthesizing ${context.selectedBookmarks.length} selected bookmarks from your Karakeep server.`
                : 'Open a bookmark in Reader view or check cards to focus specific bookmarks.'}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {activeMeta.presets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setPrompt(preset)}
                className="rounded-full border border-[var(--kk-border-strong)] bg-[var(--kk-bg-elevated)] px-2.5 py-1 text-left text-xs text-[var(--kk-text-muted)] hover:border-[var(--kk-accent)] hover:text-[var(--kk-text)]"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="kk-digest-prompt" className="sr-only">
              Reading Digest Copilot prompt
            </label>
            <textarea
              id="kk-digest-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={activeMeta.placeholder}
              className="w-full resize-y rounded-xl border border-[var(--kk-border-strong)] bg-[var(--kk-bg-elevated)] p-3 text-sm text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={running}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--kk-accent)] px-4 py-2 text-sm font-semibold text-white shadow hover:bg-[var(--kk-accent-hover)] disabled:opacity-50"
              >
                {running ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {running ? 'Generating...' : `Run ${activeMeta.label}`}
              </button>
              {running && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--kk-border-strong)] px-3 py-2 text-xs font-medium text-[var(--kk-text)] hover:bg-[var(--kk-surface-hover)]"
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop
                </button>
              )}
            </div>
          </div>

          {notice && (
            <div
              role="status"
              className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                notice.isError
                  ? 'border-rose-500/35 bg-[var(--kk-rose-soft)] text-[var(--kk-rose)]'
                  : 'border-amber-500/35 bg-[var(--kk-amber-soft)] text-[var(--kk-amber)]'
              }`}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice.text}</span>
            </div>
          )}

          {(output || running) && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--kk-text-muted)]">
                  AI Output · Grounded in {context.serverLabel}
                </div>
                {!running && output.trim() && context.activeBookmark && (
                  <button
                    type="button"
                    onClick={handleSaveToBookmarkNote}
                    disabled={savingNote}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--kk-accent-border)] bg-[var(--kk-accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--kk-accent)] hover:opacity-90 disabled:opacity-50"
                  >
                    {savingNote ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : savedToNote ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {savedToNote ? 'Saved to Note' : 'Save to Bookmark Note'}
                  </button>
                )}
              </div>
              <pre
                ref={outputRef}
                className="kk-copilot-output m-0 rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] p-3.5 font-sans text-sm leading-relaxed text-[var(--kk-text)]"
              >
                {output || 'Querying Nimi Runtime...'}
              </pre>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

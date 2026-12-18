import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Highlighter,
  Loader2,
  MessageSquareText,
  Sparkles,
  Square,
  Tag,
  Wand2,
  X,
} from 'lucide-react';
import type { BookmarkItem, BookmarkList } from '../karakeep/types';
import {
  CURATOR_SLOT_ID,
  SAMPLE_CLIP_TEXT,
  streamLibraryQa,
  streamSmartClip,
  type LibraryQaAnswer,
  type SmartClipDraft,
} from '../nimi/curator';

type CuratorTab = 'clip' | 'qa';

const STARTER_QA_PROMPTS = [
  'What do my saved bookmarks say about local-first architecture and data ownership?',
  'Summarize my saved notes and highlights on typography and calm interface design.',
  'How should I combine lexical search and local LLMs for personal knowledge vaults?',
];

export interface AiCuratorDrawerProps {
  readonly open: boolean;
  readonly items: readonly BookmarkItem[];
  readonly lists: readonly BookmarkList[];
  readonly existingTags: readonly string[];
  readonly onClose: () => void;
  readonly onSaveClippedBookmark: (draft: SmartClipDraft, rawInput: string) => void;
  readonly onOpenBookmark: (bookmarkId: string) => void;
}

export function AiCuratorDrawer({
  open,
  items,
  lists,
  existingTags,
  onClose,
  onSaveClippedBookmark,
  onOpenBookmark,
}: AiCuratorDrawerProps) {
  const [activeTab, setActiveTab] = useState<CuratorTab>('clip');

  // Tab 1: Smart Auto-Tag, Summarize & Clip
  const [clipInput, setClipInput] = useState('');
  const [clipRunning, setClipRunning] = useState(false);
  const [clipStreamPreview, setClipStreamPreview] = useState('');
  const [clipDraft, setClipDraft] = useState<SmartClipDraft | null>(null);
  const [clipSavedNotice, setClipSavedNotice] = useState(false);

  // Tab 2: Library Topic Synthesis & Q&A
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaRunning, setQaRunning] = useState(false);
  const [qaStreamPreview, setQaStreamPreview] = useState('');
  const [qaResult, setQaResult] = useState<LibraryQaAnswer | null>(null);

  // Shared real error state (never shown on connection-required)
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const cancelRunning = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setClipRunning(false);
    setQaRunning(false);
  };

  const handleLoadSample = () => {
    setClipInput(SAMPLE_CLIP_TEXT);
    setErrorMessage(null);
    setClipSavedNotice(false);
  };

  const handleRunSmartClip = async () => {
    if (!clipInput.trim()) {
      setErrorMessage('Paste an article excerpt, URL + notes, or snippet first.');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setClipRunning(true);
    setClipStreamPreview('');
    setClipDraft(null);
    setClipSavedNotice(false);
    setErrorMessage(null);

    const outcome = await streamSmartClip({
      rawClipText: clipInput,
      existingLists: lists,
      existingTags,
      signal: controller.signal,
      onDelta: (_delta, accumulated) => {
        setClipStreamPreview(accumulated);
      },
    });

    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    setClipRunning(false);

    if (outcome.status === 'completed') {
      setClipDraft(outcome.data);
      setClipStreamPreview('');
    } else if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
    }
    // For `connection-required` or `cancelled`, `<nimi-shell>` already handles Nimi Center cleanly.
  };

  const handleSaveDraft = () => {
    if (!clipDraft) return;
    onSaveClippedBookmark(clipDraft, clipInput);
    setClipSavedNotice(true);
    setClipDraft(null);
    setClipInput('');
  };

  const handleRunLibraryQa = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? qaQuestion).trim();
    if (!q) {
      setErrorMessage('Enter a question to synthesize across your saved library.');
      return;
    }
    if (overrideQuestion) setQaQuestion(overrideQuestion);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setQaRunning(true);
    setQaStreamPreview('');
    setQaResult(null);
    setErrorMessage(null);

    const outcome = await streamLibraryQa({
      question: q,
      items,
      signal: controller.signal,
      onDelta: (_delta, accumulated) => {
        setQaStreamPreview(accumulated);
      },
    });

    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    setQaRunning(false);

    if (outcome.status === 'completed') {
      setQaResult(outcome.data);
      setQaStreamPreview('');
    } else if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="AI Knowledge Curator"
      onClick={onClose}
    >
      <div
        data-testid="karakeep-ai-drawer"
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#11131a]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with exclusive <nimi-model-pill slot-id="curator"> */}
        <header className="shrink-0 border-b border-slate-200/90 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  AI Knowledge Curator
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  On-demand auto-tagging, clipping &amp; cited library synthesis
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Curator"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800/90">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('clip');
                  setErrorMessage(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === 'clip'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
                Auto-Tag &amp; Clip
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('qa');
                  setErrorMessage(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === 'qa'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                Library Q&amp;A
              </button>
            </div>

            <nimi-model-pill slot-id={CURATOR_SLOT_ID}></nimi-model-pill>
          </div>
        </header>

        {/* Drawer Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <p className="rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            AI responses are generated on demand using your configured Nimi model. Review generated summaries, tags, highlights, and citations before saving.
          </p>

          {errorMessage && (
            <div
              data-testid="karakeep-ai-error"
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {errorMessage}
            </div>
          )}

          {activeTab === 'clip' ? (
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="karakeep-ai-clip-textarea"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Paste article excerpt, URL + notes, or research snippet
                  </label>
                  <button
                    type="button"
                    data-testid="karakeep-ai-sample-btn"
                    onClick={handleLoadSample}
                    className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                  >
                    Load Sample
                  </button>
                </div>

                <textarea
                  id="karakeep-ai-clip-textarea"
                  data-testid="karakeep-ai-input"
                  value={clipInput}
                  onChange={(e) => {
                    setClipInput(e.target.value);
                    setClipSavedNotice(false);
                  }}
                  rows={7}
                  placeholder="Paste any raw article text, URL with notes, or code snippet to extract a clean title, 2-sentence TL;DR, canonical tags, key highlights, and suggested list..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    Generates structured JSON card ready for 1-click save
                  </span>
                  {clipRunning ? (
                    <button
                      type="button"
                      onClick={cancelRunning}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="karakeep-ai-clip-btn"
                      onClick={() => void handleRunSmartClip()}
                      disabled={!clipInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Auto-Tag &amp; Summarize
                    </button>
                  )}
                </div>
              </div>

              {clipRunning && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Curating title, TL;DR summary, tags &amp; takeaways...</span>
                  </div>
                  {clipStreamPreview && (
                    <pre className="mt-2.5 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {clipStreamPreview}
                    </pre>
                  )}
                </div>
              )}

              {clipSavedNotice && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-4 w-4" />
                  <span>Saved curated bookmark to your Karakeep library.</span>
                </div>
              )}

              {clipDraft && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-[#14171f]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-indigo-700 uppercase dark:bg-indigo-950/80 dark:text-indigo-300">
                        {clipDraft.type} · Suggested List: {clipDraft.suggestedListName}
                      </span>
                      <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white">
                        {clipDraft.title}
                      </h3>
                      {clipDraft.domain && (
                        <p className="text-xs text-slate-400">{clipDraft.domain}</p>
                      )}
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {clipDraft.summary}
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {clipDraft.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Tag className="h-2.5 w-2.5 opacity-60" />
                        {tag}
                      </span>
                    ))}
                  </div>

                  {clipDraft.highlights.length > 0 && (
                    <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 uppercase">
                        <Highlighter className="h-3 w-3 text-amber-500" />
                        Key Takeaway Highlights
                      </span>
                      {clipDraft.highlights.map((hl, idx) => (
                        <div
                          key={idx}
                          className="rounded-r-lg border-l-2 border-l-amber-400 bg-amber-50/60 px-3 py-2 text-xs text-slate-700 dark:bg-amber-950/25 dark:text-slate-200"
                        >
                          <p>“{hl.quote}”</p>
                          {hl.note && (
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {hl.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setClipDraft(null)}
                      className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      data-testid="karakeep-ai-save-btn"
                      onClick={handleSaveDraft}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Save to Library
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="karakeep-ai-qa-input"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Ask across your {items.filter((i) => !i.archived).length} saved bookmarks &amp; highlights
                </label>
                <textarea
                  id="karakeep-ai-qa-input"
                  value={qaQuestion}
                  onChange={(e) => setQaQuestion(e.target.value)}
                  rows={3}
                  placeholder="e.g. What patterns connect my saved articles on local-first storage and personal search?"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {STARTER_QA_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleRunLibraryQa(prompt)}
                      disabled={qaRunning}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-[11px] text-slate-600 transition-colors hover:border-slate-300 hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                <div className="mt-3 flex justify-end">
                  {qaRunning ? (
                    <button
                      type="button"
                      onClick={cancelRunning}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleRunLibraryQa()}
                      disabled={!qaQuestion.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 dark:bg-slate-100 dark:text-slate-950 dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Synthesize Answer
                    </button>
                  )}
                </div>
              </div>

              {qaRunning && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Reading your matching bookmarks &amp; highlights...</span>
                  </div>
                  {qaStreamPreview && (
                    <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                      {qaStreamPreview}
                    </div>
                  )}
                </div>
              )}

              {qaResult && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-[#14171f]">
                    <div className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Synthesized Answer
                    </div>
                    <div className="whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                      {qaResult.answer}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Grounded Sources ({qaResult.citations.length})
                    </div>
                    <div className="space-y-2">
                      {qaResult.citations.map((src) => {
                        const isCited = qaResult.citedIndices.includes(src.index);
                        return (
                          <button
                            key={src.bookmarkId}
                            type="button"
                            onClick={() => {
                              onOpenBookmark(src.bookmarkId);
                              onClose();
                            }}
                            className={`flex w-full items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                              isCited
                                ? 'border-indigo-200 bg-indigo-50/40 hover:bg-indigo-50/80 dark:border-indigo-900/70 dark:bg-indigo-950/30'
                                : 'border-slate-200/80 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#14171f] dark:hover:bg-slate-900'
                            }`}
                          >
                            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-semibold text-white dark:bg-slate-100 dark:text-slate-950">
                              {src.index}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                                <span className="truncate">{src.title}</span>
                                <BookOpen className="h-3 w-3 shrink-0 text-slate-400" />
                              </div>
                              {src.domain && (
                                <p className="text-[11px] text-slate-400">{src.domain}</p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

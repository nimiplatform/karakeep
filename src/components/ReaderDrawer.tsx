import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Clock,
  Download,
  ExternalLink,
  Highlighter,
  Plus,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BookmarkItem,
  BookmarkList,
  Highlight,
  HighlightColor,
} from '../karakeep/types';
import {
  estimateReadingMinutes,
  formatShortDate,
  normalizeTag,
} from '../karakeep/utils';

const HIGHLIGHT_SWATCHES: readonly {
  readonly color: HighlightColor;
  readonly label: string;
  readonly bg: string;
  readonly border: string;
}[] = [
  { color: 'yellow', label: 'Yellow', bg: 'bg-amber-300', border: 'border-l-amber-400' },
  { color: 'green', label: 'Green', bg: 'bg-emerald-300', border: 'border-l-emerald-400' },
  { color: 'blue', label: 'Blue', bg: 'bg-sky-300', border: 'border-l-sky-400' },
  { color: 'pink', label: 'Pink', bg: 'bg-pink-300', border: 'border-l-pink-400' },
];

export interface ReaderDrawerProps {
  readonly item: BookmarkItem;
  readonly lists: readonly BookmarkList[];
  readonly onClose: () => void;
  readonly onUpdateItem: (
    itemId: string,
    patch: Partial<Pick<BookmarkItem, 'title' | 'summary' | 'content' | 'personalNote' | 'tags' | 'listIds' | 'favourite' | 'archived'>>,
  ) => void;
  readonly onAddHighlight: (
    itemId: string,
    input: { quote: string; note: string; color: HighlightColor },
  ) => void;
  readonly onUpdateHighlight: (
    itemId: string,
    highlightId: string,
    patch: Partial<Pick<Highlight, 'color' | 'note'>>,
  ) => void;
  readonly onDeleteHighlight: (itemId: string, highlightId: string) => void;
  readonly onDeleteItem: (itemId: string) => void;
  readonly onExportItemHighlights: (item: BookmarkItem) => void;
}

function renderParagraphWithHighlights(
  paragraph: string,
  highlights: readonly Highlight[],
): React.ReactNode {
  if (highlights.length === 0) return paragraph;

  type Segment = { text: string; color?: HighlightColor };
  let segments: Segment[] = [{ text: paragraph }];

  for (const hl of highlights) {
    const needle = hl.quote.trim();
    if (needle.length < 4) continue;
    const next: Segment[] = [];
    for (const seg of segments) {
      if (seg.color) {
        next.push(seg);
        continue;
      }
      const idx = seg.text.toLowerCase().indexOf(needle.toLowerCase());
      if (idx === -1) {
        next.push(seg);
        continue;
      }
      if (idx > 0) next.push({ text: seg.text.slice(0, idx) });
      next.push({ text: seg.text.slice(idx, idx + needle.length), color: hl.color });
      const rest = seg.text.slice(idx + needle.length);
      if (rest) next.push({ text: rest });
    }
    segments = next;
  }

  return segments.map((seg, idx) =>
    seg.color ? (
      <mark key={idx} className={`kk-mark-${seg.color}`}>
        {seg.text}
      </mark>
    ) : (
      <React.Fragment key={idx}>{seg.text}</React.Fragment>
    ),
  );
}

export function ReaderDrawer({
  item,
  lists,
  onClose,
  onUpdateItem,
  onAddHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
  onDeleteItem,
  onExportItemHighlights,
}: ReaderDrawerProps) {
  const [newTag, setNewTag] = useState('');
  const [quoteInput, setQuoteInput] = useState('');
  const [annotationInput, setAnnotationInput] = useState('');
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('yellow');
  const [selectedTextHint, setSelectedTextHint] = useState('');

  const readingMins = useMemo(
    () => estimateReadingMinutes(`${item.title} ${item.summary} ${item.content}`),
    [item.title, item.summary, item.content],
  );

  const paragraphs = useMemo(
    () =>
      item.content
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
    [item.content],
  );

  const handleTextSelection = () => {
    const sel = window.getSelection()?.toString().trim() ?? '';
    if (sel.length >= 6) {
      setSelectedTextHint(sel.slice(0, 600));
    }
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeTag(newTag);
    if (!cleaned || item.tags.includes(cleaned)) {
      setNewTag('');
      return;
    }
    onUpdateItem(item.id, { tags: [...item.tags, cleaned] });
    setNewTag('');
  };

  const handleRemoveTag = (tag: string) => {
    onUpdateItem(item.id, { tags: item.tags.filter((t) => t !== tag) });
  };

  const handleToggleList = (listId: string) => {
    const exists = item.listIds.includes(listId);
    onUpdateItem(item.id, {
      listIds: exists
        ? item.listIds.filter((id) => id !== listId)
        : [...item.listIds, listId],
    });
  };

  const handleSubmitHighlight = (e: React.FormEvent) => {
    e.preventDefault();
    const quote = quoteInput.trim();
    if (!quote) return;
    onAddHighlight(item.id, {
      quote,
      note: annotationInput.trim(),
      color: selectedColor,
    });
    setQuoteInput('');
    setAnnotationInput('');
    setSelectedTextHint('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Reader: ${item.title}`}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-3xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#11131a]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Reader Toolbar */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 px-5 py-3 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold uppercase tracking-wide text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {item.type}
            </span>
            {item.domain && <span className="truncate">{item.domain}</span>}
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {readingMins} min read
            </span>
            <span className="hidden sm:inline">• {formatShortDate(item.createdAt)}</span>
          </div>

          <div className="flex items-center gap-1">
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Source</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => onUpdateItem(item.id, { favourite: !item.favourite })}
              aria-label={item.favourite ? 'Remove from favourites' : 'Add to favourites'}
              className={`rounded-lg p-1.5 ${
                item.favourite
                  ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                  : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Star className={`h-4 w-4 ${item.favourite ? 'fill-amber-400' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onUpdateItem(item.id, { archived: !item.archived })}
              aria-label={item.archived ? 'Unarchive item' : 'Archive item'}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              {item.archived ? (
                <ArchiveRestore className="h-4 w-4" />
              ) : (
                <Archive className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteItem(item.id);
                onClose();
              }}
              aria-label="Delete item"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close reader"
              className="ml-1 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Reader Content */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          <div className="mx-auto max-w-[66ch] space-y-6">
            {/* Title & Summary */}
            <div>
              <h2 className="text-2xl leading-tight font-bold tracking-tight text-slate-900 dark:text-white">
                {item.title}
              </h2>
              {item.summary && (
                <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <span className="mb-1 block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Summary
                  </span>
                  {item.summary}
                </div>
              )}
            </div>

            {/* Reader Article Body with inline highlights */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  {item.type === 'snippet' ? `Snippet (${item.language ?? 'code'})` : 'Reader View'}
                </span>
                {selectedTextHint && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuoteInput(selectedTextHint);
                      setSelectedTextHint('');
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200"
                  >
                    <Highlighter className="h-3 w-3" />
                    Highlight selected passage
                  </button>
                )}
              </div>

              {item.type === 'snippet' ? (
                <pre
                  onMouseUp={handleTextSelection}
                  className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 dark:border-slate-800"
                >
                  <code>{item.content}</code>
                </pre>
              ) : paragraphs.length > 0 ? (
                <div
                  onMouseUp={handleTextSelection}
                  className="space-y-4 text-[15px] leading-7 text-slate-800 selection:bg-amber-200/70 dark:text-slate-200 dark:selection:bg-amber-700/50"
                >
                  {paragraphs.map((paragraph, idx) => (
                    <p key={idx} className="whitespace-pre-line">
                      {renderParagraphWithHighlights(paragraph, item.highlights)}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  No offline article text saved yet. Paste an excerpt in Personal Notes or capture a highlight below.
                </p>
              )}
            </div>

            {/* Highlight Passages Section */}
            <section className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Highlighter className="h-4 w-4 text-amber-500" />
                  <span>Highlight Passages ({item.highlights.length})</span>
                </h3>
                {item.highlights.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onExportItemHighlights(item)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <Download className="h-3 w-3" />
                    Export .md
                  </button>
                )}
              </div>

              {/* Add Highlight Form */}
              <form onSubmit={handleSubmitHighlight} className="space-y-2.5">
                <textarea
                  value={quoteInput}
                  onChange={(e) => setQuoteInput(e.target.value)}
                  placeholder="Select text in the article above or paste a key passage to highlight..."
                  rows={2}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={annotationInput}
                  onChange={(e) => setAnnotationInput(e.target.value)}
                  placeholder="Optional annotation or reflection..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Color:</span>
                    {HIGHLIGHT_SWATCHES.map((swatch) => (
                      <button
                        key={swatch.color}
                        type="button"
                        onClick={() => setSelectedColor(swatch.color)}
                        aria-label={`Highlight color ${swatch.label}`}
                        className={`h-5 w-5 rounded-full ${swatch.bg} transition-transform ${
                          selectedColor === swatch.color
                            ? 'scale-110 ring-2 ring-slate-900 ring-offset-1 dark:ring-white dark:ring-offset-slate-900'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={!quoteInput.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 dark:bg-slate-100 dark:text-slate-950 dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Highlight
                  </button>
                </div>
              </form>

              {/* Saved Highlights List */}
              {item.highlights.length > 0 && (
                <div className="mt-4 space-y-2.5">
                  {item.highlights.map((hl) => {
                    const swatch =
                      HIGHLIGHT_SWATCHES.find((s) => s.color === hl.color) ??
                      HIGHLIGHT_SWATCHES[0];
                    return (
                      <div
                        key={hl.id}
                        className={`rounded-lg border border-slate-200/80 border-l-4 bg-white p-3 dark:border-slate-800 dark:bg-[#14171f] ${swatch.border}`}
                      >
                        <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                          “{hl.quote}”
                        </p>
                        {hl.note && (
                          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Note: {hl.note}
                          </p>
                        )}
                        <div className="mt-2 flex items-center justify-between">
                          <div className="flex items-center gap-1">
                            {HIGHLIGHT_SWATCHES.map((s) => (
                              <button
                                key={s.color}
                                type="button"
                                onClick={() =>
                                  onUpdateHighlight(item.id, hl.id, { color: s.color })
                                }
                                aria-label={`Switch highlight to ${s.label}`}
                                className={`h-3.5 w-3.5 rounded-full ${s.bg} ${
                                  hl.color === s.color
                                    ? 'ring-1 ring-slate-900 ring-offset-1 dark:ring-white'
                                    : 'opacity-45 hover:opacity-100'
                                }`}
                              />
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteHighlight(item.id, hl.id)}
                            className="rounded p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                            aria-label="Remove highlight"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Personal Notes Editor */}
            <section>
              <label
                htmlFor="karakeep-personal-notes"
                className="mb-1.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
              >
                Personal Notes
              </label>
              <textarea
                id="karakeep-personal-notes"
                value={item.personalNote}
                onChange={(e) => onUpdateItem(item.id, { personalNote: e.target.value })}
                placeholder="Write your own takeaways, links to projects, or follow-up thoughts..."
                rows={3}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-slate-400 dark:border-slate-800 dark:bg-[#14171f] dark:text-slate-100"
              />
            </section>

            {/* Tags & Lists Organization */}
            <section className="grid grid-cols-1 gap-4 border-t border-slate-200/80 pt-5 sm:grid-cols-2 dark:border-slate-800">
              <div>
                <span className="mb-2 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Tags
                </span>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {item.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Tag className="h-3 w-3 opacity-60" />
                      {tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                        className="ml-0.5 text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <form onSubmit={handleAddTag} className="flex gap-1.5">
                  <input
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="Add tag..."
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Add
                  </button>
                </form>
              </div>

              <div>
                <span className="mb-2 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Lists
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {lists.map((list) => {
                    const checked = item.listIds.includes(list.id);
                    return (
                      <button
                        key={list.id}
                        type="button"
                        onClick={() => handleToggleList(list.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                          checked
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        <span>{list.icon}</span>
                        <span>{list.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

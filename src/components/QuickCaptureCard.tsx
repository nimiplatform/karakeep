import React, { useState } from 'react';
import { Code2, Highlighter, Link2, Plus, StickyNote } from 'lucide-react';
import type {
  BookmarkList,
  BookmarkType,
  HighlightColor,
} from '../karakeep/types';
import { detectQuickCaptureUrl, parseTagString } from '../karakeep/utils';

export interface QuickCapturePayload {
  readonly type: BookmarkType;
  readonly title: string;
  readonly url?: string;
  readonly content: string;
  readonly summary: string;
  readonly language?: string;
  readonly tags: readonly string[];
  readonly listIds: readonly string[];
  readonly highlightColor?: HighlightColor;
}

export interface QuickCaptureCardProps {
  readonly lists: readonly BookmarkList[];
  readonly defaultListId?: string | null;
  readonly compact?: boolean;
  readonly onSave: (payload: QuickCapturePayload) => void;
}

const TYPE_TABS: readonly {
  readonly id: BookmarkType;
  readonly label: string;
  readonly icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'link', label: 'Link', icon: Link2 },
  { id: 'note', label: 'Note', icon: StickyNote },
  { id: 'snippet', label: 'Snippet', icon: Code2 },
  { id: 'highlight', label: 'Highlight', icon: Highlighter },
];

const HIGHLIGHT_SWATCHES: readonly {
  readonly color: HighlightColor;
  readonly bg: string;
  readonly label: string;
}[] = [
  { color: 'yellow', bg: 'bg-amber-300', label: 'Yellow' },
  { color: 'green', bg: 'bg-emerald-300', label: 'Green' },
  { color: 'blue', bg: 'bg-sky-300', label: 'Blue' },
  { color: 'pink', bg: 'bg-pink-300', label: 'Pink' },
];

export function QuickCaptureCard({
  lists,
  defaultListId = null,
  compact = false,
  onSave,
}: QuickCaptureCardProps) {
  const [type, setType] = useState<BookmarkType>('link');
  const [primaryInput, setPrimaryInput] = useState('');
  const [title, setTitle] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [language, setLanguage] = useState('typescript');
  const [tagsInput, setTagsInput] = useState('');
  const [selectedListId, setSelectedListId] = useState<string>(defaultListId ?? '');
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('yellow');
  const [expanded, setExpanded] = useState(false);

  const handlePrimaryChange = (value: string) => {
    setPrimaryInput(value);
    const detected = detectQuickCaptureUrl(value);
    if (detected && type !== 'link') {
      setType('link');
    }
    if (value.trim().length > 0 && !expanded) {
      setExpanded(true);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawMain = primaryInput.trim();
    const rawUrl = urlInput.trim();
    const rawTitle = title.trim();

    if (!rawMain && !rawUrl && !rawTitle) return;

    const effectiveUrl =
      type === 'link'
        ? rawUrl || detectQuickCaptureUrl(rawMain) || undefined
        : rawUrl || undefined;

    const effectiveContent =
      type === 'link' && detectQuickCaptureUrl(rawMain) ? '' : rawMain;

    const effectiveSummary =
      effectiveContent.length > 0
        ? effectiveContent.split(/\r?\n/).find((l) => l.trim().length > 0)?.slice(0, 180) ?? ''
        : '';

    const activeList = selectedListId || defaultListId || '';

    onSave({
      type,
      title: rawTitle,
      url: effectiveUrl,
      content: effectiveContent,
      summary: effectiveSummary,
      language: type === 'snippet' ? language.trim() || 'text' : undefined,
      tags: parseTagString(tagsInput),
      listIds: activeList ? [activeList] : [],
      highlightColor: type === 'highlight' ? highlightColor : undefined,
    });

    setPrimaryInput('');
    setTitle('');
    setUrlInput('');
    setTagsInput('');
    setExpanded(false);
  };

  const placeholder =
    type === 'link'
      ? 'Paste a link or article excerpt here...'
      : type === 'note'
        ? 'Write a quick note, checklist, or idea...'
        : type === 'snippet'
          ? 'Paste a code or CSS snippet...'
          : 'Paste a memorable quote or passage to highlight...';

  const canSave = Boolean(primaryInput.trim() || urlInput.trim() || title.trim());

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow focus-within:border-slate-300 focus-within:shadow-sm dark:border-slate-800 dark:bg-[#14171f] dark:focus-within:border-slate-700 ${
        compact ? 'mb-4' : 'mb-4 break-inside-avoid'
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
          New Item
        </span>
        <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800/80">
          {TYPE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = type === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setType(tab.id);
                  setExpanded(true);
                }}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {expanded && (
        <div className="mb-2 space-y-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              type === 'highlight' ? 'Source title (optional)...' : 'Title (optional)...'
            }
            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400 focus:bg-white dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-100 dark:focus:bg-slate-900"
          />
          {(type === 'link' || type === 'highlight') && (
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/article"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-slate-400 focus:bg-white dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-200 dark:focus:bg-slate-900"
            />
          )}
          {type === 'snippet' && (
            <input
              type="text"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              placeholder="Language (e.g. typescript, css, bash)"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-mono text-slate-800 placeholder:text-slate-400 outline-none focus:border-slate-400 focus:bg-white dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-200"
            />
          )}
        </div>
      )}

      <textarea
        value={primaryInput}
        onChange={(e) => handlePrimaryChange(e.target.value)}
        onFocus={() => setExpanded(true)}
        placeholder={placeholder}
        rows={expanded ? 4 : 3}
        className={`w-full resize-none rounded-lg border border-transparent bg-transparent px-1 py-1 text-sm text-slate-800 placeholder:text-slate-400 outline-none dark:text-slate-100 dark:placeholder:text-slate-500 ${
          type === 'snippet' ? 'font-mono text-xs' : ''
        }`}
      />

      {expanded && (
        <div className="mt-2 space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Tags (comma separated)"
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 outline-none focus:border-slate-400 focus:bg-white dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-200"
            />
            <select
              value={selectedListId || defaultListId || ''}
              onChange={(e) => setSelectedListId(e.target.value)}
              aria-label="Assign list"
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-slate-400 focus:bg-white dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-200"
            >
              <option value="">No list</option>
              {lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.icon} {list.name}
                </option>
              ))}
            </select>
          </div>

          {type === 'highlight' && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Highlight color:</span>
              <div className="flex items-center gap-1.5">
                {HIGHLIGHT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.color}
                    type="button"
                    onClick={() => setHighlightColor(swatch.color)}
                    aria-label={swatch.label}
                    className={`h-4 w-4 rounded-full ${swatch.bg} ${
                      highlightColor === swatch.color
                        ? 'ring-2 ring-slate-900 ring-offset-1 dark:ring-white dark:ring-offset-slate-900'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        {expanded ? (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
          >
            Collapse
          </button>
        ) : (
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            Stored locally in your browser
          </span>
        )}
        <button
          type="submit"
          disabled={!canSave}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Save</span>
        </button>
      </div>
    </form>
  );
}

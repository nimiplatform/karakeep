import React, { useMemo, useState } from 'react';
import { BookOpen, Download, Highlighter, Trash2 } from 'lucide-react';
import type { EnrichedHighlight, HighlightColor } from '../karakeep/types';
import { formatShortDate } from '../karakeep/utils';

const COLOR_STYLES: Record<
  HighlightColor,
  { readonly border: string; readonly pill: string; readonly dot: string; readonly label: string }
> = {
  yellow: {
    border: 'border-l-amber-400',
    pill: 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300',
    dot: 'bg-amber-400',
    label: 'Yellow',
  },
  green: {
    border: 'border-l-emerald-400',
    pill: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300',
    dot: 'bg-emerald-400',
    label: 'Green',
  },
  blue: {
    border: 'border-l-sky-400',
    pill: 'bg-sky-100 text-sky-900 dark:bg-sky-950/70 dark:text-sky-300',
    dot: 'bg-sky-400',
    label: 'Blue',
  },
  pink: {
    border: 'border-l-pink-400',
    pill: 'bg-pink-100 text-pink-900 dark:bg-pink-950/70 dark:text-pink-300',
    dot: 'bg-pink-400',
    label: 'Pink',
  },
};

export interface HighlightsViewProps {
  readonly highlights: readonly EnrichedHighlight[];
  readonly searchQuery: string;
  readonly onOpenBookmark: (bookmarkId: string) => void;
  readonly onDeleteHighlight: (bookmarkId: string, highlightId: string) => void;
  readonly onExportMarkdown: () => void;
}

export function HighlightsView({
  highlights,
  searchQuery,
  onOpenBookmark,
  onDeleteHighlight,
  onExportMarkdown,
}: HighlightsViewProps) {
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all');

  const filtered = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return highlights.filter((hl) => {
      if (colorFilter !== 'all' && hl.color !== colorFilter) return false;
      if (needle) {
        const hay = `${hl.quote} ${hl.note} ${hl.bookmarkTitle} ${hl.bookmarkDomain ?? ''} ${hl.bookmarkTags.join(' ')}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [highlights, colorFilter, searchQuery]);

  return (
    <section className="mx-auto max-w-4xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Reading Highlights
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Passages and annotations captured across your saved articles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#14171f]">
            <button
              type="button"
              onClick={() => setColorFilter('all')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                colorFilter === 'all'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              All ({highlights.length})
            </button>
            {(['yellow', 'green', 'blue', 'pink'] as const).map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setColorFilter(color)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${
                  colorFilter === color
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${COLOR_STYLES[color].dot}`} />
                <span>{COLOR_STYLES[color].label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onExportMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#14171f] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export .md</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-10 text-center dark:border-slate-700 dark:bg-slate-900/40">
          <Highlighter className="mx-auto mb-2 h-7 w-7 text-slate-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No highlights match this filter
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Open any article card in the Reader Drawer to highlight passages in yellow, green, blue, or pink.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((hl) => {
            const style = COLOR_STYLES[hl.color];
            return (
              <article
                key={hl.id}
                className={`rounded-xl border border-slate-200/90 border-l-4 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-[#14171f] ${style.border}`}
              >
                <blockquote className="text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                  “{hl.quote}”
                </blockquote>

                {hl.note && (
                  <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-900/80 dark:text-slate-300">
                    {hl.note}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => onOpenBookmark(hl.bookmarkId)}
                    className="inline-flex min-w-0 items-center gap-1.5 font-medium text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                  >
                    <BookOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{hl.bookmarkTitle}</span>
                    {hl.bookmarkDomain && (
                      <span className="shrink-0 text-slate-400">({hl.bookmarkDomain})</span>
                    )}
                  </button>

                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${style.pill}`}>
                      {style.label}
                    </span>
                    <span className="text-[11px] text-slate-400">{formatShortDate(hl.createdAt)}</span>
                    <button
                      type="button"
                      onClick={() => onDeleteHighlight(hl.bookmarkId, hl.id)}
                      aria-label="Delete highlight"
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

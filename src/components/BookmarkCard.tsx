import React from 'react';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Code2,
  ExternalLink,
  Highlighter,
  Link2,
  Star,
  StickyNote,
  Trash2,
} from 'lucide-react';
import type {
  BookmarkItem,
  CoverAccent,
  HighlightColor,
  ViewMode,
} from '../karakeep/types';
import { formatShortDate } from '../karakeep/utils';

const COVER_STYLES: Record<CoverAccent, { readonly bg: string; readonly badge: string }> = {
  indigo: {
    bg: 'from-indigo-50 via-slate-50 to-sky-50 dark:from-indigo-950/50 dark:via-slate-900 dark:to-sky-950/40',
    badge: 'text-indigo-700 bg-indigo-100/80 dark:text-indigo-300 dark:bg-indigo-950/80',
  },
  emerald: {
    bg: 'from-emerald-50 via-teal-50/70 to-slate-50 dark:from-emerald-950/45 dark:via-slate-900 dark:to-teal-950/35',
    badge: 'text-emerald-700 bg-emerald-100/80 dark:text-emerald-300 dark:bg-emerald-950/80',
  },
  amber: {
    bg: 'from-amber-50 via-orange-50/60 to-slate-50 dark:from-amber-950/40 dark:via-slate-900 dark:to-orange-950/30',
    badge: 'text-amber-800 bg-amber-100/80 dark:text-amber-300 dark:bg-amber-950/80',
  },
  rose: {
    bg: 'from-rose-50 via-pink-50/60 to-slate-50 dark:from-rose-950/40 dark:via-slate-900 dark:to-pink-950/30',
    badge: 'text-rose-700 bg-rose-100/80 dark:text-rose-300 dark:bg-rose-950/80',
  },
  cyan: {
    bg: 'from-cyan-50 via-sky-50/60 to-slate-50 dark:from-cyan-950/40 dark:via-slate-900 dark:to-sky-950/30',
    badge: 'text-cyan-700 bg-cyan-100/80 dark:text-cyan-300 dark:bg-cyan-950/80',
  },
  violet: {
    bg: 'from-violet-50 via-purple-50/60 to-slate-50 dark:from-violet-950/45 dark:via-slate-900 dark:to-purple-950/30',
    badge: 'text-violet-700 bg-violet-100/80 dark:text-violet-300 dark:bg-violet-950/80',
  },
  slate: {
    bg: 'from-slate-100 via-slate-50 to-zinc-100 dark:from-slate-800/70 dark:via-slate-900 dark:to-zinc-900',
    badge: 'text-slate-700 bg-slate-200/80 dark:text-slate-300 dark:bg-slate-800',
  },
};

const HIGHLIGHT_BORDER: Record<HighlightColor, string> = {
  yellow: 'border-l-amber-400 bg-amber-50/70 dark:bg-amber-950/25',
  green: 'border-l-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/25',
  blue: 'border-l-sky-400 bg-sky-50/70 dark:bg-sky-950/25',
  pink: 'border-l-pink-400 bg-pink-50/70 dark:bg-pink-950/25',
};

export interface BookmarkCardProps {
  readonly item: BookmarkItem;
  readonly viewMode: ViewMode;
  readonly activeTag: string | null;
  readonly onOpenReader: (itemId: string) => void;
  readonly onToggleFavourite: (itemId: string) => void;
  readonly onToggleArchive: (itemId: string) => void;
  readonly onDelete: (itemId: string) => void;
  readonly onClickTag: (tag: string) => void;
}

function TypeIcon({ type, className }: { readonly type: BookmarkItem['type']; readonly className?: string }) {
  if (type === 'note') return <StickyNote className={className} />;
  if (type === 'snippet') return <Code2 className={className} />;
  if (type === 'highlight') return <Highlighter className={className} />;
  return <Link2 className={className} />;
}

export function BookmarkCard({
  item,
  viewMode,
  activeTag,
  onOpenReader,
  onToggleFavourite,
  onToggleArchive,
  onDelete,
  onClickTag,
}: BookmarkCardProps) {
  const accent = COVER_STYLES[item.coverAccent ?? 'slate'];
  const leadHighlight = item.highlights[0];

  if (viewMode === 'list') {
    return (
      <article
        data-testid="karakeep-card"
        onClick={() => onOpenReader(item.id)}
        className="group flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-[#14171f] dark:hover:border-slate-700"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${accent.badge}`}
            >
              <TypeIcon type={item.type} className="h-3 w-3" />
              {item.type}
            </span>
            <h3 className="truncate text-sm font-semibold text-slate-900 group-hover:text-slate-700 dark:text-slate-100 dark:group-hover:text-white">
              {item.title}
            </h3>
            {item.domain && (
              <span className="text-xs text-slate-400 dark:text-slate-500">
                {item.domain}
              </span>
            )}
          </div>

          {item.summary && (
            <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-400">
              {item.summary}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {item.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClickTag(tag);
                }}
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  activeTag === tag
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tag}
              </button>
            ))}
            {item.highlights.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <Highlighter className="h-3 w-3" />
                {item.highlights.length}
              </span>
            )}
          </div>
        </div>

        <div
          className="flex shrink-0 items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="mr-2 hidden text-xs text-slate-400 sm:inline dark:text-slate-500">
            {formatShortDate(item.createdAt)}
          </span>
          <button
            type="button"
            onClick={() => onToggleFavourite(item.id)}
            aria-label={item.favourite ? 'Remove from favourites' : 'Add to favourites'}
            className={`rounded-md p-1.5 transition-colors ${
              item.favourite
                ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800'
            }`}
          >
            <Star className={`h-4 w-4 ${item.favourite ? 'fill-amber-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => onOpenReader(item.id)}
            aria-label="Open reader view"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <BookOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onToggleArchive(item.id)}
            aria-label={item.archived ? 'Restore from archive' : 'Archive bookmark'}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            {item.archived ? (
              <ArchiveRestore className="h-4 w-4" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            aria-label="Delete bookmark"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </article>
    );
  }

  return (
    <article
      data-testid="karakeep-card"
      onClick={() => onOpenReader(item.id)}
      className="group mb-4 break-inside-avoid cursor-pointer overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-[#14171f] dark:hover:border-slate-700"
    >
      {/* Editorial visual header for Link cards */}
      {item.type === 'link' && (
        <div
          className={`flex items-center justify-between border-b border-slate-100 bg-gradient-to-br px-4 py-3 dark:border-slate-800/80 ${accent.bg}`}
        >
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${accent.badge}`}
          >
            <Link2 className="h-3 w-3" />
            <span className="max-w-[180px] truncate">{item.domain ?? 'Web Link'}</span>
          </span>
          {item.url && (
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-white/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label={`Open ${item.domain ?? 'source'} in new tab`}
              title="Open external link"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Body */}
      <div className="p-4">
        {item.type !== 'link' && (
          <div className="mb-2 flex items-center justify-between">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${accent.badge}`}
            >
              <TypeIcon type={item.type} className="h-3 w-3" />
              {item.type === 'snippet' && item.language ? item.language : item.type}
            </span>
            {item.domain && (
              <span className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                {item.domain}
              </span>
            )}
          </div>
        )}

        <h3 className="text-[15px] leading-snug font-semibold text-slate-900 dark:text-slate-100">
          {item.title}
        </h3>

        {/* Type-specific content body */}
        {item.type === 'snippet' ? (
          <pre className="mt-2.5 max-h-48 overflow-hidden rounded-lg border border-slate-200/80 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100 dark:border-slate-800">
            <code>{item.content.slice(0, 360)}</code>
          </pre>
        ) : item.type === 'highlight' && leadHighlight ? (
          <blockquote
            className={`mt-2.5 rounded-r-lg border-l-[3px] px-3 py-2 text-[13px] leading-relaxed italic text-slate-800 dark:text-slate-200 ${HIGHLIGHT_BORDER[leadHighlight.color]}`}
          >
            “{leadHighlight.quote}”
          </blockquote>
        ) : item.type === 'note' ? (
          <p className="mt-2 line-clamp-6 whitespace-pre-line text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
            {item.content || item.summary}
          </p>
        ) : (
          <>
            {item.summary && (
              <p className="mt-1.5 line-clamp-3 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
                {item.summary}
              </p>
            )}
            {leadHighlight && (
              <div
                className={`mt-2.5 rounded-r-md border-l-2 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 ${HIGHLIGHT_BORDER[leadHighlight.color]}`}
              >
                <span className="line-clamp-2">“{leadHighlight.quote}”</span>
              </div>
            )}
          </>
        )}

        {/* Clickable Tag Pills */}
        {item.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {item.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClickTag(tag);
                }}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                  activeTag === tag
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}

        {/* Quiet Karakeep Footer */}
        <div
          className="mt-3.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-400 dark:border-slate-800/80 dark:text-slate-500"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex min-w-0 items-center gap-1.5 truncate">
            <span>{formatShortDate(item.createdAt)}</span>
            {item.highlights.length > 0 && (
              <>
                <span>•</span>
                <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400">
                  <Highlighter className="h-3 w-3" />
                  {item.highlights.length}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onToggleFavourite(item.id)}
              aria-label={item.favourite ? 'Remove from favourites' : 'Add to favourites'}
              className={`rounded p-1 transition-colors ${
                item.favourite
                  ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${item.favourite ? 'fill-amber-400' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onOpenReader(item.id)}
              aria-label="Open reader view"
              className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              title="Read & highlight"
            >
              <BookOpen className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onToggleArchive(item.id)}
              aria-label={item.archived ? 'Restore from archive' : 'Archive bookmark'}
              className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              title={item.archived ? 'Unarchive' : 'Archive'}
            >
              {item.archived ? (
                <ArchiveRestore className="h-3.5 w-3.5" />
              ) : (
                <Archive className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onDelete(item.id)}
              aria-label="Delete bookmark"
              className="rounded p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

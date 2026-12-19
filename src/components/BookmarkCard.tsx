import React, { useState } from 'react';
import {
  Archive,
  CheckSquare,
  FileText,
  Globe,
  Image as ImageIcon,
  Square,
  Star,
} from 'lucide-react';
import {
  formatRelativeDate,
  getAssetUrl,
  getBookmarkDisplayTitle,
  getBookmarkExcerpt,
  getBookmarkHostname,
  getBookmarkPreviewAssetId,
} from '@/core/karakeep-api';
import type { ConnectedKarakeepSession, KarakeepBookmark } from '@/core/karakeep-types';

interface BookmarkCardProps {
  readonly session: ConnectedKarakeepSession;
  readonly bookmark: KarakeepBookmark;
  readonly active: boolean;
  readonly selectedForDigest: boolean;
  readonly onOpen: (bookmark: KarakeepBookmark) => void;
  readonly onToggleSelect: (bookmarkId: string) => void;
  readonly onToggleFavourite: (bookmark: KarakeepBookmark) => void;
  readonly onToggleArchive: (bookmark: KarakeepBookmark) => void;
}

export const BookmarkCard: React.FC<BookmarkCardProps> = ({
  session,
  bookmark,
  active,
  selectedForDigest,
  onOpen,
  onToggleSelect,
  onToggleFavourite,
  onToggleArchive,
}) => {
  const [imageFailed, setImageFailed] = useState(false);

  const title = getBookmarkDisplayTitle(bookmark);
  const hostname = getBookmarkHostname(bookmark);
  const excerpt = getBookmarkExcerpt(bookmark);
  const previewAssetId = getBookmarkPreviewAssetId(bookmark);
  const previewUrl = previewAssetId && !imageFailed ? getAssetUrl(session, previewAssetId) : null;
  const createdLabel = formatRelativeDate(bookmark.createdAt);

  const typeBadge =
    bookmark.content.type === 'text'
      ? { icon: <FileText className="h-3 w-3" />, label: 'Note' }
      : bookmark.content.type === 'asset'
        ? { icon: <ImageIcon className="h-3 w-3" />, label: bookmark.content.assetType.toUpperCase() }
        : { icon: <Globe className="h-3 w-3" />, label: hostname || 'Link' };

  return (
    <article
      className={`kk-card group flex flex-col overflow-hidden rounded-xl border bg-[var(--kk-surface)] ${
        active
          ? 'border-[var(--kk-accent)] ring-1 ring-[var(--kk-accent)]'
          : 'border-[var(--kk-border)] hover:border-[var(--kk-border-strong)]'
      }`}
    >
      {previewUrl && (
        <button
          type="button"
          onClick={() => onOpen(bookmark)}
          className="relative h-36 w-full overflow-hidden border-b border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] p-0 text-left"
        >
          <img
            src={previewUrl}
            alt=""
            loading="lazy"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover"
          />
        </button>
      )}

      <div className="flex flex-1 flex-col gap-2 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-[var(--kk-text-muted)]">
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--kk-surface-muted)] px-1.5 py-0.5">
              {typeBadge.icon}
              <span className="max-w-[140px] truncate">{typeBadge.label}</span>
            </span>
            {createdLabel && <span className="shrink-0 opacity-80">· {createdLabel}</span>}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(bookmark.id);
            }}
            aria-label={selectedForDigest ? 'Deselect bookmark for digest' : 'Select bookmark for digest'}
            title="Select for Cross-Bookmark Synthesis"
            className={`rounded p-0.5 transition-colors ${
              selectedForDigest
                ? 'text-[var(--kk-accent)]'
                : 'text-[var(--kk-text-muted)]/60 hover:text-[var(--kk-text)]'
            }`}
          >
            {selectedForDigest ? (
              <CheckSquare className="h-4 w-4" />
            ) : (
              <Square className="h-4 w-4" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onOpen(bookmark)}
          className="text-left focus:outline-none"
        >
          <h3 className="m-0 line-clamp-2 text-sm font-semibold leading-snug text-[var(--kk-text)] group-hover:text-[var(--kk-accent-hover)]">
            {title}
          </h3>
          {excerpt && (
            <p className="mt-1.5 mb-0 line-clamp-3 text-xs leading-relaxed text-[var(--kk-text-muted)]">
              {excerpt}
            </p>
          )}
        </button>

        {bookmark.note?.trim() && (
          <div className="rounded-lg border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] px-2.5 py-1.5 text-[11px] text-[var(--kk-text-muted)]">
            <span className="font-semibold text-[var(--kk-text)]">Note:</span>{' '}
            <span className="line-clamp-2">{bookmark.note.trim()}</span>
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <div className="flex min-w-0 flex-wrap gap-1">
            {bookmark.tags.slice(0, 3).map((tag) => (
              <span
                key={tag.id}
                className="max-w-[100px] truncate rounded-full bg-[var(--kk-surface-muted)] px-2 py-0.5 text-[11px] text-[var(--kk-text-muted)]"
              >
                #{tag.name}
              </span>
            ))}
            {bookmark.tags.length > 3 && (
              <span className="rounded-full bg-[var(--kk-surface-muted)] px-1.5 py-0.5 text-[11px] text-[var(--kk-text-muted)]">
                +{bookmark.tags.length - 3}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavourite(bookmark);
              }}
              aria-label={bookmark.favourited ? 'Remove from favourites' : 'Add to favourites'}
              title={bookmark.favourited ? 'Favourited' : 'Favourite'}
              className={`rounded-md p-1.5 transition-colors ${
                bookmark.favourited
                  ? 'bg-[var(--kk-amber-soft)] text-[var(--kk-amber)]'
                  : 'text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${bookmark.favourited ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleArchive(bookmark);
              }}
              aria-label={bookmark.archived ? 'Unarchive bookmark' : 'Archive bookmark'}
              title={bookmark.archived ? 'Archived' : 'Archive'}
              className={`rounded-md p-1.5 transition-colors ${
                bookmark.archived
                  ? 'bg-[var(--kk-accent-soft)] text-[var(--kk-accent)]'
                  : 'text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]'
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};

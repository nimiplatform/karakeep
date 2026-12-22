import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  ExternalLink,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  attachBookmarkTags,
  detachBookmarkTags,
  extractReadableParagraphsFromHtml,
  fetchBookmarkDetail,
  getAssetUrl,
  getBookmarkDisplayTitle,
  getBookmarkPreviewAssetId,
  getBookmarkUrl,
  getKarakeepHostBridge,
  updateBookmark,
} from '@/core/karakeep-api';
import type { ConnectedKarakeepSession, KarakeepBookmark } from '@/core/karakeep-types';
import type { ReadingDigestMode } from '@/nimi/reading-digest-copilot';

interface ArticleReaderPaneProps {
  readonly session: ConnectedKarakeepSession;
  readonly bookmark: KarakeepBookmark;
  readonly loadingDetail: boolean;
  readonly onClose: () => void;
  readonly onUpdated: (bookmark: KarakeepBookmark) => void;
  readonly onOpenDigest: (mode: ReadingDigestMode) => void;
}

export const ArticleReaderPane: React.FC<ArticleReaderPaneProps> = ({
  session,
  bookmark,
  loadingDetail,
  onClose,
  onUpdated,
  onOpenDigest,
}) => {
  const [titleDraft, setTitleDraft] = useState(getBookmarkDisplayTitle(bookmark));
  const [noteDraft, setNoteDraft] = useState(bookmark.note ?? '');
  const [tagDraft, setTagDraft] = useState('');
  const [updatingTags, setUpdatingTags] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const sessionKey = `${session.serverOrigin}::${session.userId}::${session.connectionId ?? session.connectedAt}`;
  const latestSessionKeyRef = useRef(sessionKey);
  useEffect(() => {
    latestSessionKeyRef.current = sessionKey;
  }, [sessionKey]);

  useEffect(() => {
    setTitleDraft(getBookmarkDisplayTitle(bookmark));
    setNoteDraft(bookmark.note ?? '');
    setTagDraft('');
    setError(null);
    setSavedNotice(false);
    setImageFailed(false);
  }, [bookmark.id, bookmark.title, bookmark.note]);

  const url = getBookmarkUrl(bookmark);
  const previewAssetId = getBookmarkPreviewAssetId(bookmark);
  const previewUrl = previewAssetId && !imageFailed ? getAssetUrl(session, previewAssetId) : null;

  const readerParagraphs =
    bookmark.content.type === 'link' && bookmark.content.htmlContent?.trim()
      ? extractReadableParagraphsFromHtml(bookmark.content.htmlContent)
      : [];

  const handleSaveMeta = async () => {
    const capturedSessionKey = sessionKey;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const cleanTitle = titleDraft.trim();
      await updateBookmark(session, bookmark.id, {
        title: cleanTitle || null,
        note: noteDraft,
      });
      if (latestSessionKeyRef.current !== capturedSessionKey) {
        return;
      }
      onUpdated({
        ...bookmark,
        title: cleanTitle || null,
        note: noteDraft,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      if (latestSessionKeyRef.current === capturedSessionKey) {
        setError(err instanceof Error ? err.message : 'Failed to save changes to Karakeep server.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFlag = async (field: 'favourited' | 'archived') => {
    const capturedSessionKey = sessionKey;
    setError(null);
    const nextValue = !bookmark[field];
    try {
      await updateBookmark(session, bookmark.id, { [field]: nextValue });
      if (latestSessionKeyRef.current !== capturedSessionKey) {
        return;
      }
      onUpdated({ ...bookmark, [field]: nextValue });
    } catch (err) {
      if (latestSessionKeyRef.current === capturedSessionKey) {
        setError(err instanceof Error ? err.message : `Failed to update ${field} state.`);
      }
    }
  };

  const handleAttachTag = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanTag = tagDraft.trim().replace(/^#+/u, '');
    if (!cleanTag || updatingTags) {
      return;
    }
    const capturedSessionKey = sessionKey;
    setUpdatingTags(true);
    setError(null);
    try {
      await attachBookmarkTags(session, bookmark.id, [cleanTag]);
      if (latestSessionKeyRef.current !== capturedSessionKey) {
        return;
      }
      const refreshed = await fetchBookmarkDetail(session, bookmark.id);
      if (latestSessionKeyRef.current !== capturedSessionKey) {
        return;
      }
      onUpdated(refreshed);
      setTagDraft('');
    } catch (err) {
      if (latestSessionKeyRef.current === capturedSessionKey) {
        setError(err instanceof Error ? err.message : 'Failed to attach tag on Karakeep server.');
      }
    } finally {
      setUpdatingTags(false);
    }
  };

  const handleDetachTag = async (tagId: string) => {
    if (updatingTags) {
      return;
    }
    const capturedSessionKey = sessionKey;
    setUpdatingTags(true);
    setError(null);
    try {
      await detachBookmarkTags(session, bookmark.id, [tagId]);
      if (latestSessionKeyRef.current !== capturedSessionKey) {
        return;
      }
      onUpdated({
        ...bookmark,
        tags: bookmark.tags.filter((tag) => tag.id !== tagId),
      });
    } catch (err) {
      if (latestSessionKeyRef.current === capturedSessionKey) {
        setError(err instanceof Error ? err.message : 'Failed to remove tag on Karakeep server.');
      }
    } finally {
      setUpdatingTags(false);
    }
  };

  const handleOpenExternal = async () => {
    if (!url) return;
    const host = getKarakeepHostBridge();
    if (host) {
      await host.openExternal(url).catch(() => undefined);
    }
  };

  return (
    <aside
      aria-label="Bookmark reader pane"
      className="flex h-full w-full max-w-xl shrink-0 flex-col border-l border-[var(--kk-border)] bg-[var(--kk-surface)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--kk-border)] px-4 py-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleToggleFlag('favourited')}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
              bookmark.favourited
                ? 'border-amber-500/35 bg-[var(--kk-amber-soft)] text-[var(--kk-amber)]'
                : 'border-[var(--kk-border)] text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]'
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${bookmark.favourited ? 'fill-current' : ''}`} />
            {bookmark.favourited ? 'Favourited' : 'Favourite'}
          </button>
          <button
            type="button"
            onClick={() => handleToggleFlag('archived')}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
              bookmark.archived
                ? 'border-[var(--kk-accent-border)] bg-[var(--kk-accent-soft)] text-[var(--kk-accent)]'
                : 'border-[var(--kk-border)] text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            {bookmark.archived ? 'Archived' : 'Archive'}
          </button>
          <button
            type="button"
            onClick={() => onOpenDigest('article-summary')}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--kk-accent-border)] bg-[var(--kk-accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--kk-accent)] hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Digest
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close reader pane"
          className="rounded-lg p-1.5 text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        <div className="space-y-2">
          <label htmlFor="kk-reader-title" className="sr-only">
            Bookmark title
          </label>
          <input
            id="kk-reader-title"
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-lg font-bold text-[var(--kk-text)] hover:border-[var(--kk-border)] focus:border-[var(--kk-accent)] focus:bg-[var(--kk-bg-elevated)] focus:outline-none"
          />

          {url && (
            <div className="flex items-center gap-2 text-xs text-[var(--kk-text-muted)]">
              <span className="truncate" title={url}>
                {url}
              </span>
              <button
                type="button"
                onClick={handleOpenExternal}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--kk-border)] px-2 py-0.5 text-[11px] font-medium text-[var(--kk-accent)] hover:bg-[var(--kk-surface-hover)]"
              >
                <ExternalLink className="h-3 w-3" />
                Open
              </button>
            </div>
          )}

          {bookmark.content.type === 'link' && (bookmark.content.author || bookmark.content.publisher) && (
            <div className="text-xs text-[var(--kk-text-muted)]">
              {[bookmark.content.author, bookmark.content.publisher].filter(Boolean).join(' · ')}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {bookmark.tags.map((tag) => (
              <span
                key={tag.id}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] px-2.5 py-0.5 text-xs text-[var(--kk-text-muted)]"
              >
                <span>#{tag.name}</span>
                <button
                  type="button"
                  disabled={updatingTags}
                  onClick={() => void handleDetachTag(tag.id)}
                  aria-label={`Remove tag ${tag.name}`}
                  className="rounded-full p-0.5 text-[var(--kk-text-muted)] hover:text-[var(--kk-rose)] disabled:opacity-50"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
            <form onSubmit={handleAttachTag} className="inline-flex items-center gap-1">
              <input
                type="text"
                aria-label="Add tag"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                placeholder="Add tag..."
                disabled={updatingTags}
                className="w-24 rounded-full border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] px-2.5 py-0.5 text-xs text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={updatingTags || !tagDraft.trim()}
                aria-label="Attach tag"
                className="inline-flex items-center rounded-full border border-[var(--kk-border)] bg-[var(--kk-surface-muted)] p-1 text-[var(--kk-text-muted)] hover:text-[var(--kk-text)] disabled:opacity-50"
              >
                <Plus className="h-3 w-3" />
              </button>
            </form>
          </div>
        </div>

        {previewUrl && (
          <div className="overflow-hidden rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)]">
            <img
              src={previewUrl}
              alt=""
              onError={() => setImageFailed(true)}
              className="max-h-60 w-full object-cover"
            />
          </div>
        )}

        {bookmark.summary?.trim() && (
          <section className="rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] p-3.5">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--kk-text-muted)]">
              Karakeep Server Summary
            </div>
            <p className="m-0 text-sm leading-relaxed text-[var(--kk-text)]">
              {bookmark.summary.trim()}
            </p>
          </section>
        )}

        <section className="space-y-2 rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] p-3.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="kk-reader-note"
              className="text-[11px] font-semibold uppercase tracking-wide text-[var(--kk-text-muted)]"
            >
              Personal Note (Synced to Server)
            </label>
            <button
              type="button"
              onClick={handleSaveMeta}
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--kk-accent)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[var(--kk-accent-hover)] disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : savedNotice ? (
                <Check className="h-3 w-3" />
              ) : (
                <Save className="h-3 w-3" />
              )}
              {savedNotice ? 'Saved' : 'Save Title & Note'}
            </button>
          </div>
          <textarea
            id="kk-reader-note"
            rows={4}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Write a personal note — saved directly to your Karakeep server via PATCH /api/v1/bookmarks/{id}..."
            className="w-full resize-y rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-surface)] p-2.5 text-sm text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
          />
          {error && (
            <p role="alert" className="m-0 text-xs text-[var(--kk-rose)]">
              {error}
            </p>
          )}
        </section>

        <section className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[var(--kk-text-muted)]">
            <span>Archived Reader Content</span>
            {loadingDetail && (
              <span className="inline-flex items-center gap-1 normal-case font-normal">
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading full content...
              </span>
            )}
          </div>

          {bookmark.content.type === 'text' ? (
            <div className="whitespace-pre-wrap rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] p-4 text-sm leading-relaxed text-[var(--kk-text)]">
              {bookmark.content.text}
            </div>
          ) : bookmark.content.type === 'asset' ? (
            <div className="rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] p-4 text-sm text-[var(--kk-text-muted)]">
              <div className="font-semibold text-[var(--kk-text)]">
                {bookmark.content.fileName || `${bookmark.content.assetType.toUpperCase()} Asset`}
              </div>
              {bookmark.content.content && (
                <p className="mt-2 mb-0 whitespace-pre-wrap text-sm leading-relaxed text-[var(--kk-text)]">
                  {bookmark.content.content}
                </p>
              )}
            </div>
          ) : readerParagraphs.length > 0 ? (
            <div className="space-y-3 rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] p-4 text-sm leading-relaxed text-[var(--kk-text)]">
              {readerParagraphs.map((para, idx) => (
                <p key={idx} className="m-0">
                  {para}
                </p>
              ))}
            </div>
          ) : bookmark.content.type === 'link' && bookmark.content.description?.trim() ? (
            <div className="rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] p-4 text-sm leading-relaxed text-[var(--kk-text)]">
              {bookmark.content.description.trim()}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--kk-border)] p-4 text-xs text-[var(--kk-text-muted)]">
              No archived reader text returned by your Karakeep server yet for this bookmark.
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ArticleReaderPane } from '@/components/ArticleReaderPane';
import { BookmarkCard } from '@/components/BookmarkCard';
import { ConnectServerView } from '@/components/ConnectServerView';
import { QuickAddBar } from '@/components/QuickAddBar';
import { ReadingDigestDrawer } from '@/components/ReadingDigestDrawer';
import { Sidebar, type SidebarFilter } from '@/components/Sidebar';
import {
  fetchBookmarkDetail,
  fetchBookmarks,
  fetchListBookmarks,
  fetchLists,
  fetchTagBookmarks,
  fetchTags,
  getKarakeepHostBridge,
  mergeBookmarksById,
  searchBookmarks,
  updateBookmark,
} from '@/core/karakeep-api';
import type {
  ConnectedKarakeepSession,
  KarakeepBookmark,
  KarakeepList,
  KarakeepReconnectHint,
  KarakeepTag,
} from '@/core/karakeep-types';
import type { ReadingDigestMode } from '@/nimi/reading-digest-copilot';
import { attachPassiveNimiLifecycle } from '@/nimi/runtime';

export const App: React.FC = () => {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<ConnectedKarakeepSession | null>(null);
  const [reconnectHint, setReconnectHint] = useState<KarakeepReconnectHint | null>(null);
  const [sessionOnlyBannerDismissed, setSessionOnlyBannerDismissed] = useState(false);
  const [switchingServer, setSwitchingServer] = useState(false);

  const [filter, setFilter] = useState<SidebarFilter>({ kind: 'all' });
  const [searchInput, setSearchInput] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');

  const [bookmarks, setBookmarks] = useState<readonly KarakeepBookmark[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [lists, setLists] = useState<readonly KarakeepList[]>([]);
  const [tags, setTags] = useState<readonly KarakeepTag[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);

  const [activeBookmark, setActiveBookmark] = useState<KarakeepBookmark | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);

  const [digestOpen, setDigestOpen] = useState(false);
  const [digestMode, setDigestMode] = useState<ReadingDigestMode>('article-summary');
  const [nimiSessionResetNonce, setNimiSessionResetNonce] = useState(0);
  const nimiSessionEpochRef = useRef(0);

  const sessionEpochRef = useRef(0);
  const feedAbortRef = useRef<AbortController | null>(null);
  const sidebarAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);

  const abortAllServerRequests = useCallback(() => {
    sessionEpochRef.current += 1;
    feedAbortRef.current?.abort();
    feedAbortRef.current = null;
    sidebarAbortRef.current?.abort();
    sidebarAbortRef.current = null;
    detailAbortRef.current?.abort();
    detailAbortRef.current = null;
  }, []);

  useEffect(() => {
    const detach = attachPassiveNimiLifecycle({
      onAccountSessionCleared: () => {
        nimiSessionEpochRef.current += 1;
        setNimiSessionResetNonce((prev) => prev + 1);
      },
    });
    return detach;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadSaved = async () => {
      try {
        const host = getKarakeepHostBridge();
        if (host) {
          const [saved, hint] = await Promise.all([
            host.getConnection(),
            host.getReconnectHint ? host.getReconnectHint().catch(() => null) : Promise.resolve(null),
          ]);
          if (!cancelled) {
            if (saved) {
              setSession(saved);
              setReconnectHint(null);
            } else if (hint) {
              setReconnectHint(hint);
            }
          }
        }
      } catch {
        // Fresh or unreadable connection falls back cleanly to ConnectServerView.
      } finally {
        if (!cancelled) {
          setBooting(false);
        }
      }
    };
    void loadSaved();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => () => abortAllServerRequests(), [abortAllServerRequests]);

  const loadSidebarMetadata = useCallback(async (activeSession: ConnectedKarakeepSession) => {
    sidebarAbortRef.current?.abort();
    const controller = new AbortController();
    sidebarAbortRef.current = controller;
    const capturedEpoch = sessionEpochRef.current;

    try {
      const [loadedLists, loadedTags] = await Promise.all([
        fetchLists(activeSession, globalThis.fetch, controller.signal),
        fetchTags(activeSession, { limit: 100, signal: controller.signal }),
      ]);
      if (controller.signal.aborted || sessionEpochRef.current !== capturedEpoch) {
        return;
      }
      setLists(loadedLists);
      setTags(loadedTags.tags);
    } catch {
      // Non-fatal; main feed surfaces server connectivity errors.
    }
  }, []);

  const loadFeed = useCallback(
    async (
      activeSession: ConnectedKarakeepSession,
      activeFilter: SidebarFilter,
      searchQuery: string,
      cursor?: string,
    ) => {
      const isPagination = Boolean(cursor);
      feedAbortRef.current?.abort();
      const controller = new AbortController();
      feedAbortRef.current = controller;
      const capturedEpoch = sessionEpochRef.current;

      if (isPagination) {
        setLoadingMore(true);
      } else {
        setLoadingFeed(true);
      }
      setFeedError(null);
      try {
        let page;
        if (searchQuery.trim()) {
          page = await searchBookmarks(activeSession, {
            query: searchQuery.trim(),
            cursor,
            limit: 30,
            signal: controller.signal,
          });
        } else if (activeFilter.kind === 'list') {
          page = await fetchListBookmarks(activeSession, activeFilter.list.id, {
            cursor,
            limit: 30,
            signal: controller.signal,
          });
        } else if (activeFilter.kind === 'tag') {
          page = await fetchTagBookmarks(activeSession, activeFilter.tag.id, {
            cursor,
            limit: 30,
            signal: controller.signal,
          });
        } else if (activeFilter.kind === 'favourites') {
          page = await fetchBookmarks(activeSession, {
            favourited: true,
            cursor,
            limit: 30,
            signal: controller.signal,
          });
        } else if (activeFilter.kind === 'archived') {
          page = await fetchBookmarks(activeSession, {
            archived: true,
            cursor,
            limit: 30,
            signal: controller.signal,
          });
        } else {
          page = await fetchBookmarks(activeSession, {
            archived: false,
            cursor,
            limit: 30,
            signal: controller.signal,
          });
        }

        if (controller.signal.aborted || sessionEpochRef.current !== capturedEpoch) {
          return;
        }

        setBookmarks((prev) =>
          mergeBookmarksById(prev, page.bookmarks, isPagination ? 'append' : 'replace'),
        );
        setNextCursor(page.nextCursor);
      } catch (err) {
        if (controller.signal.aborted || sessionEpochRef.current !== capturedEpoch) {
          return;
        }
        setFeedError(
          err instanceof Error ? err.message : 'Unable to load bookmarks from Karakeep server.',
        );
      } finally {
        if (feedAbortRef.current === controller) {
          feedAbortRef.current = null;
          setLoadingFeed(false);
          setLoadingMore(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!session || switchingServer) {
      return;
    }
    void loadSidebarMetadata(session);
  }, [session, switchingServer, loadSidebarMetadata]);

  useEffect(() => {
    if (!session || switchingServer) {
      return;
    }
    void loadFeed(session, filter, activeSearchQuery);
  }, [session, switchingServer, filter, activeSearchQuery, loadFeed]);

  useEffect(() => {
    if (!session || switchingServer) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setDigestOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        if (digestOpen) {
          setDigestOpen(false);
        } else if (activeBookmark) {
          setActiveBookmark(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [session, switchingServer, digestOpen, activeBookmark]);

  const handleOpenBookmark = async (bookmark: KarakeepBookmark) => {
    if (!session) return;
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const capturedEpoch = sessionEpochRef.current;

    setActiveBookmark(bookmark);
    setLoadingDetail(true);
    try {
      const full = await fetchBookmarkDetail(session, bookmark.id, globalThis.fetch, controller.signal);
      if (controller.signal.aborted || sessionEpochRef.current !== capturedEpoch) {
        return;
      }
      setActiveBookmark(full);
      setBookmarks((prev) => prev.map((item) => (item.id === full.id ? full : item)));
    } catch {
      // Keep list-level metadata open if detail fetch fails transiently.
    } finally {
      if (detailAbortRef.current === controller) {
        detailAbortRef.current = null;
        setLoadingDetail(false);
      }
    }
  };

  const handleBookmarkUpdated = (updated: KarakeepBookmark) => {
    setBookmarks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    setActiveBookmark((prev) => (prev && prev.id === updated.id ? updated : prev));
  };

  const handleToggleFlag = async (
    bookmark: KarakeepBookmark,
    field: 'favourited' | 'archived',
  ) => {
    if (!session) return;
    const capturedEpoch = sessionEpochRef.current;
    const nextValue = !bookmark[field];
    try {
      await updateBookmark(session, bookmark.id, { [field]: nextValue });
      if (sessionEpochRef.current !== capturedEpoch) {
        return;
      }
      handleBookmarkUpdated({ ...bookmark, [field]: nextValue });
    } catch (err) {
      if (sessionEpochRef.current === capturedEpoch) {
        setFeedError(err instanceof Error ? err.message : `Failed to update ${field} state.`);
      }
    }
  };

  const handleToggleSelect = (bookmarkId: string) => {
    setSelectedIds((prev) =>
      prev.includes(bookmarkId) ? prev.filter((id) => id !== bookmarkId) : [...prev, bookmarkId],
    );
  };

  const handleDisconnect = async () => {
    abortAllServerRequests();
    const host = getKarakeepHostBridge();
    if (host) {
      await host.disconnect().catch(() => undefined);
    }
    setSession(null);
    setReconnectHint(null);
    setSessionOnlyBannerDismissed(false);
    setSwitchingServer(false);
    setBookmarks([]);
    setNextCursor(null);
    setLists([]);
    setTags([]);
    setActiveBookmark(null);
    setSelectedIds([]);
    setActiveSearchQuery('');
    setSearchInput('');
    setFeedError(null);
    setDigestOpen(false);
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setActiveSearchQuery(searchInput.trim());
  };

  const selectedBookmarks = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const byId = new Map(bookmarks.map((b) => [b.id, b]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((item): item is KarakeepBookmark => Boolean(item));
  }, [bookmarks, selectedIds]);

  const viewHeading = useMemo(() => {
    if (activeSearchQuery) {
      return `Search: "${activeSearchQuery}"`;
    }
    switch (filter.kind) {
      case 'all':
        return 'All Bookmarks';
      case 'favourites':
        return 'Favourites';
      case 'archived':
        return 'Archived';
      case 'list':
        return `${filter.list.icon || '📁'} ${filter.list.name}`;
      case 'tag':
        return `#${filter.tag.name}`;
    }
  }, [activeSearchQuery, filter]);

  if (booting) {
    return (
      <div className="flex h-full items-center justify-center gap-2.5 text-sm text-[var(--kk-text-muted)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--kk-accent)]" />
        Loading Karakeep Companion...
      </div>
    );
  }

  if (!session || switchingServer) {
    return (
      <ConnectServerView
        initialServerUrl={session?.serverUrl ?? reconnectHint?.serverUrl ?? ''}
        reconnectHint={!session ? reconnectHint : null}
        onCancelSwitch={session ? () => setSwitchingServer(false) : undefined}
        onConnected={(nextSession) => {
          abortAllServerRequests();
          setSession(nextSession);
          setReconnectHint(null);
          setSessionOnlyBannerDismissed(false);
          setSwitchingServer(false);
          setFilter({ kind: 'all' });
          setActiveSearchQuery('');
          setSearchInput('');
          setBookmarks([]);
          setNextCursor(null);
          setLists([]);
          setTags([]);
          setActiveBookmark(null);
          setSelectedIds([]);
          setFeedError(null);
          setDigestOpen(false);
        }}
      />
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--kk-bg)] text-[var(--kk-text)]">
      <Sidebar
        session={session}
        filter={filter}
        lists={lists}
        tags={tags}
        onSelectFilter={(next) => {
          setFilter(next);
          setActiveSearchQuery('');
          setSearchInput('');
        }}
        onSwitchServer={() => setSwitchingServer(true)}
        onDisconnect={handleDisconnect}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {session.sessionOnly && !sessionOnlyBannerDismissed && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-[var(--kk-amber-soft)] px-5 py-2 text-xs text-[var(--kk-amber)]"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Session-only connection: OS credential encryption is unavailable, so your Bearer API
              key is held in memory for this session only and was not saved to disk. You will need
              to reconnect next time you launch Karakeep.
            </span>
            <button
              type="button"
              onClick={() => setSessionOnlyBannerDismissed(true)}
              className="shrink-0 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--kk-border)] bg-[var(--kk-surface)] px-5 py-3">
          <div className="min-w-0">
            <h1 className="m-0 truncate text-base font-bold text-[var(--kk-text)]">
              {viewHeading}
            </h1>
          </div>

          <div className="flex flex-1 items-center justify-end gap-2">
            <form onSubmit={handleSearchSubmit} className="relative flex w-full max-w-sm items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--kk-text-muted)]" />
              <input
                type="search"
                aria-label="Search bookmarks on server"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search your Karakeep server..."
                className="w-full rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-bg-elevated)] py-1.5 pl-9 pr-8 text-sm text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
              />
              {(searchInput || activeSearchQuery) && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchInput('');
                    setActiveSearchQuery('');
                  }}
                  className="absolute right-2 rounded p-0.5 text-[var(--kk-text-muted)] hover:text-[var(--kk-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>

            <button
              type="button"
              onClick={() => {
                void loadFeed(session, filter, activeSearchQuery);
                void loadSidebarMetadata(session);
              }}
              aria-label="Refresh from Karakeep server"
              title="Refresh from Karakeep server"
              className="rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-surface-muted)] p-2 text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]"
            >
              <RefreshCw className={`h-4 w-4 ${loadingFeed ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                setDigestMode(
                  selectedBookmarks.length > 1
                    ? 'cross-synthesis'
                    : activeBookmark
                      ? 'article-summary'
                      : 'cross-synthesis',
                );
                setDigestOpen(true);
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--kk-accent-border)] bg-[var(--kk-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--kk-accent)] hover:opacity-90"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Reading Digest</span>
              {selectedBookmarks.length > 0 && (
                <span className="rounded-full bg-[var(--kk-accent)] px-1.5 py-0.2 text-[10px] text-white">
                  {selectedBookmarks.length}
                </span>
              )}
            </button>
          </div>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <QuickAddBar
            session={session}
            onCreated={(created) => {
              setBookmarks((prev) => mergeBookmarksById(prev, [created], 'prepend'));
              setActiveBookmark(created);
            }}
          />

          {feedError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-[var(--kk-rose-soft)] px-4 py-3 text-sm text-[var(--kk-rose)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{feedError}</span>
            </div>
          )}

          {loadingFeed ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--kk-text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--kk-accent)]" />
              Loading live bookmarks from {session.serverLabel}...
            </div>
          ) : bookmarks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--kk-border-strong)] bg-[var(--kk-surface)] p-10 text-center">
              <p className="m-0 text-sm font-semibold text-[var(--kk-text)]">
                {activeSearchQuery
                  ? `No bookmarks matched "${activeSearchQuery}" on ${session.serverLabel}.`
                  : 'No bookmarks found in this view on your Karakeep server.'}
              </p>
              <p className="mt-1.5 mb-0 text-xs text-[var(--kk-text-muted)]">
                Use the Quick Add bar above to save a real link or note directly to your Karakeep
                server.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                {bookmarks.map((bookmark) => (
                  <BookmarkCard
                    key={bookmark.id}
                    session={session}
                    bookmark={bookmark}
                    active={activeBookmark?.id === bookmark.id}
                    selectedForDigest={selectedIds.includes(bookmark.id)}
                    onOpen={handleOpenBookmark}
                    onToggleSelect={handleToggleSelect}
                    onToggleFavourite={(item) => void handleToggleFlag(item, 'favourited')}
                    onToggleArchive={(item) => void handleToggleFlag(item, 'archived')}
                  />
                ))}
              </div>

              {nextCursor && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void loadFeed(session, filter, activeSearchQuery, nextCursor)}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--kk-border-strong)] bg-[var(--kk-surface)] px-4 py-2 text-xs font-semibold text-[var(--kk-text)] hover:bg-[var(--kk-surface-hover)] disabled:opacity-50"
                  >
                    {loadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Load More From Server
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {activeBookmark && (
        <ArticleReaderPane
          session={session}
          bookmark={activeBookmark}
          loadingDetail={loadingDetail}
          onClose={() => setActiveBookmark(null)}
          onUpdated={handleBookmarkUpdated}
          onOpenDigest={(mode) => {
            setDigestMode(mode);
            setDigestOpen(true);
          }}
        />
      )}

      <ReadingDigestDrawer
        open={digestOpen}
        initialMode={digestMode}
        session={session}
        context={{
          serverLabel: session.serverLabel,
          activeBookmark,
          selectedBookmarks,
          visibleBookmarks: bookmarks,
          lists,
          tags,
        }}
        resetNonce={nimiSessionResetNonce}
        sessionEpochRef={nimiSessionEpochRef}
        onBookmarkUpdated={handleBookmarkUpdated}
        onClose={() => setDigestOpen(false)}
      />
    </div>
  );
};

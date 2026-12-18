import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  LayoutGrid,
  List as ListIcon,
  Menu,
  Moon,
  Search,
  Sparkles,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import { AiCuratorDrawer } from './components/AiCuratorDrawer';
import { BookmarkCard } from './components/BookmarkCard';
import { HighlightsView } from './components/HighlightsView';
import { ImportExportModal } from './components/ImportExportModal';
import { QuickCaptureCard, type QuickCapturePayload } from './components/QuickCaptureCard';
import { ReaderDrawer } from './components/ReaderDrawer';
import { Sidebar } from './components/Sidebar';
import { TagsCloudView } from './components/TagsCloudView';
import {
  loadKarakeepState,
  resetKarakeepState,
  saveKarakeepState,
} from './karakeep/storage';
import type {
  BookmarkItem,
  BookmarkList,
  BookmarkType,
  Highlight,
  HighlightColor,
  KarakeepNavSection,
  KarakeepState,
  SortOrder,
} from './karakeep/types';
import {
  collectAllHighlights,
  collectTagStats,
  createEntityId,
  deriveTitleFromUrl,
  exportHighlightsMarkdown,
  extractDomain,
  filterAndSortBookmarks,
  normalizeTags,
  normalizeUrl,
  pickCoverAccent,
  type NetscapeImportResult,
} from './karakeep/utils';
import { attachKarakeepBookmarksProvider } from './nimi/bookmarks-provider';
import type { SmartClipDraft } from './nimi/curator';
import { startPassiveNimiLifecycleObserver } from './nimi/runtime';

const TYPE_FILTERS: readonly { readonly id: BookmarkType | 'all'; readonly label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'link', label: 'Links' },
  { id: 'note', label: 'Notes' },
  { id: 'snippet', label: 'Snippets' },
  { id: 'highlight', label: 'Highlights' },
];

export function App() {
  const [state, setState] = useState<KarakeepState>(() => loadKarakeepState());
  const stateRef = useRef<KarakeepState>(state);
  stateRef.current = state;

  const [section, setSection] = useState<KarakeepNavSection>('home');
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<BookmarkType | 'all'>('all');

  const [readerItemId, setReaderItemId] = useState<string | null>(null);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Persist local library state
  useEffect(() => {
    saveKarakeepState(state);
  }, [state]);

  // Apply light/dark surface class
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  // Passive Nimi lifecycle + integration provider (zero startup prompts, zero wipe on transient disconnect)
  useEffect(() => {
    const stopLifecycle = startPassiveNimiLifecycleObserver();
    const stopProvider = attachKarakeepBookmarksProvider({
      readState: () => stateRef.current,
    });
    return () => {
      stopProvider();
      stopLifecycle();
    };
  }, []);

  const counts = useMemo(() => {
    let home = 0;
    let favourites = 0;
    let archive = 0;
    const byListId = new Map<string, number>();

    for (const item of state.items) {
      if (item.archived) {
        archive += 1;
        continue;
      }
      home += 1;
      if (item.favourite) favourites += 1;
      for (const listId of item.listIds) {
        byListId.set(listId, (byListId.get(listId) ?? 0) + 1);
      }
    }

    const highlights = collectAllHighlights(state.items).length;
    const tags = collectTagStats(state.items).length;

    return { home, favourites, highlights, tags, archive, byListId };
  }, [state.items]);

  const tagStats = useMemo(() => collectTagStats(state.items), [state.items]);
  const allHighlights = useMemo(() => collectAllHighlights(state.items), [state.items]);

  const visibleItems = useMemo(
    () =>
      filterAndSortBookmarks(state.items, {
        section,
        activeListId,
        searchQuery,
        activeTag,
        typeFilter,
        sortBy: state.sortBy,
      }),
    [state.items, section, activeListId, searchQuery, activeTag, typeFilter, state.sortBy],
  );

  const activeList = useMemo(
    () => state.lists.find((list) => list.id === activeListId) ?? null,
    [state.lists, activeListId],
  );

  const readerItem = useMemo(
    () => (readerItemId ? state.items.find((item) => item.id === readerItemId) ?? null : null),
    [state.items, readerItemId],
  );

  const handleSelectSection = (
    nextSection: KarakeepNavSection,
    listId: string | null = null,
  ) => {
    setSection(nextSection);
    setActiveListId(nextSection === 'list' ? listId : null);
    if (nextSection !== 'home' && nextSection !== 'list') {
      setActiveTag(null);
    }
  };

  const handleClickTag = (tag: string) => {
    setActiveTag((prev) => (prev === tag ? null : tag));
    if (section === 'tags' || section === 'highlights') {
      setSection('home');
      setActiveListId(null);
    }
  };

  const handleQuickCapture = (payload: QuickCapturePayload) => {
    const now = new Date().toISOString();
    const normalizedUrl = normalizeUrl(payload.url);
    const domain = extractDomain(normalizedUrl);
    const title =
      payload.title.trim() ||
      (normalizedUrl ? deriveTitleFromUrl(normalizedUrl) : '') ||
      payload.content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0)
        ?.slice(0, 72) ||
      'Untitled Item';

    const highlights: Highlight[] =
      payload.type === 'highlight' && payload.content.trim()
        ? [
            {
              id: createEntityId('hl'),
              quote: payload.content.trim(),
              note: '',
              color: payload.highlightColor ?? 'yellow',
              createdAt: now,
            },
          ]
        : [];

    const newItem: BookmarkItem = {
      id: createEntityId('bk'),
      type: payload.type,
      title,
      url: normalizedUrl,
      domain,
      summary: payload.summary,
      content: payload.content,
      personalNote: '',
      language: payload.language,
      coverAccent: pickCoverAccent(title + (normalizedUrl ?? '')),
      tags: normalizeTags(payload.tags),
      listIds: [...payload.listIds],
      favourite: section === 'favourites',
      archived: false,
      highlights,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      items: [newItem, ...prev.items],
    }));
  };

  const handleSaveClippedBookmark = (draft: SmartClipDraft, rawInput: string) => {
    const now = new Date().toISOString();
    let targetListId = draft.suggestedListId;
    let extraList: BookmarkList | null = null;

    if (!targetListId && draft.suggestedListName.trim()) {
      const existing = state.lists.find(
        (list) => list.name.toLowerCase() === draft.suggestedListName.trim().toLowerCase(),
      );
      if (existing) {
        targetListId = existing.id;
      } else {
        extraList = {
          id: createEntityId('list'),
          name: draft.suggestedListName.trim(),
          icon: '✨',
          description: 'Created by AI Knowledge Curator',
          createdAt: now,
        };
        targetListId = extraList.id;
      }
    }

    const newItem: BookmarkItem = {
      id: createEntityId('bk'),
      type: draft.type,
      title: draft.title,
      url: draft.url,
      domain: draft.domain,
      summary: draft.summary,
      content: rawInput.trim(),
      personalNote: '',
      coverAccent: pickCoverAccent(draft.title + (draft.url ?? '')),
      tags: normalizeTags(draft.tags),
      listIds: targetListId ? [targetListId] : [],
      favourite: false,
      archived: false,
      highlights: draft.highlights.map((hl) => ({
        id: createEntityId('hl'),
        quote: hl.quote,
        note: hl.note,
        color: hl.color,
        createdAt: now,
      })),
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      lists: extraList ? [...prev.lists, extraList] : prev.lists,
      items: [newItem, ...prev.items],
    }));
  };

  const handleUpdateItem = (
    itemId: string,
    patch: Partial<
      Pick<
        BookmarkItem,
        'title' | 'summary' | 'content' | 'personalNote' | 'tags' | 'listIds' | 'favourite' | 'archived'
      >
    >,
  ) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId ? { ...item, ...patch, updatedAt: now } : item,
      ),
    }));
  };

  const handleToggleFavourite = (itemId: string) => {
    const target = state.items.find((i) => i.id === itemId);
    if (target) handleUpdateItem(itemId, { favourite: !target.favourite });
  };

  const handleToggleArchive = (itemId: string) => {
    const target = state.items.find((i) => i.id === itemId);
    if (target) handleUpdateItem(itemId, { archived: !target.archived });
  };

  const handleDeleteItem = (itemId: string) => {
    setState((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== itemId),
    }));
    if (readerItemId === itemId) setReaderItemId(null);
  };

  const handleAddHighlight = (
    itemId: string,
    input: { quote: string; note: string; color: HighlightColor },
  ) => {
    const now = new Date().toISOString();
    const created: Highlight = {
      id: createEntityId('hl'),
      quote: input.quote,
      note: input.note,
      color: input.color,
      createdAt: now,
    };
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? { ...item, highlights: [created, ...item.highlights], updatedAt: now }
          : item,
      ),
    }));
  };

  const handleUpdateHighlight = (
    itemId: string,
    highlightId: string,
    patch: Partial<Pick<Highlight, 'color' | 'note'>>,
  ) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              highlights: item.highlights.map((hl) =>
                hl.id === highlightId ? { ...hl, ...patch } : hl,
              ),
              updatedAt: now,
            }
          : item,
      ),
    }));
  };

  const handleDeleteHighlight = (itemId: string, highlightId: string) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              highlights: item.highlights.filter((hl) => hl.id !== highlightId),
              updatedAt: now,
            }
          : item,
      ),
    }));
  };

  const handleCreateList = (input: { name: string; icon: string; description: string }) => {
    const created: BookmarkList = {
      id: createEntityId('list'),
      name: input.name,
      icon: input.icon,
      description: input.description,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, lists: [...prev.lists, created] }));
    setSection('list');
    setActiveListId(created.id);
  };

  const handleDeleteList = (listId: string) => {
    setState((prev) => ({
      ...prev,
      lists: prev.lists.filter((l) => l.id !== listId),
      items: prev.items.map((item) => ({
        ...item,
        listIds: item.listIds.filter((id) => id !== listId),
      })),
    }));
    if (activeListId === listId) {
      setSection('home');
      setActiveListId(null);
    }
  };

  const handleImportBookmarks = (result: NetscapeImportResult) => {
    setState((prev) => ({
      ...prev,
      lists: [...prev.lists, ...result.newLists],
      items: [...result.items, ...prev.items],
    }));
  };

  const handleExportMarkdown = (targetItems: readonly BookmarkItem[] = state.items) => {
    const md = exportHighlightsMarkdown(targetItems);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'karakeep-highlights.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const sectionHeading =
    section === 'home'
      ? 'All Bookmarks'
      : section === 'favourites'
        ? 'Favourites'
        : section === 'highlights'
          ? 'Highlights'
          : section === 'tags'
            ? 'Tags'
            : section === 'archive'
              ? 'Archive'
              : activeList
                ? `${activeList.icon} ${activeList.name}`
                : 'List';

  const displayedCount =
    section === 'highlights'
      ? allHighlights.length
      : section === 'tags'
        ? tagStats.length
        : visibleItems.length;

  const displayedUnit =
    section === 'highlights'
      ? displayedCount === 1
        ? 'highlight'
        : 'highlights'
      : section === 'tags'
        ? displayedCount === 1
          ? 'tag'
          : 'tags'
        : displayedCount === 1
          ? 'item'
          : 'items';

  const showLibraryFeed = section !== 'tags' && section !== 'highlights';

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--kk-canvas)] text-[var(--kk-text)]">
      <Sidebar
        section={section}
        activeListId={activeListId}
        lists={state.lists}
        counts={counts}
        onSelectSection={handleSelectSection}
        onCreateList={handleCreateList}
        onDeleteList={handleDeleteList}
        onOpenImportExport={() => setImportExportOpen(true)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Search & Controls Bar */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200/90 bg-white px-4 dark:border-slate-800 dark:bg-[#11131a]">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Search Box */}
          <div className="relative flex-1 max-w-2xl">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              data-testid="karakeep-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bookmarks, notes, tags, or highlights..."
              className="w-full rounded-lg border border-slate-200/90 bg-slate-50/70 py-1.5 pr-8 pl-9 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-slate-400 focus:bg-white dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-100 dark:focus:border-slate-600 dark:focus:bg-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            {/* View Mode Toggle */}
            <div className="inline-flex rounded-lg border border-slate-200/90 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                data-testid="karakeep-view-grid"
                onClick={() => setState((prev) => ({ ...prev, viewMode: 'grid' }))}
                aria-label="Masonry grid view"
                aria-pressed={state.viewMode === 'grid'}
                className={`rounded-md p-1.5 transition-colors ${
                  state.viewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                data-testid="karakeep-view-list"
                onClick={() => setState((prev) => ({ ...prev, viewMode: 'list' }))}
                aria-label="List view"
                aria-pressed={state.viewMode === 'list'}
                className={`rounded-md p-1.5 transition-colors ${
                  state.viewMode === 'list'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                <ListIcon className="h-4 w-4" />
              </button>
            </div>

            {/* Sort Selector */}
            <div className="relative hidden items-center sm:inline-flex">
              <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <select
                value={state.sortBy}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, sortBy: e.target.value as SortOrder }))
                }
                aria-label="Sort bookmarks"
                className="rounded-lg border border-slate-200/90 bg-white py-1.5 pr-2.5 pl-7 text-xs font-medium text-slate-700 outline-none hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="title">Title A–Z</option>
                <option value="highlights">Most Highlighted</option>
              </select>
            </div>

            {/* On-demand AI Knowledge Curator trigger */}
            <button
              type="button"
              data-testid="karakeep-open-ai-btn"
              onClick={() => setAiDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">AI Curator</span>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={() =>
                setState((prev) => ({
                  ...prev,
                  theme: prev.theme === 'dark' ? 'light' : 'dark',
                }))
              }
              aria-label={state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="rounded-lg border border-slate-200/90 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {state.theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {/* Sub-header & Type / Tag Filter Chips */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                {sectionHeading}
              </h1>
              <span
                data-testid="karakeep-item-count"
                className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                {displayedCount} {displayedUnit}
              </span>
              {activeTag && (
                <button
                  type="button"
                  onClick={() => setActiveTag(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950"
                >
                  <Tag className="h-3 w-3" />
                  <span>{activeTag}</span>
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {showLibraryFeed && (
              <div className="flex flex-wrap items-center gap-1">
                {TYPE_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTypeFilter(f.id)}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                      typeFilter === f.id
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Section Views */}
          {section === 'tags' ? (
            <TagsCloudView
              tagStats={tagStats}
              activeTag={activeTag}
              onSelectTag={handleClickTag}
            />
          ) : section === 'highlights' ? (
            <HighlightsView
              highlights={allHighlights}
              searchQuery={searchQuery}
              onOpenBookmark={(bookmarkId) => setReaderItemId(bookmarkId)}
              onDeleteHighlight={handleDeleteHighlight}
              onExportMarkdown={() => handleExportMarkdown(state.items)}
            />
          ) : state.viewMode === 'list' ? (
            <div className="mx-auto max-w-5xl">
              {section !== 'archive' && (
                <QuickCaptureCard
                  lists={state.lists}
                  defaultListId={activeListId}
                  compact
                  onSave={handleQuickCapture}
                />
              )}
              {visibleItems.length === 0 ? (
                <EmptyState
                  hasFilters={Boolean(searchQuery || activeTag || typeFilter !== 'all')}
                  onClearFilters={() => {
                    setSearchQuery('');
                    setActiveTag(null);
                    setTypeFilter('all');
                  }}
                />
              ) : (
                <div className="space-y-2.5">
                  {visibleItems.map((item) => (
                    <BookmarkCard
                      key={item.id}
                      item={item}
                      viewMode="list"
                      activeTag={activeTag}
                      onOpenReader={(id) => setReaderItemId(id)}
                      onToggleFavourite={handleToggleFavourite}
                      onToggleArchive={handleToggleArchive}
                      onDelete={handleDeleteItem}
                      onClickTag={handleClickTag}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="columns-1 gap-4 md:columns-2 xl:columns-3">
              {section !== 'archive' && (
                <QuickCaptureCard
                  lists={state.lists}
                  defaultListId={activeListId}
                  onSave={handleQuickCapture}
                />
              )}
              {visibleItems.map((item) => (
                <BookmarkCard
                  key={item.id}
                  item={item}
                  viewMode="grid"
                  activeTag={activeTag}
                  onOpenReader={(id) => setReaderItemId(id)}
                  onToggleFavourite={handleToggleFavourite}
                  onToggleArchive={handleToggleArchive}
                  onDelete={handleDeleteItem}
                  onClickTag={handleClickTag}
                />
              ))}
              {visibleItems.length === 0 && (
                <div className="break-inside-avoid">
                  <EmptyState
                    hasFilters={Boolean(searchQuery || activeTag || typeFilter !== 'all')}
                    onClearFilters={() => {
                      setSearchQuery('');
                      setActiveTag(null);
                      setTypeFilter('all');
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Distraction-Free Reader & Highlighter Drawer */}
      {readerItem && (
        <ReaderDrawer
          item={readerItem}
          lists={state.lists}
          onClose={() => setReaderItemId(null)}
          onUpdateItem={handleUpdateItem}
          onAddHighlight={handleAddHighlight}
          onUpdateHighlight={handleUpdateHighlight}
          onDeleteHighlight={handleDeleteHighlight}
          onDeleteItem={handleDeleteItem}
          onExportItemHighlights={(target) => handleExportMarkdown([target])}
        />
      )}

      {/* On-demand AI Knowledge Curator Drawer */}
      <AiCuratorDrawer
        open={aiDrawerOpen}
        items={state.items}
        lists={state.lists}
        existingTags={tagStats.map((s) => s.tag)}
        onClose={() => setAiDrawerOpen(false)}
        onSaveClippedBookmark={handleSaveClippedBookmark}
        onOpenBookmark={(bookmarkId) => setReaderItemId(bookmarkId)}
      />

      {/* Import & Export Modal */}
      <ImportExportModal
        open={importExportOpen}
        state={state}
        onClose={() => setImportExportOpen(false)}
        onImportBookmarks={handleImportBookmarks}
        onRestoreWorkspace={(restored) => setState(restored)}
        onResetStarter={() => setState(resetKarakeepState())}
      />
    </div>
  );
}

function EmptyState({
  hasFilters,
  onClearFilters,
}: {
  readonly hasFilters: boolean;
  readonly onClearFilters: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-10 text-center dark:border-slate-700 dark:bg-slate-900/40">
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
        {hasFilters ? 'No bookmarks match your current search or filter' : 'Nothing saved here yet'}
      </p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {hasFilters
          ? 'Try clearing your search query, tag filter, or item type filter.'
          : 'Capture a link, note, code snippet, or reading highlight above.'}
      </p>
      {hasFilters && (
        <button
          type="button"
          onClick={onClearFilters}
          className="mt-3 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}

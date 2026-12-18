import { describe, expect, it } from 'vitest';
import { createStarterKarakeepState } from '../starterData';
import {
  collectAllHighlights,
  collectTagStats,
  exportHighlightsMarkdown,
  exportNetscapeBookmarksHtml,
  exportWorkspaceJson,
  filterAndSortBookmarks,
  importNetscapeBookmarksHtml,
  parseWorkspaceJson,
} from '../utils';

describe('Karakeep library domain utilities', () => {
  it('seeds 12 curated starter items across 4 lists covering all 4 item types', () => {
    const state = createStarterKarakeepState();
    expect(state.items).toHaveLength(12);
    expect(state.lists).toHaveLength(4);

    const types = new Set(state.items.map((item) => item.type));
    expect(types).toEqual(new Set(['link', 'note', 'snippet', 'highlight']));

    const highlights = collectAllHighlights(state.items);
    expect(highlights.length).toBeGreaterThanOrEqual(8);
  });

  it('filters by full-text search across title, domain, tags, and highlight notes', () => {
    const state = createStarterKarakeepState();

    // Matches highlight note ("zero loading spinners")
    const byHighlightNote = filterAndSortBookmarks(state.items, {
      section: 'home',
      searchQuery: 'zero loading spinners',
    });
    expect(byHighlightNote.map((i) => i.id)).toEqual(['bk-local-first']);

    // Matches domain
    const byDomain = filterAndSortBookmarks(state.items, {
      section: 'home',
      searchQuery: 'practicaltypography.com',
    });
    expect(byDomain.map((i) => i.id)).toEqual(['bk-editorial-typo']);

    // Matches tag + keyword combination
    const byTagAndType = filterAndSortBookmarks(state.items, {
      section: 'home',
      activeTag: 'local-first',
      typeFilter: 'link',
    });
    expect(byTagAndType.map((i) => i.id)).toEqual(['bk-local-first', 'bk-sqlite-wasm']);
  });

  it('isolates archived items, filters favourites/lists, and sorts by highlights count', () => {
    const state = createStarterKarakeepState();
    const withArchived = state.items.map((item) =>
      item.id === 'bk-tufte-density' ? { ...item, archived: true } : item,
    );

    const homeItems = filterAndSortBookmarks(withArchived, { section: 'home' });
    expect(homeItems).toHaveLength(11);
    expect(homeItems.some((i) => i.id === 'bk-tufte-density')).toBe(false);

    const archivedItems = filterAndSortBookmarks(withArchived, { section: 'archive' });
    expect(archivedItems.map((i) => i.id)).toEqual(['bk-tufte-density']);

    const favs = filterAndSortBookmarks(state.items, { section: 'favourites' });
    expect(favs.length).toBeGreaterThanOrEqual(3);
    expect(favs.every((i) => i.favourite)).toBe(true);

    const byHighlights = filterAndSortBookmarks(state.items, {
      section: 'home',
      sortBy: 'highlights',
    });
    expect(byHighlights[0].highlights.length).toBeGreaterThanOrEqual(2);
  });

  it('aggregates tag cloud frequencies excluding archived items by default', () => {
    const state = createStarterKarakeepState();
    const stats = collectTagStats(state.items);
    expect(stats.length).toBeGreaterThan(15);
    expect(stats[0].count).toBeGreaterThanOrEqual(stats[stats.length - 1].count);

    const withAllArchived = state.items.map((i) => ({ ...i, archived: true }));
    expect(collectTagStats(withAllArchived)).toEqual([]);
    expect(collectTagStats(withAllArchived, true).length).toBeGreaterThan(0);
  });

  it('exports valid Netscape Bookmark HTML preserving folders, tags, and descriptions', () => {
    const state = createStarterKarakeepState();
    const html = exportNetscapeBookmarksHtml(state.items, state.lists);

    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>');
    expect(html).toContain('<H3');
    expect(html).toContain('Reading Queue</H3>');
    expect(html).toContain('HREF="https://www.inkandswitch.com/local-first/"');
    expect(html).toContain('TAGS="local-first,architecture,crdt,ownership"');
    expect(html).toContain('<DD>');
  });

  it('imports Netscape Bookmark HTML folders into lists, preserves tags, and skips duplicate URLs', () => {
    const state = createStarterKarakeepState();
    const sampleHtml = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
  <DT><H3 ADD_DATE="1710000000">Research Papers</H3>
  <DL><p>
    <DT><A HREF="https://www.inkandswitch.com/local-first/" ADD_DATE="1710000100" TAGS="dup">Local-First Duplicate</A>
    <DT><A HREF="https://web.dev/articles/css-container-queries" ADD_DATE="1710000200" TAGS="css,responsive,design">CSS Container Queries Guide</A>
    <DD>Component-driven responsive layouts without viewport media queries.
  </DL><p>
  <DT><H3 ADD_DATE="1710000300">Reading Queue</H3>
  <DL><p>
    <DT><A HREF="https://paulgraham.com/read.html" ADD_DATE="1710000400" TAGS="reading,writing">The Need to Read</A>
  </DL><p>
</DL><p>`;

    const result = importNetscapeBookmarksHtml(sampleHtml, state.items, state.lists);
    expect(result.skippedDuplicates).toBe(1);
    expect(result.items).toHaveLength(2);
    expect(result.newLists).toHaveLength(1);
    expect(result.newLists[0].name).toBe('Research Papers');

    const cssItem = result.items.find((i) => i.domain === 'web.dev');
    expect(cssItem).toBeDefined();
    expect(cssItem?.tags).toEqual(['css', 'responsive', 'design']);
    expect(cssItem?.summary).toContain('Component-driven responsive layouts');
    expect(cssItem?.listIds).toEqual([result.newLists[0].id]);

    const pgItem = result.items.find((i) => i.domain === 'paulgraham.com');
    expect(pgItem?.listIds).toEqual(['list-reading']);
  });

  it('exports reading highlights grouped by source article in clean Markdown', () => {
    const state = createStarterKarakeepState();
    const md = exportHighlightsMarkdown(state.items);

    expect(md).toContain('# Karakeep Reading Highlights');
    expect(md).toContain('## Local-First Software: You Own Your Data, in Spite of the Cloud');
    expect(md).toContain('Source: https://www.inkandswitch.com/local-first/');
    expect(md).toContain('> reading and writing should take single-digit milliseconds');
    expect(md).toContain('— [Yellow] Core UX metric: zero loading spinners on everyday edits.');
  });

  it('round-trips full workspace JSON backup and rejects malformed backups', () => {
    const state = createStarterKarakeepState();
    const serialized = exportWorkspaceJson(state);
    const restored = parseWorkspaceJson(serialized);

    expect(restored).not.toBeNull();
    expect(restored?.items).toHaveLength(state.items.length);
    expect(restored?.lists).toHaveLength(state.lists.length);
    expect(restored?.items[0].highlights).toHaveLength(state.items[0].highlights.length);

    expect(parseWorkspaceJson('{invalid')).toBeNull();
    expect(parseWorkspaceJson('[]')).toBeNull();
    expect(parseWorkspaceJson('{"items":"bad"}')).toBeNull();
  });
});

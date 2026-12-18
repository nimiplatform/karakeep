export type BookmarkType = 'link' | 'note' | 'snippet' | 'highlight';

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

export type CoverAccent = 'slate' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'cyan' | 'violet';

export type ViewMode = 'grid' | 'list';

export type SortOrder = 'newest' | 'oldest' | 'title' | 'highlights';

export type ThemeMode = 'light' | 'dark';

export type KarakeepNavSection =
  | 'home'
  | 'favourites'
  | 'highlights'
  | 'tags'
  | 'archive'
  | 'list';

export interface Highlight {
  readonly id: string;
  readonly quote: string;
  readonly note: string;
  readonly color: HighlightColor;
  readonly createdAt: string;
}

export interface BookmarkItem {
  readonly id: string;
  readonly type: BookmarkType;
  readonly title: string;
  readonly url?: string;
  readonly domain?: string;
  readonly summary: string;
  readonly content: string;
  readonly personalNote: string;
  readonly language?: string;
  readonly coverAccent?: CoverAccent;
  readonly tags: readonly string[];
  readonly listIds: readonly string[];
  readonly favourite: boolean;
  readonly archived: boolean;
  readonly highlights: readonly Highlight[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface BookmarkList {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly description: string;
  readonly createdAt: string;
}

export interface KarakeepState {
  readonly version: 1;
  readonly items: readonly BookmarkItem[];
  readonly lists: readonly BookmarkList[];
  readonly viewMode: ViewMode;
  readonly sortBy: SortOrder;
  readonly theme: ThemeMode;
}

export interface EnrichedHighlight extends Highlight {
  readonly bookmarkId: string;
  readonly bookmarkTitle: string;
  readonly bookmarkUrl?: string;
  readonly bookmarkDomain?: string;
  readonly bookmarkTags: readonly string[];
}

export interface TagStat {
  readonly tag: string;
  readonly count: number;
}

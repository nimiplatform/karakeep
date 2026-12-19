import React from 'react';
import {
  Archive,
  Bookmark,
  FolderOpen,
  Hash,
  LogOut,
  RefreshCw,
  Server,
  Star,
} from 'lucide-react';
import type {
  ConnectedKarakeepSession,
  KarakeepList,
  KarakeepTag,
} from '@/core/karakeep-types';
import { KarakeepMark } from './KarakeepMark';

export type SidebarFilter =
  | { readonly kind: 'all' }
  | { readonly kind: 'favourites' }
  | { readonly kind: 'archived' }
  | { readonly kind: 'list'; readonly list: KarakeepList }
  | { readonly kind: 'tag'; readonly tag: KarakeepTag };

interface SidebarProps {
  readonly session: ConnectedKarakeepSession;
  readonly filter: SidebarFilter;
  readonly lists: readonly KarakeepList[];
  readonly tags: readonly KarakeepTag[];
  readonly onSelectFilter: (next: SidebarFilter) => void;
  readonly onSwitchServer: () => void;
  readonly onDisconnect: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  session,
  filter,
  lists,
  tags,
  onSelectFilter,
  onSwitchServer,
  onDisconnect,
}) => {
  const navBtnClass = (active: boolean) =>
    `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors ${
      active
        ? 'bg-[var(--kk-accent-soft)] text-[var(--kk-text)] ring-1 ring-inset ring-[var(--kk-accent-border)]'
        : 'text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]'
    }`;

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-[var(--kk-border)] bg-[var(--kk-surface)]">
      <div className="border-b border-[var(--kk-border)] px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--kk-accent-soft)] text-[var(--kk-accent)]">
            <KarakeepMark className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-[var(--kk-text)]">Karakeep</div>
            <div className="flex items-center gap-1 truncate text-[11px] text-[var(--kk-text-muted)]">
              <Server className="h-3 w-3 shrink-0" />
              <span className="truncate" title={session.serverUrl}>
                {session.serverLabel}
              </span>
            </div>
          </div>
        </div>
        <div className="mt-2 truncate text-xs text-[var(--kk-text-muted)]">
          Signed in as <span className="font-medium text-[var(--kk-text)]">{session.userName}</span>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3.5" aria-label="Bookmark filters">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onSelectFilter({ kind: 'all' })}
            className={navBtnClass(filter.kind === 'all')}
          >
            <Bookmark className="h-4 w-4 shrink-0" />
            <span>All Bookmarks</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectFilter({ kind: 'favourites' })}
            className={navBtnClass(filter.kind === 'favourites')}
          >
            <Star className="h-4 w-4 shrink-0" />
            <span>Favourites</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectFilter({ kind: 'archived' })}
            className={navBtnClass(filter.kind === 'archived')}
          >
            <Archive className="h-4 w-4 shrink-0" />
            <span>Archived</span>
          </button>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--kk-text-muted)]">
            <span className="flex items-center gap-1.5">
              <FolderOpen className="h-3.5 w-3.5" />
              Lists
            </span>
            <span>{lists.length}</span>
          </div>
          {lists.length === 0 ? (
            <p className="px-2.5 py-1 text-xs text-[var(--kk-text-muted)]/75">
              No lists on server
            </p>
          ) : (
            <div className="space-y-0.5">
              {lists.map((list) => {
                const active = filter.kind === 'list' && filter.list.id === list.id;
                return (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => onSelectFilter({ kind: 'list', list })}
                    className={navBtnClass(active)}
                  >
                    <span className="w-4 shrink-0 text-center text-sm" aria-hidden="true">
                      {list.icon || '📁'}
                    </span>
                    <span className="truncate">{list.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--kk-text-muted)]">
            <span className="flex items-center gap-1.5">
              <Hash className="h-3.5 w-3.5" />
              Tags
            </span>
            <span>{tags.length}</span>
          </div>
          {tags.length === 0 ? (
            <p className="px-2.5 py-1 text-xs text-[var(--kk-text-muted)]/75">
              No tags on server
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 px-1.5">
              {tags.slice(0, 40).map((tag) => {
                const active = filter.kind === 'tag' && filter.tag.id === tag.id;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => onSelectFilter({ kind: 'tag', tag })}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                      active
                        ? 'border-[var(--kk-accent)] bg-[var(--kk-accent-soft)] font-semibold text-[var(--kk-text)]'
                        : 'border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] text-[var(--kk-text-muted)] hover:border-[var(--kk-border-strong)] hover:text-[var(--kk-text)]'
                    }`}
                  >
                    <span className="max-w-[130px] truncate">#{tag.name}</span>
                    <span className="text-[10px] opacity-75">{tag.numBookmarks}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>

      <div className="flex items-center gap-2 border-t border-[var(--kk-border)] p-3">
        <button
          type="button"
          onClick={onSwitchServer}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-surface-muted)] px-2.5 py-1.5 text-xs font-medium text-[var(--kk-text)] hover:bg-[var(--kk-surface-hover)]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Switch Server
        </button>
        <button
          type="button"
          onClick={onDisconnect}
          aria-label="Disconnect Karakeep server"
          title="Disconnect and remove saved server credentials"
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/30 bg-[var(--kk-rose-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--kk-rose)] hover:opacity-90"
        >
          <LogOut className="h-3.5 w-3.5" />
          Disconnect
        </button>
      </div>
    </aside>
  );
};

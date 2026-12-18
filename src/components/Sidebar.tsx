import React, { useState } from 'react';
import {
  Archive,
  Download,
  Highlighter,
  Home,
  Plus,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { BookmarkList, KarakeepNavSection } from '../karakeep/types';
import { KarakeepMark } from './KarakeepMark';

const LIST_EMOJI_CHOICES = ['📁', '📚', '⚙️', '🎨', '🧠', '🔬', '💡', '🔖', '📝', '🚀'];

export interface SidebarProps {
  readonly section: KarakeepNavSection;
  readonly activeListId: string | null;
  readonly lists: readonly BookmarkList[];
  readonly counts: {
    readonly home: number;
    readonly favourites: number;
    readonly highlights: number;
    readonly tags: number;
    readonly archive: number;
    readonly byListId: ReadonlyMap<string, number>;
  };
  readonly onSelectSection: (section: KarakeepNavSection, listId?: string | null) => void;
  readonly onCreateList: (input: { name: string; icon: string; description: string }) => void;
  readonly onDeleteList: (listId: string) => void;
  readonly onOpenImportExport: () => void;
  readonly mobileOpen: boolean;
  readonly onCloseMobile: () => void;
}

export function Sidebar({
  section,
  activeListId,
  lists,
  counts,
  onSelectSection,
  onCreateList,
  onDeleteList,
  onOpenImportExport,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListIcon, setNewListIcon] = useState('📁');

  const handleSubmitNewList = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) return;
    onCreateList({ name: trimmed, icon: newListIcon, description: '' });
    setNewListName('');
    setNewListIcon('📁');
    setCreatingList(false);
  };

  const navButtonClass = (active: boolean) =>
    `group flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
      active
        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/80'
    }`;

  const badgeClass = (active: boolean) =>
    `rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
      active
        ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
    }`;

  const content = (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#11131a]">
      {/* Brand Header */}
      <div className="flex h-14 items-center justify-between border-b border-slate-200/80 px-4 dark:border-slate-800/90">
        <button
          type="button"
          onClick={() => {
            onSelectSection('home');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-slate-900 transition-opacity hover:opacity-80 dark:text-white"
        >
          <KarakeepMark className="h-6 w-6" />
          <span className="text-[17px] font-bold tracking-tight">karakeep</span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Library navigation">
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => {
              onSelectSection('home');
              onCloseMobile();
            }}
            className={navButtonClass(section === 'home')}
          >
            <span className="flex items-center gap-2.5">
              <Home className="h-4 w-4" />
              <span>Home</span>
            </span>
            <span className={badgeClass(section === 'home')}>{counts.home}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectSection('favourites');
              onCloseMobile();
            }}
            className={navButtonClass(section === 'favourites')}
          >
            <span className="flex items-center gap-2.5">
              <Star className="h-4 w-4" />
              <span>Favourites</span>
            </span>
            <span className={badgeClass(section === 'favourites')}>{counts.favourites}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectSection('highlights');
              onCloseMobile();
            }}
            className={navButtonClass(section === 'highlights')}
          >
            <span className="flex items-center gap-2.5">
              <Highlighter className="h-4 w-4" />
              <span>Highlights</span>
            </span>
            <span className={badgeClass(section === 'highlights')}>{counts.highlights}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectSection('tags');
              onCloseMobile();
            }}
            className={navButtonClass(section === 'tags')}
          >
            <span className="flex items-center gap-2.5">
              <Tag className="h-4 w-4" />
              <span>Tags</span>
            </span>
            <span className={badgeClass(section === 'tags')}>{counts.tags}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectSection('archive');
              onCloseMobile();
            }}
            className={navButtonClass(section === 'archive')}
          >
            <span className="flex items-center gap-2.5">
              <Archive className="h-4 w-4" />
              <span>Archive</span>
            </span>
            <span className={badgeClass(section === 'archive')}>{counts.archive}</span>
          </button>
        </div>

        {/* Lists Section */}
        <div className="mt-6">
          <div className="mb-1.5 flex items-center justify-between px-2.5">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              Lists
            </span>
            <button
              type="button"
              onClick={() => setCreatingList((prev) => !prev)}
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              aria-label="Create new list"
              title="New list"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {creatingList && (
            <form
              onSubmit={handleSubmitNewList}
              className="mb-2 rounded-lg border border-slate-200 bg-slate-50/80 p-2 dark:border-slate-700 dark:bg-slate-900/70"
            >
              <div className="mb-1.5 flex flex-wrap gap-1">
                {LIST_EMOJI_CHOICES.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setNewListIcon(emoji)}
                    className={`rounded px-1 py-0.5 text-sm ${
                      newListIcon === emoji
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="List name..."
                maxLength={48}
                autoFocus
                className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <div className="mt-1.5 flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setCreatingList(false)}
                  className="rounded px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="space-y-0.5">
            {lists.map((list) => {
              const isActive = section === 'list' && activeListId === list.id;
              const count = counts.byListId.get(list.id) ?? 0;
              return (
                <div key={list.id} className="group relative flex items-center">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSection('list', list.id);
                      onCloseMobile();
                    }}
                    className={navButtonClass(isActive)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="text-sm leading-none" aria-hidden="true">
                        {list.icon}
                      </span>
                      <span className="truncate">{list.name}</span>
                    </span>
                    <span className={`${badgeClass(isActive)} group-hover:mr-5`}>{count}</span>
                  </button>
                  {lists.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteList(list.id);
                      }}
                      className="absolute right-1.5 hidden rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 group-hover:inline-flex dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                      aria-label={`Delete list ${list.name}`}
                      title={`Delete ${list.name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Footer Utilities */}
      <div className="border-t border-slate-200/80 p-3 dark:border-slate-800/90">
        <button
          type="button"
          onClick={() => {
            onOpenImportExport();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2 rounded-lg border border-slate-200/90 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Import &amp; Export</span>
        </button>
        <div className="mt-2.5 flex items-center justify-between px-1 text-[11px] text-slate-400 dark:text-slate-500">
          <span>Karakeep v0.36.0</span>
          <span>Local-first</span>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full lg:block">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}

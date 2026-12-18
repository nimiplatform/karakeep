import React, { useMemo, useState } from 'react';
import { Search, Tag } from 'lucide-react';
import type { TagStat } from '../karakeep/types';

export interface TagsCloudViewProps {
  readonly tagStats: readonly TagStat[];
  readonly activeTag: string | null;
  readonly onSelectTag: (tag: string) => void;
}

export function TagsCloudView({
  tagStats,
  activeTag,
  onSelectTag,
}: TagsCloudViewProps) {
  const [filterText, setFilterText] = useState('');

  const filtered = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    if (!needle) return tagStats;
    return tagStats.filter((stat) => stat.tag.includes(needle));
  }, [tagStats, filterText]);

  const maxCount = Math.max(1, ...tagStats.map((s) => s.count));

  return (
    <section className="mx-auto max-w-4xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Tag Cloud
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click any tag to filter your saved bookmarks, notes, snippets, and highlights.
          </p>
        </div>

        <div className="relative w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter tags..."
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 outline-none focus:border-slate-400 dark:border-slate-800 dark:bg-[#14171f] dark:text-slate-100"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
          No tags match “{filterText}”.
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-[#14171f]">
          <div className="flex flex-wrap items-center gap-2.5">
            {filtered.map((stat) => {
              const weight = stat.count / maxCount;
              const sizeClass =
                weight >= 0.75
                  ? 'px-4 py-2 text-sm font-semibold'
                  : weight >= 0.45
                    ? 'px-3.5 py-1.5 text-[13px] font-medium'
                    : 'px-3 py-1 text-xs font-medium';
              const isSelected = activeTag === stat.tag;
              return (
                <button
                  key={stat.tag}
                  type="button"
                  onClick={() => onSelectTag(stat.tag)}
                  className={`inline-flex items-center gap-2 rounded-full border transition-all ${sizeClass} ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                      : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-400 hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Tag className="h-3 w-3 opacity-60" />
                  <span>{stat.tag}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                      isSelected
                        ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                        : 'bg-white text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {stat.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

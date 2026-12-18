import React, { useState } from 'react';
import {
  Check,
  Download,
  FileCode2,
  FileJson,
  FileText,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import type { KarakeepState } from '../karakeep/types';
import {
  exportHighlightsMarkdown,
  exportNetscapeBookmarksHtml,
  exportWorkspaceJson,
  importNetscapeBookmarksHtml,
  parseWorkspaceJson,
} from '../karakeep/utils';

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface ImportExportModalProps {
  readonly open: boolean;
  readonly state: KarakeepState;
  readonly onClose: () => void;
  readonly onImportBookmarks: (result: ReturnType<typeof importNetscapeBookmarksHtml>) => void;
  readonly onRestoreWorkspace: (nextState: KarakeepState) => void;
  readonly onResetStarter: () => void;
}

export function ImportExportModal({
  open,
  state,
  onClose,
  onImportBookmarks,
  onRestoreWorkspace,
  onResetStarter,
}: ImportExportModalProps) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!open) return null;

  const handleNetscapeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const result = importNetscapeBookmarksHtml(text, state.items, state.lists);
      if (result.items.length === 0 && result.skippedDuplicates === 0) {
        setErrorMessage('No valid Netscape HTML bookmarks were found in that file.');
        return;
      }
      onImportBookmarks(result);
      setStatusMessage(
        `Imported ${result.items.length} bookmark${result.items.length === 1 ? '' : 's'}${
          result.newLists.length > 0 ? ` and ${result.newLists.length} folder list(s)` : ''
        }${result.skippedDuplicates > 0 ? ` (${result.skippedDuplicates} duplicates skipped)` : ''}.`,
      );
    } catch {
      setErrorMessage('Could not read the selected HTML file.');
    }
  };

  const handleJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const restored = parseWorkspaceJson(text);
      if (!restored) {
        setErrorMessage('Invalid Karakeep JSON backup file.');
        return;
      }
      onRestoreWorkspace(restored);
      setStatusMessage(
        `Restored workspace with ${restored.items.length} items across ${restored.lists.length} lists.`,
      );
    } catch {
      setErrorMessage('Could not parse the selected JSON backup file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Import and Export Library"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#14171f]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Import &amp; Export Library
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Open formats with zero lock-in — Netscape HTML, Markdown, and JSON.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {statusMessage && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            <Check className="h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {errorMessage}
          </div>
        )}

        <div className="space-y-3">
          {/* Netscape HTML */}
          <div className="rounded-xl border border-slate-200/90 p-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              <FileCode2 className="h-4 w-4 text-indigo-500" />
              <span>Netscape Bookmark HTML</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Compatible with Chrome, Firefox, Safari, Raindrop, and Karakeep self-hosted exports.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950">
                <Upload className="h-3.5 w-3.5" />
                <span>Import bookmarks.html</span>
                <input
                  type="file"
                  accept=".html,.htm,text/html"
                  onChange={(e) => void handleNetscapeFile(e)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const html = exportNetscapeBookmarksHtml(state.items, state.lists);
                  triggerFileDownload('karakeep-bookmarks.html', html, 'text/html;charset=utf-8');
                  setStatusMessage('Exported karakeep-bookmarks.html.');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export HTML</span>
              </button>
            </div>
          </div>

          {/* Markdown Highlights */}
          <div className="rounded-xl border border-slate-200/90 p-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              <FileText className="h-4 w-4 text-amber-500" />
              <span>Markdown Reading Highlights</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Export all colored highlights and annotations grouped by source article into Obsidian or Notion.
            </p>
            <div className="mt-3">
              <button
                type="button"
                onClick={() => {
                  const md = exportHighlightsMarkdown(state.items);
                  triggerFileDownload('karakeep-highlights.md', md, 'text/markdown;charset=utf-8');
                  setStatusMessage('Exported karakeep-highlights.md.');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Highlights (.md)</span>
              </button>
            </div>
          </div>

          {/* Full JSON Workspace */}
          <div className="rounded-xl border border-slate-200/90 p-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              <FileJson className="h-4 w-4 text-emerald-500" />
              <span>Full Workspace JSON Backup</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Lossless snapshot of all items, lists, tags, personal notes, and reading highlights.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const json = exportWorkspaceJson(state);
                  triggerFileDownload('karakeep-workspace.json', json, 'application/json;charset=utf-8');
                  setStatusMessage('Exported karakeep-workspace.json.');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Backup JSON</span>
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                <span>Restore JSON</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleJsonFile(e)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  onResetStarter();
                  setStatusMessage('Reset library to the 12 curated starter items.');
                }}
                className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Starter</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

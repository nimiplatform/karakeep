import React, { useEffect, useRef, useState } from 'react';
import { FileText, Link2, Loader2, Plus } from 'lucide-react';
import { createLinkBookmark, createTextBookmark } from '@/core/karakeep-api';
import type { ConnectedKarakeepSession, KarakeepBookmark } from '@/core/karakeep-types';

interface QuickAddBarProps {
  readonly session: ConnectedKarakeepSession;
  readonly onCreated: (bookmark: KarakeepBookmark) => void;
}

export const QuickAddBar: React.FC<QuickAddBarProps> = ({ session, onCreated }) => {
  const [mode, setMode] = useState<'link' | 'text'>('link');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [showOptional, setShowOptional] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const sessionKey = `${session.serverOrigin}::${session.userId}::${session.connectionId ?? session.connectedAt}`;
  const latestSessionKeyRef = useRef(sessionKey);
  const previousLibraryKeyRef = useRef(`${session.serverOrigin}::${session.userId}`);

  useEffect(() => {
    latestSessionKeyRef.current = sessionKey;
    const nextLibraryKey = `${session.serverOrigin}::${session.userId}`;
    if (previousLibraryKeyRef.current !== nextLibraryKey) {
      previousLibraryKeyRef.current = nextLibraryKey;
      setUrl('');
      setText('');
      setTitle('');
      setNote('');
      setShowOptional(false);
      setError(null);
    }
  }, [sessionKey, session.serverOrigin, session.userId]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    const capturedSessionKey = sessionKey;
    setError(null);
    setSubmitting(true);
    try {
      let created: KarakeepBookmark;
      if (mode === 'link') {
        const cleanUrl = url.trim();
        let parsed: URL;
        try {
          parsed = new URL(cleanUrl);
        } catch {
          throw new Error('Enter a valid http:// or https:// URL.');
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('Only http:// and https:// URLs can be saved.');
        }
        created = await createLinkBookmark(session, {
          url: parsed.toString(),
          title: title.trim() || undefined,
          note: note.trim() || undefined,
        });
        if (latestSessionKeyRef.current === capturedSessionKey) {
          setUrl('');
        }
      } else {
        const cleanText = text.trim();
        if (!cleanText) {
          throw new Error('Enter note text to save to your Karakeep server.');
        }
        created = await createTextBookmark(session, {
          text: cleanText,
          title: title.trim() || undefined,
          note: note.trim() || undefined,
        });
        if (latestSessionKeyRef.current === capturedSessionKey) {
          setText('');
        }
      }
      if (latestSessionKeyRef.current !== capturedSessionKey) {
        return;
      }
      setTitle('');
      setNote('');
      setShowOptional(false);
      onCreated(created);
    } catch (err) {
      if (latestSessionKeyRef.current === capturedSessionKey) {
        setError(err instanceof Error ? err.message : 'Failed to save bookmark.');
      }
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--kk-border)] bg-[var(--kk-surface)] p-3.5 shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-[var(--kk-surface-muted)] p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode('link');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              mode === 'link'
                ? 'bg-[var(--kk-surface)] text-[var(--kk-text)] shadow-sm'
                : 'text-[var(--kk-text-muted)] hover:text-[var(--kk-text)]'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            Save Link
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('text');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              mode === 'text'
                ? 'bg-[var(--kk-surface)] text-[var(--kk-text)] shadow-sm'
                : 'text-[var(--kk-text-muted)] hover:text-[var(--kk-text)]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Save Note
          </button>
        </div>

        {mode === 'link' ? (
          <input
            type="url"
            required
            aria-label="Bookmark URL"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/article-to-save"
            className="min-w-[220px] flex-1 rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-bg-elevated)] px-3 py-1.5 text-sm text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
          />
        ) : (
          <input
            type="text"
            required
            aria-label="Note text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Capture a quick note directly to your Karakeep server..."
            className="min-w-[220px] flex-1 rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-bg-elevated)] px-3 py-1.5 text-sm text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
          />
        )}

        <button
          type="button"
          onClick={() => setShowOptional((prev) => !prev)}
          className="rounded-lg border border-[var(--kk-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]"
        >
          {showOptional ? 'Less' : 'Title & Note'}
        </button>

        <button
          type="submit"
          disabled={submitting || (mode === 'link' ? !url.trim() : !text.trim())}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--kk-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--kk-accent-hover)] disabled:opacity-50"
        >
          {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          Save to Server
        </button>
      </div>

      {showOptional && (
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            aria-label="Optional title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Custom title (optional)"
            className="rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-bg-elevated)] px-3 py-1.5 text-xs text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
          />
          <input
            type="text"
            aria-label="Optional personal note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Personal note (optional)"
            className="rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-bg-elevated)] px-3 py-1.5 text-xs text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
          />
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 mb-0 text-xs text-[var(--kk-rose)]">
          {error}
        </p>
      )}
    </form>
  );
};

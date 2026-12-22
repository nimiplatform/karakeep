import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { getKarakeepHostBridge } from '@/core/karakeep-api';
import type {
  ConnectedKarakeepSession,
  KarakeepReconnectHint,
  VerifiedKarakeepTestResult,
} from '@/core/karakeep-types';
import { KarakeepMark } from './KarakeepMark';

interface ConnectServerViewProps {
  readonly initialServerUrl?: string;
  readonly reconnectHint?: KarakeepReconnectHint | null;
  readonly onConnected: (session: ConnectedKarakeepSession) => void;
  readonly onCancelSwitch?: () => void;
}

function formatReconnectNotice(hint: KarakeepReconnectHint): string {
  switch (hint.reason) {
    case 'legacy-plaintext-purged':
      return 'A previously stored unencrypted API key was removed for security. Re-enter your Bearer API key to reconnect.';
    case 'encryption-unavailable':
      return 'Your saved API key could not be decrypted because OS credential encryption is unavailable. Re-enter your Bearer API key to connect for this session.';
    case 'session-only-reconnect':
      return 'Your previous connection was session-only (API key was not saved to disk). Re-enter your Bearer API key to reconnect.';
  }
}

export const ConnectServerView: React.FC<ConnectServerViewProps> = ({
  initialServerUrl = '',
  reconnectHint = null,
  onConnected,
  onCancelSwitch,
}) => {
  const [serverUrl, setServerUrl] = useState(initialServerUrl);
  const [apiKey, setApiKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [verified, setVerified] = useState<VerifiedKarakeepTestResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleTestConnection = async () => {
    setErrorMessage(null);
    setVerified(null);
    setTesting(true);
    try {
      const trimmedUrl = serverUrl.trim();
      const trimmedKey = apiKey.trim();
      if (!trimmedUrl) {
        throw new Error('Enter your Karakeep server URL (for example http://192.168.1.50:3000).');
      }
      if (!trimmedKey) {
        throw new Error('Enter your Karakeep Bearer API key (from Settings → API Keys).');
      }
      const host = getKarakeepHostBridge();
      if (!host) {
        throw new Error(
          'Karakeep Companion requires the native Nimi Desktop host proxy to connect safely to your Karakeep server.',
        );
      }
      const result = await host.testConnection({
        serverUrl: trimmedUrl,
        apiKey: trimmedKey,
      });
      setServerUrl(result.serverUrl);
      setVerified(result);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to verify Karakeep server connection.',
      );
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setConnecting(true);
    try {
      const trimmedUrl = serverUrl.trim();
      const trimmedKey = apiKey.trim();
      if (!trimmedUrl) {
        throw new Error('Enter your Karakeep server URL (for example http://192.168.1.50:3000).');
      }
      if (!trimmedKey) {
        throw new Error('Enter your Karakeep Bearer API key (from Settings → API Keys).');
      }
      const host = getKarakeepHostBridge();
      if (!host) {
        throw new Error(
          'Karakeep Companion requires the native Nimi Desktop host proxy to save your server connection.',
        );
      }
      const saved = await host.connect({
        serverUrl: trimmedUrl,
        apiKey: trimmedKey,
      });
      setApiKey('');
      onConnected(saved);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to connect to Karakeep server.',
      );
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-[var(--kk-border)] bg-[var(--kk-surface)] p-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--kk-border)] bg-[var(--kk-surface-muted)] text-[var(--kk-accent)]">
              <KarakeepMark className="h-7 w-7" />
            </div>
            <div>
              <h1 className="m-0 text-xl font-bold tracking-tight text-[var(--kk-text)]">
                Connect to Your Karakeep Server
              </h1>
              <p className="mt-1 text-sm text-[var(--kk-text-muted)]">
                Real Karakeep (Hoarder) REST API Companion — bring your own LAN or HTTPS instance.
              </p>
            </div>
          </div>
          {onCancelSwitch && (
            <button
              type="button"
              onClick={onCancelSwitch}
              className="rounded-lg border border-[var(--kk-border)] px-3 py-1.5 text-xs font-medium text-[var(--kk-text-muted)] hover:bg-[var(--kk-surface-hover)] hover:text-[var(--kk-text)]"
            >
              Back
            </button>
          )}
        </div>

        <form onSubmit={handleConnect} className="mt-6 flex flex-col gap-4">
          {reconnectHint && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-[var(--kk-amber-soft)] px-3.5 py-2.5 text-xs text-[var(--kk-amber)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formatReconnectNotice(reconnectHint)}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="kk-server-url"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--kk-text-muted)]"
            >
              Karakeep Server URL
            </label>
            <div className="relative mt-1.5">
              <Server className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--kk-text-muted)]" />
              <input
                id="kk-server-url"
                type="url"
                required
                value={serverUrl}
                onChange={(e) => {
                  setServerUrl(e.target.value);
                  setVerified(null);
                }}
                placeholder="http://192.168.1.50:3000 or https://karakeep.example.com"
                className="w-full rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-bg-elevated)] py-2.5 pl-9 pr-3 text-sm text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="kk-api-key"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--kk-text-muted)]"
            >
              Bearer API Key
            </label>
            <div className="relative mt-1.5">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--kk-text-muted)]" />
              <input
                id="kk-api-key"
                type="password"
                required
                autoComplete="off"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setVerified(null);
                }}
                placeholder="Paste key from Karakeep → Settings → API Keys"
                className="w-full rounded-lg border border-[var(--kk-border-strong)] bg-[var(--kk-bg-elevated)] py-2.5 pl-9 pr-3 text-sm text-[var(--kk-text)] placeholder:text-[var(--kk-text-muted)]/60 focus:border-[var(--kk-accent)] focus:outline-none"
              />
            </div>
            <p className="mt-1.5 text-xs text-[var(--kk-text-muted)]">
              Verified live against <code>GET /api/v1/users/me</code> through the scoped Electron
              main-process proxy. No bundled server or demo bookmarks are used.
            </p>
          </div>

          {verified && (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-[var(--kk-emerald-soft)] px-3.5 py-2.5 text-sm text-[var(--kk-emerald)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <span className="font-semibold">
                  {verified.userName || verified.userEmail || verified.userId}
                </span>
                {verified.userEmail && verified.userName !== verified.userEmail && (
                  <span className="ml-2 text-xs opacity-90">{verified.userEmail}</span>
                )}
                <div className="truncate text-xs opacity-85">
                  Verified on {verified.serverOrigin}
                </div>
              </div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-[var(--kk-rose-soft)] px-3.5 py-2.5 text-sm text-[var(--kk-rose)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="mt-1 flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || connecting || !serverUrl.trim() || !apiKey.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--kk-border-strong)] bg-[var(--kk-surface-muted)] px-4 py-2.5 text-sm font-medium text-[var(--kk-text)] hover:bg-[var(--kk-surface-hover)] disabled:opacity-50"
            >
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Test Connection
            </button>
            <button
              type="submit"
              disabled={connecting || testing || !serverUrl.trim() || !apiKey.trim()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--kk-accent)] px-4 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-[var(--kk-accent-hover)] disabled:opacity-50"
            >
              {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {connecting ? 'Connecting...' : 'Connect & Save'}
            </button>
          </div>
        </form>

        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--kk-border)] bg-[var(--kk-bg-elevated)] p-3 text-xs text-[var(--kk-text-muted)]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kk-accent)]" />
          <p className="m-0 leading-relaxed">
            Traffic is routed exclusively to your configured Karakeep server origin through a
            scoped Electron main-process proxy that injects your Bearer API key server-side.
            Credentials are encrypted via OS <code>safeStorage</code> under{' '}
            <code>userData/karakeep-companion/</code> (never persisted in plaintext; if OS
            encryption is unavailable, your API key stays in memory for this session only) and are
            erased immediately on Disconnect or server switch.
          </p>
        </div>
      </div>
    </div>
  );
};

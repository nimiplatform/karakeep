import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { KARAKEEP_STORAGE_KEY } from '../../karakeep/storage';
import {
  getActiveNimiOperationCount,
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  registerActiveNimiOperation,
  setRequireRuntimeOverride,
  startPassiveNimiLifecycleObserver,
} from '../runtime';

describe('Karakeep App UI & Nimi v2 non-intrusive contract', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setRequireRuntimeOverride(null);
  });

  afterEach(() => {
    cleanup();
    setRequireRuntimeOverride(null);
    document.querySelectorAll('nimi-shell').forEach((el) => el.remove());
  });

  it('renders 12 starter cards immediately with search filter and grid/list view toggle', () => {
    render(<App />);

    expect(screen.getByTestId('karakeep-item-count')).toHaveTextContent('12 items');
    expect(screen.getAllByTestId('karakeep-card')).toHaveLength(12);

    // Search filter narrows cards instantaneously
    const searchInput = screen.getByTestId('karakeep-search-input');
    fireEvent.change(searchInput, { target: { value: 'inkandswitch' } });
    expect(screen.getByTestId('karakeep-item-count')).toHaveTextContent('1 item');
    expect(screen.getAllByTestId('karakeep-card')).toHaveLength(1);

    // Clear search restores 12 items and toggles Grid <-> List view
    fireEvent.change(searchInput, { target: { value: '' } });
    expect(screen.getAllByTestId('karakeep-card')).toHaveLength(12);

    const listBtn = screen.getByTestId('karakeep-view-list');
    const gridBtn = screen.getByTestId('karakeep-view-grid');
    fireEvent.click(listBtn);
    expect(listBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId('karakeep-card')).toHaveLength(12);

    fireEvent.click(gridBtn);
    expect(gridBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('mounts <nimi-model-pill slot-id="curator"> ONLY inside the on-demand AI Curator drawer', () => {
    render(<App />);

    // Zero model pills in the default library view
    expect(document.querySelectorAll('nimi-model-pill')).toHaveLength(0);
    expect(screen.queryByTestId('karakeep-ai-drawer')).not.toBeInTheDocument();

    // Open drawer -> pill appears exclusively inside karakeep-ai-drawer
    fireEvent.click(screen.getByTestId('karakeep-open-ai-btn'));
    const drawer = screen.getByTestId('karakeep-ai-drawer');
    expect(drawer).toBeInTheDocument();

    const pills = drawer.querySelectorAll('nimi-model-pill');
    expect(pills).toHaveLength(1);
    expect(pills[0].getAttribute('slot-id')).toBe('curator');
  });

  it('clips and saves an AI-curated bookmark via sample -> clip -> save into persisted library', async () => {
    const controller = new AbortController();
    const mockPayload = JSON.stringify({
      title: 'Write-Ahead Log (WAL) Architecture',
      url: 'https://martinfowler.com/articles/patterns-of-distributed-systems/wal.html',
      type: 'link',
      summary:
        'Appending state changes sequentially to a WAL guarantees crash safety at high throughput. Restart recovery simply replays uncommitted entries after the last snapshot.',
      tags: ['wal', 'storage', 'distributed-systems'],
      highlights: [
        {
          quote: 'Sequential appends are orders of magnitude faster than random page writes',
          note: 'Key durability tradeoff',
          color: 'yellow',
        },
      ],
      suggestedList: 'Systems & Engineering',
    });

    setRequireRuntimeOverride(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: {
          ai: {
            text: {
              streamTurn: async () => ({
                cancel: async () => undefined,
                async *[Symbol.asyncIterator]() {
                  yield { type: 'delta' as const, text: mockPayload };
                  yield { type: 'completed' as const };
                },
              }),
            },
          },
        },
      } as never,
    }));

    render(<App />);
    fireEvent.click(screen.getByTestId('karakeep-open-ai-btn'));
    fireEvent.click(screen.getByTestId('karakeep-ai-sample-btn'));

    const aiInput = screen.getByTestId('karakeep-ai-input') as HTMLTextAreaElement;
    expect(aiInput.value).toContain('Write-Ahead Log');

    fireEvent.click(screen.getByTestId('karakeep-ai-clip-btn'));

    const saveBtn = await screen.findByTestId('karakeep-ai-save-btn');
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByTestId('karakeep-item-count')).toHaveTextContent('13 items');
    });

    const persisted = window.localStorage.getItem(KARAKEEP_STORAGE_KEY);
    expect(persisted).toContain('Write-Ahead Log (WAL) Architecture');
  });

  it('shows karakeep-ai-error on model failures but stays clean on connection-required', async () => {
    // 1) connection-required delegates silently to <nimi-shell> without error banner
    setRequireRuntimeOverride(async () => ({
      ok: false as const,
      reason: 'disconnected',
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
    }) as never);

    render(<App />);
    fireEvent.click(screen.getByTestId('karakeep-open-ai-btn'));
    fireEvent.click(screen.getByTestId('karakeep-ai-sample-btn'));
    fireEvent.click(screen.getByTestId('karakeep-ai-clip-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('karakeep-ai-error')).not.toBeInTheDocument();
    });

    // 2) Real model failure displays karakeep-ai-error
    const controller = new AbortController();
    setRequireRuntimeOverride(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: {
          ai: {
            text: {
              streamTurn: async () => ({
                cancel: async () => undefined,
                async *[Symbol.asyncIterator]() {
                  yield {
                    type: 'failed' as const,
                    reasonCode: 'MODEL_UNAVAILABLE',
                    actionHint: 'Select a text model in Nimi Center',
                  };
                },
              }),
            },
          },
        },
      } as never,
    }));

    fireEvent.click(screen.getByTestId('karakeep-ai-clip-btn'));
    const errorEl = await screen.findByTestId('karakeep-ai-error');
    expect(errorEl).toHaveTextContent('MODEL_UNAVAILABLE');
  });

  it('opens Reader Drawer and lets the user add a colored highlight passage with annotation', () => {
    render(<App />);

    const cards = screen.getAllByTestId('karakeep-card');
    fireEvent.click(cards[0]);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Highlight Passages \(2\)/)).toBeInTheDocument();

    const quoteBox = screen.getByPlaceholderText(/Select text in the article above/i);
    const noteBox = screen.getByPlaceholderText(/Optional annotation/i);
    fireEvent.change(quoteBox, {
      target: { value: 'Conflict-free replicated data types (CRDTs) and append-only logs' },
    });
    fireEvent.change(noteBox, { target: { value: 'Key insight for offline merges' } });
    fireEvent.click(screen.getByRole('button', { name: /Highlight color Green/i }));
    fireEvent.click(screen.getByRole('button', { name: /Add Highlight/i }));

    expect(screen.getByText(/Highlight Passages \(3\)/)).toBeInTheDocument();
    expect(screen.getByText(/Key insight for offline merges/)).toBeInTheDocument();
  });

  it('retains all local bookmarks & highlights on transient nimi:scope-change({ scope: null, retained: true }) while aborting in-flight AI ops', () => {
    const shellEl = document.createElement('nimi-shell');
    shellEl.setAttribute('app-id', 'io.github.nimiplatform.karakeep');
    document.body.appendChild(shellEl);

    render(<App />);

    // Add a custom bookmark via Quick Capture
    const captureArea = screen.getByPlaceholderText(/Paste a link or article excerpt/i);
    fireEvent.change(captureArea, {
      target: { value: 'https://karakeep.app/docs/local-vault' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByTestId('karakeep-item-count')).toHaveTextContent('13 items');

    // Register an active operation & verify passive observer cancels it on transient disconnect
    const cancelSpy = vi.fn();
    const unregister = registerActiveNimiOperation(cancelSpy);
    const onTransient = vi.fn();
    const stopExtraObserver = startPassiveNimiLifecycleObserver({
      onTransientDisconnect: onTransient,
    });

    expect(getActiveNimiOperationCount()).toBeGreaterThanOrEqual(1);

    shellEl.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: {
          scope: null,
          retained: true,
          reason: 'transient-disconnect',
        },
      }),
    );

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(onTransient).toHaveBeenCalledTimes(1);

    // Local library & newly captured bookmark remain 100% intact!
    expect(screen.getByTestId('karakeep-item-count')).toHaveTextContent('13 items');
    expect(screen.getAllByTestId('karakeep-card')).toHaveLength(13);
    expect(window.localStorage.getItem(KARAKEEP_STORAGE_KEY)).toContain('karakeep.app');

    unregister();
    stopExtraObserver();
  });
});

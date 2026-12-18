import { createStarterKarakeepState } from './starterData';
import type { KarakeepState } from './types';
import { parseWorkspaceJson } from './utils';

export const KARAKEEP_STORAGE_KEY = 'karakeep.nimi.vault.v1';

export function loadKarakeepState(): KarakeepState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createStarterKarakeepState();
  }
  try {
    const raw = window.localStorage.getItem(KARAKEEP_STORAGE_KEY);
    if (!raw) {
      return createStarterKarakeepState();
    }
    const parsed = parseWorkspaceJson(raw);
    if (!parsed) {
      return createStarterKarakeepState();
    }
    return parsed;
  } catch {
    return createStarterKarakeepState();
  }
}

export function saveKarakeepState(state: KarakeepState): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(KARAKEEP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Best-effort persistence when storage quota is unavailable.
  }
}

export function resetKarakeepState(): KarakeepState {
  const starter = createStarterKarakeepState();
  saveKarakeepState(starter);
  return starter;
}

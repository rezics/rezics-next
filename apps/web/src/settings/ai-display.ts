import { useSyncExternalStore } from 'react';

// Store only hidden controls. A browser choice never grants access or authorizes a request.
const keys = {
  introductions: 'rezics:book-introductions',
  hosted: 'rezics:hosted-ai',
};
export type AIDisplayOption = keyof typeof keys;
const tab = new Map<AIDisplayOption, boolean>();
const listeners = new Set<() => void>();

function read(option: AIDisplayOption) {
  const local = tab.get(option);
  if (local !== undefined) return local;
  try {
    return window.localStorage.getItem(keys[option]) !== 'off';
  } catch {
    return true;
  }
}

function notify() {
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === null || Object.values(keys).includes(event.key)) notify();
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', onStorage);
  };
}

export function useAIVisibility(option: AIDisplayOption) {
  return useSyncExternalStore(subscribe, () => read(option), () => true);
}

export function setAIVisibility(option: AIDisplayOption, shown: boolean) {
  try {
    if (shown) window.localStorage.removeItem(keys[option]);
    else window.localStorage.setItem(keys[option], 'off');
    tab.delete(option);
  } catch {
    // A blocked write still applies to the current tab.
    tab.set(option, shown);
  }
  notify();
}

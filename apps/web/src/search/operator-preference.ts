import { useSyncExternalStore } from 'react';

const key = 'rezics:search-operators';
const listeners = new Set<() => void>();
let sessionChoice = true;

function readPreference() {
  try {
    return window.localStorage.getItem(key) !== 'off';
  } catch {
    return sessionChoice;
  }
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useSearchOperatorPreference() {
  return useSyncExternalStore(subscribe, readPreference, () => true);
}

export function setSearchOperatorPreference(enabled: boolean) {
  sessionChoice = enabled;
  try {
    if (enabled) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, 'off');
  } catch {
    // The current tab can still use the preference when browser storage is blocked.
  }
  listeners.forEach((listener) => listener());
}

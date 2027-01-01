import { useSyncExternalStore } from 'react';

const key = 'rezics:browser-writing:autosave';
const changed = 'rezics:browser-writing-preference-changed';

/** Device choice. Keep it outside the fixed draft slots and account preferences. */
export function browserWritingEnabled() {
  try {
    return window.localStorage.getItem(key) !== 'off';
  } catch {
    // Let the local writer report unavailable storage and offer text export.
    return true;
  }
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(changed, listener);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(changed, listener);
  };
}

export function useBrowserWritingEnabled() {
  return useSyncExternalStore(subscribe, browserWritingEnabled, () => true);
}

export function setBrowserWritingEnabled(enabled: boolean) {
  try {
    if (enabled) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, 'off');
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(changed));
  return true;
}

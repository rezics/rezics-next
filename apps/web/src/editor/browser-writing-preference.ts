import { useSyncExternalStore } from 'react';

const key = 'rezics:browser-writing:autosave';
const chapterKey = 'rezics:studio:tab-recovery';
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
    if (event.key === key || event.key === chapterKey || event.key === null) {
      if (!chapterPermission()) clearTabChapters();
      listener();
    }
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
    // Preserve a previous opt-out without tying the two decisions together.
    if (window.localStorage.getItem(chapterKey) === null)
      window.localStorage.setItem(chapterKey, browserWritingEnabled() ? 'tab' : 'off');
    if (enabled) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, 'off');
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(changed));
  return true;
}

export const chapterSlots = ['rezics:studio:chapter:0', 'rezics:studio:chapter:1'] as const;

/** A separate tab-only choice. Respect an existing browser-wide refusal on first use. */
export function chapterPermission(): string | null {
  try {
    const value = window.localStorage.getItem(chapterKey);
    if (value === null) return browserWritingEnabled() ? 'tab' : null;
    return value === 'tab' || /^[0-9a-f-]{36}$/.test(value) ? value : null;
  } catch {
    // Distinguish inability to read the preference from a deliberate refusal.
    return '';
  }
}

export function clearTabChapters() {
  try {
    for (const slot of chapterSlots) window.sessionStorage.removeItem(slot);
  } catch {
    // Access can be withdrawn while Studio is open. The permission generation still retires the old copy.
  }
}

export function setChapterRecovery(enabled: boolean) {
  try {
    window.localStorage.setItem(chapterKey, enabled ? crypto.randomUUID() : 'off');
  } catch {
    return false;
  }
  if (!enabled) clearTabChapters();
  window.dispatchEvent(new Event(changed));
  return true;
}

export function useChapterPermission() {
  return useSyncExternalStore(subscribe, chapterPermission, () => null);
}

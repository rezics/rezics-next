import { createContext, useContext, useSyncExternalStore } from 'react';

export type FeedBrowsing = 'continuous' | 'pages';

// Keep existing device opt-outs. No feed address or reader data belongs in this preference.
const key = 'rezics:home-auto-load';
let tabChoice: FeedBrowsing | undefined;
const listeners = new Set<() => void>();

export function readFeedBrowsing(): FeedBrowsing {
  if (tabChoice) return tabChoice;
  try {
    return window.localStorage.getItem(key) === 'off' ? 'pages' : 'continuous';
  } catch {
    return 'continuous';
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

export function setFeedBrowsing(value: FeedBrowsing) {
  try {
    if (value === 'pages') window.localStorage.setItem(key, 'off');
    else window.localStorage.removeItem(key);
    tabChoice = undefined;
  } catch {
    tabChoice = value;
  }
  listeners.forEach((notify) => notify());
}

/** A fixed presentation for an embedded example must never change a real device preference. */
export const FeedBrowsingMode = createContext<FeedBrowsing | null>(null);

export function useFeedBrowsing(): FeedBrowsing {
  const fixed = useContext(FeedBrowsingMode);
  const preference = useSyncExternalStore(subscribe, readFeedBrowsing, (): FeedBrowsing => 'continuous');
  return fixed ?? preference;
}

import { useSyncExternalStore } from 'react';
import { useSession } from '../session/query';

export const shortcutLimit = 6;
const changed = 'rezics:product-shortcuts';

function subscribe(listener: () => void) {
  window.addEventListener(changed, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener('storage', listener);
  };
}

function read(key: string) {
  if (!key) return '';
  try {
    const raw = localStorage.getItem(key);
    return raw && raw.length <= 2048 ? raw : '';
  } catch {
    return '';
  }
}

function addresses(raw: string): string[] {
  if (!raw) return [];
  try {
    const values: unknown = JSON.parse(raw);
    return Array.isArray(values)
      ? Array.from(new Set(values.filter((value): value is string => typeof value === 'string')))
      : [];
  } catch {
    return [];
  }
}

export function useProductShortcuts() {
  const session = useSession();
  const guest = session.state === 'signed-out';
  const owner = guest ? 'guest' : session.state === 'signed-in' && session.subject ? 'member:' + session.subject : '';
  const key = owner && 'rezics:product-shortcuts:1:' + owner;
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => '',
  );

  function save(selection: string[], original: string) {
    if (!key || original !== read(key)) return 'changed';
    try {
      if (selection.length) localStorage.setItem(key, JSON.stringify(selection.slice(0, shortcutLimit)));
      else localStorage.removeItem(key);
    } catch {
      return 'blocked';
    }
    window.dispatchEvent(new Event(changed));
    return 'saved';
  }

  return { guest, key, raw, selection: addresses(raw), save };
}

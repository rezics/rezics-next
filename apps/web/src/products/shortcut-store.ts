import { useSyncExternalStore } from 'react';
import { browserSessionOwner, cachedBrowserSession } from '../session/browser-state';
import { useSession } from '../session/query';

export const shortcutLimit = 6;
const changed = 'rezics:product-shortcuts';
const prefix = 'rezics:product-shortcuts:1:';
const account = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function shortcutKey(member: string | null) {
  return prefix + (member ? 'member:' + member : 'guest');
}

function subscribe(listener: () => void) {
  window.addEventListener(changed, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener('storage', listener);
  };
}

function refreshShortcuts() {
  window.dispatchEvent(new Event(changed));
}

export function shortcutLocks() {
  try {
    return typeof navigator !== 'undefined' ? navigator.locks : undefined;
  } catch {
    return;
  }
}

function snapshot(key: string) {
  if (!key) return;
  try {
    return localStorage.getItem(key);
  } catch {
    // A refused read must never look like a deletion.
    return;
  }
}

export function shortcutAddresses(values: unknown): string[] {
  if (
    !Array.isArray(values) ||
    values.length > shortcutLimit ||
    new Set(values).size !== values.length ||
    !values.every((value) => typeof value === 'string' && !!value)
  )
    throw new Error('Invalid shortcut menu');
  return values;
}

export function parseShortcuts(raw: string | null) {
  if (raw === null) return [];
  if (raw.length > 2048) throw new Error('Invalid shortcut menu');
  return shortcutAddresses(JSON.parse(raw));
}

export function currentShortcutOwner(member: string | null) {
  const { client } = browserSessionOwner.getSnapshot();
  if (!client) return false;
  const session = cachedBrowserSession(client);
  return member ? session.state === 'signed-in' && session.subject === member : session.state === 'signed-out';
}

// Compare and replace inside one origin-wide turn shared by local saves and inbound changes.
export async function writeShortcuts(
  member: string | null,
  selection: string[],
  accept: (raw: string | null) => boolean,
  signal: AbortSignal,
) {
  const key = shortcutKey(member);
  function write() {
    if (signal.aborted || !currentShortcutOwner(member) || !accept(localStorage.getItem(key))) return false;
    if (selection.length) localStorage.setItem(key, JSON.stringify(selection));
    else localStorage.removeItem(key);
    refreshShortcuts();
    return true;
  }
  const locks = shortcutLocks();
  return locks ? locks.request(key, { signal }, write) : write();
}

export function useProductShortcuts() {
  const session = useSession();
  const guest = session.state === 'signed-out';
  const member = session.state === 'signed-in' && session.subject ? session.subject : null;
  const key = guest || member ? shortcutKey(member) : '';
  const raw = useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => undefined,
  );
  let selection: string[] = [];
  let invalid = false;
  if (raw !== undefined) {
    try {
      selection = parseShortcuts(raw);
    } catch {
      invalid = true;
    }
  }
  const owner = member && account.test(member) ? member : null;
  return { guest, key, owner, member, raw, selection, invalid };
}

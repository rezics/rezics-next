import { useMemo } from 'react';
import { type SyncAdapter, useAccountSync } from '../account-sync';
import type { Locale } from '../paraglide/runtime.js';
import { shortcutCopy } from './shortcut-copy';
import {
  currentShortcutOwner,
  parseShortcuts,
  shortcutAddresses,
  shortcutKey,
  shortcutLocks,
  writeShortcuts,
} from './shortcut-store';
import { shortcutTargets } from './shortcut-targets';

const menu = 'menu';

// One order is one choice. Concurrent reorders, including clearing all links, need a human decision.
export function shortcutAdapter(owner: string, locale: Locale): SyncAdapter {
  const labels = new Map(shortcutTargets(locale).map(({ address, label }) => [address, label]));
  const key = shortcutKey(owner);
  function encode(items: string[]) {
    if (items.some((address) => !labels.has(address))) throw new Error('Unavailable shortcut');
    return items.length ? JSON.stringify({ items }) : null;
  }
  function decode(value: string) {
    if (value.length > 2048) return;
    try {
      const items = shortcutAddresses(JSON.parse(value).items);
      if (encode(items) === value) return items;
    } catch {
      return;
    }
  }
  return {
    owner,
    area: 'shortcuts',
    async read(signal) {
      signal.throwIfAborted();
      if (!currentShortcutOwner(owner)) throw new Error('Inactive shortcut owner');
      const value = encode(parseShortcuts(localStorage.getItem(key)));
      return value ? new Map([[menu, value]]) : new Map();
    },
    async apply(id, expected, next, signal) {
      if (id !== menu || signal.aborted || !shortcutLocks()) return false;
      const items = next === null ? [] : decode(next);
      if (!items) return false;
      return writeShortcuts(
        owner,
        items,
        (raw) => {
          try {
            return encode(parseShortcuts(raw)) === expected;
          } catch {
            return false;
          }
        },
        signal,
      );
    },
    describe(id, value) {
      const items = id === menu ? decode(value) : undefined;
      return items ? items.map((address) => labels.get(address)).join(' → ') : shortcutCopy[locale].unavailable;
    },
  };
}

export function useShortcutAdapter(owner: string | null, locale: Locale) {
  return useMemo(() => (owner && shortcutLocks() ? shortcutAdapter(owner, locale) : null), [owner, locale]);
}

export function ShortcutMenuSync({ owner, locale }: { owner: string; locale: Locale }) {
  useAccountSync(useShortcutAdapter(owner, locale));
  return null;
}

import { SyncCapacityError, syncLimits, type SyncAdapter } from '../../../../account-sync';
import { subjectId } from '../address';
import { labels, type Labels } from './copy';
import { getLocale } from '../../../../paraglide/runtime.js';
import { limits, newShelf, readShelf, type Shelf } from './model';

export const endingArea = 'ending-guides';
export const shelfKey = (owner: string | null) => 'rezics.endings.v1:' + (owner ?? 'guest');
const preference = 'preferences';
const defaults = JSON.stringify(readShelf(JSON.stringify(newShelf())).rule);
const bytes = new TextEncoder();

function checkSize(value: string) {
  if (bytes.encode(value).byteLength > syncLimits.bytes) throw new SyncCapacityError();
}

// A release, its active route and every checkmark travel together. No spoiler text in conflict labels.
function entries(raw: string | null) {
  const items = new Map<string, string>();
  if (raw === null) return items;
  if (raw.length > limits.shelf) throw new SyncCapacityError();
  const { rule, titles } = readShelf(raw);
  const preferences = JSON.stringify(rule);
  if (preferences !== defaults) items.set(preference, preferences);
  // Preserve byte order even when an existing device record first gets an insertion position.
  for (const { id, active, editions, position } of titles) {
    items.set(id, JSON.stringify({ id, active, editions, position }));
  }
  return items;
}

function assemble(items: Map<string, string>) {
  const titles = [];
  const rule = JSON.parse(items.get(preference) ?? defaults);
  for (const [id, value] of items) {
    if (id === preference) continue;
    const row = JSON.parse(value);
    if (!subjectId.test(id) || row?.id !== id || !Number.isSafeInteger(row.position)) throw new Error('Invalid title');
    titles.push(row);
  }
  if (titles.length > limits.titles) throw new SyncCapacityError();
  titles.sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1));
  const raw = JSON.stringify({ rule, titles });
  if (raw.length > limits.shelf) throw new SyncCapacityError();
  return readShelf(raw);
}

/** Keep edits to unrelated titles from other tabs. A changed item needs its own fresh confirmation. */
export function reconcileShelf(base: string | null, draft: Shelf, latest: string | null, overwrite: boolean) {
  const initial = entries(base);
  const local = entries(JSON.stringify(draft));
  const current = entries(latest);
  for (const id of new Set([...initial.keys(), ...local.keys()])) {
    const value = local.get(id);
    if (value === initial.get(id) || value === current.get(id)) continue;
    if (!overwrite && initial.get(id) !== current.get(id)) return;
    if (value === undefined) current.delete(id);
    else current.set(id, value);
  }
  return assemble(current);
}

export function writeShelf(key: string, raw: string | null) {
  if (raw === null) localStorage.removeItem(key);
  else localStorage.setItem(key, raw);
  return localStorage.getItem(key) === raw;
}

export function endingAdapter(owner: string, current: () => boolean, t: Labels): SyncAdapter {
  const key = shelfKey(owner);
  function admitted(signal: AbortSignal) {
    return subjectId.test(owner) && !signal.aborted && current();
  }
  return {
    owner,
    area: endingArea,
    describe(id, value) {
      const { rule, titles } = assemble(new Map([[id, value]]));
      if (id === preference) {
        const needs = Object.values(rule.needs);
        return [
          t.rule,
          t[rule.scope],
          ...(['require', 'exclude', 'prefer'] as const).map(
            (key) => t[key] + ' ' + needs.filter((need) => need === key).length,
          ),
        ].join(' · ');
      }
      const row = titles[0]!;
      const checked = row.editions.flatMap((edition) => edition.done).reduce((total, n) => total + n, 0);
      return [id, t.guide + ' ' + row.editions.length, t.steps + ' ✓ ' + checked].join(' · ');
    },
    async read(signal) {
      if (!admitted(signal) || !navigator.locks) throw new Error('Unavailable ending guides');
      const items = entries(localStorage.getItem(key));
      for (const value of items.values()) checkSize(value);
      return items;
    },
    async apply(id, expected, next, signal) {
      if (!admitted(signal) || !navigator.locks || (id !== preference && !subjectId.test(id))) return false;
      return navigator.locks.request(key, { signal }, () => {
        if (!admitted(signal)) return false;
        const items = entries(localStorage.getItem(key));
        if ((items.get(id) ?? null) !== expected) return false;
        if (next === null) items.delete(id);
        else {
          checkSize(next);
          items.set(id, next);
        }
        let raw: string | null;
        try {
          raw = items.size ? JSON.stringify(assemble(items)) : null;
          // Reject malformed, unbound or lossy input before touching the prior saved shelf.
          if ((entries(raw).get(id) ?? null) !== next) return false;
        } catch (error) {
          if (error instanceof SyncCapacityError) throw error;
          return false;
        }
        return admitted(signal) && writeShelf(key, raw);
      });
    },
  };
}

export function savedEndings(owner: string, current: () => boolean) {
  return endingAdapter(owner, current, labels(getLocale()));
}

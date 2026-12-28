import * as v from 'valibot';
import type { SyncAdapter } from '../../account-sync';
import { bookTextSizes, type BookDisplay } from './display-values';

// Each choice has an independent revision. Missing choices always use neutral defaults.
const choices = v.strictObject({
  size: v.exactOptional(v.picklist(bookTextSizes)),
  width: v.exactOptional(v.picklist(['narrow', 'standard', 'wide'])),
  face: v.exactOptional(v.picklist(['sans', 'serif'])),
  indent: v.exactOptional(v.boolean()),
  spacing: v.exactOptional(v.picklist(['auto', 'none'])),
  lineSpacing: v.exactOptional(v.picklist(['standard', 'relaxed'])),
  paragraphSpacing: v.exactOptional(v.picklist(['standard', 'relaxed'])),
  punctuation: v.exactOptional(v.picklist(['standard', 'strict'])),
});
export const displayFields = Object.keys(choices.entries) as (keyof BookDisplay)[];

function encode(profile: Partial<BookDisplay>, key: keyof BookDisplay) {
  return profile[key] === undefined ? null : JSON.stringify({ [key]: profile[key] });
}

export function decodeChoice(id: string, value: string) {
  const key = displayFields.find((field) => field === id);
  if (!key || value.length > 64) throw new Error('Unknown reader setting');
  const result = v.parse(choices, JSON.parse(value));
  if (encode(result, key) !== value) throw new Error('Invalid reader setting');
  return result;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rezics-reader-display', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore('readers');
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Display storage blocked'));
    };
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

// Keep one sparse layout per reader. Never read the shared browser layout from an account operation.
export async function readerLayout(
  owner: string,
  signal: AbortSignal,
  edit?: (before: Partial<BookDisplay>) => Partial<BookDisplay> | false,
): Promise<Partial<BookDisplay> | false> {
  signal.throwIfAborted();
  const db = await open();
  try {
    signal.throwIfAborted();
    return await new Promise<Partial<BookDisplay> | false>((resolve, reject) => {
      const tx = db.transaction('readers', edit ? 'readwrite' : 'readonly');
      const store = tx.objectStore('readers');
      const request = store.get(owner);
      let result: Partial<BookDisplay> | false = false;
      const cancel = () => {
        try {
          tx.abort();
        } catch {
          /* Already committed. */
        }
      };
      signal.addEventListener('abort', cancel, { once: true });
      tx.onabort = () => {
        signal.removeEventListener('abort', cancel);
        reject(tx.error ?? new Error('Display update aborted'));
      };
      tx.oncomplete = () => {
        signal.removeEventListener('abort', cancel);
        resolve(result);
      };
      request.onsuccess = () => {
        try {
          const before = v.parse(choices, request.result === undefined ? {} : request.result);
          if (!edit) {
            result = before;
            return;
          }
          const next = edit(before);
          if (next === false) return;
          result = v.parse(choices, next);
          if (Object.keys(result).length) store.put(result, owner);
          else store.delete(owner);
        } catch {
          cancel();
        }
      };
    });
  } finally {
    db.close();
  }
}

export function readerDisplaySync(owner: string): SyncAdapter {
  return {
    owner,
    area: 'reader-display',
    async read(signal) {
      const layout = await readerLayout(owner, signal);
      if (!layout) throw new Error('Reader display unavailable');
      const rows = new Map<string, string>();
      for (const field of displayFields) {
        const value = encode(layout, field);
        if (value) rows.set(field, value);
      }
      return rows;
    },
    async apply(id, expected, next, signal) {
      const key = displayFields.find((field) => field === id);
      if (!key) return false;
      const choice = next === null ? null : decodeChoice(key, next);
      return !!(await readerLayout(owner, signal, (before) => {
        if (encode(before, key) !== expected) return false;
        if (choice) return { ...before, ...choice };
        delete before[key];
        return before;
      }));
    },
  };
}

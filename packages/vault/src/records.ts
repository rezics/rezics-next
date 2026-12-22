import type { Snapshot } from './ports';

export type Query =
  | { action: 'manifest' }
  | { action: 'count'; expected: string; prefix: string }
  | { action: 'get'; expected: string; keys: string[] }
  | {
      action: 'scan';
      expected: string;
      prefix: string;
      after: string;
      limit: number;
      reverse: boolean;
      keysOnly: boolean;
    }
  | { action: 'swap'; expected: string | null; next: Snapshot; remove: string[]; clearPrefixes: string[] };

export const manifestSlot = 'manifest';

function valid(key: string) {
  return typeof key === 'string' && key.startsWith('c/') && !/[^A-Za-z0-9/_.:-]/.test(key);
}

export function validateRows(rows: Snapshot['records']) {
  for (const [key, value] of rows) {
    if (!valid(key) || typeof value !== 'string') throw Error('Invalid local vault record.');
  }
  return rows;
}

export function validate(query: Query) {
  const invalid = () => Error('Invalid local vault operation.');
  if ('prefix' in query && query.prefix !== '' && !valid(query.prefix)) throw invalid();
  switch (query.action) {
    case 'manifest':
      return;
    case 'swap':
      if (
        !query.next.manifest ||
        typeof query.next.manifest !== 'string' ||
        !query.remove.every(valid) ||
        !query.clearPrefixes.every((key) => key === '' || valid(key))
      )
        throw invalid();
      validateRows(query.next.records);
      return;
    case 'get':
      if (!query.keys.every(valid)) throw invalid();
      return;
    case 'scan':
      if (
        !Number.isSafeInteger(query.limit) ||
        query.limit < 1 ||
        (query.after !== '' && (!valid(query.after) || !query.after.startsWith(query.prefix)))
      )
        throw invalid();
  }
}

// All blocks share a namespace below the reserved manifest. Its permitted
// ASCII alphabet sorts identically in IndexedDB and SQLite's BINARY index.
export function bounds(prefix: string, after = '', reverse = false) {
  const start = prefix || 'c/';
  return {
    lower: !reverse && after ? after : start,
    exclusive: !reverse && !!after,
    upper: reverse && after ? after : start + '\x7f',
  };
}

import { normalizeBookIsbn } from './isbn-intake';

const stateKey = 'bookIsbnReturn';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export type BookIsbnBookmark =
  | { isbn: string; action: 'edition' | 'copy'; editionId: string }
  | { isbn: string; action: 'contribute' };

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
}

export function bookIsbnReturn(state: unknown): BookIsbnBookmark | undefined {
  const value = record(record(state)?.[stateKey]);
  if (!value) return;
  const { isbn, action, editionId } = value;
  if (typeof isbn !== 'string' || normalizeBookIsbn(isbn) !== isbn) return;
  if (action === 'contribute') return { isbn, action };
  if ((action === 'edition' || action === 'copy') && typeof editionId === 'string' && uuid.test(editionId))
    return { isbn, action, editionId };
}

/** The lookup and opener belong to the initiating entry. Never cache labels, matches or draft data. */
export function writeBookIsbnReturn(history: Pick<History, 'state' | 'replaceState'>, bookmark?: BookIsbnBookmark) {
  try {
    const state = record(history.state);
    if (!bookmark && (!state || !(stateKey in state))) return;
    const next = { ...state };
    if (bookmark) next[stateKey] = bookmark;
    else delete next[stateKey];
    history.replaceState(next, '');
  } catch {
    // The ordinary destination still works when the browser disallows history replacement.
  }
}

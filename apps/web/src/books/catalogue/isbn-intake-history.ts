import { normalizeBookIsbn } from './isbn-intake';

const stateKey = 'bookIsbnReturn';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

type Bookmark = { isbn: string; editionId: string };

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
}

export function bookIsbnReturn(state: unknown): Bookmark | undefined {
  const value = record(record(state)?.[stateKey]);
  if (!value) return;
  const { isbn, editionId } = value;
  if (
    typeof isbn === 'string' &&
    normalizeBookIsbn(isbn) === isbn &&
    typeof editionId === 'string' &&
    uuid.test(editionId)
  )
    return { isbn, editionId };
}

/** Keep the lookup key and the chosen row on the initiating history entry. */
export function writeBookIsbnReturn(history: Pick<History, 'state' | 'replaceState'>, bookmark?: Bookmark) {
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

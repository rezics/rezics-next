import { SEARCH_INDEX_SMALL_WINDOW, SEARCH_INDEX_STATEMENT_BYTES } from './identity-values.ts';
export {
  SEARCH_INDEX_SMALL_WINDOW,
  SEARCH_INDEX_STATEMENT_KEYS,
  SEARCH_INDEX_STATEMENT_BYTES,
  SEARCH_INDEX_PROVENANCE_BYTES,
  SEARCH_RECEIVING_ROLE_SEEK,
  SEARCH_RECEIVING_ROLE_CAPTURE,
} from './identity-values.ts';

// Wider selections share one body allowance. Keep the full per-statement bound for the original small window.
export function canonicalStatementBodyBytes(keys: number) {
  return keys <= SEARCH_INDEX_SMALL_WINDOW
    ? SEARCH_INDEX_STATEMENT_BYTES
    : Math.floor(SEARCH_INDEX_STATEMENT_BYTES / keys);
}

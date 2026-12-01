export const SEARCH_INDEX_SMALL_WINDOW = 4;
export const SEARCH_INDEX_STATEMENT_KEYS = 8;
export const SEARCH_INDEX_STATEMENT_BYTES = 65536;
export const SEARCH_INDEX_PROVENANCE_BYTES = 4096;

// A carried role has one planner seek and an independently funded deferred capture.
export const SEARCH_RECEIVING_ROLE_SEEK = Object.freeze({
  rows: 1,
  points: 1,
  statements: 1,
  bytes: 256,
  emptySeeks: 1,
});
export const SEARCH_RECEIVING_ROLE_CAPTURE = Object.freeze({
  rows: 11,
  points: 13,
  statements: 10,
  bytes: 3328,
  emptySeeks: 8,
});

// Wider selections share one body allowance. Keep the full per-statement bound for the original small window.
export function canonicalStatementBodyBytes(keys: number) {
  return keys <= SEARCH_INDEX_SMALL_WINDOW
    ? SEARCH_INDEX_STATEMENT_BYTES
    : Math.floor(SEARCH_INDEX_STATEMENT_BYTES / keys);
}

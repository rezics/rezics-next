/** Exact released bibliographic grains used by the Book Catalogue and its public Search. */
export const BOOK_CATALOGUE_TYPES = ['schema:Book', 'schema:BookSeries', 'bf:Instance'] as const;

export const RELEASE_FORMAT = 'https://rezics.com/definitions/release/1';
// Headroom over the bundled catalogue plus 100 launch-grain verticals (3 types and 12 properties each).
export const RELEASE_LIMITS = {
  types: 1024,
  properties: 4096,
  propertiesPerType: 64,
  facetsPerType: 17,
  contexts: 256,
  defaultsPerContext: 64,
  bytes: 4 * 1024 * 1024,
} as const;

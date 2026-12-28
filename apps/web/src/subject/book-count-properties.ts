/** Display and edit the counts reported by this Work or Edition in this order. */
export const bookCharacters = 'rezics:characterCount';
export const bookWords = 'schema:wordCount';
export const bookChapters = 'rezics:chapterCount';
export const bookCountProperties = [bookCharacters, bookWords, bookChapters] as const;
export type BookCount = (typeof bookCountProperties)[number];

export function isBookCount(property: string): property is BookCount {
  return bookCountProperties.some((key) => key === property);
}

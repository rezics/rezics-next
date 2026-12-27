import { expect, test } from 'bun:test';
import { chapterDestinations } from './narrata-choice';

test('a repeated chapter after a redacted page retains its own placement, number and nested path', () => {
  const revision = { catalogueId: 'book', revisionId: 'draft', kind: 'structure' as const, sourceRevisionId: null };
  const source = chapterDestinations({
    catalogueId: revision.catalogueId,
    revision: revision.revisionId,
    native: {
      async readOutlineWindow() {
        throw new Error('A caption cannot fetch the next page');
      },
    },
  });
  const crossing = {
    kind: 'chapter' as const,
    availability: 'available' as const,
    title: 'Returning',
    position: 0,
    target: { catalogueId: 'book', documentId: 'chapter', revisionId: 'saved', sha256: 'f'.repeat(64) },
  };
  const part = { kind: 'part' as const, availability: 'available' as const, target: null };
  source.rememberPage(null, {
    ...revision,
    items: [
      { ...part, occurrenceId: 'east', title: 'East bank', parentId: null, position: 0 },
      { ...crossing, occurrenceId: 'first', parentId: 'east' },
      { ...part, occurrenceId: 'west', title: 'West bank', parentId: null, position: 1 },
      { ...part, occurrenceId: 'winter', title: 'Winter', parentId: 'west', position: 0 },
    ],
    nextCursor: 'more',
  });
  expect(source.titles().get('first')).toBe('1. Returning');
  source.rememberPage('more', {
    ...revision,
    items: [{ kind: 'chapter', availability: 'unavailable', parentId: 'winter', position: 0, occurrenceId: 'private' }],
    nextCursor: 'last',
  });
  expect(source.loaded()?.next).toBe('last');
  expect(source.titles().has('private')).toBe(false);
  source.rememberPage('last', {
    ...revision,
    items: [{ ...crossing, occurrenceId: 'second', parentId: 'winter', position: 1 }],
    nextCursor: null,
  });
  expect(source.titles().get('second')).toBe('3. Returning');
  expect(source.loaded()?.chapters).toEqual([
    { id: 'first', number: 1, title: 'Returning', path: 'East bank' },
    { id: 'second', number: 3, title: 'Returning', path: 'West bank / Winter' },
  ]);
});

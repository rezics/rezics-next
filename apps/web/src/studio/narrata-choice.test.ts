import { expect, test } from 'bun:test';
import { appendChapterPage, chapterIndex } from './narrata-choice';

test('a repeated chapter after a redacted page retains its own placement, number and nested path', () => {
  const revision = { catalogueId: 'book', revisionId: 'draft', kind: 'structure' as const, sourceRevisionId: null };
  const initial = chapterIndex({
    catalogueId: revision.catalogueId,
    revision: revision.revisionId,
    placements: [],
    canOrganize: true,
    limits: { maxDepth: 8, maxPlacements: 512 },
  });
  const crossing = {
    kind: 'chapter' as const,
    availability: 'available' as const,
    title: 'Returning',
    position: 0,
    target: { catalogueId: 'book', documentId: 'chapter', revisionId: 'saved', sha256: 'f'.repeat(64) },
  };
  const part = { kind: 'part' as const, availability: 'available' as const, target: null };
  const east = appendChapterPage(initial, {
    ...revision,
    items: [
      { ...part, occurrenceId: 'east', title: 'East bank', parentId: null, position: 0 },
      { ...crossing, occurrenceId: 'first', parentId: 'east' },
      { ...part, occurrenceId: 'west', title: 'West bank', parentId: null, position: 1 },
      { ...part, occurrenceId: 'winter', title: 'Winter', parentId: 'west', position: 0 },
    ],
    nextCursor: 'more',
  });
  const middle = appendChapterPage(east, {
    ...revision,
    items: [{ kind: 'chapter', availability: 'unavailable', parentId: 'winter', position: 0, occurrenceId: 'private' }],
    nextCursor: 'last',
  });
  expect(middle.next).toBe('last');
  const west = appendChapterPage(middle, {
    ...revision,
    items: [{ ...crossing, occurrenceId: 'second', parentId: 'winter', position: 1 }],
    nextCursor: null,
  });
  expect(west.chapters).toEqual([
    { id: 'first', number: 1, title: 'Returning', path: 'East bank' },
    { id: 'second', number: 3, title: 'Returning', path: 'West bank / Winter' },
  ]);
});

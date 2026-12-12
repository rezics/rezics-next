import { expect, test } from 'bun:test';
import { collectionPageMoveAnchor, collectionPagePositions } from '../src/library/collection-page-order';
import { buildCollectionMemberEditPlan } from '../src/library/collection-member-edit-plan';

test('page order uses disclosed titles, keeps repeated titles stable and preserves original occurrence positions', () => {
  const titles = Object.freeze(['Book 10', undefined, 'Book 2', 'Book 2', '', 'A winter train']);
  expect(collectionPagePositions(titles, 'title', 'en')).toEqual([5, 2, 3, 0, 1, 4]);
  expect(collectionPagePositions(titles, 'title-desc', 'en')).toEqual([0, 2, 3, 5, 1, 4]);
  expect(collectionPagePositions(titles, 'original', 'en')).toEqual([0, 1, 2, 3, 4, 5]);
  expect(collectionPagePositions([], 'title', 'fr')).toEqual([]);
  expect(collectionPagePositions(['雪国', '雪国'], 'title-desc', 'ja')).toEqual([0, 1]);
});

test('every directly entered position resolves to the same occurrence order as the bounded draft', () => {
  const page = Array.from({ length: 100 }, (_, index) => ({
    id: `occurrence-${index}`,
    subject: null,
    addedAt: '2026-12-12T00:00:00Z',
    note: null,
  }));
  for (const firstPage of [true, false]) {
    for (const from of [1, 2, 50, 99, 100]) {
      const member = page[from - 1]!;
      for (const position of [0, 1, 2, 3, 49, 50, 51, 99, 100, 101, 1.2, NaN]) {
        const after = collectionPageMoveAnchor(page, member.id, position, firstPage);
        if (
          !Number.isInteger(position) ||
          position < 1 ||
          position > 100 ||
          from === position ||
          (!firstPage && (position === 1 || from === 1))
        ) {
          expect(after).toBeUndefined();
          continue;
        }
        const desired = page.filter((row) => row !== member);
        desired.splice(position - 1, 0, member);
        expect(after).toBe(desired[position - 2]?.id ?? null);
        const plan = buildCollectionMemberEditPlan(page, desired, firstPage);
        expect(plan.length).toBeGreaterThan(0);
        expect(plan.every((operation) => operation.kind === 'move')).toBe(true);
        if (!firstPage) expect(plan.some((operation) => operation.kind === 'move' && !operation.after)).toBe(false);
      }
    }
  }
  expect(collectionPageMoveAnchor(page, 'unloaded', 20, true)).toBeUndefined();
});

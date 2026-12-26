import { expect, test } from 'bun:test';
import { chapterPlacementMatch } from '../src/chapter-discovery.ts';

test('an unusable placement qualifier cannot become an unqualified reading', () => {
  const placement = { statement: 'original', unique: true };
  const property = { id: 'rezics:chapterPlacement', data_type: 'string' };
  const part = { property, value: { type: 'value', content: placement.statement } };
  expect(chapterPlacementMatch([], undefined)).toBe('implicit');
  expect(chapterPlacementMatch([], placement)).toBe('implicit');
  expect(chapterPlacementMatch([], { ...placement, unique: false })).toBeUndefined();
  expect(chapterPlacementMatch([part], { ...placement, unique: false })).toBe('explicit');
  expect(chapterPlacementMatch([part], { ...placement, statement: 'reprint' })).toBeUndefined();
  expect(chapterPlacementMatch([part], undefined)).toBeUndefined();
  expect(chapterPlacementMatch([part, part], placement)).toBeUndefined();
  expect(chapterPlacementMatch([{ property, value: { type: 'novalue' } }], placement)).toBeUndefined();
  expect(
    chapterPlacementMatch([{ ...part, property: { ...property, data_type: 'wikibase-item' } }], placement),
  ).toBeUndefined();
});

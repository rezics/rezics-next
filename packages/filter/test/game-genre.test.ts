import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import {
  createFilterConstruction,
  gameGenreFilter,
  parseFilter,
  readGameGenreFilter,
  validateFilter,
  visualNovelGenre,
} from '../src/index.ts';

test('a reviewed game preset can restrict its own list without turning an authored name into a local item ID', () => {
  const filters = createFilterConstruction(bundledRelease);
  const game = { type: { in: ['schema:VideoGame'] } };
  const saved = { saved: 'visual-novel/all' };
  const options = { catalogueTemplate: true } as const;
  const scoped = parseFilter({ and: [game, saved] });
  expect(filters.validateFilter(scoped, options)).toEqual([]);
  expect(validateFilter(scoped, bundledRelease, options)).toEqual([]);
  expect(readGameGenreFilter(scoped)).toBe('all');
  expect(() => filters.admitFilter(scoped)).toThrow();
  expect(filters.validateFilter(game, { saved: false, catalogueTemplate: saved.saved })).not.toEqual([]);
  const unrelated = { statement: { property: 'schema:genre', in: [visualNovelGenre] } };
  for (const filter of [
    unrelated,
    { or: [game, saved] },
    { and: [game, saved, game] },
    { and: [{ type: { in: ['schema:SoftwareApplication'] } }, saved] },
    { and: [game, { ...unrelated, statement: { ...unrelated.statement, inverse: true } }] },
  ]) {
    expect(readGameGenreFilter(parseFilter(filter))).toBeUndefined();
    expect(filters.validateFilter(filter, options)).not.toEqual([]);
  }
});

test('a release selector must retain the complete released type, parent lookup and date cutoff', () => {
  const key = 'visual-novel/before-2000';
  const changed = createFilterConstruction({
    ...bundledRelease,
    filters: { [key]: { filter: gameGenreFilter('releases') } },
  });
  expect(changed.validateFilter({ saved: key }, { catalogueTemplate: true })).not.toEqual([]);
  const authored = gameGenreFilter('before-2000');
  if (!('and' in authored)) throw new Error('expected a release list');
  const operands = authored.and.slice(0, 2);
  for (const range of [{ lte: 1998 }, { gte: 1900, lte: 1999 }, { type: 'time', lte: '1999' }]) {
    const parsed = parseFilter({ and: [...operands, { statement: { property: 'schema:datePublished', range } }] });
    expect(readGameGenreFilter(parsed)).toBeUndefined();
  }
});

import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { newId } from '../../src/route/route.ts';
import { discoveryBookRankFilter } from '../../src/search/discovery-book-rank-filter.ts';
import { MAX_RELATION_FACET_VALUES } from '../../src/search/subject-candidates.ts';

test('Book rank bounds retain all possible indexed facet matches and distinguish empty from unknown', () => {
  assert.deepEqual(discoveryBookRankFilter({ statements: [], facts: [] }), { keywords: [], wordCount: [] });
  const tag = newId(0);
  const other = newId(1);
  const statements = [`schema:keywords=${other}`, `schema:keywords=${tag}`, 'schema:wordCount=150'];
  const facts = [
    { property: 'schema:wordCount', unit: '1', amount: 150, qualifiers: [] },
    { property: 'schema:wordCount', unit: '1', amount: 220, qualifiers: [] },
    { property: 'schema:wordCount', unit: 'different', amount: 999, qualifiers: [] },
  ];
  const expected = { keywords: [tag, other].sort(), wordCount: [150, 220] };
  assert.deepEqual(discoveryBookRankFilter({ statements, facts }), expected);
  assert.deepEqual(discoveryBookRankFilter({ statements, facts, relation_facet_overflow: ['schema:keywords'] }), {
    ...expected,
    keywords: null,
  });
  assert.deepEqual(discoveryBookRankFilter({ statements, facts, relation_facet_overflow: ['schema:wordCount'] }), {
    ...expected,
    wordCount: null,
  });
  assert.equal(discoveryBookRankFilter({ statements, facts: [] }).wordCount, null);
  const excessive = Array.from({ length: MAX_RELATION_FACET_VALUES + 1 }, () => `schema:keywords=${newId(0)}`);
  assert.equal(discoveryBookRankFilter({ statements: excessive, facts }).keywords, null);
});

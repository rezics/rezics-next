import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { createRequiredBookTerms, indexedBookTerms } from '../../src/search/book-rank-terms.ts';
import { hasBookRankAnalysis } from '../../src/search/indices.ts';
import { compileText, type TextNode } from '../../src/search/text.ts';
import discovery from '../../db/search/indices/discovery.json';
import { createDiscoveryFixture } from './support/discovery-fixture.ts';

test('only the canonical analyzer and complete copy_to source set can bound Book text', () => {
  const { settings, mappings } = discovery;
  const { properties } = mappings;
  const altered = (changes: Record<string, unknown>) =>
    hasBookRankAnalysis(settings, { properties: { ...properties, ...changes } });
  assert.ok(hasBookRankAnalysis(settings, mappings));
  assert.equal(hasBookRankAnalysis({ analysis: {} }, mappings), false);
  assert.equal(altered({ names: {} }), false);
  assert.equal(altered({ search_text: { ...properties.search_text, search_analyzer: 'standard' } }), false);
  assert.equal(altered({ credited: { properties: { word: { copy_to: ['search_text'] } } } }), false);
});

test('Book bounds preserve native AND matches across aliases, descriptions, scripts and repeated terms', async () => {
  const f = await createDiscoveryFixture('rank-terms-' + crypto.randomUUID().slice(0, 8) + '-', 'active');
  try {
    const read = createRequiredBookTerms(f.search);
    const demand = (text: TextNode) => read(f.search, f.target, { text });
    const term = (value: string) => ({ kind: 'term' as const, value });
    const documents = [
      { names: ['The Salt Garden', '海風'], descriptions: ['風航誌', 'An island archive'] },
      { names: ['Tokyo harbour 東京'], descriptions: ['A guide to sea travel.'] },
      { names: ['MIDNIGHT'], descriptions: ['We chose the journey.', 'Echo'] },
      { names: ['Ｅｃｈｏ'], descriptions: [] },
      { names: ['海風航誌'], descriptions: [] },
    ];
    const capacities = [];
    for (const [i, document] of documents.entries()) {
      capacities.push(await indexedBookTerms(f.search, f.target, document));
      await f.search.request('PUT', '/' + f.index + '/_doc/' + i, document);
    }
    await f.search.request('POST', '/' + f.index + '/_refresh');
    assert.deepEqual(capacities[3], [1, 0]);
    assert.deepEqual(capacities[4], [0, 3]);
    const cases: [TextNode, number[], number[]][] = [
      [term('海風航誌'), [0, 4], [0, 3]],
      [term('echo Echo echo'), [2, 3], [1, 0]],
      [term('the'), [0, 2], [1, 0]],
      [term('Tokyo 東京'), [1], [1, 1]],
      [{ kind: 'and', children: [term('MIDNIGHT'), term('journey')] }, [2], [2, 0]],
    ];
    for (const [text, exact, counts] of cases) {
      const required = await demand(text);
      assert.deepEqual(required, counts);
      const { query } = compileText(text, { field: 'search_text', prefix: 't' });
      const { body } = await f.search.request<{ hits: { hits: { _id: string }[] } }>(
        'POST',
        '/' + f.index + '/_search',
        { query, _source: false },
      );
      const ids = body.hits.hits.map((hit) => Number(hit._id)).sort();
      assert.deepEqual(ids, exact);
      const excluded: number[] = capacities.flatMap((cap, i) =>
        cap && required && (cap[0] < required[0] || cap[1] < required[1]) ? [i] : [],
      );
      assert.ok(excluded.length > 0);
      assert.ok(ids.every((id) => !excluded.includes(id)));
    }
    assert.equal(await demand({ kind: 'or', children: [term('Tokyo'), term('journey')] }), undefined);
    assert.equal(await demand({ kind: 'and', children: [term('Tokyo'), term('/')] }), undefined);
    assert.equal(await demand(term('/')), undefined);
    assert.equal(
      await indexedBookTerms(f.search, f.target, { names: ['too long'], descriptions: ['a'.repeat(4100)] }),
      undefined,
    );
    assert.equal(
      await indexedBookTerms(f.search, f.target, { names: Array(65).fill('x'), descriptions: [] }),
      undefined,
    );
  } finally {
    await f.close();
  }
}, 120_000);

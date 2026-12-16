import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { bookBirthAnalysisFor } from '../../src/search/book-birth-analysis.ts';
import { prepareBoundedSortKeys } from '../../src/search/bounded-sort-keys.ts';
import { analyzeInstalledMany, CJK_ANALYZER, NAME_KEY_NORMALIZER } from '../../src/search/engine-analysis.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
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
    assert.deepEqual(capacities[3]?.terms, [1, 0]);
    assert.deepEqual(capacities[4]?.terms, [0, 3]);
    const echo = await demand(term('echo'));
    assert.ok(echo && capacities[3]?.termSlots?.includes(echo.slot));
    const unrelated = await demand(term('harbour'));
    assert.ok(unrelated && !capacities[3]?.termSlots?.includes(unrelated.slot));
    const many = await indexedBookTerms(f.search, f.target, {
      names: Array.from({ length: 17 }, (_, i) => 'voice' + i),
      descriptions: [],
    });
    assert.deepEqual(many, { terms: [17, 0] });
    const cases: [TextNode, number[], number[]][] = [
      [term('海風航誌'), [0, 4], [0, 3]],
      [term('echo Echo echo'), [2, 3], [1, 0]],
      [term('the'), [0, 2], [1, 0]],
      [term('Tokyo 東京'), [1], [1, 1]],
      [{ kind: 'and', children: [term('MIDNIGHT'), term('journey')] }, [2], [2, 0]],
    ];
    for (const [text, exact, counts] of cases) {
      const required = await demand(text);
      assert.ok(required);
      assert.deepEqual(required.counts, counts);
      const { query } = compileText(text, { field: 'search_text', prefix: 't' });
      const { body } = await f.search.request<{ hits: { hits: { _id: string }[] } }>(
        'POST',
        '/' + f.index + '/_search',
        { query, _source: false },
      );
      const ids = body.hits.hits.map((hit) => Number(hit._id)).sort();
      assert.deepEqual(ids, exact);
      const excluded: number[] = capacities.flatMap((cap, i) =>
        cap &&
        (cap.terms[0] < required.counts[0] ||
          cap.terms[1] < required.counts[1] ||
          (cap.termSlots && !cap.termSlots.includes(required.slot)))
          ? [i]
          : [],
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

test('ready Books keep independent native offsets, names and term capacities when sharing each physical request', async () => {
  const f = await createDiscoveryFixture('rank-analysis-' + crypto.randomUUID().slice(0, 8) + '-', 'active');
  try {
    const calls: string[] = [];
    const transport: OpenSearch = {
      ...f.search,
      async request<T>(...args: Parameters<OpenSearch['request']>) {
        if (args[1].endsWith('/_analyze')) {
          assert.equal(args[1], '/' + f.index + '/_analyze');
          const input = args[2] as { normalizer?: string; analyzer: string };
          calls.push(input.normalizer ?? input.analyzer);
        }
        return f.search.request<T>(...args);
      },
    };
    const birth = bookBirthAnalysisFor(transport, f.index)(f.target.incarnation, f.target.uuid);
    const documents = [
      { names: ['／！？—', ''], descriptions: ['...', '   '] },
      { names: ['海風航誌', '𠀀海'], descriptions: ['qz', '海風航誌', ''] },
      { names: ['ＱＺ', 'qz'], descriptions: ['QZ', 'QZ'] },
      { names: ['München 北海道', '東京'], descriptions: ['αβγ abc DEF!', '', 'Привет'] },
    ];
    const inputs = documents.map(({ names, descriptions }) => [...names, ...descriptions]);
    const tokens = await Promise.all(
      inputs.map((text) => analyzeInstalledMany(f.search, f.index, { analyzer: CJK_ANALYZER, text })),
    );
    assert.deepEqual(await Promise.all(inputs.map((text) => birth.terms(text))), tokens);
    assert.deepEqual(calls.splice(0), [CJK_ANALYZER]);

    const actions = documents.map(({ names }) => [{ op: 'index' as const, document: { name_sort: names[0]! } }]);
    const sorted = await Promise.all(actions.map((page) => prepareBoundedSortKeys(f.search, f.index, page)));
    const capacities = await Promise.all(documents.map((doc) => indexedBookTerms(transport, f.target, doc)));
    assert.equal(capacities[0], undefined);
    assert.deepEqual(capacities[2]?.terms, [1, 0]);
    assert.deepEqual(calls.splice(0), Array(4).fill(CJK_ANALYZER));
    const [keys, actual] = await Promise.all([
      Promise.all(actions.map((page) => prepareBoundedSortKeys(transport, f.index, page, birth))),
      Promise.all(documents.map((doc) => indexedBookTerms(transport, f.target, doc, birth))),
    ]);
    assert.deepEqual(keys, sorted);
    assert.deepEqual(actual, capacities);
    assert.deepEqual(calls.splice(0).sort(), [CJK_ANALYZER, NAME_KEY_NORMALIZER].sort());

    const heavy = documents.slice(0, 2).map((doc) => ({ ...doc, descriptions: ['文'.repeat(800)] }));
    const separate = await Promise.all(heavy.map((doc) => indexedBookTerms(f.search, f.target, doc)));
    assert.deepEqual(
      await Promise.all(heavy.map((doc) => indexedBookTerms(transport, f.target, doc, birth))),
      separate,
    );
    assert.deepEqual(calls.splice(0), [CJK_ANALYZER, CJK_ANALYZER]);
    const moved = { ...f.target, incarnation: crypto.randomUUID() };
    assert.equal(await indexedBookTerms(transport, moved, documents[1]!, birth), undefined);
    assert.deepEqual(calls, []);
  } finally {
    await f.close();
  }
}, 120_000);

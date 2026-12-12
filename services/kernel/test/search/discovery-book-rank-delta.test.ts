import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import type { PublicFilterProjectionMeaning } from '../../src/semantic/index.ts';
import { readDiscoveryBookRankDelta } from '../../src/search/discovery-book-rank-delta.ts';
import { discoveryDocumentId } from '../../src/search/discovery-documents.ts';
import type { DiscoveryConsumerCaptureInput, DiscoveryRegistry } from '../../src/search/discovery.ts';

test('only an exact, explicitly disjoint engine reply can carry a moved Book cut into FINAL', async () => {
  const target = { prefix: 'rank-', generation: 1, uuid: 'fixture', incarnation: crypto.randomUUID() };
  const index = 'rank-discovery-g1';
  const registry = {
    entries: [{ owner: 'semantic', kind: 'schema:Book' }],
    key: (value: unknown) => value,
  } as unknown as DiscoveryRegistry;
  const id = newId(2);
  const nativeId = discoveryDocumentId(registry, { route: 2, id, kind: 'schema:Book', owner: 'semantic' });
  const capture: DiscoveryConsumerCaptureInput = {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    sort: 'relevance',
    size: 5,
    pageSize: 2,
    text: { kind: 'term', value: 'ocean' },
    filterDocument: {
      and: [
        { type: { in: ['schema:Book'] } },
        { statement: { property: 'schema:keywords', in: [newId(0)] } },
        { statement: { property: 'schema:wordCount', range: { gte: 100, unit: '1' } } },
      ],
    },
  };
  const meaning = {
    digest: 'fixture',
    release: {
      types: { 'schema:Book': { facets: ['schema:keywords', 'schema:wordCount'] } },
      properties: {
        'schema:keywords': { datatype: 'wikibase-item' },
        'schema:wordCount': { datatype: 'quantity', units: ['1'] },
      },
    },
  } as unknown as PublicFilterProjectionMeaning;
  const queried = {
    consumer: {
      physicalTarget: index,
      incarnation: target.uuid,
      consumerGeneration: 'c',
      projectionGeneration: 'p',
      meaningDigest: meaning.digest,
      readDefinition: 'fixture',
    },
    snapshot: { observation: '0:fixture', pit: 'fixture', kind: 'pit' as const },
  };
  const original = { allocation: target.incarnation, lineage: 'fixture', lanes: ['0', '0', '0', '0'] };
  const current = { ...original, lanes: ['1', '0', '0', '0'] };
  const run = async (
    marks: readonly string[],
    version = 11,
    remainingInputs = 27,
    includeSubtype = false,
    pending = false,
    scoped = false,
  ) => {
    let keys = 0;
    let calls = 0;
    const source = registry.entries[0]!;
    assert.equal(source.owner, 'semantic');
    const result = await readDiscoveryBookRankDelta({
      queried,
      target,
      registry: includeSubtype
        ? { ...registry, entries: [...registry.entries, { ...source, kind: 'fixture:BookVariant' }] }
        : registry,
      meaning: includeSubtype
        ? {
            ...meaning,
            release: {
              ...meaning.release,
              types: {
                ...meaning.release.types,
                'fixture:BookVariant': { ...meaning.release.types['schema:Book']!, bases: ['schema:Book'] },
              },
            },
          }
        : meaning,
      capture,
      remainingInputs,
      scoped,
      reserve: (count) => {
        keys += count;
      },
      read: async (statement) => {
        if (!pending)
          return {
            rows: [
              {
                status: 'complete',
                examined: 1,
                original_cut: original,
                copy_cut: current,
                live: [{ id, version: '11', route: 2 }],
              },
            ],
          };
        if (!statement.name.includes('scoped')) {
          assert.equal(keys, 16);
          return { rows: [{ status: 'unproven', examined: 0, original_cut: original, copy_cut: null, live: [] }] };
        }
        assert.equal(keys, scoped ? 20 : 36);
        return {
          rows: [
            {
              status: 'complete',
              examined: 0,
              original_cut: original,
              copy_cut: { ...current, scope: true },
              live: [],
            },
          ],
        };
      },
      search: {
        async request<T>(_method: string, _path: string, body: unknown) {
          calls++;
          assert.match(JSON.stringify(body), /relation_facet_overflow/);
          assert.match(JSON.stringify(body), /"ids"/);
          return {
            status: 200,
            body: {
              timed_out: false,
              _shards: { total: 1, successful: 1, skipped: 0, failed: 0 },
              hits: { hits: [{ _id: nativeId, _index: index, _version: version, matched_queries: marks }] },
            } as T,
          };
        },
        async bulk() {
          assert.fail('Rank delta is a read');
        },
      },
    });
    return { result, keys, calls };
  };
  assert.deepEqual(await run(['book_rank_disjoint']), {
    result: { status: 'disjoint', cuts: { original, current } },
    keys: 18,
    calls: 1,
  });
  assert.equal((await run(['book_rank_possible'])).result.status, 'changed');
  assert.equal((await run(['book_rank_possible', 'book_rank_disjoint'])).result.status, 'unproven');
  assert.equal((await run([])).result.status, 'unproven');
  assert.equal((await run(['book_rank_disjoint'], 12)).result.status, 'unproven');
  assert.deepEqual(await run(['book_rank_disjoint'], 11, 26), {
    result: { status: 'unproven' },
    keys: 17,
    calls: 0,
  });
  assert.deepEqual(await run(['book_rank_disjoint'], 11, 26, true), {
    result: { status: 'unproven' },
    keys: 0,
    calls: 0,
  });
  assert.deepEqual(await run([], 11, 50, false, true), {
    result: { status: 'disjoint', cuts: { original, current: { ...current, scope: true } } },
    keys: 36,
    calls: 0,
  });
  assert.deepEqual(await run([], 11, 49, false, true), {
    result: { status: 'unproven' },
    keys: 16,
    calls: 0,
  });
  assert.deepEqual(await run([], 11, 34, false, true, true), {
    result: { status: 'disjoint', cuts: { original, current: { ...current, scope: true } } },
    keys: 20,
    calls: 0,
  });
  assert.deepEqual(await run([], 11, 33, false, true, true), {
    result: { status: 'unproven' },
    keys: 0,
    calls: 0,
  });
});

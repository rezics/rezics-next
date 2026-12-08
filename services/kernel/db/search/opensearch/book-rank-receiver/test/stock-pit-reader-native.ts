import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createBookRankReceiver } from '../../../../../src/search/book-rank-receiver.ts';
import { createOpenSearch } from '../../../../../src/search/opensearch.ts';

const { OPENSEARCH_URL, REZICS_BOOK_RANK_REQUEST_KEY, REZICS_BOOK_RANK_RECEIPT_KEY } = process.env;
assert.ok(
  OPENSEARCH_URL && REZICS_BOOK_RANK_REQUEST_KEY && REZICS_BOOK_RANK_RECEIPT_KEY,
  'The native fixture needs a disposable OpenSearch with the rank receiver enabled',
);
const engine = createOpenSearch(OPENSEARCH_URL);
const receiver = createBookRankReceiver(engine, {
  request: Buffer.from(REZICS_BOOK_RANK_REQUEST_KEY, 'hex'),
  receipt: Buffer.from(REZICS_BOOK_RANK_RECEIPT_KEY, 'hex'),
});
const context = () => ({ deadline: Date.now() + 3_000 });
const index = `pit-reader-${randomUUID()}-discovery-g1`;
const settings = {
  number_of_shards: 1,
  number_of_replicas: 0,
  'index.search.concurrent_segment_search.mode': 'none',
  'index.search.idle.after': '100ms',
};
const pits = new Set<string>();

async function open() {
  const { body } = await engine.request<{ pit_id: string }>('POST', `/${index}/_search/point_in_time`, undefined, {
    query: { keep_alive: '60s', allow_partial_pit_creation: false },
  });
  assert.ok(body.pit_id);
  pits.add(body.pit_id);
  return body.pit_id;
}

async function rank(pit: string) {
  const { body } = await engine.request<{ pit_id: string; hits: { hits: { _id: string }[] } }>(
    'POST',
    '/_search',
    {
      pit: { id: pit },
      size: 2,
      query: {
        bool: {
          must: [{ match: { title: 'amber topaz' } }],
          filter: [{ term: { kind: 'book' } }],
        },
      },
      sort: [{ _score: 'desc' }, { key: 'asc' }],
    },
    { query: { search_type: 'dfs_query_then_fetch', allow_partial_search_results: false } },
  );
  assert.equal(body.pit_id, pit);
  return body.hits.hits.map((hit) => hit._id);
}

async function close(pit: string) {
  const { body } = await engine.request<{ pits: { successful: boolean }[] }>('DELETE', '/_search/point_in_time', {
    pit_id: [pit],
  });
  assert.equal(body.pits[0]?.successful, true);
  pits.delete(pit);
}

await engine.request('PUT', `/${index}`, {
  settings,
  mappings: { properties: { kind: { type: 'keyword' }, key: { type: 'keyword' }, title: { type: 'text' } } },
});
try {
  const { body } = await engine.request<Record<string, { settings: { index: { uuid: string } } }>>(
    'GET',
    `/${index}/_settings`,
  );
  const target = { index, indexUuid: body[index]!.settings.index.uuid };
  const docs = [
    { index: { _index: index, _id: 'a' } },
    { key: 'a', kind: 'book', title: 'amber' },
    { index: { _index: index, _id: 'b' } },
    { key: 'b', kind: 'book', title: 'topaz' },
  ];
  assert.equal((await engine.bulk<{ errors: boolean }>(docs)).errors, false);
  await engine.request('POST', `/${index}/_refresh`);
  const before = await open();
  assert.deepEqual(await rank(before), ['a', 'b']);
  const old = await receiver.captureStockPit({ ...target, pit: before }, context());
  assert.ok(old, 'the stock DFS PIT has a physical reader witness');
  assert.equal(await receiver.stockReaderCurrent(old, context()), true);
  assert.equal(await receiver.captureStockPit({ ...target, pit: before + 'A' }, context()), undefined);
  assert.equal(
    await receiver.captureStockPit({ ...target, indexUuid: randomUUID(), pit: before }, context()),
    undefined,
  );
  assert.equal(await receiver.stockReaderCurrent({ ...old, boot: randomUUID() }, context()), false);

  const outsiders = Array.from({ length: 40 }, (_, i) => [
    { index: { _index: index, _id: `other-${i}` } },
    { kind: 'other', title: 'amber' },
  ]).flat();
  // Let scheduled refresh skip the idle shard. The ordinary capture reads
  // the older external reader, while a fresh PIT must await the pending write.
  await Bun.sleep(150);
  assert.equal((await engine.bulk<{ errors: boolean }>(outsiders)).errors, false);
  await Bun.sleep(1_400);
  assert.equal((await receiver.capture(target, context()))?.reader, old.reader);
  assert.equal(await receiver.stockReaderCurrent(old, context()), false);
  assert.deepEqual(await rank(before), ['a', 'b']);
  assert.deepEqual(await receiver.captureStockPit({ ...target, pit: before }, context()), old);
  const after = await open();
  assert.deepEqual(await rank(after), ['b', 'a']);
  const updated = await receiver.captureStockPit({ ...target, pit: after }, context());
  assert.ok(updated);
  assert.equal(updated.history, old.history);
  assert.notEqual(updated.reader, old.reader);
  assert.equal(await receiver.stockReaderCurrent(updated, context()), true);
  await close(after);
  assert.equal(await receiver.captureStockPit({ ...target, pit: after }, context()), undefined);
  assert.equal(await receiver.stockReaderCurrent(updated, context()), true);
  console.log('Verified stock PIT reader identity, non-Book BM25 refresh after search idle, and PIT retirement.');
} finally {
  try {
    for (const pit of pits) await close(pit);
  } finally {
    await engine.request('DELETE', `/${index}`);
  }
}

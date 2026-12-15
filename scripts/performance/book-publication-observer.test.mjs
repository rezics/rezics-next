import assert from 'node:assert/strict';
import test from 'node:test';
import { timelyOriginals, visibleBooks } from './book-publication-observer.mjs';

const id = '019a1b2c-3d4e-7f00-8a00-ed170e000193';
const index = 'test-index-1';
const batch = [
  { subjectId: id, partitionNo: 127, position: '13', subjectVersion: '13' },
  { subjectId: '019a1b2c-3d4e-7f00-8a00-ed170e000194', partitionNo: 127, position: '14', subjectVersion: '14' },
];
const hit = {
  _index: index,
  _id: id,
  _version: 13,
  _source: { id, partition: 127, type: 'schema:Book' },
};
const discovery = {
  _index: index,
  _id: 'discovery-v1:schema%3ABook:' + id,
  _version: 15,
  _source: { id, partition: 127, source_position: '15', owner: 'semantic', kind: 'schema:Book' },
};

function response(...hits) {
  return {
    status: 200,
    body: {
      timed_out: false,
      _shards: { total: 2, successful: 2, failed: 0 },
      hits: { hits, total: { relation: 'eq', value: hits.length } },
    },
  };
}

test('only the same on-time native commit can earn both the HTTP and publication credit', () => {
  const originals = batch.map((b, i) => ({ ...b, epoch: 1, transactionId: String(i) }));
  const first = { ...originals[0], timely: true };
  const late = { ...originals[1], timely: false };
  assert.deepEqual(timelyOriginals(originals, [late, first]), new Set([id]));
  assert.deepEqual(timelyOriginals(originals, [late]), new Set());
  for (const key of ['transactionId', 'partitionNo', 'epoch', 'position', 'subjectId', 'timely'])
    assert.throws(() => timelyOriginals(originals, [{ ...first, [key]: 'wrong' }]));
  assert.throws(() => timelyOriginals(originals, [first, first]));
  assert.throws(() => timelyOriginals([originals[0], originals[0]], []));
});

test('a physical page covers only the originals actually visible in that family', () => {
  assert.deepEqual(visibleBooks('subject', index, batch, response(hit)), new Set([id]));
  assert.deepEqual(visibleBooks('discovery', index, batch, response(discovery)), new Set([id]));
  assert.deepEqual(visibleBooks('subject', index, batch, response()), new Set());
  for (const invalid of [
    response(hit, hit),
    response(discovery),
    response({ ...hit, _index: 'other' }),
    response({ ...hit, _version: 12 }),
    response({ ...hit, _version: 2 ** 53 }),
    response({ ...hit, _source: { ...hit._source, id: batch[1].subjectId } }),
    response({ ...hit, _source: { ...hit._source, partition: 128 } }),
  ])
    assert.throws(() => visibleBooks('subject', index, batch, invalid), /identity/);
  for (const patch of [{ source_position: '16' }, { kind: 'schema:Chapter' }, { owner: 'content' }])
    assert.throws(
      () =>
        visibleBooks(
          'discovery',
          index,
          batch,
          response({ ...discovery, _source: { ...discovery._source, ...patch } }),
        ),
      /identity/,
    );
});

test('a different valid Subject version remains pending until its own receipt matches', () => {
  const next = { ...hit, _version: 14 };
  const changed = [{ ...batch[0], subjectVersion: '14' }];
  assert.deepEqual(visibleBooks('subject', index, batch, response(next)), new Set());
  assert.deepEqual(visibleBooks('subject', index, changed, response(hit)), new Set());
  assert.deepEqual(visibleBooks('subject', index, changed, response(next)), new Set([id]));
  assert.throws(() => visibleBooks('subject', index, batch, response(next, next)), /identity/);
  for (const subjectVersion of [undefined, null, '12', '013', 'wrong'])
    assert.throws(
      () => visibleBooks('subject', index, [{ ...batch[0], subjectVersion }], response(hit)),
      /settlement version/,
    );
});

test('a complete-looking hit cannot hide a partial, timed out or truncated search', () => {
  for (const change of [
    { timed_out: true },
    { _shards: { total: 2, successful: 1, failed: 1 } },
    { _shards: { total: 2, successful: 1, failed: 0 } },
    { hits: { hits: [hit], total: { relation: 'eq', value: 2 } } },
    { hits: { hits: [hit], total: { relation: 'gte', value: 1 } } },
  ]) {
    const partial = response(hit);
    Object.assign(partial.body, change);
    assert.throws(() => visibleBooks('subject', index, batch, partial), /shard/);
  }
});

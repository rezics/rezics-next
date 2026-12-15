import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { createBookBirthAdmission, type BookBirthWrite } from '../../src/search/discovery-book-dispatch.ts';
import { writeDiscoveryBookBirthItems, IndexWriteError } from '../../src/search/write-actions.ts';

function write(home: number): BookBirthWrite {
  return {
    home,
    action: {
      id: 'book-' + home,
      op: 'index',
      version: 2n,
      document: { id: 'book-' + home },
    } as BookBirthWrite['action'],
    body: 'wire-' + home,
    intent: {
      key: { route: home * 16, id: 'book-' + home },
      position: 2n,
      rankFilter: { keywords: [], wordCount: [] },
    },
    retain: async () => true,
  };
}

test('idle dispatch starts immediately and a paced leader seals eight ready homes before readmission', async () => {
  const batches: number[][] = [];
  const closed = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  let parked = 0;
  const admit = createBookBirthAdmission(
    async (writes) => {
      batches.push(writes.map(({ home }) => home));
      return writes.map(() => ({ status: 'fulfilled', value: 'covered' }));
    },
    async (wait) => {
      const leader = parked++ === 0;
      const value = await wait;
      if (leader) {
        closed.resolve();
        await resume.promise;
      }
      return value;
    },
    50,
  );
  const cold = admit(10).dispatch(write(10));
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(batches, [[10]]);
  assert.equal(parked, 0);
  assert.equal(await cold, 'covered');
  const first = admit(0);
  const writes = [first.dispatch(write(0))];
  for (const i of [1, 2, 3, 4, 5, 6, 7]) writes.push(admit(i).dispatch(write(i)));
  await closed.promise;
  assert.equal(parked, 8);
  assert.deepEqual(batches, [[10]]);
  const late = admit(8).dispatch(write(8));
  resume.resolve();
  assert.deepEqual(await Promise.all(writes), Array(8).fill('covered'));
  assert.equal(await late, 'covered');
  assert.deepEqual(batches, [[10], [0, 1, 2, 3, 4, 5, 6, 7], [8]]);
});

test('only the nominated relay writer and home are eligible before dispatch', async () => {
  const dispatch = async (writes: BookBirthWrite[]) =>
    writes.map(() => ({ status: 'fulfilled', value: 'covered' }) as const);
  const admit = createBookBirthAdmission(dispatch);
  const first = admit(3);
  assert.equal(first.eligible(dispatch, 3), true);
  assert.equal(first.eligible(dispatch, 4), false);
  assert.equal(first.eligible(dispatch.bind(null), 3), false);
  const result = first.dispatch(write(3));
  assert.equal(first.eligible(dispatch, 3), false);
  assert.equal(await result, 'covered');
  const held = admit(4);
  held.skip();
  assert.equal(held.eligible(dispatch, 4), false);
  assert.equal(await held.dispatch(write(4)), 'ordinary');
});

test('freeze ready homes across intake turns, skip withdrawn members and release later singletons', async () => {
  const batches: number[][] = [];
  const admit = createBookBirthAdmission(async (writes) => {
    batches.push(writes.map(({ home }) => home));
    return writes.map(() => ({ status: 'fulfilled', value: { refresh: undefined } }));
  });
  const enrolled = [0, 1, 2, 3].map(admit);
  await Promise.resolve();
  enrolled.push(admit(4));
  await Promise.resolve();
  enrolled.push(admit(5), admit(6));
  enrolled[1]!.skip();
  enrolled[3]!.skip();
  assert.deepEqual(await Promise.all(enrolled.map((member, home) => member.dispatch(write(home)))), [
    { refresh: undefined },
    'ordinary',
    { refresh: undefined },
    'ordinary',
    { refresh: undefined },
    { refresh: undefined },
    { refresh: undefined },
  ]);
  assert.deepEqual(batches, [[0, 2, 4, 5, 6]]);
  const first = admit(7);
  await Promise.resolve();
  const peer = admit(8);
  const dispatched = first.dispatch(write(7));
  await Promise.all([dispatched, peer.dispatch(write(8))]);
  assert.deepEqual(batches, [
    [0, 2, 4, 5, 6],
    [7, 8],
  ]);
});

test('a repeated home starts a separate dispatch and its failed predecessor cannot settle it', async () => {
  const batches: number[][] = [];
  const refused = new Error('first original failed');
  const admit = createBookBirthAdmission(async (writes) => {
    batches.push(writes.map(({ home }) => home));
    return writes.map(({ home }) =>
      home === 2 && batches.length === 1
        ? { status: 'rejected', reason: refused }
        : { status: 'fulfilled', value: 'covered' },
    );
  });
  const results = await Promise.allSettled([1, 2, 2, 3].map((home) => admit(home).dispatch(write(home))));
  assert.deepEqual(batches, [
    [1, 2],
    [2, 3],
  ]);
  assert.deepEqual(results, [
    { status: 'fulfilled', value: 'covered' },
    { status: 'rejected', reason: refused },
    { status: 'fulfilled', value: 'covered' },
    { status: 'fulfilled', value: 'covered' },
  ]);
});

test.each([1, 2])('the ready turn releases %i Books while one peer remains pending', async (count) => {
  const batches: number[][] = [];
  const admit = createBookBirthAdmission(async (writes) => {
    batches.push(writes.map(({ home }) => home));
    return writes.map(() => ({ status: 'fulfilled', value: { refresh: undefined } }));
  });
  const ready = Array.from({ length: count }, (_, home) => ({ home, admitted: admit(home) }));
  const held = admit(count);
  const dispositions: unknown[] = [];
  const readyWrites = Promise.all(
    ready.map(async ({ home, admitted }) => {
      dispositions[home] = await admitted.dispatch(write(home));
    }),
  );
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(dispositions, Array(count).fill({ refresh: undefined }));
  await readyWrites;
  assert.deepEqual(await held.dispatch(write(count)), { refresh: undefined });
  assert.deepEqual(batches, count === 1 ? [[0], [1]] : [[0, 1], [2]]);
});

test('more small homes share the same wire ceiling and oversize bodies keep independent custody', async () => {
  const batches: number[][] = [];
  const admit = createBookBirthAdmission(async (writes) => {
    batches.push(writes.map(({ home }) => home));
    assert.ok(writes.reduce((sum, item) => sum + Buffer.byteLength(item.body), 0) <= 256 * 1024);
    return writes.map(() => ({ status: 'fulfilled', value: 'covered' }));
  });
  const sized = (home: number, size: number) => admit(home).dispatch({ ...write(home), body: 'ü'.repeat(size * 512) });
  assert.deepEqual(await Promise.all([64, 64, 64, 65, 63, 2, 3].map((size, home) => sized(home, size))), [
    'covered',
    'covered',
    'covered',
    'ordinary',
    'covered',
    'covered',
    'covered',
  ]);
  assert.deepEqual(batches, [
    [0, 1, 2, 4],
    [5, 6],
  ]);
});

const entries = [0, 1, 2].map(write);
const index = 'test-discovery-g1';
const success = (id: string) => ({
  index: {
    _id: id,
    _index: index,
    _version: 2,
    _seq_no: 1,
    _primary_term: 1,
    result: 'created',
    _shards: { total: 1, successful: 1, failed: 0 },
    status: 201,
  },
});
const conflict = (id: string) => ({
  index: {
    _id: id,
    _index: index,
    status: 409,
    error: {
      type: 'version_conflict_engine_exception',
      reason: 'version 2 exists',
      index,
      index_uuid: 'uuid',
      shard: '0',
    },
  },
});
const failure = (id: string) => ({
  index: { _id: id, _index: index, status: 429, error: { type: 'rejected_execution_exception', reason: 'busy' } },
});
const normal = entries.map(({ action }) => success(action.id));
const mixed = [normal[0], failure('book-1'), conflict('book-2')];
const send = (reply: unknown) =>
  writeDiscoveryBookBirthItems(
    {
      async request() {
        assert.fail('A grouped send uses only the native bulk transport');
      },
      async bulk() {
        assert.fail('Discovery writes require exact external versions');
      },
      async bulkRaw<T>(body: string, opts: unknown) {
        assert.equal(body, 'wire-0wire-1wire-2');
        assert.deepEqual(opts, { query: { require_alias: true, refresh: 'false', wait_for_active_shards: 'all' } });
        if (reply instanceof Error) throw reply;
        return reply as T;
      },
    },
    index,
    'uuid',
    entries,
  );

test('exact successes, native conflicts and identified item failures yield positional outcomes', async () => {
  const coordinates = { sequence: 1, primaryTerm: 1 };
  assert.deepEqual(await send({ errors: false, items: normal }), [coordinates, coordinates, coordinates]);
  const outcomes = await send({ errors: true, items: mixed });
  assert.deepEqual(
    outcomes.map((v) => v instanceof IndexWriteError),
    [false, true, false],
  );
  assert.deepEqual(outcomes[0], coordinates);
  assert.equal(outcomes[2], undefined);
});

test('lost, misplaced, inconsistent and contradictory group replies release no outcomes', async () => {
  for (const reply of [
    new Error('timeout'),
    {},
    { errors: false, items: normal.slice(1) },
    { errors: true, items: normal },
    { errors: false, items: mixed },
    { errors: false, items: normal.toReversed() },
    {
      errors: true,
      items: [
        normal[0],
        failure('book-1'),
        {
          index: { ...conflict('book-2').index, error: { ...conflict('book-2').index.error, index_uuid: 'replaced' } },
        },
      ],
    },
    { errors: true, items: [normal[0], failure('foreign'), normal[2]] },
    { errors: true, items: [normal[0], { index: { ...failure('book-1').index, result: 'created' } }, normal[2]] },
    { errors: true, items: [normal[0], { index: { ...failure('book-1').index, error: {} } }, normal[2]] },
    { errors: true, items: [normal[0], failure('book-1'), { index: { ...normal[2]!.index, _version: 3 } }] },
  ])
    await expect(send(reply)).rejects.toThrow();
});

import { expect, test } from 'bun:test';
import type pg from 'pg';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { captureSubjectCohortCut } from './support/subject-cohort-capture.ts';

const scope = {
  runId: 'owned-book-fixture',
  workload: 'ordinary-book-publication',
  release: 'installed-release',
  consumer: 'subject-test-consumer',
  incarnation: 'subject-test-incarnation',
  index: 'subject-test-index',
};
const books = [
  { id: 'ef31f77f-1c9d-415e-9fa2-f40fd18ce171', home: 7, epoch: 1 },
  { id: '30cd2aa4-49f2-410a-89e9-9058068bd76a', home: 9, epoch: 2 },
];
const rows = [
  {
    ...books[0],
    active: true,
    reset_revision: '232',
    birth_epoch: 1,
    birth_position: '11',
    checkpoint_epoch: 1,
    checkpoint_position: '10',
    writer_incarnation: scope.incarnation,
    writer_epoch: 1,
    source_position: '13',
    visible_transaction: 'exact-confirmation',
    settled_transaction: 'exact-confirmation',
  },
  {
    ...books[1],
    active: true,
    reset_revision: '232',
    birth_epoch: null,
    birth_position: null,
    checkpoint_epoch: null,
    checkpoint_position: null,
    writer_incarnation: null,
    writer_epoch: null,
    source_position: null,
    visible_transaction: null,
    settled_transaction: null,
  },
];

function runCapture(after = rows, physicalVersion = 13) {
  const pendingReads = [rows, after];
  const pool = {
    async query(_sql: string, params: unknown[]) {
      expect(params).toEqual([books.map(({ id }) => id), [7, 9], scope.consumer, scope.index]);
      return { rows: pendingReads.shift() };
    },
  } as unknown as pg.Pool;
  const readPaths: string[] = [];
  const search: OpenSearch = {
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      readPaths.push(args[1]);
      return {
        status: 200,
        body: {
          timed_out: false,
          _shards: { total: 1, successful: 1, skipped: 0, failed: 0 },
          hits: { hits: [{ _id: books[0]!.id, _index: scope.index, _version: physicalVersion }] },
        } as T,
      };
    },
    async bulk() {
      throw new Error('A cohort cut only reads');
    },
  };
  return { cut: captureSubjectCohortCut(pool, search, scope, books), pendingReads, readPaths };
}

test('a fixed roster has one native cut spanning the physical read with independent frontiers', async () => {
  const { cut, pendingReads, readPaths } = runCapture();
  const observed = await cut;
  expect(observed).toMatchObject({
    runId: scope.runId,
    resetRevision: '232',
    complete: true,
    books: [
      {
        ...books[0],
        birth: { epoch: 1, position: '11' },
        settlement: {
          incarnation: scope.incarnation,
          sourcePosition: '13',
          physicalVersion: '13',
          visibleTransactionId: 'exact-confirmation',
          settledTransactionId: 'exact-confirmation',
        },
        checkpoint: null,
      },
      { ...books[1], birth: null, settlement: null, checkpoint: null },
    ],
  });
  expect(observed!.readBracketMs[1]).toBeGreaterThanOrEqual(observed!.readBracketMs[0]);
  expect(pendingReads).toHaveLength(0);
  expect(readPaths).toEqual([`/${scope.index}/_search`]);
});

test('native movement or a mismatched physical version censors the whole cohort cut', async () => {
  const moved = rows.map((row) => ({ ...row, reset_revision: '233' }));
  await expect(runCapture(moved).cut).resolves.toBeUndefined();
  await expect(runCapture(rows, 14).cut).resolves.toBeUndefined();
});

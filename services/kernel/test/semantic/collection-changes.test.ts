import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import type { WorkDimensions } from '../../src/library/contract/work-dimensions.ts';
import { openCollectionBarrier, readCollectionChanges } from '../../src/semantic/collection-changes.ts';

const lineage = 'a'.repeat(64);
const id = '018f0000-0000-7000-8000-001000000001';

function visit(...responses: unknown[][]) {
  const calls: unknown[][] = [];
  const costs: WorkDimensions[] = [];
  let released = 0;
  let status = 'I';
  const pool = {
    async connect() {
      if (calls.length !== released || costs.length !== calls.length + 1) throw new Error('Missing debit or release');
      return {
        release() {
          released++;
        },
        getTransactionStatus: () => status,
        async query({ values }: { values?: unknown[] }) {
          calls.push(values ?? []);
          return { command: 'SELECT', rows: responses.shift() };
        },
      };
    },
  } as unknown as Pool;
  return {
    pool,
    deadline: Date.now() + 5_000,
    charge: (work: WorkDimensions) => costs.push(work),
    calls,
    costs,
    released: () => released,
    inheritSnapshot() {
      status = 'T';
    },
  };
}

test('a busy barrier issues no stamp and a fresh seek preserves the latest overwrite beyond the next barrier', async () => {
  const after = '9007199254740992';
  const barrier = '9007199254740993';
  const stamp = '9007199254740994';
  const v = visit(
    [{ lineage, stamp: null }],
    [{ lineage, stamp: barrier }],
    [{ lineage, reset: false, changes: [[stamp, 16, id]] }],
    [{ lineage, reset: true, changes: [] }],
  );
  expect(await openCollectionBarrier(v)).toEqual({ lineage, stamp: null });
  expect(await openCollectionBarrier(v)).toEqual({ lineage, stamp: barrier });
  expect(await readCollectionChanges({ ...v, after, limit: 101, statements: true })).toEqual({
    lineage,
    reset: false,
    changes: [{ stamp, id }],
  });
  expect(await readCollectionChanges({ ...v, after: barrier, limit: 1, statements: false })).toEqual({
    lineage,
    reset: true,
    changes: [],
  });
  expect(v.calls.map((args) => args.map(String))).toEqual([[], [], ['true', after, '101'], ['false', barrier, '1']]);
  expect(v.released()).toBe(4);
  expect(v.costs.map(({ nativeRows, nativePoints }) => [nativeRows, nativePoints])).toEqual([
    [20, 16],
    [20, 16],
    [118, 13],
    [18, 13],
  ]);
  expect(v.costs.every((cost) => cost.statements === 1 && cost.candidateKeys === 0)).toBe(true);
});

test('missing authority, an impossible route, a replayed stamp or incomplete ordering cannot prove exhaustion', async () => {
  const v = visit(
    [{ lineage: null, stamp: '5' }],
    [],
    [{ lineage, reset: false, changes: [['6', 17, id]] }],
    [{ lineage, reset: false, changes: [['5', 16, id]] }],
    [
      {
        lineage,
        reset: false,
        changes: [
          ['8', 16, id],
          ['7', 16, id],
        ],
      },
    ],
  );
  const unavailable = { code: 'index_not_ready' };
  await expect(openCollectionBarrier(v)).rejects.toMatchObject(unavailable);
  for (let i = 0; i < 4; i++)
    await expect(readCollectionChanges({ ...v, after: '5', limit: 2, statements: false })).rejects.toMatchObject(
      unavailable,
    );
  await expect(readCollectionChanges({ ...v, after: '5', limit: 102, statements: false })).rejects.toMatchObject(
    unavailable,
  );
  expect(v.calls).toHaveLength(5);
  expect(v.released()).toBe(5);
});

test('an inherited transaction cannot retain an exclusive barrier or certify a fresh cut', async () => {
  const v = visit([{ lineage, stamp: '6' }]);
  v.inheritSnapshot();
  await expect(openCollectionBarrier(v)).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(v.calls).toHaveLength(0);
  expect(v.released()).toBe(1);
});

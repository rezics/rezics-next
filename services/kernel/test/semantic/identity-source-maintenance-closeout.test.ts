import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import type { NativeCollectionWork } from '../../src/library/collection-native-work.ts';
import type { WorkDimensions } from '../../src/library/contract/work-dimensions.ts';
import {
  identitySourceConsumerLibraryWork,
  withIdentitySourceConsumerMaintenance,
} from '../../src/semantic/identity-source-consumer-maintenance.ts';

const oneStatement: WorkDimensions = {
  candidateKeys: 0,
  identityMetadataRows: 0,
  nativeRows: 0,
  nativePoints: 0,
  witnessKeys: 0,
  statements: 1,
  bytes: 0,
  emptySeeks: 0,
};

test('a failed Source turn retires dispatch and preserves the first error while its native work settles', async () => {
  const pool = { connect() {} } as unknown as Pool;
  const deadline = Date.now() + 5000;
  const first = new Error('original native deadline');
  let ledger: NativeCollectionWork | undefined;
  let dispatched: ReturnType<NativeCollectionWork['reserve']> | undefined;
  await expect(
    withIdentitySourceConsumerMaintenance({ pool, env: {} }, { deadline }, (context) => {
      ledger = identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, deadline)!;
      dispatched = ledger.reserve(oneStatement);
      dispatched.dispatch();
      return Promise.reject(first);
    }),
  ).rejects.toBe(first);
  expect(() => ledger!.reserve(oneStatement)).toThrow('Native work allocation is closed');
  await expect(dispatched!.query(() => Promise.resolve())).rejects.toThrow();
  dispatched!.settle();
  expect(ledger!.receipt().used).toEqual(oneStatement);
});

test('a Source turn cannot return a successful result with unfinished native work', async () => {
  const pool = { connect() {} } as unknown as Pool;
  const deadline = Date.now() + 5000;
  let ledger: NativeCollectionWork | undefined;
  await expect(
    withIdentitySourceConsumerMaintenance({ pool, env: {} }, { deadline }, (context) => {
      ledger = identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, deadline)!;
      ledger.reserve(oneStatement);
      return Promise.resolve('incomplete');
    }),
  ).rejects.toThrow('Native work is still in flight');
  expect(() => ledger!.reserve(oneStatement)).toThrow('Native work allocation is closed');
});

import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import type { EconomyDatabase } from '../../src/economy/ledger.ts';
import { reconcileBook } from '../../src/economy/storage/book-reconciliation.ts';
import { bookFixtureDatabase } from './fixtures/book-reconciliation-native.ts';
import { assetId, marketId, matchId, observation, ok, predictionFixture } from './fixtures/prediction-native.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated Kernel test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());
const database = bookFixtureDatabase(pool);

async function audit(bookId: string) {
  const report = await reconcileBook(database, { bookId, deadline: Date.now() + 5000 });
  expect(report).toMatchObject({
    kind: 'consistent',
    findingCount: 0,
    assets: [
      {
        assetId,
        journalNet: '0',
        components: expect.arrayContaining([
          expect.objectContaining({
            role: 'wallet',
            posted: { projected: '200', reconstructed: '200' },
            held: { projected: '0', reconstructed: '0', outstanding: '0' },
          }),
          expect.objectContaining({ role: 'issuer' }),
        ]),
      },
    ],
  });
}

function interruptSettlement(): EconomyDatabase {
  return {
    ...database,
    transaction: (work) =>
      database.transaction((client) =>
        work({
          query: new Proxy(client.query.bind(client), {
            async apply(query, receiver, args) {
              const result = await Reflect.apply(query, receiver, args);
              if (typeof args[0] === 'string' && args[0].includes('UPDATE economy.prediction_position')) {
                throw new Error('Interrupted after the first linked posting');
              }
              return result;
            },
          }) as typeof client.query,
        }),
      ),
  };
}

test('admitted test stakes survive interruption and settle one sourced winner with reconciled journal receipts', async () => {
  const f = await predictionFixture(pool);
  expect(await f.prediction.readFor({ marketId, accountId: f.ordinary })).toEqual({ kind: 'source_denied' });
  expect(await f.prediction.back(f.backing)).toEqual({ kind: 'recipient_denied' });
  await f.grant(f.no);
  const match = { kind: 'ok', value: { matchId } } as const;
  expect(await Promise.all([f.prediction.back(f.backing), f.prediction.back(f.backing)])).toEqual([match, match]);
  expect(await f.prediction.back({ ...f.backing, no: { ...f.backing.no, stake: '20' } })).toEqual({
    kind: 'operation_conflict',
  });
  expect(await f.balance(f.yes)).toMatchObject({ posted: '100', held: '17', available: '83' });
  expect(await f.balance(f.no)).toMatchObject({ posted: '100', held: '23', available: '77' });
  expect(await f.read(f.viewer)).toMatchObject({ state: 'open', position: null, ...f.terms });
  expect(await f.read(f.yes)).toMatchObject({ position: { side: 'yes', stake: '17', result: null } });

  const result = observation('1', 'yes');
  expect(await f.prediction.recordObservation(result)).toEqual({ kind: 'challenge_inactive' });
  f.close();
  expect(await f.prediction.provision(f.terms)).toEqual({ kind: 'ok', value: { marketId } });
  expect(await f.prediction.provision({ ...f.terms, question: 'Changed' })).toEqual({ kind: 'operation_conflict' });
  expect(await f.prediction.recordObservation({ ...result, sourceId: 'other-source' })).toEqual({
    kind: 'source_denied',
  });
  expect(await f.prediction.recordObservation({ ...result, sourceSnapshot: 'changed evidence' })).toEqual({
    kind: 'invalid_operation',
  });
  const recorded = await f.prediction.recordObservation(result);
  expect(recorded).toEqual({ kind: 'ok', value: { observationId: result.observationId } });
  expect(await f.prediction.recordObservation(result)).toEqual(recorded);
  expect(await f.prediction.recordObservation({ ...result, observedOutcome: 'no' })).toEqual({
    kind: 'operation_conflict',
  });
  expect(await f.prediction.finalize(marketId)).toEqual({ kind: 'challenge_pending' });
  expect(await f.prediction.settle(marketId)).toEqual({ kind: 'resolution_pending' });
  expect(await f.read(f.yes)).toMatchObject({
    state: 'challenge',
    resolution: null,
    observations: [
      expect.objectContaining({
        sourceReference: result.sourceReference,
        sourceSha256: result.sourceSha256,
        observedOutcome: 'yes',
      }),
    ],
  });
  expect(
    await f.ledger.expire({
      accountId: f.no,
      assetId,
      holdId: `prediction/${marketId}/${matchId}/no`,
      operationId: 'try-expiry',
    }),
  ).toEqual({ kind: 'hold_closed' });

  f.endChallenge();
  const loseResponse: EconomyDatabase = {
    ...database,
    transaction: async (work) => {
      await database.transaction(work);
      throw new Error('Lost resolution commit response');
    },
  };
  await expect(f.open(loseResponse).finalize(marketId)).rejects.toThrow('Lost resolution commit response');
  const reopened = f.open();
  const resolution = ok(await reopened.finalize(marketId));
  expect(resolution).toMatchObject({ outcome: 'yes', reason: 'source_confirmed' });
  expect(ok(await reopened.readFor({ marketId, accountId: f.yes }))).toMatchObject({
    state: 'resolved',
    resolution,
    position: { result: null },
  });
  expect(await reopened.recordObservation(result)).toEqual(recorded);
  expect(await reopened.recordObservation(observation('2', 'no'))).toEqual({ kind: 'challenge_inactive' });

  await expect(f.open(interruptSettlement()).settle(marketId)).rejects.toThrow(
    'Interrupted after the first linked posting',
  );
  expect(await f.balance(f.yes)).toMatchObject({ posted: '100', held: '17' });
  expect(await f.balance(f.no)).toMatchObject({ posted: '100', held: '23' });
  await f.revoke(f.no);
  expect(await reopened.back(f.backing)).toEqual({ kind: 'recipient_denied' });
  expect(await reopened.readFor({ marketId, accountId: f.no })).toEqual({ kind: 'source_denied' });
  await expect(f.open(loseResponse).settle(marketId)).rejects.toThrow('Lost resolution commit response');
  const settled = { kind: 'ok', value: { settlementId: `prediction/${marketId}/${matchId}/settlement` } } as const;
  expect(await Promise.all([f.open().settle(marketId), reopened.settle(marketId)])).toEqual([settled, settled]);

  const winner = (await f.read(f.yes)).position!;
  const payoutTransactionId = winner.result?.payoutTransactionId;
  expect(winner.result).toMatchObject({
    receiptId: `${resolution.id}/yes`,
    returnedUnits: '17',
    paidUnits: '23',
  });
  expect(typeof winner.result?.terminalTransactionId).toBe('string');
  expect(typeof payoutTransactionId).toBe('string');
  expect(await f.balance(f.yes)).toMatchObject({ posted: '123', held: '0', available: '123' });
  expect(await f.balance(f.no)).toMatchObject({ posted: '77', held: '0', available: '77' });
  expect(await f.read(f.viewer)).toMatchObject({ state: 'resolved', resolution, position: null });
  const { rows } = await pool.query(
    `SELECT j.kind, e.posted_delta::text AS posted FROM economy.journal AS j
     JOIN economy.entry AS e USING (book_id, asset_id, transaction_id)
     WHERE j.book_id = $1 AND j.transaction_id = $2 AND e.account_id = $3`,
    [f.bookId, payoutTransactionId, f.yes],
  );
  expect(rows).toEqual([{ kind: 'capture_allocation', posted: '23' }]);
  const snapshots = await pool.query(
    `SELECT source_snapshot AS snapshot FROM economy.prediction_observation
     WHERE book_id = $1 AND market_id = $2 ORDER BY observation_id`,
    [f.bookId, marketId],
  );
  expect(snapshots.rows).toEqual([{ snapshot: result.sourceSnapshot }]);
  await audit(f.bookId);
});

test('disputed retained source evidence voids once and releases both original stakes', async () => {
  const f = await predictionFixture(pool, '200');
  await f.grant(f.no);
  const insufficient = { ...f.backing, yes: { ...f.backing.yes, stake: '120' } };
  expect(await f.prediction.back(insufficient)).toEqual({ kind: 'insufficient_funds' });
  expect(await f.balance(f.no)).toMatchObject({ posted: '100', held: '0' });
  ok(await f.prediction.back(f.backing));
  f.close();
  const original = observation('1', 'yes');
  const dispute = observation('2', 'no');
  ok(await f.prediction.recordObservation(original));
  ok(await f.prediction.recordObservation(dispute));
  f.endChallenge();

  const resolution = await f.prediction.finalize(marketId);
  expect(resolution).toMatchObject({ kind: 'ok', value: { outcome: 'void', reason: 'disputed_evidence' } });
  expect(await f.open().finalize(marketId)).toEqual(resolution);
  const settled = await f.open().settle(marketId);
  expect(settled.kind).toBe('ok');
  expect(await f.open().settle(marketId)).toEqual(settled);

  for (const [accountId, returnedUnits] of [
    [f.yes, '17'],
    [f.no, '23'],
  ]) {
    const view = await f.read(accountId!);
    expect(view.observations.map(({ observationId }) => observationId)).toEqual([
      original.observationId,
      dispute.observationId,
    ]);
    expect(view.position?.result).toMatchObject({ returnedUnits, paidUnits: '0', payoutTransactionId: null });
    expect(await f.balance(accountId!)).toMatchObject({ posted: '100', held: '0', available: '100' });
  }
  await audit(f.bookId);
});

import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { createEconomyLedger } from '../../../src/economy/ledger.ts';
import { createSpotStore } from '../../../src/economy/storage/spot-store.ts';
import { bookFixtureDatabase } from './book-reconciliation-native.ts';

function ok<T>(result: { kind: 'ok'; value: T } | { kind: string }): T {
  if (result.kind !== 'ok' || !('value' in result))
    throw new Error(`Expected a spot restore fixture result, received ${result.kind}`);
  return result.value;
}

/** Leave an open spot bid and a leased fill in the source book for the native restore exercise. */
export async function prepareSpotRestore(source: Pool, bookId: string) {
  const buyer = crypto.randomUUID();
  const seller = crypto.randomUUID();
  const fee = crypto.randomUUID();
  const baseAssetId = 'restore-spot-item';
  const quoteAssetId = 'restore-spot-credit';
  const instrumentId = 'restore-spot';
  const wallet = { accountId: buyer, assetId: quoteAssetId };
  const database = bookFixtureDatabase(source);
  const ledger = createEconomyLedger(database, bookId);
  const spot = createSpotStore(database, bookId);
  for (const id of [baseAssetId, quoteAssetId]) ok(await ledger.provisionAsset({ id, scale: 0, transferable: true }));
  ok(await ledger.issue({ ...wallet, operationId: 'spot-opening', amount: '1000' }));
  ok(await ledger.issue({ accountId: seller, assetId: baseAssetId, operationId: 'spot-opening', amount: '10' }));
  ok(
    await spot.provision({
      id: instrumentId,
      ledgerBookId: bookId,
      policyVersion: 1n,
      baseAssetId,
      quoteAssetId,
      baseUnitsPerLot: 2n,
      quoteUnitsPerPriceTick: 1n,
      makerFeeBps: 100n,
      takerFeeBps: 200n,
      feeAccountId: fee,
    }),
  );

  const ask = ok(
    await spot.place(instrumentId, { orderId: 'restore-ask', accountId: seller, side: 'sell', price: 100n, lots: 2n }),
  );
  assert.equal(ok(await spot.match(instrumentId, ask.sequence)).status, 'resting');
  const bid = { orderId: 'restore-bid', accountId: buyer, side: 'buy', price: 120n, lots: 5n } as const;
  const placed = ok(await spot.place(instrumentId, bid));
  assert.equal(ok(await ledger.readBalance(wallet)).held, '615');
  const matched = ok(await spot.match(instrumentId, placed.sequence));
  assert.equal(matched.status, 'resting');
  assert.equal(matched.fillIds.length, 1);
  const fillId = matched.fillIds[0]!;
  const openOrder = ok(await spot.readOwnOrder(instrumentId, bid.orderId, buyer));
  assert.equal(openOrder.sequence, placed.sequence);
  assert.equal(openOrder.remainingLots, 3n);
  assert.equal(openOrder.status, 'resting');
  const beforeBalance = ok(await ledger.readBalance(wallet));
  assert.deepEqual([beforeBalance.posted, beforeBalance.held, beforeBalance.available], ['1000', '573', '427']);
  const allocation = { ...wallet, holdId: openOrder.reservationId, purpose: 'spot_fill', reference: fillId } as const;
  const beforeAllocation = ok(await ledger.readAllocation(allocation));
  assert.equal(beforeAllocation.status, 'protected');
  assert.equal(beforeAllocation.amount, '204');

  async function readHold(pool: Pool) {
    const { rows } = await pool.query<{
      reserveTransactionId: string;
      original: string;
      remaining: string;
      allocated: string;
      captured: string;
      released: string;
    }>(
      `SELECT reserve_transaction_id AS "reserveTransactionId", original::text, remaining::text,
              allocated::text, captured::text, released::text
       FROM economy.hold WHERE book_id = $1 AND asset_id = $2 AND account_id = $3 AND hold_id = $4`,
      [bookId, wallet.assetId, buyer, openOrder.reservationId],
    );
    assert.equal(rows.length, 1);
    return rows[0]!;
  }
  const beforeHold = await readHold(source);
  assert.deepEqual(
    [beforeHold.original, beforeHold.remaining, beforeHold.allocated, beforeHold.captured, beforeHold.released],
    ['615', '573', '204', '0', '42'],
  );
  const interrupted = ok(await spot.claimFill(fillId));

  return async function recover(restored: Pool) {
    const restoredDatabase = bookFixtureDatabase(restored);
    const restoredLedger = createEconomyLedger(restoredDatabase, bookId);
    const restoredSpot = createSpotStore(restoredDatabase, bookId);
    assert.deepEqual(ok(await restoredSpot.readOwnOrder(instrumentId, bid.orderId, buyer)), openOrder);
    assert.deepEqual(await restoredSpot.cancel(instrumentId, bid.orderId, seller), { kind: 'not_found' });
    assert.deepEqual(ok(await restoredLedger.readBalance(wallet)), beforeBalance);
    assert.deepEqual(await readHold(restored), beforeHold);
    assert.deepEqual(ok(await restoredLedger.readAllocation(allocation)), beforeAllocation);
    assert.deepEqual(ok(await restoredSpot.place(instrumentId, bid)), placed);
    assert.deepEqual(await restoredSpot.place(instrumentId, { ...bid, price: 121n }), { kind: 'operation_conflict' });
    assert.deepEqual(ok(await restoredSpot.match(instrumentId, placed.sequence)), matched);

    for (let attempt = 0; attempt < 2; attempt++)
      assert.deepEqual(ok(await restoredSpot.cancel(instrumentId, bid.orderId, buyer)), placed);
    assert.deepEqual(ok(await restoredSpot.readOwnOrder(instrumentId, bid.orderId, buyer)), {
      ...openOrder,
      status: 'cancelled',
    });
    assert.deepEqual(await readHold(restored), { ...beforeHold, remaining: '204', released: '411' });
    assert.deepEqual(ok(await restoredLedger.readAllocation(allocation)), beforeAllocation);
    const cancelledBalance = ok(await restoredLedger.readBalance(wallet));
    assert.deepEqual(
      [cancelledBalance.posted, cancelledBalance.held, cancelledBalance.available],
      ['1000', '204', '796'],
    );

    const retained = await restored.query<{ claimId: string; dueAt: Date }>(
      `SELECT claim_id AS "claimId", due_at AS "dueAt"
       FROM economy.spot_fill WHERE book_id = $1 AND instrument_id = $2 AND fill_id = $3 AND settled_at IS NULL`,
      [bookId, instrumentId, fillId],
    );
    assert.deepEqual(retained.rows, [{ claimId: interrupted.token, dueAt: new Date(interrupted.until) }]);
    // Simulate expiry against the exact retained claim.
    const expired = await restored.query(
      `UPDATE economy.spot_fill SET due_at = statement_timestamp() - interval '1 second'
       WHERE book_id = $1 AND instrument_id = $2 AND fill_id = $3 AND claim_id = $4 AND settled_at IS NULL`,
      [bookId, instrumentId, fillId, interrupted.token],
    );
    assert.equal(expired.rowCount, 1);
    assert.deepEqual(await restoredSpot.settleFill(fillId, interrupted.token), { kind: 'stale_claim' });
    assert.deepEqual(ok(await restoredSpot.readyFills()), [fillId]);
    const resumed = ok(await restoredSpot.claimFill(fillId));
    assert.equal(resumed.fillId, fillId);
    assert.notEqual(resumed.token, interrupted.token);
    assert.deepEqual(await restoredSpot.settleFill(fillId, interrupted.token), { kind: 'stale_claim' });
    for (let attempt = 0; attempt < 2; attempt++)
      assert.deepEqual(ok(await restoredSpot.settleFill(fillId, resumed.token)), { operationId: fillId });
    assert.deepEqual(ok(await restoredSpot.readyFills()), []);
    assert.deepEqual(await readHold(restored), {
      ...beforeHold,
      remaining: '0',
      allocated: '0',
      captured: '204',
      released: '411',
    });
    assert.equal(ok(await restoredLedger.readAllocation(allocation)).status, 'captured');
    for (const [accountId, assetId, posted] of [
      [buyer, quoteAssetId, '796'],
      [seller, quoteAssetId, '198'],
      [fee, quoteAssetId, '6'],
      [buyer, baseAssetId, '4'],
      [seller, baseAssetId, '6'],
    ] as const) {
      const balance = ok(await restoredLedger.readBalance({ accountId, assetId }));
      assert.deepEqual([balance.posted, balance.held, balance.available], [posted, '0', posted]);
    }
    const { fills } = ok(await restoredSpot.readOrderFills(instrumentId, bid.orderId, buyer, 10, null));
    assert.equal(fills.length, 1);
    const fill = fills[0];
    assert.ok(fill?.status === 'settled');
    const statement = ok(await restoredLedger.readStatement({ ...wallet, limit: 10 }));
    assert.deepEqual(
      statement.entries.map(({ kind, postedDelta, heldDelta }) => [kind, postedDelta, heldDelta]),
      [
        ['capture', '-204', '-204'],
        ['release', '0', '-369'],
        ['release', '0', '-42'],
        ['reserve', '0', '615'],
        ['issue', '1000', '0'],
      ],
    );
    assert.equal(statement.entries[0]!.operationId, fill.statementOperations.quote);
  };
}

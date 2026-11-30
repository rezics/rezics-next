import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { shareAccount } from '../../src/access/account-share.ts';
import { LifecycleDeniedError } from '../../src/access/lifecycle-20261025094010-command.ts';
import { IdempotencyConflictError, noEffect, runCommand, type CommandTransaction } from '../../src/command/command.ts';
import {
  cancelTestWorkSubscriptionRenewal,
  reserveInitialTestWorkSubscription,
  testWorkSubscriptionCommands,
  testWorkSubscriptionNamespace,
} from './support/work-subscription-store.ts';
import type { SubscriptionIntent } from '../../src/commerce/work-subscription.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { createReceiptTestPool } from '../support/receipt-test-pool.ts';

const route = 0x257a;
const buyerAccountId = newId(route);
const routePeer = newId(route);
const subscriptionId = newId(route);
const creatorRoute = 0x5ad3;
const terms = {
  subscriptionId,
  buyerAccountId,
  creatorAccountId: newId(creatorRoute),
  scope: { workId: newId(creatorRoute), programmeId: newId(creatorRoute) },
  offerRevision: 'offer-1',
  consentRevision: 'consent-1',
  providerNamespace: testWorkSubscriptionNamespace,
  livemode: false,
  currency: 'usd',
  unitVersion: 'test-money-terms-v1',
  amountMinor: 700,
  cadence: 'month',
} satisfies SubscriptionIntent;
const startsAt = '2028-01-31T12:34:56.789Z';
const period = { startsAt, endsAt: '2028-02-29T12:34:56.789Z' };
const consent = { revision: terms.consentRevision, allowRenewal: true };
const later = '2028-02-10T10:00:00.000Z';

// Closed fixture composition only. Reuse native receipt ownership and current account fencing;
// the generic fixture event is not a Commerce worker source or public API.
function command(
  source: Pool,
  operation: keyof typeof testWorkSubscriptionCommands,
  actorAccountId: string,
  key: string,
  input: unknown,
  at: string,
  body: (tx: CommandTransaction) => Promise<boolean>,
) {
  const action = testWorkSubscriptionCommands[operation];
  return runCommand(
    source,
    {
      principal: { kind: 'account', id: actorAccountId },
      basis: { clientId: 'private-subscription-fixture', requestedBy: null },
      partition: partitionOf(route),
      clock: () => new Date(at),
      receipt: { kind: action, key, digest: createHash('sha256').update(JSON.stringify(input)).digest() },
      authorization: {
        action,
        resource: { route, id: actorAccountId },
        denied: () => new LifecycleDeniedError(),
        async authorize(tx, attempt) {
          if (attempt.basis?.actorAccountId !== actorAccountId) throw new LifecycleDeniedError();
          await shareAccount(tx, actorAccountId);
          return 'execute';
        },
      },
    },
    async (tx) => {
      const changed = await body(tx);
      const value = { changed };
      return changed ? { value, events: [{ type: 'com.rezics.fixture.created.v1', data: {} }] } : noEffect(value);
    },
  );
}

function reserve(
  source: Pool,
  idempotencyKey: string,
  input: SubscriptionIntent = terms,
  account = buyerAccountId,
  at = startsAt,
) {
  return command(source, 'reserve', account, idempotencyKey, [input, period, consent], at, (tx) =>
    reserveInitialTestWorkSubscription(tx, input, period, consent),
  );
}
function cancel(source: Pool, idempotencyKey: string, account = buyerAccountId) {
  return command(source, 'cancel', account, idempotencyKey, [subscriptionId], later, (tx) =>
    cancelTestWorkSubscriptionRenewal(tx, subscriptionId),
  );
}

test('native test admission captures the original initial attempt once and removes consent without changing it', async () => {
  const db = await openIsolatedDatabase();
  const pool = createReceiptTestPool(db.url);
  const reconnect = createReceiptTestPool(db.url);
  try {
    await pool.query(await Bun.file(new URL('./support/work-subscription-store.sql', import.meta.url)).text());
    for (const id of [buyerAccountId, routePeer])
      await pool.query(
        "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
        [route, id],
      );
    await expect(
      reserveInitialTestWorkSubscription({ query: pool.query.bind(pool) }, terms, period, consent),
    ).rejects.toThrow('A live test subscription command is required');
    await expect(reserve(pool, 'live-mode', { ...terms, livemode: true })).rejects.toThrow(
      'Invalid test subscription terms',
    );
    await expect(reserve(pool, 'other-namespace', { ...terms, providerNamespace: 'other' })).rejects.toThrow(
      'Invalid test subscription terms',
    );
    await expect(reserve(pool, 'foreign-buyer', terms, routePeer)).rejects.toThrow('Invalid test subscription terms');
    const [a, b] = await Promise.all([reserve(pool, 'open'), reserve(reconnect, 'open')]);
    expect(a.value).toEqual({ changed: true });
    expect(b.value).toEqual(a.value);
    expect(a.transactionId).toBe(b.transactionId);
    expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
    expect(await reserve(reconnect, 'open', terms, buyerAccountId, later)).toMatchObject({
      transactionId: a.transactionId,
      replayed: true,
    });
    await expect(reserve(reconnect, 'open', { ...terms, amountMinor: 701 })).rejects.toBeInstanceOf(
      IdempotencyConflictError,
    );
    expect((await reserve(reconnect, 'another-key')).value).toEqual({ changed: false });

    expect((await cancel(reconnect, 'peer-cancel', routePeer)).value).toEqual({ changed: false });
    const cancelled = await cancel(pool, 'stop-renewal');
    expect(cancelled.value).toEqual({ changed: true });
    expect(await cancel(reconnect, 'stop-renewal')).toMatchObject({
      transactionId: cancelled.transactionId,
      replayed: true,
    });
    expect((await cancel(reconnect, 'once-stopped')).value).toEqual({ changed: false });
    const kept = await reconnect.query(
      `SELECT terms, starts_at, ends_at, initially_renewing, renewal_cancelled, transaction_id
       FROM public.work_subscription_test_attempt WHERE route=$1 AND subscription_id=$2`,
      [route, subscriptionId],
    );
    expect(kept.rows).toEqual([
      {
        terms,
        starts_at: new Date(period.startsAt),
        ends_at: new Date(period.endsAt),
        initially_renewing: true,
        renewal_cancelled: true,
        transaction_id: a.transactionId,
      },
    ]);
    await expect(
      reconnect.query(
        'UPDATE public.work_subscription_test_attempt SET renewal_cancelled=false WHERE route=$1 AND subscription_id=$2',
        [route, subscriptionId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
      route,
      buyerAccountId,
    ]);
    await expect(reserve(reconnect, 'open')).rejects.toBeInstanceOf(LifecycleDeniedError);
    await expect(cancel(reconnect, 'stop-renewal')).rejects.toBeInstanceOf(LifecycleDeniedError);
  } finally {
    try {
      await Promise.all([pool.end(), reconnect.end()]);
    } finally {
      await db.close();
    }
  }
});

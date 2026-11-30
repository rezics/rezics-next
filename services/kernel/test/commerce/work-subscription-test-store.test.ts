import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { shareAccount } from '../../src/access/account-share.ts';
import { LifecycleDeniedError } from '../../src/access/lifecycle-20261025094010-command.ts';
import {
  IdempotencyConflictError,
  noEffect,
  runCommand,
  type CommandResult,
  type CommandTransaction,
} from '../../src/command/command.ts';
import {
  cancelWorkSubscriptionRenewal,
  reserveWorkSubscriptionRenewal,
  workSubscriptionRenewalCommands,
} from '../../src/commerce/work-subscription-renewal-store.ts';
import type { SubscriptionIntent } from '../../src/commerce/work-subscription.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { createReceiptTestPool } from '../support/receipt-test-pool.ts';
import {
  cancelTestWorkSubscriptionRenewal,
  reserveInitialTestWorkSubscription,
  testWorkSubscriptionCommands,
  testWorkSubscriptionNamespace,
} from './support/work-subscription-store.ts';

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
function command<T>(
  source: Pool,
  action: string,
  actorAccountId: string,
  key: string,
  input: unknown,
  at: string,
  body: (tx: CommandTransaction) => Promise<CommandResult<T>>,
) {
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
    body,
  );
}

function fixtureResult<T>(value: T, changed: boolean): CommandResult<T> {
  return changed ? { value, events: [{ type: 'com.rezics.fixture.created.v1', data: {} }] } : noEffect(value);
}

function reserve(
  source: Pool,
  idempotencyKey: string,
  input: SubscriptionIntent = terms,
  account = buyerAccountId,
  at = startsAt,
) {
  return command(
    source,
    testWorkSubscriptionCommands.reserve,
    account,
    idempotencyKey,
    [input, period, consent],
    at,
    async (tx) => {
      const changed = await reserveInitialTestWorkSubscription(tx, input, period, consent);
      return fixtureResult({ changed }, changed);
    },
  );
}
function cancel(source: Pool, idempotencyKey: string, account = buyerAccountId) {
  return command(
    source,
    testWorkSubscriptionCommands.cancel,
    account,
    idempotencyKey,
    [subscriptionId],
    later,
    async (tx) => {
      const changed = await cancelTestWorkSubscriptionRenewal(tx, subscriptionId);
      return fixtureResult({ changed }, changed);
    },
  );
}

test('native test admission captures the original initial attempt once and removes consent without changing it', async () => {
  const db = await openIsolatedDatabase();
  const pool = createReceiptTestPool(db.url);
  const reconnect = createReceiptTestPool(db.url);
  try {
    await pool.query(await Bun.file(new URL('./support/work-subscription-store.sql.txt', import.meta.url)).text());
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

test('native renewal reserves once and preserves the original paid and consent evidence through cancellation', async () => {
  const db = await openIsolatedDatabase();
  const pool = createReceiptTestPool(db.url);
  const reconnect = createReceiptTestPool(db.url);
  const renewalPeriod = { startsAt: period.endsAt, endsAt: '2028-03-29T12:34:56.789Z' };
  const afterRenewalPeriod = renewalPeriod.endsAt;
  const consentTransactionId = newId(route);
  const previousPaymentTransactionId = newId(route);
  const movementId = 'paid-initial-fixture';
  const scheduled = { terms, startsAt: renewalPeriod.startsAt, consentTransactionId };
  const cancelledFirst = { ...scheduled, terms: { ...terms, subscriptionId: newId(route) } };
  const competing = { ...scheduled, terms: { ...terms, subscriptionId: newId(route) } };

  async function seed(input: typeof scheduled) {
    // Synthetic stand-ins for the retained consent and signed paid evidence of the initial period.
    await pool.query(
      `INSERT INTO commerce.work_subscription_renewal_state (
         route, subscription_id, buyer_account_id, creator_account_id, terms, consent_transaction_id,
         latest_payment_transaction_id, latest_movement_id, latest_starts_at, latest_ends_at, latest_kind, latest_usable
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'initial',true)`,
      [
        route,
        input.terms.subscriptionId,
        input.terms.buyerAccountId,
        input.terms.creatorAccountId,
        input.terms,
        input.consentTransactionId,
        previousPaymentTransactionId,
        movementId,
        period.startsAt,
        period.endsAt,
      ],
    );
  }

  function reserveRenewal(
    source: Pool,
    key: string,
    input = scheduled,
    account = buyerAccountId,
    at = renewalPeriod.startsAt,
  ) {
    return command(source, workSubscriptionRenewalCommands.reserve, account, key, input, at, async (tx) => {
      const value = await reserveWorkSubscriptionRenewal(tx, input);
      return fixtureResult(value, value?.kind === 'reserved');
    });
  }

  function cancelRenewal(
    source: Pool,
    key: string,
    id = subscriptionId,
    account = buyerAccountId,
    at = afterRenewalPeriod,
  ) {
    return command(source, workSubscriptionRenewalCommands.cancel, account, key, [id], at, async (tx) => {
      const value = await cancelWorkSubscriptionRenewal(tx, id);
      return fixtureResult(value, value?.kind === 'cancelled');
    });
  }

  try {
    for (const id of [buyerAccountId, routePeer])
      await pool.query(
        "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
        [route, id],
      );
    await seed(scheduled);
    await seed(cancelledFirst);
    await seed(competing);

    expect((await reserveRenewal(reconnect, 'reserve', scheduled, routePeer)).value).toBeNull();
    const claimedPeer = { ...scheduled, terms: { ...terms, buyerAccountId: routePeer } };
    expect((await reserveRenewal(reconnect, 'claimed-peer', claimedPeer, routePeer)).value).toBeNull();
    expect((await cancelRenewal(reconnect, 'peer-cancel', subscriptionId, routePeer)).value).toBeNull();
    const changedConsent = { ...scheduled, consentTransactionId: newId(route) };
    expect((await reserveRenewal(pool, 'wrong-consent', changedConsent)).value).toBeNull();

    const [first, retry] = await Promise.all([reserveRenewal(pool, 'reserve'), reserveRenewal(reconnect, 'reserve')]);
    if (first.value === null) throw new Error('Expected the original renewal reservation');
    expect([first.replayed, retry.replayed].sort()).toEqual([false, true]);
    expect(retry.transactionId).toBe(first.transactionId);
    expect(retry.value).toEqual(first.value);
    expect(first.value).toMatchObject({
      kind: 'reserved',
      attempt: { terms, period: renewalPeriod, kind: 'renewal' },
      providerKey: expect.stringMatching(/^work-renewal-v1:[a-f0-9]{64}$/),
      transactionId: first.transactionId,
      consentTransactionId,
      previousPaymentTransactionId,
    });

    const cancelled = await cancelRenewal(pool, 'cancel');
    expect(cancelled.value).toEqual({
      kind: 'cancelled',
      transactionId: cancelled.transactionId,
      cancelledAt: afterRenewalPeriod,
    });
    expect(await cancelRenewal(reconnect, 'cancel')).toMatchObject({
      transactionId: cancelled.transactionId,
      replayed: true,
      value: cancelled.value,
    });
    expect(await reserveRenewal(reconnect, 'reserve', scheduled, buyerAccountId, afterRenewalPeriod)).toMatchObject({
      transactionId: first.transactionId,
      replayed: true,
      value: first.value,
    });
    expect((await reserveRenewal(reconnect, 'recover', scheduled, buyerAccountId, afterRenewalPeriod)).value).toEqual({
      ...first.value,
      kind: 'reconcile',
    });
    const changedTerms = { ...scheduled, terms: { ...terms, amountMinor: 701 } };
    await expect(reserveRenewal(reconnect, 'reserve', changedTerms)).rejects.toBeInstanceOf(IdempotencyConflictError);
    const differentRecovery = await reserveRenewal(
      reconnect,
      'different-recovery',
      changedTerms,
      buyerAccountId,
      afterRenewalPeriod,
    );
    expect(differentRecovery.value).toBeNull();

    const earlyCancellation = await cancelRenewal(
      pool,
      'cancel-before-reserve',
      cancelledFirst.terms.subscriptionId,
      buyerAccountId,
      later,
    );
    expect(earlyCancellation.value).toMatchObject({ kind: 'cancelled' });
    expect((await reserveRenewal(reconnect, 'reserve-after-cancel', cancelledFirst)).value).toBeNull();

    const [racingReservation, racingCancellation] = await Promise.all([
      reserveRenewal(pool, 'racing-reserve', competing),
      cancelRenewal(reconnect, 'racing-cancel', competing.terms.subscriptionId, buyerAccountId, renewalPeriod.startsAt),
    ]);
    expect(racingCancellation.value).toMatchObject({ kind: 'cancelled' });
    expect((await reserveRenewal(pool, 'after-race', competing)).value).toEqual(
      racingReservation.value === null ? null : { ...racingReservation.value, kind: 'reconcile' },
    );

    const { rows } = await reconnect.query(
      `SELECT s.subscription_id, s.terms, s.consent_transaction_id, s.latest_payment_transaction_id,
              s.latest_movement_id, s.latest_starts_at, s.latest_ends_at, s.latest_kind, s.latest_usable,
              s.pending_starts_at, s.cancelled_transaction_id, s.cancelled_at, a.ends_at AS attempt_ends_at,
              a.provider_key, a.transaction_id, a.previous_payment_transaction_id
         FROM commerce.work_subscription_renewal_state s
         JOIN commerce.work_subscription_renewal_attempt a USING (route, subscription_id)
        WHERE s.route=$1 AND s.buyer_account_id=$2 AND s.subscription_id=$3`,
      [route, buyerAccountId, subscriptionId],
    );
    expect(rows).toEqual([
      {
        subscription_id: subscriptionId,
        terms,
        consent_transaction_id: consentTransactionId,
        latest_payment_transaction_id: previousPaymentTransactionId,
        latest_movement_id: movementId,
        latest_starts_at: new Date(period.startsAt),
        latest_ends_at: new Date(period.endsAt),
        latest_kind: 'initial',
        latest_usable: true,
        pending_starts_at: new Date(renewalPeriod.startsAt),
        cancelled_transaction_id: cancelled.transactionId,
        cancelled_at: new Date(afterRenewalPeriod),
        attempt_ends_at: new Date(renewalPeriod.endsAt),
        provider_key: first.value?.providerKey,
        transaction_id: first.transactionId,
        previous_payment_transaction_id: previousPaymentTransactionId,
      },
    ]);

    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
      route,
      buyerAccountId,
    ]);
    await expect(reserveRenewal(reconnect, 'reserve')).rejects.toBeInstanceOf(LifecycleDeniedError);
    await expect(cancelRenewal(reconnect, 'cancel')).rejects.toBeInstanceOf(LifecycleDeniedError);
  } finally {
    try {
      await Promise.all([pool.end(), reconnect.end()]);
    } finally {
      await db.close();
    }
  }
});

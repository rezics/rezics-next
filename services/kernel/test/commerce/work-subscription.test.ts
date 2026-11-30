import { expect, test } from 'bun:test';
import {
  applySubscriptionSettlement,
  cancelSubscriptionRenewal,
  prepareInitialSubscription,
  prepareScheduledSubscriptionRenewal,
  prepareSubscriptionRenewal,
  recoverScheduledSubscriptionRenewal,
  workCommerceReadBasis,
  type SubscriptionIntent,
  type SubscriptionPeriodAttempt,
  type SubscriptionState,
} from '../../src/commerce/work-subscription.ts';

const id = (n: number) => `00000000-0000-8000-8000-0002${String(n).padStart(8, '0')}`;
const terms = {
  subscriptionId: id(5),
  buyerAccountId: id(6),
  creatorAccountId: id(7),
  scope: { workId: id(1), programmeId: id(2) },
  offerRevision: 'offer-1',
  consentRevision: 'consent-1',
  providerNamespace: 'test',
  livemode: false,
  currency: 'usd',
  unitVersion: 'stripe-money-v1',
  amountMinor: 700,
  cadence: 'month',
} satisfies SubscriptionIntent;
const start = '2028-01-31T00:00:00.000Z';
const end = '2028-02-29T00:00:00.000Z';
const nextEnd = '2028-03-29T00:00:00.000Z';
const period = { startsAt: start, endsAt: end };
const next = { startsAt: end, endsAt: nextEnd };
const read = (now: string) => ({ buyerAccountId: terms.buyerAccountId, scope: terms.scope, now });
const buyout = { ...read(start), active: true };

function initial(allowRenewal: boolean) {
  return prepareInitialSubscription(terms, period, { revision: terms.consentRevision, allowRenewal }, start)!;
}

function paid(state: SubscriptionState, attempt: SubscriptionPeriodAttempt, movementId = 'invoice-1') {
  const result = applySubscriptionSettlement(state, attempt, { ...attempt, movementId, outcome: 'paid' });
  if (result.kind !== 'updated') throw Error(result.kind);
  return result.state;
}

test('one paid term does not opt into recurring charges, and time boundaries are exclusive', () => {
  const { state, attempt } = initial(false);
  expect(workCommerceReadBasis(read(start), null, state)).toBe('none');
  const active = paid(state, attempt);
  expect(workCommerceReadBasis(read(start), null, active)).toBe('subscription');
  expect(workCommerceReadBasis(read(end), null, active)).toBe('none');
  expect(prepareSubscriptionRenewal(active, terms, next, end)).toBeNull();
  expect(prepareInitialSubscription(terms, period, { revision: 'stale', allowRenewal: true }, start)).toBeNull();
});

test('renewal requires exact affirmative consent, terms, adapter scope and calendar period', () => {
  const entry = initial(true);
  const active = paid(entry.state, entry.attempt);
  for (const changed of [
    { amountMinor: 701 },
    { consentRevision: 'replacement' },
    { offerRevision: 'new-price' },
    { currency: 'jpy' },
    { unitVersion: 'unexpected' },
    { livemode: true },
    { providerNamespace: 'different' },
    { buyerAccountId: id(8) },
  ])
    expect(prepareSubscriptionRenewal(active, { ...terms, ...changed }, next, end)).toBeNull();
  expect(prepareSubscriptionRenewal(active, terms, next, start)).toBeNull();
  expect(prepareSubscriptionRenewal(active, terms, next, nextEnd)).toBeNull();
  expect(prepareSubscriptionRenewal(active, terms, { ...next, endsAt: '2028-03-31T00:00:00.000Z' }, end)).toBeNull();
  const reservation = prepareSubscriptionRenewal(active, terms, next, end)!;
  expect(reservation.attempt).toEqual({ kind: 'renewal', terms, period: next });
  expect(reservation.state.pending).toBe(reservation.attempt);
});

test('scheduled renewal binds the original consent and due month to one stable provider key', () => {
  const entry = initial(true);
  const active = paid(entry.state, entry.attempt);
  const scheduled = { terms, startsAt: end };
  for (const change of [
    { consentRevision: 'replacement' },
    { offerRevision: 'new-price' },
    { amountMinor: 701 },
    { buyerAccountId: id(8) },
    { providerNamespace: 'different' },
    { livemode: true },
  ]) {
    expect(
      prepareScheduledSubscriptionRenewal(active, { ...scheduled, terms: { ...terms, ...change } }, end),
    ).toBeNull();
  }
  expect(prepareScheduledSubscriptionRenewal(active, scheduled, start)).toBeNull();
  expect(prepareScheduledSubscriptionRenewal(active, scheduled, nextEnd)).toBeNull();
  expect(prepareScheduledSubscriptionRenewal(active, { ...scheduled, startsAt: nextEnd }, end)).toBeNull();

  const due = prepareScheduledSubscriptionRenewal(active, scheduled, end);
  if (!due) throw Error('The original consent did not reserve the due period');
  expect(due.reservation.attempt).toEqual({ kind: 'renewal', terms, period: next });
  expect(due.reservation.providerKey).toMatch(/^work-renewal-v1:[a-f0-9]{64}$/);
  expect(due.state.pending).toBe(due.reservation.attempt);
  expect(
    prepareScheduledSubscriptionRenewal(active, structuredClone(scheduled), '2028-03-01T00:00:00.000Z')?.reservation,
  ).toEqual(due.reservation);
  expect(prepareScheduledSubscriptionRenewal(due.state, scheduled, end)).toBeNull();

  const settled = paid(due.state, due.reservation.attempt, 'invoice-2');
  expect(prepareScheduledSubscriptionRenewal(settled, scheduled, nextEnd)).toBeNull();
  const following = prepareScheduledSubscriptionRenewal(settled, { ...scheduled, startsAt: nextEnd }, nextEnd);
  if (!following) throw Error('The next month did not reserve its own period');
  expect(following.reservation.providerKey).not.toBe(due.reservation.providerKey);
});

test('an expired reservation can reconcile after cancellation without authorizing another charge', () => {
  const entry = initial(true);
  const active = paid(entry.state, entry.attempt);
  const scheduled = { terms, startsAt: end };
  expect(prepareScheduledSubscriptionRenewal(cancelSubscriptionRenewal(active), scheduled, end)).toBeNull();

  const due = prepareScheduledSubscriptionRenewal(active, scheduled, end);
  if (!due) throw Error('The original consent did not reserve the due period');
  const retained = structuredClone(due.reservation);
  const canceled = cancelSubscriptionRenewal(due.state);
  const afterExpiry = '2028-03-30T00:00:00.000Z';
  expect(canceled.pending).toEqual(retained.attempt);
  expect(prepareScheduledSubscriptionRenewal(canceled, scheduled, afterExpiry)).toBeNull();
  expect(recoverScheduledSubscriptionRenewal({ ...scheduled, startsAt: nextEnd }, retained)).toBeNull();
  expect(
    recoverScheduledSubscriptionRenewal({ ...scheduled, terms: { ...terms, consentRevision: 'replacement' } }, retained),
  ).toBeNull();
  const otherProviderKey = `work-renewal-v1:${'a'.repeat(64)}`;
  expect(recoverScheduledSubscriptionRenewal(scheduled, { ...retained, providerKey: otherProviderKey })).toBeNull();

  const recovered = recoverScheduledSubscriptionRenewal(scheduled, retained);
  if (!recovered) throw Error('The original renewal reservation could not be recovered');
  expect(recovered).toEqual({ ...retained, kind: 'reconcile' });
  const reconciled = paid(canceled, recovered.attempt, 'invoice-2');
  expect(reconciled.renewalConsent).toBeNull();
  expect(reconciled.pending).toBeNull();
  expect(workCommerceReadBasis(read(afterExpiry), null, reconciled)).toBe('none');
  expect(
    prepareScheduledSubscriptionRenewal(reconciled, { ...scheduled, startsAt: nextEnd }, afterExpiry),
  ).toBeNull();
});

test('the deterministic test period starts, renews, cancels and expires without changing a buyout', () => {
  const entry = initial(true);
  expect(entry.state.pending).toBe(entry.attempt);
  expect(workCommerceReadBasis(read(start), null, entry.state)).toBe('none');
  const active = paid(entry.state, entry.attempt);
  expect(active.pending).toBeNull();
  expect(workCommerceReadBasis(read(start), null, active)).toBe('subscription');

  // Cancellation before reservation forbids new attempts and preserves only the already paid time.
  const canceled = cancelSubscriptionRenewal(active);
  expect(workCommerceReadBasis(read('2028-02-28T23:59:59.999Z'), null, active)).toBe('subscription');
  expect(workCommerceReadBasis(read('2028-02-28T23:59:59.999Z'), null, canceled)).toBe('subscription');
  expect(workCommerceReadBasis(read(end), null, canceled)).toBe('none');
  expect(prepareSubscriptionRenewal(canceled, terms, next, end)).toBeNull();

  const reservation = prepareSubscriptionRenewal(active, terms, next, end)!;
  const evidence = { ...reservation.attempt, movementId: 'invoice-2', outcome: 'paid' as const };
  expect(applySubscriptionSettlement(canceled, reservation.attempt, evidence).kind).toBe('rejected');
  expect(workCommerceReadBasis(read(end), null, reservation.state)).toBe('none');
  expect(prepareSubscriptionRenewal(reservation.state, terms, next, end)).toBeNull();
  expect(
    applySubscriptionSettlement(reservation.state, entry.attempt, {
      ...entry.attempt,
      movementId: 'invoice-1',
      outcome: 'paid',
    }).kind,
  ).toBe('replay');

  // A value-equivalent captured attempt can reconcile after cancellation, without restoring consent.
  const retained = JSON.parse(JSON.stringify(reservation.state)) as SubscriptionState;
  const canceledAfterReservation = cancelSubscriptionRenewal(retained);
  const reconciled = paid(canceledAfterReservation, reservation.attempt, 'invoice-2');
  expect(reconciled.renewalConsent).toBeNull();
  expect(reconciled.pending).toBeNull();
  expect(applySubscriptionSettlement(reconciled, reservation.attempt, evidence).kind).toBe('replay');
  expect(workCommerceReadBasis(read(end), null, reconciled)).toBe('subscription');
  expect(workCommerceReadBasis(read('2028-03-28T23:59:59.999Z'), null, reconciled)).toBe('subscription');
  expect(workCommerceReadBasis(read(nextEnd), null, reconciled)).toBe('none');
  expect(workCommerceReadBasis(read(nextEnd), buyout, reconciled)).toBe('buyout');
  expect(
    prepareSubscriptionRenewal(reconciled, terms, { startsAt: nextEnd, endsAt: '2028-04-29T00:00:00.000Z' }, nextEnd),
  ).toBeNull();
});

test('mismatched, duplicate and reversed payments cannot expand rights; a lifetime purchase wins independently', () => {
  const entry = initial(true);
  const state = paid(entry.state, entry.attempt);
  const movement = { ...entry.attempt, movementId: 'invoice-1', outcome: 'paid' as const };
  expect(applySubscriptionSettlement(state, entry.attempt, movement).kind).toBe('replay');
  expect(
    applySubscriptionSettlement(state, entry.attempt, { ...movement, terms: { ...terms, amountMinor: 1 } }).kind,
  ).toBe('rejected');
  expect(applySubscriptionSettlement(state, entry.attempt, { ...movement, movementId: 'invoice-2' }).kind).toBe(
    'rejected',
  );
  const wrongKind = { ...entry.attempt, kind: 'renewal' as const };
  expect(
    applySubscriptionSettlement(state, wrongKind, { ...wrongKind, movementId: 'invoice-1', outcome: 'refunded' }).kind,
  ).toBe('rejected');
  const reversed = applySubscriptionSettlement(state, entry.attempt, { ...movement, outcome: 'refunded' });
  if (reversed.kind !== 'updated') throw Error(reversed.kind);
  expect(applySubscriptionSettlement(reversed.state, entry.attempt, movement).kind).toBe('replay');
  expect(workCommerceReadBasis(read(start), null, reversed.state)).toBe('none');
  expect(workCommerceReadBasis(read(start), buyout, reversed.state)).toBe('buyout');
  expect(workCommerceReadBasis(read(end), buyout, state)).toBe('buyout');
  expect(workCommerceReadBasis({ ...read(start), buyerAccountId: id(99) }, buyout, state)).toBe('none');
  expect(workCommerceReadBasis({ ...read(start), scope: { ...terms.scope, programmeId: id(3) } }, buyout, state)).toBe(
    'none',
  );
});

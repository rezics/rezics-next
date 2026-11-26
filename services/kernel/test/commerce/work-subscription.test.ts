import { expect, test } from 'bun:test';
import {
  applySubscriptionSettlement,
  cancelSubscriptionRenewal,
  prepareInitialSubscription,
  prepareSubscriptionRenewal,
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
  expect(prepareSubscriptionRenewal(active, terms, next, end)).toEqual({ kind: 'renewal', terms, period: next });
});

test('cancellation preserves paid time and never revives renewal when original pending attempt settles', () => {
  const entry = initial(true);
  const active = paid(entry.state, entry.attempt);
  const canceled = cancelSubscriptionRenewal(active);
  expect(workCommerceReadBasis(read(start), null, canceled)).toBe('subscription');
  expect(workCommerceReadBasis(read(end), null, canceled)).toBe('none');
  expect(prepareSubscriptionRenewal(canceled, terms, next, end)).toBeNull();
  const attempt = prepareSubscriptionRenewal(active, terms, next, end)!;
  const reconciled = paid(canceled, attempt, 'invoice-2');
  expect(reconciled.renewalConsent).toBeNull();
  expect(workCommerceReadBasis(read(end), null, reconciled)).toBe('subscription');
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

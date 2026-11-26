import { expect, test } from 'bun:test';
import {
  isPrepaidAuthorSupportTerm,
  prepaidAuthorSupportStatus,
  type CapturedPrepaidAuthorSupport,
  type PrepaidSupportSettlement,
} from '../../src/commerce/prepaid-author-support.ts';

const binding = {
  orderId: 'one-order',
  offerId: 'one-offer',
  offerRevision: 2,
  buyerAccountId: 'supporter',
  creatorAccountId: 'writer',
};
const offer = { ...binding, kind: 'prepaid-author-support', term: '30-days' } satisfies CapturedPrepaidAuthorSupport;
const paid = { ...binding, state: 'paid', firstPaidAt: '2028-02-29T16:30:00.000Z' } satisfies PrepaidSupportSettlement;
const status = (instant: string, terms: CapturedPrepaidAuthorSupport = offer, settled: PrepaidSupportSettlement = paid) =>
  prepaidAuthorSupportStatus(terms, settled, 'supporter', 'writer', new Date(instant));

test('30- and 90-day terms begin at first payment and stop at the exclusive UTC boundary', () => {
  expect(status('2028-02-29T16:29:59.999Z')).toEqual({ state: 'inactive' });
  expect(status('2028-03-30T16:29:59.999Z')).toEqual({
    state: 'active',
    startsAt: paid.firstPaidAt,
    expiresAt: '2028-03-30T16:30:00.000Z',
  });
  expect(status('2028-03-30T16:30:00.000Z').state).toBe('expired');
  const ninety = { ...offer, term: '90-days' } as const;
  expect(status('2028-05-29T16:29:59.999Z', ninety).state).toBe('active');
  expect(status('2028-05-29T16:30:00.000Z', ninety).state).toBe('expired');
});

test('a calendar year preserves UTC time and ends on February 28 when the anniversary has no leap day', () => {
  const year = { ...offer, term: 'one-year' } as const;
  expect(status('2029-02-28T16:29:59.999Z', year)).toEqual({
    state: 'active',
    startsAt: paid.firstPaidAt,
    expiresAt: '2029-02-28T16:30:00.000Z',
  });
  expect(status('2029-02-28T16:30:00.000Z', year).state).toBe('expired');
  expect(isPrepaidAuthorSupportTerm('recurring')).toBe(false);
  expect(isPrepaidAuthorSupportTerm('365-days')).toBe(false);
});

test('unsettled or reversed payment cannot grant support; restoration preserves the original deadline', () => {
  const now = '2028-03-03T00:00:00.000Z';
  for (const state of ['pending', 'failed', 'unknown', 'refunded', 'disputed'] as const)
    expect(status(now, offer, { ...paid, state }).state).toBe('inactive');
  expect(status(now, offer, { ...paid, firstPaidAt: '2028-02-31T16:30:00.000Z' }).state).toBe('inactive');
  expect(status(now, offer, { ...paid, firstPaidAt: 'invalid' }).state).toBe('inactive');
  expect(status('2028-04-01T00:00:00.000Z').state).toBe('expired');
  expect(prepaidAuthorSupportStatus(offer, null, 'supporter', 'writer', new Date(now)).state).toBe('inactive');
});

test('payment from a different order, offer revision, buyer or creator cannot be replayed as support', () => {
  const now = '2028-03-01T00:00:00.000Z';
  for (const changed of [
    { offerId: 'other-offer' },
    { orderId: 'other-order' },
    { offerRevision: 3 },
    { buyerAccountId: 'other-reader' },
    { creatorAccountId: 'other-writer' },
  ])
    expect(status(now, offer, { ...paid, ...changed }).state).toBe('inactive');
  expect(prepaidAuthorSupportStatus(offer, paid, 'other-reader', 'writer', new Date(now)).state).toBe('inactive');
  expect(prepaidAuthorSupportStatus(offer, paid, 'supporter', 'other-writer', new Date(now)).state).toBe('inactive');
});

import { expect, test } from 'bun:test';
import { selectCheckoutPaymentAccount, type PaymentAccountObservation } from '../../src/commerce/payment-account.ts';

const scope = { buyerAccountId: 'buyer-a', providerNamespace: 'direct', livemode: false } as const;
const input = { ...scope, expectedProfileRevision: 'revision-a' } as const;
const profile = {
  ...scope,
  profileRevision: 'revision-a',
  customerId: 'cus_W1',
  state: 'ready',
  onSessionReuse: true,
} satisfies PaymentAccountObservation;

test('paying once without choosing saved methods never attaches a customer', () => {
  expect(selectCheckoutPaymentAccount(scope, profile)).toEqual({ kind: 'without-saved-method' });
});

test('an exact currently consented selection captures only its immutable on-session binding', () => {
  const observed = { ...profile, unrelatedProviderData: 'not captured' };
  const selection = selectCheckoutPaymentAccount(input, observed);
  observed.customerId = 'cus_Changed';
  expect(selection).toEqual({
    kind: 'captured',
    binding: { ...scope, profileRevision: 'revision-a', customerId: 'cus_W1' },
  });
});

test('another buyer, provider namespace, mode or revision cannot attach a saved method', () => {
  for (const mismatch of [
    { buyerAccountId: 'buyer-b' },
    { providerNamespace: 'other' },
    { livemode: true },
    { profileRevision: 'revision-b' },
  ])
    expect(selectCheckoutPaymentAccount(input, { ...profile, ...mismatch })).toEqual({ kind: 'unavailable' });
});

test('explicit payment-account selection fails closed without consent or a usable observation', () => {
  const invalid: (PaymentAccountObservation | undefined)[] = [
    undefined,
    { ...profile, state: 'pending' },
    { ...profile, state: 'retired' },
    { ...profile, onSessionReuse: false },
    { ...profile, customerId: 'pm_W1' },
  ];
  for (const observation of invalid)
    expect(selectCheckoutPaymentAccount(input, observation)).toEqual({ kind: 'unavailable' });
});

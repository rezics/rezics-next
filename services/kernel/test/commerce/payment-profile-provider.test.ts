import { expect, test } from 'bun:test';
import {
  admitPaymentProfileProviderScope,
  paymentProfileCustomerRequest,
  paymentProfileCustomerResult,
  paymentProfileSetupLocator,
  paymentProfileSetupRequest,
  paymentProfileSetupResult,
  paymentProfileSetupSecret,
  type PaymentProfileProviderScope,
} from '../../src/commerce/payment-profile-provider.ts';

const now = new Date('2026-11-26T12:00:00.000Z');
const scope = {
  buyerAccountId: '11111111-1111-7111-8111-abcd11111111',
  providerNamespace: 'test-direct',
  profileRevision: '22222222-2222-7222-8222-abcd22222222',
  firstAttemptAt: now.toISOString(),
  livemode: false,
} satisfies PaymentProfileProviderScope;
const provider = { namespace: 'test-direct', testOnly: true, managedPayments: false };
const setup = {
  ...scope,
  customerId: 'cus_TestBuyer',
  setupAttemptId: '33333333-3333-7333-8333-abcd33333333',
  onSessionReuse: true as const,
};
const observedSetup = {
  id: 'seti_Test',
  object: 'setup_intent',
  payment_method_types: ['card'],
  customer: setup.customerId,
  livemode: false,
  usage: 'on_session',
  metadata: paymentProfileSetupRequest(setup, now).params.metadata,
};

test('requires an opted-in test namespace and native buyer-home identifiers before provider I/O', () => {
  expect(() => admitPaymentProfileProviderScope(provider, scope)).not.toThrow();
  expect(() => admitPaymentProfileProviderScope({ ...provider, testOnly: false }, scope)).toThrow();
  expect(() => admitPaymentProfileProviderScope({ ...provider, managedPayments: true }, scope)).toThrow();
  expect(() => admitPaymentProfileProviderScope({ ...provider, namespace: 'other' }, scope)).toThrow();
  expect(() =>
    admitPaymentProfileProviderScope(provider, {
      ...scope,
      profileRevision: scope.profileRevision.replace('abcd', 'abba'),
    }),
  ).toThrow();
});

test('exact durable attempt produces stable keys and never retries an expired or future request', () => {
  const soon = new Date(Number(now) + 60_000);
  expect(paymentProfileCustomerRequest(scope, soon)).toEqual(paymentProfileCustomerRequest(scope, now));
  expect(paymentProfileSetupRequest(setup, soon)).toEqual(paymentProfileSetupRequest(setup, now));
  expect(paymentProfileSetupRequest(setup, now).idempotencyKey).not.toEqual(
    paymentProfileCustomerRequest(scope, now).idempotencyKey,
  );
  expect(() => paymentProfileCustomerRequest(scope, new Date(Number(now) + 23 * 3600_000))).toThrow();
  expect(() => paymentProfileSetupRequest(setup, new Date(Number(now) - 1))).toThrow();
  expect(() => paymentProfileCustomerRequest({ ...scope, firstAttemptAt: 'invalid' }, now)).toThrow();
});

test('setup has affirmative on-session reuse and no charge or renewal fields', () => {
  const { params } = paymentProfileSetupRequest(setup, now);
  expect(Object.keys(params).sort()).toEqual(['customer', 'metadata', 'payment_method_types', 'usage']);
  expect(params.usage).toBe('on_session');
  expect(params.metadata).not.toHaveProperty('buyerAccountId');
  expect(() =>
    paymentProfileSetupLocator({ ...setup, customerId: 'pm_NotACustomer', setupIntentId: 'seti_Test' }),
  ).toThrow();
  expect(() => paymentProfileSetupLocator({ ...setup, setupIntentId: 'cus_NotAnIntent' })).toThrow();
});

test('verified provider objects cannot be substituted by another mode, profile, customer or intent attempt', () => {
  const customer = {
    id: setup.customerId,
    object: 'customer',
    livemode: false,
    metadata: paymentProfileCustomerRequest(scope, now).params.metadata,
  };
  expect(paymentProfileCustomerResult(scope, customer)).toEqual({ customerId: setup.customerId });
  expect(() => paymentProfileCustomerResult(scope, { ...customer, metadata: {} })).toThrow();
  expect(() => paymentProfileCustomerResult(scope, { ...customer, livemode: true })).toThrow();
  expect(paymentProfileSetupResult(setup, observedSetup)).toBe('seti_Test');
  expect(() => paymentProfileSetupResult(setup, { ...observedSetup, customer: 'cus_Other' })).toThrow();
  expect(() => paymentProfileSetupResult(setup, { ...observedSetup, usage: 'off_session' })).toThrow();
  expect(() =>
    paymentProfileSetupResult(setup, {
      ...observedSetup,
      metadata: { ...observedSetup.metadata, rezics_setup_attempt: scope.profileRevision },
    }),
  ).toThrow();
  expect(paymentProfileSetupSecret('seti_Test', 'seti_Test_secret_example')).toBe('seti_Test_secret_example');
  expect(() => paymentProfileSetupSecret('seti_Test', 'seti_Other_secret_example')).toThrow();
});

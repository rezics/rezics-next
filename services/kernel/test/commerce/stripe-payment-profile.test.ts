import { expect, test } from 'bun:test';
import { createStripePort } from '../../src/commerce/stripe.ts';
import { startFakeStripePaymentProfiles } from './support/fake-stripe-payment-profiles.ts';

const now = new Date('2026-11-26T12:00:00.000Z');
const scope = {
  buyerAccountId: '11111111-1111-7111-8111-abcd11111111',
  providerNamespace: 'test-direct',
  profileRevision: '22222222-2222-7222-8222-abcd22222222',
  firstAttemptAt: now.toISOString(),
  livemode: false as const,
};

test('the SDK recovers exact test setup, detach, and Customer deletion acknowledgements', async () => {
  const fake = startFakeStripePaymentProfiles();
  try {
    const config = {
      apiKey: 'sk_test_fake',
      managedPayments: false,
      accountNamespace: scope.providerNamespace,
      host: '127.0.0.1',
      port: fake.port,
      protocol: 'http' as const,
      maxNetworkRetries: 0,
      timeoutMs: 2_000,
      clock: () => now,
    };
    await expect(createStripePort(config).createPaymentProfileCustomer(scope)).rejects.toThrow('not available');
    await expect(
      createStripePort({
        ...config,
        apiKey: 'sk_live_fake',
        enableTestPaymentProfiles: true,
      }).createPaymentProfileCustomer(scope),
    ).rejects.toThrow('not available');
    expect(fake.requests).toHaveLength(0);
    const port = createStripePort({ ...config, enableTestPaymentProfiles: true });
    expect(await port.findPaymentProfileCustomer(scope)).toBeNull();

    fake.loseNext('customer');
    await expect(port.createPaymentProfileCustomer(scope)).rejects.toThrow('request outcome is unavailable');
    const customer = (await port.findPaymentProfileCustomer(scope))!;
    expect(await port.createPaymentProfileCustomer(scope)).toEqual(customer);
    expect(fake.customers.size).toBe(1);
    const setup = {
      ...scope,
      ...customer,
      setupAttemptId: '33333333-3333-7333-8333-abcd33333333',
      onSessionReuse: true as const,
    };

    fake.loseNext('setup');
    await expect(port.createPaymentProfileSetup(setup)).rejects.toThrow('request outcome is unavailable');
    const first = await port.createPaymentProfileSetup(setup);
    expect(fake.setups.size).toBe(1);
    const setupRequests = fake.requests.filter(({ path }) => path === '/v1/setup_intents');
    expect(setupRequests).toHaveLength(2);
    expect(setupRequests[0]).toEqual(setupRequests[1]);
    expect(setupRequests[0]?.key).toBe(`payment-profile:setup:${scope.providerNamespace}:${setup.setupAttemptId}`);
    expect(Object.fromEntries(setupRequests[0]!.params)).toEqual({
      customer: customer.customerId,
      usage: 'on_session',
      'payment_method_types[0]': 'card',
      'metadata[rezics_profile_revision]': scope.profileRevision,
      'metadata[rezics_profile_namespace]': scope.providerNamespace,
      'metadata[rezics_setup_attempt]': setup.setupAttemptId,
    });

    const locator = { ...setup, setupIntentId: first.setupIntentId };
    expect(await port.observePaymentProfileSetup(locator)).toEqual({ ...first, status: 'pending' });
    const paymentMethodId = fake.succeedSetup(first.setupIntentId);
    await expect(port.observePaymentProfileSetup({ ...locator, customerId: 'cus_Foreign' })).rejects.toThrow(
      'request outcome is unavailable',
    );
    expect(await port.observePaymentProfileSetup(locator)).toEqual({
      setupIntentId: first.setupIntentId,
      status: 'succeeded',
      paymentMethodId,
    });

    const address = { ...scope, ...customer, paymentMethodId };
    expect(await port.observePaymentProfileMethod(address)).toEqual({
      status: 'attached',
      brand: 'visa',
      last4: '4242',
      expMonth: 12,
      expYear: 2040,
    });
    const removal = { ...address, removeAttemptId: '44444444-4444-7444-8444-abcd44444444' };
    await expect(port.detachPaymentProfileMethod({ ...removal, customerId: 'cus_Foreign' })).rejects.toThrow(
      'request outcome is unavailable',
    );
    expect(fake.requests.filter(({ path }) => path.endsWith('/detach'))).toHaveLength(0);
    fake.loseNext('detach');
    await expect(port.detachPaymentProfileMethod(removal)).rejects.toThrow('request outcome is unavailable');
    await port.detachPaymentProfileMethod(removal);
    expect(fake.requests.filter(({ path }) => path.endsWith('/detach'))).toHaveLength(1);
    expect(await port.observePaymentProfileMethod(address)).toEqual({ status: 'detached' });

    const erasure = { ...scope, ...customer };
    await expect(
      port.deletePaymentProfileCustomer({
        ...erasure,
        profileRevision: '55555555-5555-7555-8555-abcd55555555',
      }),
    ).rejects.toThrow('request outcome is unavailable');
    expect(fake.requests.filter(({ method }) => method === 'DELETE')).toHaveLength(0);
    fake.loseNext('delete');
    await expect(port.deletePaymentProfileCustomer(erasure)).rejects.toThrow('request outcome is unavailable');
    await port.deletePaymentProfileCustomer(erasure);
    expect(fake.requests.filter(({ method }) => method === 'DELETE')).toHaveLength(1);
    expect(await port.findPaymentProfileCustomer(scope)).toBeNull();
  } finally {
    fake.stop();
  }
});

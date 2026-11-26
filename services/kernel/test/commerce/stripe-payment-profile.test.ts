import { expect, test } from 'bun:test';
import { createStripePort } from '../../src/commerce/stripe.ts';

const now = new Date('2026-11-26T12:00:00.000Z');
const scope = {
  buyerAccountId: '11111111-1111-7111-8111-abcd11111111',
  providerNamespace: 'test-direct',
  profileRevision: '22222222-2222-7222-8222-abcd22222222',
  firstAttemptAt: now.toISOString(),
  livemode: false as const,
};
const setup = {
  ...scope,
  customerId: 'cus_TestBuyer',
  setupAttemptId: '33333333-3333-7333-8333-abcd33333333',
  onSessionReuse: true as const,
};

test('the SDK sends only test customer and on-session setup operations with exact replay parameters', async () => {
  const received: Array<{ path: string; method: string; key: string | null; body: Record<string, string> }> = [];
  const metadata = {
    rezics_profile_revision: scope.profileRevision,
    rezics_profile_namespace: scope.providerNamespace,
  };
  let foreign = false;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      received.push({
        path,
        method: request.method,
        key: request.headers.get('idempotency-key'),
        body: Object.fromEntries(new URLSearchParams(await request.text())),
      });
      if (path === '/v1/customers' && request.method === 'POST') {
        return Response.json({ id: setup.customerId, object: 'customer', livemode: false, metadata });
      }
      if (path === '/v1/setup_intents' || path === '/v1/setup_intents/seti_Test') {
        return Response.json({
          id: 'seti_Test',
          object: 'setup_intent',
          livemode: false,
          customer: foreign ? 'cus_Foreign' : setup.customerId,
          usage: 'on_session',
          status: path === '/v1/setup_intents' ? 'requires_payment_method' : 'succeeded',
          client_secret: 'seti_Test_secret_local',
          metadata: { ...metadata, rezics_setup_attempt: setup.setupAttemptId },
        });
      }
      return new Response(null, { status: 404 });
    },
  });
  try {
    const config = {
      apiKey: 'sk_test_fake',
      managedPayments: false,
      accountNamespace: scope.providerNamespace,
      host: '127.0.0.1',
      port: server.port!,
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
    expect(received).toHaveLength(0);
    const port = createStripePort({ ...config, enableTestPaymentProfiles: true });
    expect(await port.createPaymentProfileCustomer(scope)).toEqual({ customerId: setup.customerId });
    const first = await port.createPaymentProfileSetup(setup);
    expect(await port.createPaymentProfileSetup(setup)).toEqual(first);
    expect(received[2]).toEqual(received[1]);
    expect(received[1]).toEqual({
      path: '/v1/setup_intents',
      method: 'POST',
      key: `payment-profile:setup:${scope.providerNamespace}:${setup.setupAttemptId}`,
      body: {
        customer: setup.customerId,
        usage: 'on_session',
        'automatic_payment_methods[enabled]': 'true',
        'metadata[rezics_profile_revision]': scope.profileRevision,
        'metadata[rezics_profile_namespace]': scope.providerNamespace,
        'metadata[rezics_setup_attempt]': setup.setupAttemptId,
      },
    });
    expect(await port.observePaymentProfileSetup({ ...setup, setupIntentId: first.setupIntentId })).toEqual({
      setupIntentId: first.setupIntentId,
      status: 'succeeded',
    });
    foreign = true;
    await expect(port.observePaymentProfileSetup({ ...setup, setupIntentId: first.setupIntentId })).rejects.toThrow(
      'request outcome is unavailable',
    );
    expect(received.map(({ path }) => path)).toEqual([
      '/v1/customers',
      '/v1/setup_intents',
      '/v1/setup_intents',
      '/v1/setup_intents/seti_Test',
      '/v1/setup_intents/seti_Test',
    ]);
  } finally {
    server.stop(true);
  }
});

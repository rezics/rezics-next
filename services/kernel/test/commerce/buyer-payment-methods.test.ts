import { afterAll, beforeAll, expect, test } from 'bun:test';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createStripePort } from '../../src/commerce/stripe.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { anchorRoute, newId, routeOf } from '../../src/route/route.ts';
import {
  createNativeContentSystem,
  nativeGrantor,
  registerNativeContentAccount,
  type NativeContentSystem,
} from '../content/support/native-system.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';
import { startFakeStripePaymentProfiles } from './support/fake-stripe-payment-profiles.ts';

const endpoint = '/v1/paymentMethods';
const beginPath = `${endpoint}/setups`;
const namespace = 'isolated-buyer-method-test';
const publishableKey = 'pk_test_payment_methods_fixture';
const consent = { onSessionReuse: true };
const scopes = ['payment_method:manage', 'payment_method:list'];
let native: NativeContentSystem;
let fake: ReturnType<typeof startFakeStripePaymentProfiles>;
let app: ReturnType<typeof createKernel>;
let buyer: string;
let other: string;
let otherId: string;
let ordinary: string;
let operator: string;

type Page = {
  methods: {
    id: string;
    state: 'ready' | 'removing';
    brand: string;
    last4: string;
    expiryMonth: number;
    expiryYear: number;
  }[];
  setup: { id: string; state: 'pending' | 'recovery_required' } | null;
};
type Handoff = {
  id: string;
  state: 'pending' | 'succeeded' | 'canceled' | 'recovery_required';
  clientSecret: string | null;
  publishableKey: string | null;
};

function makeKernel(providerNamespace = namespace) {
  const provider = createStripePort({
    apiKey: 'sk_test_buyer_methods_fixture',
    managedPayments: false,
    enableTestPaymentProfiles: true,
    accountNamespace: providerNamespace,
    host: '127.0.0.1',
    port: fake.port,
    protocol: 'http',
    timeoutMs: 2_000,
    maxNetworkRetries: 0,
    clock: () => new Date(),
  });
  return createKernel({
    pool: native.database.pool,
    routeKey: native.routeKey,
    tokens: native.tokenKeys,
    receiptKeys: testReceiptKeys(),
    access: native.access,
    requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
    writeRate: createWriteRateLimiter({ secret: crypto.randomUUID() + crypto.randomUUID() }),
    buyerPaymentMethods: { provider, providerNamespace, publishableKey },
  });
}

function request(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  bearer: string | null,
  body?: unknown,
  key = crypto.randomUUID(),
) {
  const headers = new Headers();
  if (bearer) headers.set('authorization', `Bearer ${bearer}`);
  if (method === 'POST') headers.set('idempotency-key', JSON.stringify(key));
  if (body !== undefined) headers.set('content-type', 'application/json');
  return app.handle(
    new Request(`https://kernel.buyer-methods.test${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function json<T>(response: Response, status: number): Promise<T> {
  const body = await response.json();
  if (response.status !== status) {
    // A fixture failure must not dump a SetupIntent client secret.
    const code = typeof body?.code === 'string' ? body.code : '';
    throw new Error(`Expected status ${status}, received ${response.status} ${code}`);
  }
  return body as T;
}

async function setGate(accountId: string, { revoke = false, gate = 'gate:payment_methods' } = {}) {
  await json(
    await request('POST', revoke ? '/v1/grants:revoke' : '/v1/grants', operator, {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: accountId },
      actions: [gate],
      valid: '(,)',
    }),
    revoke ? 200 : 201,
  );
}

async function problem(response: Response, status: number) {
  const { request_id: _, ...body } = await json<Record<string, unknown>>(response, status);
  return body;
}

async function registerBuyerOnRoute(route: number): Promise<string> {
  for (let index = 0; index < 2_000_000; index++) {
    const key = `payment-peer-${index}`;
    if (anchorRoute(native.routeKey, `access.registration:${key}`) !== route) continue;
    const registered = await registerNativeContentAccount(native, {
      key,
      handle: 'payment-method-peer',
      email: 'payment-method-peer@content.test',
      password: 'ordinary native registration password',
    });
    expect(routeOf(registered.accountId)).toBe(route);
    return registered.accountId;
  }
  throw new Error('No same-route buyer registration key found');
}

beforeAll(async () => {
  native = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  fake = startFakeStripePaymentProfiles();
  app = makeKernel();
  const clientId = 'buyer-payment-methods-fixture';
  const issue = (accountId: string, requestedScopes: string[]) =>
    native.auth.issue({ accountId, clientId, scopes: requestedScopes });
  const operatorScopes = ['access:grant', 'gate:any', 'exposure:open'];
  await native.nativeAuth.internal.registerClient({
    clientId,
    firstParty: true,
    scopes: [...scopes, ...operatorScopes],
  });
  buyer = (await issue(native.actors.author.actor.accountId, scopes)).bearer;
  otherId = await registerBuyerOnRoute(routeOf(native.actors.author.actor.accountId)!);
  other = (await issue(otherId, scopes)).bearer;
  ordinary = (await issue(native.actors.moderator.actor.accountId, scopes)).bearer;
  operator = (await issue(nativeGrantor(native).actor.accountId, operatorScopes)).bearer;
}, 120_000);

afterAll(async () => {
  fake?.stop();
  await native?.close();
});

test('an admitted buyer recovers setup and removal in a fresh Kernel using current Stripe test evidence', async () => {
  const accountId = native.actors.author.actor.accountId;
  const route = routeOf(accountId)!;
  const closedRead = await problem(await request('GET', endpoint, null), 403);
  const closed = await problem(await request('POST', beginPath, null, consent), 403);
  expect(closed).toMatchObject({ type: 'https://rezics.com/problems/platform_closed' });
  expect(await problem(await request('GET', endpoint, ordinary), 403)).toEqual(closedRead);
  expect((await request('POST', '/v1/platform/exposure/payment_methods:open', operator, {})).status).toBe(403);
  await setGate(native.actors.moderator.actor.accountId, { gate: 'gate:any' });
  expect(await problem(await request('POST', beginPath, ordinary, consent), 403)).toEqual(closed);

  await setGate(accountId);
  await setGate(otherId);
  expect(await json<Page>(await request('GET', endpoint, buyer), 200)).toEqual({ methods: [], setup: null });
  expect((await request('POST', beginPath, buyer, { onSessionReuse: false })).status).toBe(400);
  expect(fake.requests).toHaveLength(0);

  const key = crypto.randomUUID();
  fake.loseNext('customer');
  expect((await request('POST', beginPath, buyer, consent, key)).status).toBe(503);
  expect(fake.customers.size).toBe(1);
  const beforeResume = await json<Page>(await request('GET', endpoint, buyer), 200);
  const setupId = beforeResume.setup?.id ?? '';
  expect(routeOf(setupId)).toBe(route);
  expect(beforeResume.methods).toEqual([]);
  const resume = `${beginPath}/${setupId}/resume`;
  const confirm = `${beginPath}/${setupId}/confirm`;

  fake.loseNext('setup');
  expect((await request('POST', resume, buyer, {})).status).toBe(503);
  expect(fake.setups.size).toBe(1);
  app = makeKernel();
  const pending = await request('POST', resume, buyer, {});
  expect(pending.headers.get('cache-control')).toBe('private, no-store');
  const { clientSecret, ...publicHandoff } = await json<Handoff>(pending, 200);
  expect(publicHandoff).toEqual({ id: setupId, state: 'pending', publishableKey });
  expect(typeof clientSecret).toBe('string');
  expect((await json<Handoff>(await request('POST', beginPath, buyer, consent, key), 200)).id).toBe(setupId);
  expect((await json<Handoff>(await request('POST', confirm, buyer, {}), 200)).state).toBe('pending');
  expect(fake.customers.size).toBe(1);
  expect(fake.setups.size).toBe(1);
  expect(await json<Page>(await request('GET', endpoint, other), 200)).toEqual({ methods: [], setup: null });
  const unknownSetup = `${beginPath}/${newId(routeOf(otherId)!)}/resume`;
  expect(await problem(await request('POST', resume, other, {}), 404)).toEqual(
    await problem(await request('POST', unknownSetup, other, {}), 404),
  );

  const [providerSetup] = fake.setups.values();
  const providerMethod = fake.succeedSetup(providerSetup!.id);
  app = makeKernel();
  const complete = await json<Handoff>(await request('POST', confirm, buyer, {}), 200);
  expect(complete).toEqual({ id: setupId, state: 'succeeded', clientSecret: null, publishableKey: null });
  expect(await json<Handoff>(await request('POST', confirm, buyer, {}), 200)).toEqual(complete);
  const saved = await json<Page>(await request('GET', endpoint, buyer), 200);
  const methodId = saved.methods[0]?.id ?? '';
  expect(routeOf(methodId)).toBe(route);
  expect(saved).toEqual({
    setup: null,
    methods: [{ id: methodId, state: 'ready', brand: 'visa', last4: '4242', expiryMonth: 12, expiryYear: 2040 }],
  });

  const persisted = await native.database.pool.query(
    `SELECT p.route, p.buyer_account_id::text AS buyer, p.provider_namespace, p.livemode,
            s.consent_terms, s.consented_at IS NOT NULL AS consented,
            concat(to_jsonb(p), to_jsonb(s), to_jsonb(m)) AS details
     FROM commerce.buyer_payment_profile p
     JOIN commerce.buyer_payment_setup s USING (route,buyer_account_id,provider_namespace,livemode,profile_revision)
     JOIN commerce.buyer_payment_method m USING (route,buyer_account_id,provider_namespace,livemode,profile_revision,setup_id)
     WHERE p.buyer_account_id = $1`,
    [accountId],
  );
  expect(persisted.rows).toHaveLength(1);
  expect(persisted.rows[0]).toMatchObject({
    route,
    buyer: accountId,
    provider_namespace: namespace,
    livemode: false,
    consent_terms: 'on-session-reuse-v1',
    consented: true,
  });
  expect(persisted.rows[0]?.details.includes('_secret_')).toBe(false);
  expect(persisted.rows[0]?.details.includes('last4')).toBe(false);

  app = makeKernel('different-test-namespace');
  expect(await json<Page>(await request('GET', endpoint, buyer), 200)).toEqual({ methods: [], setup: null });
  app = makeKernel();
  const remove = `${endpoint}/${methodId}`;
  const unknownMethod = `${endpoint}/${newId(routeOf(otherId)!)}`;
  expect(await problem(await request('DELETE', remove, other), 404)).toEqual(
    await problem(await request('DELETE', unknownMethod, other), 404),
  );
  fake.loseNext('detach');
  expect((await request('DELETE', remove, buyer)).status).toBe(503);
  expect(fake.methods.get(providerMethod)?.customer).toBeNull();
  expect((await json<Page>(await request('GET', endpoint, buyer), 200)).methods[0]).toMatchObject({
    id: methodId,
    state: 'removing',
    last4: null,
  });

  await setGate(accountId, { revoke: true });
  const callsBeforeDenial = fake.requests.length;
  expect(await problem(await request('DELETE', remove, buyer), 403)).toEqual(closed);
  expect(await problem(await request('POST', confirm, buyer, {}), 403)).toEqual(closed);
  expect(fake.requests).toHaveLength(callsBeforeDenial);
  await setGate(accountId);
  app = makeKernel();
  expect(await json(await request('DELETE', remove, buyer), 200)).toEqual({ id: methodId, state: 'removed' });
  expect(await json(await request('DELETE', remove, buyer), 200)).toEqual({ id: methodId, state: 'removed' });
  expect(await json<Handoff>(await request('POST', confirm, buyer, {}), 200)).toEqual(complete);
  expect(await json<Page>(await request('GET', endpoint, buyer), 200)).toEqual({ methods: [], setup: null });
  expect(fake.requests.filter(({ path }) => path.endsWith('/detach'))).toHaveLength(1);
  expect(fake.requests.every(({ path }) => /^\/v1\/(?:customers|setup_intents|payment_methods)\b/.test(path))).toBe(
    true,
  );
  const orders = await native.database.pool.query('SELECT count(*)::integer AS count FROM commerce.purchase_order');
  expect(orders.rows[0]).toEqual({ count: 0 });
}, 120_000);

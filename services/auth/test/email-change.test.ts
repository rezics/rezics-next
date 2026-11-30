import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import {
  managementOperationProfile,
  type EmailChangeAccessPorts,
  type EmailChangeBarrierProof,
  type EmailChangeBarrierReceipt,
} from '@rezics/auth-contract';
import { testDatabase } from '../scripts/database.ts';
import { createEmailChangeProofVerifier } from '../src/email-change-proof.ts';
import { nativeErasurePage, startNativeErasure } from '../src/erasure-native.ts';
import {
  createAuthService,
  type AccessAccount,
  type AuthService,
  type EmailChangeDelivery,
  type EmailChangeDeliveryKey,
  type EmailChangeDeliveryMessage,
  type EmailChangeDeliveryReceipt,
} from '../src/index.ts';
import { trustedAccessPorts } from './support/trusted-access.ts';

const secret = 'verified-email-change-native-test-secret-32-bytes';
const password = 'correct horse battery staple';
const security = managementOperationProfile('security');
const ordinary = { client_id: 'email-change-login', scope: ['media:read'] };
const accounts = new Map<string, AccessAccount>();
const deliveries = new Map<string, EmailChangeDeliveryMessage>();
const deliveryReceipts = new Map<string, EmailChangeDeliveryReceipt>();
const admissions = new Map<
  string,
  { proof: EmailChangeBarrierProof; receipt: EmailChangeBarrierReceipt; completedDigest?: string }
>();
const lostAuthorize = new Set<string>();
const lostCompletion = new Set<string>();
let authorizeCalls = 0;
let completionCalls = 0;
let fixture: ReturnType<typeof testDatabase>;
let pool: Pool;
let service: AuthService;
let server: ReturnType<typeof Bun.serve>;
let issuer: string;

function deliveryReceipt(key: EmailChangeDeliveryKey, state: EmailChangeDeliveryReceipt['state']) {
  const { accountId, deliveryId, kind } = key;
  const receipt = { accountId, deliveryId, kind, state };
  deliveryReceipts.set(deliveryId, receipt);
  return receipt;
}

const delivery: EmailChangeDelivery = {
  async deliver(message) {
    const previous = deliveries.get(message.deliveryId);
    if (previous) expect(message).toEqual(previous);
    const settled = deliveryReceipts.get(message.deliveryId);
    if (settled) return settled;
    deliveries.set(message.deliveryId, message);
    return deliveryReceipt(message, 'accepted');
  },
  async lookup(key) {
    const receipt = deliveryReceipts.get(key.deliveryId);
    if (!receipt) return null;
    expect({ accountId: receipt.accountId, kind: receipt.kind, deliveryId: receipt.deliveryId }).toEqual(key);
    return receipt;
  },
  async erase(key) {
    deliveries.delete(key.deliveryId);
    return deliveryReceipt(key, 'erased');
  },
};

beforeAll(async () => {
  fixture = testDatabase();
  pool = new Pool({ connectionString: fixture.url, max: 1 });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: (request) => service.handler(request) });
  issuer = `http://127.0.0.1:${server.port}`;
  const key = await generateKeyPair('ES256', { extractable: true });
  const verifier = createEmailChangeProofVerifier(pool, secret);
  const access: EmailChangeAccessPorts = {
    async authorizeEmailChange(input) {
      authorizeCalls++;
      const proof = await verifier.verifyBarrier(input);
      if (!proof) throw new Error('Native mailbox claim unavailable');
      expect(proof.principal).toEqual({
        accountId: input.accountId,
        clientId: security.client_id,
        scopes: security.scope,
        requestedBy: null,
        authnEpoch: input.previousEpoch,
      });
      const existing = admissions.get(input.operationKey);
      if (existing) {
        expect(proof).toEqual(existing.proof);
        return existing.receipt;
      }
      const account = accounts.get(input.accountId);
      if (!account || account.authnEpoch !== input.previousEpoch || Date.parse(proof.expiresAt) <= Date.now())
        throw new Error('Email change floor unavailable');
      const receipt = {
        accountId: account.accountId,
        minimumAuthnEpoch: ++account.authnEpoch,
        receiptId: randomUUID(),
      };
      admissions.set(input.operationKey, { proof, receipt });
      if (lostAuthorize.delete(account.accountId)) throw new Error('Fixture lost the committed admission response');
      return receipt;
    },
    async confirmEmailChange(input) {
      const entry = admissions.get(input.operationKey);
      return (
        !!entry &&
        entry.receipt.accountId === input.accountId &&
        entry.receipt.receiptId === input.receiptId &&
        entry.receipt.minimumAuthnEpoch === input.minimumAuthnEpoch &&
        accounts.get(input.accountId)?.authnEpoch === input.minimumAuthnEpoch &&
        (await verifier.verifyBarrier(input))?.digest === entry.proof.digest
      );
    },
    async completeEmailChange(input) {
      completionCalls++;
      const entry = admissions.get(input.operationKey);
      const proof = await verifier.verifyCompletion(input);
      if (!entry || !proof || proof.receiptId !== entry.receipt.receiptId)
        throw new Error('Native address cutover unavailable');
      if (entry.completedDigest) expect(proof.digest).toBe(entry.completedDigest);
      entry.completedDigest = proof.digest;
      if (lostCompletion.delete(input.accountId)) throw new Error('Fixture lost the committed completion response');
    },
  };
  service = await createAuthService({
    database: pool,
    issuer,
    audience: 'https://api.rezics.test',
    secret,
    signing: {
      activeKid: 'issuer',
      privateKeys: [{ ...(await exportJWK(key.privateKey)), kid: 'issuer', alg: 'ES256' }],
    },
    siteActions: new Map([['media:read', { anonymous: false }]]),
    emailChangeDelivery: delivery,
    trustedAccess: trustedAccessPorts({
      ...access,
      async readAccount(id) {
        return accounts.get(id) ?? null;
      },
      async authorizeProvisioning(id) {
        if (!accounts.has(id)) throw new Error('Unknown owner');
        return { accountId: id };
      },
    }),
  });
  for (const profile of [security, ordinary])
    await service.internal.registerClient({ clientId: profile.client_id, firstParty: true, scopes: profile.scope });
}, 30000);

afterAll(async () => {
  await server?.stop(true);
  await pool?.end();
  fixture?.close();
});

function post(path: string, body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return fetch(`${issuer}${path}`, {
    method: 'POST',
    headers: { origin: issuer, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

type SignInProfile = { client_id: string; scope: string[] };

function signIn(email: string, profile: SignInProfile = security) {
  return post('/signin', { ...profile, email, password });
}

async function provision(email: string) {
  const account: AccessAccount = {
    accountId: randomUUID(),
    kind: 'actor',
    state: 'pending',
    authnEpoch: 1,
    automated: false,
  };
  accounts.set(account.accountId, account);
  await service.internal.provisionPassword({ authorization: account.accountId, email, password });
  account.state = 'active';
  return account;
}

async function signInSession(email: string, profile: SignInProfile = security) {
  const signed = await signIn(email, profile);
  expect(signed.status).toBe(200);
  const cookie = signed.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  expect(cookie).not.toBe('');
  const response = await fetch(`${issuer}/sessions`, { headers: { cookie } });
  expect(response.status).toBe(200);
  const { sessions }: { sessions: { id: string; current: boolean }[] } = await response.json();
  const id = sessions.find((candidate) => candidate.current)?.id;
  if (!id) throw new Error('Native session missing');
  return { cookie, id };
}

function change(
  path: string,
  accountId: string,
  session: Awaited<ReturnType<typeof signInSession>>,
  body: Record<string, unknown> = {},
  headers: Record<string, string> = {},
) {
  return post(
    `/email-change/${path}`,
    { reviewed_account_id: accountId, reviewed_session_id: session.id, ...body },
    { cookie: session.cookie, ...headers },
  );
}

async function nativeAddress(accountId: string) {
  const { rows } = await pool.query<{ email: string; emailVerified: boolean }>(
    'SELECT email,"emailVerified" FROM "user" WHERE id=$1',
    [accountId],
  );
  return rows[0];
}

function challenge(operationId: string, kind: 'verify-current' | 'verify-new') {
  const message = deliveries.get(`${operationId}:${kind}`);
  if (!message || message.kind !== kind) throw new Error('Native challenge missing');
  return message;
}

async function verifyMailErasure(accountId: string, operationId: string, barrier: number) {
  const obligationId = await startNativeErasure(pool, accountId, barrier);
  const kinds = ['changed', 'verify-current', 'verify-new'] as const;
  const keys = kinds.map((kind) => ({ accountId, kind, deliveryId: `${operationId}:${kind}` }));
  const firstKey = keys[0]!;
  const copy = deliveries.get(firstKey.deliveryId);
  if (!copy) throw new Error('Previous-address notice unavailable');

  const attempted: EmailChangeDeliveryKey[] = [];
  const receiver: Pick<EmailChangeDelivery, 'erase'> = {
    async erase(key) {
      // A second checkout would stall if this callback still held the max=1 pool.
      expect((await pool.query('SELECT 1 FROM "user" WHERE id=$1', [accountId])).rowCount).toBe(1);
      attempted.push(key);
      if (attempted.length === 1) return { ...key, deliveryId: keys[1]!.deliveryId, state: 'erased' };
      return delivery.erase(key);
    },
  };
  const step = () => nativeErasurePage(pool, obligationId, undefined, undefined, undefined, receiver);
  const countLocators = async () =>
    (await pool.query('SELECT 1 FROM auth_email_change_delivery WHERE account_id=$1', [accountId])).rowCount;
  const cutoff = async () =>
    (await pool.query('SELECT user_deleted_at FROM auth_erasure WHERE id=$1', [obligationId])).rows[0]?.user_deleted_at;

  let page = await step();
  for (let pages = 1; page.state === 'more' && pages < 160; pages++) page = await step();
  expect(page).toMatchObject({ id: obligationId, state: 'pending', code: 'email-change-delivery' });
  expect(attempted).toEqual([firstKey]);
  expect(await countLocators()).toBe(keys.length);
  const heldOwner = await nativeAddress(accountId);
  expect(heldOwner).toBeDefined();
  expect((await signIn(heldOwner!.email)).status).toBe(401);
  expect(await cutoff()).toBeNull();
  expect(deliveryReceipts.get(copy.deliveryId)?.state).toBe('accepted');

  for (const [index, key] of keys.entries()) {
    expect(await step()).toEqual({ id: obligationId, state: 'more', code: 'email-change-delivery' });
    expect(attempted.at(-1)).toEqual(key);
    expect(deliveryReceipts.get(key.deliveryId)).toEqual({ ...key, state: 'erased' });
    expect(deliveries.has(key.deliveryId)).toBe(false);
    expect(await countLocators()).toBe(keys.length - index - 1);
    expect(await cutoff()).toBeNull();
  }
  expect(attempted).toEqual([firstKey, ...keys]);
  expect(await step()).toEqual({ id: obligationId, state: 'consent', code: 'consent' });
  expect(await cutoff()).toBeInstanceOf(Date);
  expect(await nativeAddress(accountId)).toBeUndefined();
  expect((await pool.query('SELECT 1 FROM auth_email_change WHERE account_id=$1', [accountId])).rowCount).toBe(0);
  expect(await delivery.deliver(copy)).toEqual({ ...firstKey, state: 'erased' });
  expect(deliveries.has(copy.deliveryId)).toBe(false);
}

test('verified email cutover binds the reviewed cookie and both mailboxes, then recovers committed response loss', async () => {
  const currentEmail = 'previous@example.test';
  const newEmail = 'next@example.test';
  const occupiedEmail = 'occupied@example.test';
  const subject = await provision(currentEmail);
  const occupied = await provision(occupiedEmail);
  const accountId = subject.accountId;
  const previousEpoch = subject.authnEpoch;
  const stale = await signInSession(currentEmail);
  const unscoped = await signInSession(currentEmail, ordinary);
  const reviewed = await signInSession(currentEmail);
  const foreign = await signInSession(occupiedEmail);
  const reviewExpiresAt = new Date(Date.now() + 90_000);
  await pool.query('UPDATE session SET "expiresAt"=$2 WHERE id=$1', [reviewed.id, reviewExpiresAt]);
  await pool.query('UPDATE session SET "authTime"=$2 WHERE id=$1', [stale.id, Math.floor(Date.now() / 1000) - 601]);

  // Both freshness and the current Security scope are required on a real native cookie.
  for (const session of [stale, unscoped]) {
    const denied = await change('start', accountId, session, { new_email: newEmail });
    expect([denied.status, await denied.json(), denied.headers.getSetCookie()]).toEqual([
      401,
      { error: 'step_up_required', effect_status: 'not_applied' },
      [],
    ]);
  }
  const wrongSession = await change('start', accountId, reviewed, {
    new_email: newEmail,
    reviewed_session_id: unscoped.id,
  });
  const wrongAccount = await change('start', accountId, foreign, { new_email: newEmail });
  for (const denied of [wrongSession, wrongAccount])
    expect([denied.status, await denied.json()]).toEqual([
      409,
      { error: 'authentication_denied', code: 'stale_review' },
    ]);
  expect(
    (await change('start', accountId, reviewed, { new_email: newEmail }, { origin: 'https://outside.test' })).status,
  ).toBe(403);
  expect(
    (await change('start', accountId, reviewed, { new_email: newEmail }, { authorization: 'Bearer fixture' })).status,
  ).toBe(403);

  const malformed = await change('start', accountId, reviewed, { new_email: 'first..last@example.test' });
  expect([malformed.status, await malformed.json(), malformed.headers.getSetCookie()]).toEqual([
    400,
    { error: 'authentication_denied' },
    [],
  ]);
  expect([...deliveries.values()].filter((message) => message.accountId === accountId)).toHaveLength(0);
  expect(await nativeAddress(accountId)).toEqual({ email: currentEmail, emailVerified: false });
  const started = await change('start', accountId, reviewed, { new_email: newEmail.toUpperCase() });
  expect(started.status).toBe(200);
  expect(started.headers.get('cache-control')).toBe('no-store');
  const pending = await started.json();
  const operationId = pending.operation_id as string;
  const operation = { operation_id: operationId };
  expect(pending).toMatchObject({
    kind: 'pending',
    current_email: currentEmail,
    new_email: newEmail,
    current_confirmed: false,
    new_confirmed: false,
  });

  const oldChallenge = challenge(operationId, 'verify-current');
  const newChallenge = challenge(operationId, 'verify-new');
  expect([oldChallenge.email, newChallenge.email]).toEqual([currentEmail, newEmail]);
  for (const message of [oldChallenge, newChallenge]) {
    expect(message.accountId).toBe(accountId);
    expect(message.url).toBe(`${issuer}/security`);
    expect(message.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(pending)).not.toContain(message.token);
  }
  expect(oldChallenge.token).not.toBe(newChallenge.token);
  const resend = await change('start', accountId, reviewed, { ...operation, new_email: newEmail });
  expect([resend.status, await resend.json(), deliveries.size]).toEqual([200, pending, 2]);
  expect(
    (await change('prove', accountId, reviewed, { ...operation, purpose: 'current', proof: newChallenge.token }))
      .status,
  ).toBe(400);
  expect(
    (
      await change('prove', occupied.accountId, foreign, {
        ...operation,
        purpose: 'current',
        proof: oldChallenge.token,
      })
    ).status,
  ).toBe(400);
  const confirmedNew = await change('prove', accountId, reviewed, {
    ...operation,
    purpose: 'new',
    proof: newChallenge.token,
  });
  expect([confirmedNew.status, await confirmedNew.json()]).toEqual([200, { ...pending, new_confirmed: true }]);
  const reused = await change('prove', accountId, reviewed, {
    ...operation,
    purpose: 'new',
    proof: newChallenge.token,
  });
  expect([reused.status, await reused.json()]).toEqual([400, { error: 'authentication_denied' }]);
  const afterReuse = await change('status', accountId, reviewed);
  expect([afterReuse.status, await afterReuse.json()]).toEqual([200, { ...pending, new_confirmed: true }]);
  expect((await change('apply', accountId, reviewed, operation)).status).toBe(409);
  expect(admissions.size).toBe(0);
  expect(subject.authnEpoch).toBe(previousEpoch);
  const confirmedOld = await change('prove', accountId, reviewed, {
    ...operation,
    purpose: 'current',
    proof: oldChallenge.token,
  });
  expect([confirmedOld.status, await confirmedOld.json()]).toEqual([
    200,
    { ...pending, current_confirmed: true, new_confirmed: true },
  ]);

  // The original native cookie alone can resume an admitted cutover before the native CAS.
  lostAuthorize.add(accountId);
  lostCompletion.add(accountId);
  const interrupted = await change('apply', accountId, reviewed, operation);
  expect([interrupted.status, interrupted.headers.getSetCookie()]).toEqual([503, []]);
  expect(admissions.size).toBe(1);
  expect(admissions.get(operationId)?.proof.expiresAt).toBe(reviewExpiresAt.toISOString());
  expect(subject.authnEpoch).toBe(previousEpoch + 1);
  expect(await nativeAddress(accountId)).toEqual({ email: currentEmail, emailVerified: false });
  expect((await change('apply', accountId, unscoped, operation)).status).toBe(401);
  const applying = await change('status', accountId, reviewed);
  expect([applying.status, await applying.json()]).toEqual([200, { kind: 'applying', ...operation }]);
  expect((await signIn(currentEmail)).status).toBe(401);

  // The second response is lost after native compare-and-set and actual Access completion.
  const completionLost = await change('apply', accountId, reviewed, operation);
  expect([completionLost.status, completionLost.headers.getSetCookie()]).toEqual([503, []]);
  expect(await nativeAddress(accountId)).toEqual({ email: newEmail, emailVerified: true });
  expect(admissions.get(operationId)?.completedDigest).toMatch(/^[0-9a-f]{64}$/);
  expect(deliveries.size).toBe(2);
  for (const previous of [reviewed, unscoped, stale])
    expect((await fetch(`${issuer}/session`, { headers: { cookie: previous.cookie } })).status).toBe(401);
  expect((await pool.query('SELECT id FROM session WHERE "userId"=$1', [accountId])).rowCount).toBe(0);
  expect((await fetch(`${issuer}/session`, { headers: { cookie: foreign.cookie } })).status).toBe(200);
  expect(occupied.authnEpoch).toBe(previousEpoch);

  const redrive = service.internal.redriveEmailChanges;
  if (!redrive) throw new Error('Native email change recovery unavailable');
  expect(await redrive()).toBe(1);
  expect(await redrive()).toBe(0);
  expect([authorizeCalls, completionCalls, admissions.size, deliveries.size]).toEqual([2, 2, 1, 3]);
  expect(deliveries.get(`${operationId}:changed`)).toEqual({
    accountId,
    deliveryId: `${operationId}:changed`,
    kind: 'changed',
    email: currentEmail,
  });

  expect((await signIn(currentEmail)).status).toBe(401);
  const fresh = await signInSession(newEmail);
  const proof = await fetch(`${issuer}/session`, { headers: { cookie: fresh.cookie } });
  expect([proof.status, await proof.json()]).toMatchObject([
    200,
    { account_id: accountId, authn_epoch: previousEpoch + 1 },
  ]);
  const replay = await change('apply', accountId, fresh, operation);
  expect([replay.status, await replay.json(), replay.headers.getSetCookie()]).toEqual([
    200,
    { kind: 'applied', ...operation, notification: 'sent' },
    [],
  ]);
  expect([authorizeCalls, completionCalls, subject.authnEpoch, deliveries.size]).toEqual([2, 2, previousEpoch + 1, 3]);
  await verifyMailErasure(accountId, operationId, previousEpoch + 2);
  expect(await nativeAddress(occupied.accountId)).toEqual({ email: occupiedEmail, emailVerified: false });
}, 30000);

test('destination ownership is concealed until the exact new mailbox proof reaches cutover', async () => {
  const currentEmail = 'collision-subject@example.test';
  const occupiedEmail = 'collision-owner@example.test';
  const subject = await provision(currentEmail);
  const occupied = await provision(occupiedEmail);
  const epoch = subject.authnEpoch;
  const reviewed = await signInSession(currentEmail);
  const start = await change('start', subject.accountId, reviewed, { new_email: occupiedEmail.toUpperCase() });
  expect(start.status).toBe(200);
  const pending = await start.json();
  expect(pending).toMatchObject({
    kind: 'pending',
    current_email: currentEmail,
    new_email: occupiedEmail,
    current_confirmed: false,
    new_confirmed: false,
  });
  const operationId = pending.operation_id as string;
  const current = challenge(operationId, 'verify-current');
  const target = challenge(operationId, 'verify-new');
  for (const [purpose, message] of [
    ['current', current],
    ['new', target],
  ] as const) {
    expect(
      (
        await change('prove', subject.accountId, reviewed, {
          operation_id: operationId,
          purpose,
          proof: message.token,
        })
      ).status,
    ).toBe(200);
  }

  const denied = await change('apply', subject.accountId, reviewed, { operation_id: operationId });
  expect([denied.status, await denied.json(), denied.headers.getSetCookie()]).toEqual([
    409,
    { error: 'authentication_denied', code: 'stale_review' },
    [],
  ]);
  expect(admissions.has(operationId)).toBe(false);
  expect(deliveries.has(`${operationId}:changed`)).toBe(false);
  expect(subject.authnEpoch).toBe(epoch);
  expect(await nativeAddress(subject.accountId)).toEqual({ email: currentEmail, emailVerified: false });
  expect(await nativeAddress(occupied.accountId)).toEqual({ email: occupiedEmail, emailVerified: false });
  expect((await fetch(`${issuer}/session`, { headers: { cookie: reviewed.cookie } })).status).toBe(200);
}, 30000);

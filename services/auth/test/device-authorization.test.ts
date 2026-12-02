import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { DEVICE_AUTHORIZATION_CLIENT_ID as client, DEVICE_AUTHORIZATION_SCOPES } from '@rezics/auth-contract';
import { createLocalJWKSet, exportJWK, generateKeyPair, jwtVerify } from 'jose';
import { Pool } from 'pg';
import { testDatabase } from '../scripts/database.ts';
import { createAuthService, type AccessAccount, type AuthService } from '../src/index.ts';
import { trustedAccessPorts } from './support/trusted-access.ts';

const issuer = 'https://devices.auth.test';
const resource = 'https://devices.api.test';
const password = 'device fixture correct horse battery staple';
const browserClient = 'device-test-browser';
const grantType = 'urn:ietf:params:oauth:grant-type:device_code';
const actors = new Map<string, AccessAccount>();
const gate = new Set<string>();
let fixture: ReturnType<typeof testDatabase> | undefined;
let database: Pool;
let service: AuthService;

function json(path: string, body: object, cookie = '', origin = issuer) {
  return service.handler(
    new Request(`${issuer}${path}`, {
      method: 'POST',
      headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}
function form(path: string, body: Record<string, string> = {}) {
  return service.handler(
    new Request(`${issuer}${path}`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: client, resource, ...body }),
    }),
  );
}
async function person() {
  const id = randomUUID();
  const email = `${id}@example.test`;
  const account: AccessAccount = { accountId: id, kind: 'actor', state: 'pending', authnEpoch: 1, automated: false };
  actors.set(id, account);
  await service.internal.provisionPassword({ authorization: id, password, email });
  account.state = 'active';
  const response = await json('/signin', { account_id: id, client_id: browserClient, password, scope: ['read'] });
  expect(response.status).toBe(200);
  return {
    id,
    email,
    cookie: response.headers
      .getSetCookie()
      .map((line) => line.split(';')[0])
      .join('; '),
  };
}
async function begin() {
  const response = await form('/device_authorization');
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const value = await response.json();
  expect(value).toMatchObject({ verification_uri: `${issuer}/device`, expires_in: 600, interval: 5 });
  return value as { device_code: string; user_code: string };
}
const poll = (deviceCode: string) => form('/token', { grant_type: grantType, device_code: deviceCode });
const inspect = (userCode: string, cookie: string, origin = issuer) =>
  json('/device/verify/inspect', { user_code: userCode }, cookie, origin);
const decide = (review: string, decision: 'approve' | 'deny', cookie: string) =>
  json('/device/verify/decide', { review, decision }, cookie);
async function due() {
  await database.query("UPDATE auth_device_authorization SET next_poll_at=clock_timestamp()-interval '1 second'");
}
async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

beforeAll(async () => {
  fixture = testDatabase();
  database = new Pool({ connectionString: fixture.url, max: 1 });
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  service = await createAuthService({
    database,
    issuer,
    audience: resource,
    secret: 'device-fixture-secret-with-at-least-32-bytes',
    signing: { activeKid: 'device-test', privateKeys: [{ ...(await exportJWK(privateKey)), kid: 'device-test' }] },
    trustedAccess: trustedAccessPorts({
      async readAccount(id) {
        return actors.get(id) ?? null;
      },
      async authorizeProvisioning(accountId) {
        return { accountId };
      },
      async canUseDeviceAuthorization({ accountId, authnEpoch }) {
        return gate.has(accountId) && actors.get(accountId)?.authnEpoch === authnEpoch;
      },
      async invalidateAccount(input) {
        expect(service.internal.verifyDeviceSessionInvalidation(input)).toBe(true);
        expect(service.internal.verifyDeviceSessionInvalidation({ ...input })).toBe(false);
        const actor = actors.get(input.accountId)!;
        expect(input.previousEpoch).toBe(actor.authnEpoch);
        actor.authnEpoch += 1;
        return { accountId: input.accountId, minimumAuthnEpoch: actor.authnEpoch, receiptId: randomUUID() };
      },
    }),
  });
  await service.internal.registerClient({ clientId: browserClient, firstParty: true, scopes: ['read'] });
  await service.internal.registerClient({
    clientId: client,
    firstParty: true,
    displayName: 'REZICS Launcher',
    scopes: [...DEVICE_AUTHORIZATION_SCOPES],
  });
}, 60000);
afterAll(async () => {
  await database?.end();
  fixture?.close();
});

test('device requests bind the code, selected browser session and account through one redemption', async () => {
  const alice = await person();
  const bob = await person();
  gate.add(alice.id);
  gate.add(bob.id);
  const first = await begin();
  const second = await begin();
  expect(first.user_code).not.toBe(second.user_code);
  await expectError(await inspect(first.user_code, ''), 401, 'access_denied');
  await expectError(await inspect(first.user_code, alice.cookie, 'https://another.test'), 403, 'access_denied');
  await expectError(await poll(first.device_code), 400, 'slow_down');
  await due();
  await expectError(await poll(first.device_code), 400, 'authorization_pending');
  const review = await (await inspect(first.user_code, alice.cookie)).json();
  expect(review).toMatchObject({
    accountLabel: alice.email,
    clientName: 'REZICS Launcher',
    scopes: DEVICE_AUTHORIZATION_SCOPES,
  });
  expect(JSON.stringify(review)).not.toContain(first.device_code);
  await expectError(await decide(review.review, 'approve', bob.cookie), 409, 'stale_review');
  const otherSignIn = await json('/signin', {
    account_id: alice.id,
    client_id: browserClient,
    password,
    scope: ['read'],
  });
  const otherCookie = otherSignIn.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  await expectError(await decide(review.review, 'approve', otherCookie), 409, 'stale_review');
  expect(await (await decide(review.review, 'approve', alice.cookie)).json()).toEqual({ status: 'approved' });
  const bobReview = await (await inspect(second.user_code, bob.cookie)).json();
  expect(await (await decide(bobReview.review, 'approve', bob.cookie)).json()).toEqual({ status: 'approved' });
  await due();
  const redemptions = await Promise.all([poll(first.device_code), poll(first.device_code)]);
  expect(redemptions.filter((reply) => reply.status === 200)).toHaveLength(1);
  const { access_token: aliceBearer } = await redemptions.find((reply) => reply.ok)!.json();
  const { access_token: bobBearer } = await (await poll(second.device_code)).json();
  const keys = createLocalJWKSet(await (await service.handler(new Request(`${issuer}/.well-known/jwks.json`))).json());
  const verify = async (token: string) =>
    (await jwtVerify(token, keys, { issuer, audience: resource, typ: 'at+jwt' })).payload;
  const aliceClaims = await verify(aliceBearer);
  const bobClaims = await verify(bobBearer);
  expect(aliceClaims).toMatchObject({
    sub: alice.id,
    client_id: client,
    scope: DEVICE_AUTHORIZATION_SCOPES.join(' '),
    amr: ['pwd'],
  });
  expect(bobClaims.sub).toBe(bob.id);
  const session = await database.query('SELECT "userId","clientId" FROM session WHERE id=$1', [aliceClaims.sid]);
  expect(session.rows).toEqual([{ userId: alice.id, clientId: client }]);
  expect((await form('/revoke', { token: aliceBearer, token_type_hint: 'access_token' })).status).toBe(200);
  expect((await form('/revoke', { token: aliceBearer, token_type_hint: 'access_token' })).status).toBe(200);
  expect(actors.get(alice.id)?.authnEpoch).toBe(2);
  expect(actors.get(bob.id)?.authnEpoch).toBe(1);
  await expectError(await decide(review.review, 'approve', alice.cookie), 401, 'access_denied');
  expect((await database.query('SELECT id FROM session WHERE id=$1', [aliceClaims.sid])).rowCount).toBe(0);
  expect((await database.query('SELECT id FROM session WHERE id=$1', [bobClaims.sid])).rowCount).toBe(1);
}, 30000);

test('denial, expiry and grant loss never create a device session', async () => {
  const actor = await person();
  const denied = await begin();
  const expired = await begin();
  const grantLost = await begin();
  await expectError(await inspect(denied.user_code, actor.cookie), 403, 'access_denied');
  const direct = await json('/signin', {
    account_id: actor.id,
    client_id: client,
    password,
    scope: [...DEVICE_AUTHORIZATION_SCOPES],
  });
  expect(direct.ok).toBe(false);
  gate.add(actor.id);
  const deniedReview = await (await inspect(denied.user_code, actor.cookie)).json();
  expect(await (await decide(deniedReview.review, 'deny', actor.cookie)).json()).toEqual({ status: 'denied' });
  await expectError(await poll(denied.device_code), 400, 'access_denied');
  const approvedReview = await (await inspect(grantLost.user_code, actor.cookie)).json();
  expect((await decide(approvedReview.review, 'approve', actor.cookie)).status).toBe(200);
  await due();
  gate.delete(actor.id);
  await expectError(await poll(grantLost.device_code), 400, 'access_denied');
  await database.query("UPDATE auth_device_authorization SET expires_at=clock_timestamp()-interval '1 second'");
  await expectError(await poll(expired.device_code), 400, 'expired_token');
  expect(
    (await database.query('SELECT id FROM session WHERE "userId"=$1 AND "clientId"=$2', [actor.id, client])).rowCount,
  ).toBe(0);
}, 30000);

test('signing out the approving browser cancels its unredeemed device approval', async () => {
  const actor = await person();
  gate.add(actor.id);
  const offer = await begin();
  const { review } = await (await inspect(offer.user_code, actor.cookie)).json();
  expect((await decide(review, 'approve', actor.cookie)).status).toBe(200);
  expect((await json('/signout', {}, actor.cookie)).status).toBe(200);
  await expectError(await poll(offer.device_code), 400, 'expired_token');
  const sessions = await database.query('SELECT 1 FROM session WHERE "userId"=$1 AND "clientId"=$2', [
    actor.id,
    client,
  ]);
  expect(sessions.rowCount).toBe(0);
  expect(actors.get(actor.id)?.authnEpoch).toBe(1);
}, 30000);

test('Security lets only the owning browser revoke a Launcher session', async () => {
  const owner = await person();
  const other = await person();
  gate.add(owner.id);
  const offer = await begin();
  const { review } = await (await inspect(offer.user_code, owner.cookie)).json();
  expect((await decide(review, 'approve', owner.cookie)).status).toBe(200);
  await due();
  expect((await poll(offer.device_code)).status).toBe(200);

  const listSessions = (cookie: string) => service.handler(new Request(`${issuer}/sessions`, { headers: { cookie } }));
  const response = await listSessions(owner.cookie);
  expect(response.status).toBe(200);
  const { sessions } = (await response.json()) as {
    sessions: { id: string; client_id: string; current: boolean }[];
  };
  const launcher = sessions.find((session) => session.client_id === client);
  expect(launcher?.current).toBe(false);
  if (!launcher) throw new Error('Security did not list the Launcher session');

  await expectError(
    await json('/sessions/revoke', { session_id: launcher.id }, other.cookie),
    404,
    'authentication_denied',
  );
  expect(actors.get(owner.id)?.authnEpoch).toBe(1);
  expect((await json('/sessions/revoke', { session_id: launcher.id }, owner.cookie)).status).toBe(200);
  expect(actors.get(owner.id)?.authnEpoch).toBe(2);
  expect((await listSessions(owner.cookie)).status).toBe(401);
  expect((await listSessions(other.cookie)).status).toBe(200);
  expect((await database.query('SELECT 1 FROM session WHERE id=$1', [launcher.id])).rowCount).toBe(0);
}, 30000);

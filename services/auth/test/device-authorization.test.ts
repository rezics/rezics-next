import { createProofKey, signDPoP } from '@rezics/auth-contract/dpop';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import {
  DEVICE_AUTHORIZATION_CLIENT_ID as client,
  DEVICE_AUTHORIZATION_SCOPES,
  PERSONAL_AGENT_CLIENT_ID as agent,
  PERSONAL_AGENT_NAME,
  PERSONAL_AGENT_SCOPES,
  PERSONAL_AGENT_LIFETIMES,
  LIBRARY_DEVICE_SCOPES,
  deviceStatusBinding,
} from '@rezics/auth-contract';
import { calculateJwkThumbprint, createLocalJWKSet, decodeJwt, exportJWK, generateKeyPair, jwtVerify } from 'jose';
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
const proofKey = await createProofKey();
async function form(path: string, body: Record<string, string> = {}, proof?: string) {
  return service.handler(
    new Request(`${issuer}${path}`, {
      method: 'POST',
      headers: { dpop: proof ?? (await signDPoP(proofKey, 'POST', new URL(issuer + path))) },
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
async function begin(fields: Record<string, string> = {}) {
  const response = await form('/device_authorization', fields);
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
    // Both reserved registrations and named-device reviews exceed the size of this Website catalogue.
    siteActions: new Map([['read', { anonymous: false }]]),
    secret: 'device-fixture-secret-with-at-least-32-bytes',
    signing: { activeKid: 'device-test', privateKeys: [{ ...(await exportJWK(privateKey)), kid: 'device-test' }] },
    trustedAccess: trustedAccessPorts({
      async readAccount(id) {
        return actors.get(id) ?? null;
      },
      async authorizeProvisioning(accountId) {
        return { accountId };
      },
      async canUseDeviceAuthorization({ clientId, accountId, authnEpoch }) {
        return (clientId === agent || gate.has(accountId)) && actors.get(accountId)?.authnEpoch === authnEpoch;
      },
      async invalidateAccount() {
        throw new Error('Device revocation must never advance the account epoch');
      },
    }),
  });
  await service.internal.registerClient({
    clientId: agent,
    displayName: PERSONAL_AGENT_NAME,
    firstParty: true,
    scopes: [...PERSONAL_AGENT_SCOPES],
    mode: 'create-or-match',
  });
  await service.internal.registerClient({ clientId: browserClient, firstParty: true, scopes: ['read'] });
  await service.internal.registerClient({
    clientId: client,
    firstParty: true,
    displayName: 'REZICS Library',
    scopes: [...LIBRARY_DEVICE_SCOPES],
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
    clientName: 'REZICS Library',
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
  await expectError(
    await form(
      '/token',
      { grant_type: grantType, device_code: first.device_code },
      await signDPoP(await createProofKey(), 'POST', new URL(issuer + '/token')),
    ),
    400,
    'expired_token',
  );
  const redemptions = await Promise.all([poll(first.device_code), poll(first.device_code)]);
  expect(redemptions.filter((reply) => reply.status === 200)).toHaveLength(1);
  const cli = await redemptions.find((reply) => reply.ok)!.json();
  expect(Object.keys(cli).sort()).toEqual(['access_token', 'expires_in', 'scope', 'token_type']);
  const { access_token: aliceBearer } = cli;
  const { access_token: bobBearer } = await (await poll(second.device_code)).json();
  const keys = createLocalJWKSet(await (await service.handler(new Request(`${issuer}/.well-known/jwks.json`))).json());
  const verify = async (token: string) =>
    (await jwtVerify(token, keys, { issuer, audience: resource, typ: 'at+jwt' })).payload;
  const aliceClaims = await verify(aliceBearer);
  const bobClaims = await verify(bobBearer);
  expect(cli.token_type).toBe('DPoP');
  expect(aliceClaims).toMatchObject({
    cnf: { jkt: await calculateJwkThumbprint(proofKey) },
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
  expect(actors.get(alice.id)?.authnEpoch).toBe(1);
  expect(actors.get(bob.id)?.authnEpoch).toBe(1);
  await expectError(await decide(review.review, 'approve', alice.cookie), 409, 'stale_review');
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

test('Security lets only the owning browser revoke a Library session', async () => {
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
  if (!launcher) throw new Error('Security did not list the Library session');

  await expectError(
    await json('/sessions/revoke', { session_id: launcher.id }, other.cookie),
    404,
    'authentication_denied',
  );
  expect(actors.get(owner.id)?.authnEpoch).toBe(1);
  expect((await json('/sessions/revoke', { session_id: launcher.id }, owner.cookie)).status).toBe(200);
  expect(actors.get(owner.id)?.authnEpoch).toBe(1);
  expect((await listSessions(owner.cookie)).status).toBe(200);
  expect((await listSessions(other.cookie)).status).toBe(200);
  expect((await database.query('SELECT 1 FROM session WHERE id=$1', [launcher.id])).rowCount).toBe(0);
}, 30000);

const dataScopes = ['app_data:read', 'app_data:write'];
async function named(actor: Awaited<ReturnType<typeof person>>, name: string, scopes = dataScopes) {
  gate.add(actor.id);
  const offer = await begin({ device_name: name, scope: scopes.join(' ') });
  const review = await (await inspect(offer.user_code, actor.cookie)).json();
  expect(review).toMatchObject({ deviceName: name, scopes: [...scopes].sort(), accountLabel: actor.email });
  expect((await decide(review.review, 'approve', actor.cookie)).status).toBe(200);
  await due();
  const response = await poll(offer.device_code);
  expect(response.status).toBe(200);
  const grant = await response.json();
  expect(grant.account_id).toBe(actor.id);
  expect(grant.grant_id).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(grant.expires_in).toBeLessThanOrEqual(300);
  expect(grant.refresh_expires_in).toBeGreaterThan(29 * 86400);
  expect(grant.refresh_expires_in).toBeLessThanOrEqual(30 * 86400);
  expect(grant.scope).toBe([...scopes].sort().join(' '));
  return grant as { access_token: string; refresh_token: string; grant_id: string; scope: string };
}

const renew = (refresh_token: string, fields: Record<string, string> = {}) =>
  form('/token', { grant_type: 'refresh_token', refresh_token, ...fields });

async function live(
  bearer: string,
  scope?: string,
  replay = createHash('sha256').update(randomUUID()).digest('base64url'),
  catalogue = false,
) {
  const p = decodeJwt(bearer);
  const binding = createHash('sha256')
    .update(
      deviceStatusBinding(
        String(p.sid),
        p.sub!,
        Number(p.authn_epoch),
        Number(p.auth_time),
        p.amr as string[],
        scope ?? String(p.scope),
        (p.cnf as { jkt: string }).jkt,
      ),
    )
    .digest('base64url');
  return service.handler(
    new Request(issuer + '/device/status', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: p.client_id,
        catalogue,
        grant_id: p.grant_id,
        device_check: p.device_check,
        binding,
        exp: p.exp,
        replay,
      }),
    }),
  );
}

test('unnamed requests cannot obtain renewable or write scopes, and invalid labels never enter review', async () => {
  for (const fields of [
    { scope: 'app_data:write' },
    { scope: 'library_resource:read' },
    { scope: 'library_resource:write' },
    { scope: 'account:read' },
    { device_name: 'PC' },
    { device_name: 'PC', scope: 'account:update' },
    { device_name: 'PC', scope: 'game_save:read' },
    { device_name: 'PC', scope: 'app_data:write game_save:write' },
    { device_name: 'PC', scope: 'app_data:read app_data:read' },
  ] as Record<string, string>[])
    await expectError(await form('/device_authorization', fields), 400, 'invalid_scope');
  for (const device_name of [' ', 'x'.repeat(65), 'PC\u202ebad', '/private/user', 'a\nb'])
    await expectError(
      await form('/device_authorization', { device_name, scope: 'app_data:read' }),
      400,
      'invalid_request',
    );
});

test('proof reuse and a different grant key cannot rotate or revoke a live Launcher grant', async () => {
  const grant = await named(await person(), 'Desktop');
  const other = await createProofKey();
  const refresh = { grant_type: 'refresh_token', refresh_token: grant.refresh_token };
  await expectError(await form('/token', refresh, ''), 400, 'invalid_dpop_proof');
  await expectError(
    await form('/token', refresh, await signDPoP(other, 'POST', new URL(issuer + '/token'))),
    400,
    'invalid_grant',
  );
  for (const token of [grant.refresh_token, grant.access_token])
    expect((await form('/revoke', { token }, await signDPoP(other, 'POST', new URL(issuer + '/revoke')))).status).toBe(
      200,
    );
  const checks = await Promise.all([
    live(grant.access_token, undefined, 'J'.repeat(43)),
    live(grant.access_token, undefined, 'J'.repeat(43)),
  ]);
  expect(checks.map((check) => check.status).sort()).toEqual([204, 401]);
  const proof = await signDPoP(proofKey, 'POST', new URL(issuer + '/token'));
  const next = await form('/token', refresh, proof);
  expect(next.status).toBe(200);
  await expectError(await form('/token', refresh, proof), 400, 'invalid_dpop_proof');
  expect((await live((await next.json()).access_token)).status).toBe(204);
}, 30000);

test('rotation and reuse revoke one family and its live access token, preserving another device and the browser', async () => {
  const user = await person();
  const one = await named(user, 'Laptop');
  const two = await named(user, 'Laptop');
  expect(one.grant_id).not.toEqual(two.grant_id);
  const marker = await database.query('SELECT scopes FROM auth_consent WHERE account_id=$1 AND client_id=$2', [
    user.id,
    client,
  ]);
  expect(marker.rows).toEqual([{ scopes: [] }]);
  await expectError(await renew(one.refresh_token, { scope: 'private_file:read' }), 400, 'invalid_scope');
  await expectError(await renew(one.refresh_token, { resource: 'https://other.test' }), 400, 'invalid_target');
  const tampered = one.refresh_token.slice(0, -1) + (one.refresh_token.endsWith('A') ? 'B' : 'A');
  await expectError(await renew(tampered), 400, 'invalid_grant');
  expect((await live(one.access_token, 'private_file:read')).status).toBe(401);
  expect((await live(one.access_token)).status).toBe(204);
  const next = await (await renew(one.refresh_token)).json();
  expect(next.grant_id).toBe(one.grant_id);
  expect(next.refresh_token === one.refresh_token).toBe(false);
  expect((await live(next.access_token)).status).toBe(204);
  await expectError(await renew(one.refresh_token), 400, 'invalid_grant');
  await expectError(await renew(next.refresh_token), 400, 'invalid_grant');
  expect((await live(one.access_token)).status).toBe(401);
  expect((await live(next.access_token)).status).toBe(401);
  expect((await live(two.access_token)).status).toBe(204);
  expect((await json('/device/verify/inspect', { user_code: 'invalid' }, user.cookie)).status).toBe(400);
  expect(actors.get(user.id)?.authnEpoch).toBe(1);
  const revoke = () => form('/revoke', { token: two.refresh_token, token_type_hint: 'refresh_token' });
  expect((await revoke()).status).toBe(200);
  expect((await revoke()).status).toBe(200);
  expect((await live(two.access_token)).status).toBe(401);
  await expectError(await renew(two.refresh_token), 400, 'invalid_grant');
}, 30000);

test('named Security permissions are exact, owner-only and narrower across subsequent renewals', async () => {
  const owner = await person();
  const stranger = await person();
  const grant = await named(owner, 'Studio', [
    ...dataScopes,
    'launcher:report',
    'launcher:observe',
    'library_resource:read',
    'library_resource:write',
    'account:read',
  ]);
  const page = await (
    await service.handler(
      new Request(issuer + '/security-page', {
        headers: { origin: issuer, cookie: owner.cookie },
      }),
    )
  ).json();
  const id = decodeJwt(grant.access_token).sid;
  expect(page.sessions.rows).toContainEqual(
    expect.objectContaining({
      id,
      client_id: client,
      device: { name: 'Studio', scopes: grant.scope.split(' ') },
    }),
  );
  for (const secret of [grant.refresh_token, grant.access_token, grant.grant_id])
    expect(JSON.stringify(page).includes(secret)).toBe(false);
  const target = {
    reviewed_session_id: page.viewer.session_id,
    session_id: id,
    reviewed_scopes: grant.scope.split(' '),
    scopes: dataScopes,
  };
  const reduce = (cookie: string) => json('/device/reduce', target, cookie);
  expect((await reduce(stranger.cookie)).ok).toBe(false);
  expect((await json('/device/reduce', { ...target, scopes: ['rating:vote'] }, owner.cookie)).ok).toBe(false);
  expect((await reduce(owner.cookie)).status).toBe(200);
  expect((await reduce(owner.cookie)).status).toBe(409);
  expect((await live(grant.access_token)).status).toBe(401);
  const after = await (await renew(grant.refresh_token)).json();
  expect(after.scope).toBe(dataScopes.join(' '));
  await expectError(await renew(after.refresh_token, { scope: 'library_resource:write' }), 400, 'invalid_scope');
  const readOnly = await (await renew(after.refresh_token, { scope: 'app_data:read' })).json();
  expect(readOnly.scope).toBe('app_data:read');
  expect((await live(after.access_token)).status).toBe(401);
  expect((await live(readOnly.access_token)).status).toBe(204);
  await expectError(await renew(readOnly.refresh_token, { scope: 'app_data:write' }), 400, 'invalid_scope');
  expect((await json('/sessions/revoke', { session_id: id }, owner.cookie)).status).toBe(200);
  expect((await live(readOnly.access_token)).status).toBe(401);
  await expectError(await renew(readOnly.refresh_token), 400, 'invalid_grant');
}, 30000);

test('a concurrent refresh replay leaves no usable winner', async () => {
  const owner = await person();
  const grant = await named(owner, 'Race');
  const replies = await Promise.all([renew(grant.refresh_token), renew(grant.refresh_token)]);
  expect(replies.map((r) => r.status).sort()).toEqual([200, 400]);
  const issued = await replies.find((r) => r.ok)!.json();
  expect((await live(issued.access_token)).status).toBe(401);
  await expectError(await renew(issued.refresh_token), 400, 'invalid_grant');
}, 30000);

test('the platform gate, account floor, idle and absolute expiry are checked at use and renewal', async () => {
  const user = await person();
  const idle = await named(user, 'Desk');
  const old = await named(user, 'Travel');
  gate.delete(user.id);
  expect((await live(idle.access_token)).status).toBe(401);
  await expectError(await renew(idle.refresh_token), 400, 'access_denied');
  gate.add(user.id);
  await database.query('UPDATE session SET "expiresAt"=now() WHERE device_grant_id=$1', [idle.grant_id]);
  await database.query(`UPDATE session SET "createdAt"=now()-interval '91 days' WHERE device_grant_id=$1`, [
    old.grant_id,
  ]);
  for (const expired of [idle, old]) {
    expect((await live(expired.access_token)).status).toBe(401);
    await expectError(await renew(expired.refresh_token), 400, 'invalid_grant');
  }
  const current = await named(user, 'Office');
  actors.get(user.id)!.authnEpoch++;
  expect((await live(current.access_token)).status).toBe(401);
  await expectError(await renew(current.refresh_token), 400, 'access_denied');
}, 30000);

test('a named approval covers the exact label and scopes shown before the decision', async () => {
  const owner = await person();
  gate.add(owner.id);
  const offer = await begin({ device_name: 'Study PC', scope: 'app_data:read' });
  const first = await (await inspect(offer.user_code, owner.cookie)).json();
  await database.query("UPDATE auth_device_authorization SET device_name='Shared PC' WHERE device_name='Study PC'");
  await expectError(await decide(first.review, 'approve', owner.cookie), 409, 'stale_review');
  const second = await (await inspect(offer.user_code, owner.cookie)).json();
  await database.query(
    "UPDATE auth_device_authorization SET requested_scope='app_data:write' WHERE device_name='Shared PC'",
  );
  await expectError(await decide(second.review, 'approve', owner.cookie), 409, 'stale_review');
  const final = await (await inspect(offer.user_code, owner.cookie)).json();
  expect(final).toMatchObject({ deviceName: 'Shared PC', scopes: ['app_data:write'] });
  expect((await decide(final.review, 'deny', owner.cookie)).status).toBe(200);
  await expectError(await poll(offer.device_code), 400, 'access_denied');
}, 30000);

test('redeemed grants survive browser sign-out, and their credentials stay out of session storage and reviews', async () => {
  const owner = await person();
  const device = await named(owner, 'Portable', [...LIBRARY_DEVICE_SCOPES]);
  const record = await database.query('SELECT * FROM session WHERE device_grant_id=$1', [device.grant_id]);
  expect(record.rowCount).toBe(1);
  for (const secret of [device.refresh_token, device.access_token])
    expect(JSON.stringify(record.rows).includes(secret)).toBe(false);
  const inventory = await service.security.listConsents({
    headers: new Headers({ origin: issuer, cookie: owner.cookie }),
  });
  expect(inventory.consents.some((row) => row.client_id === client)).toBe(false);
  expect((await json('/signout', {}, owner.cookie)).status).toBe(200);
  expect((await live(device.access_token)).status).toBe(204);
  const next = await renew(device.refresh_token);
  expect(next.status).toBe(200);
  expect((await next.json()).grant_id).toBe(device.grant_id);
  // Simulate regular native session removal by the owner's lifecycle.
  await database.query('DELETE FROM session WHERE device_grant_id=$1', [device.grant_id]);
  expect((await live(device.access_token)).status).toBe(401);
}, 30000);

const personalRequest = { client_id: agent, device_name: 'Reading desk', scope: 'agent_memos:create agent_memos:read' };
const redeemPersonal = (device_code: string) =>
  form('/token', { client_id: agent, grant_type: grantType, device_code });

test('a personal approval binds the application and spends exactly one non-catalogue admission', async () => {
  const owner = await person();
  await expectError(
    await form('/device_authorization', { client_id: agent, scope: personalRequest.scope }),
    400,
    'invalid_request',
  );
  for (const scope of ['account:update', 'library_entry:list', 'agent_memos:read account:read']) {
    await expectError(await form('/device_authorization', { ...personalRequest, scope }), 400, 'invalid_scope');
  }
  expect(
    (
      await json('/signin', {
        account_id: owner.id,
        client_id: agent,
        password,
        scope: personalRequest.scope.split(' '),
      })
    ).ok,
  ).toBe(false);
  const offer = await begin(personalRequest);
  const reviewed = await (await inspect(offer.user_code, owner.cookie)).json();
  expect(reviewed).toMatchObject({
    clientId: agent,
    clientName: PERSONAL_AGENT_NAME,
    deviceName: personalRequest.device_name,
    scopes: personalRequest.scope.split(' '),
    lifetimes: PERSONAL_AGENT_LIFETIMES,
  });
  await expectError(await decide(reviewed.review, 'approve', owner.cookie), 400, 'invalid_request');
  expect(
    (
      await json(
        '/device/verify/decide',
        {
          review: reviewed.review,
          decision: 'approve',
          lifetime: 'once',
        },
        owner.cookie,
      )
    ).status,
  ).toBe(200);
  await due();
  await expectError(await poll(offer.device_code), 400, 'expired_token');
  const grant = await (await redeemPersonal(offer.device_code)).json();
  expect(grant).toMatchObject({ agent_lifetime: 'once', account_id: owner.id, scope: personalRequest.scope });
  expect(grant.refresh_expires_in).toBeLessThanOrEqual(300);
  await expectError(await renew(grant.refresh_token), 400, 'invalid_grant');
  expect((await form('/revoke', { token: grant.refresh_token })).status).toBe(200);
  expect((await live(grant.access_token, undefined, undefined, true)).status).toBe(204);
  const racing = await Promise.all([live(grant.access_token), live(grant.access_token)]);
  expect(racing.map((reply) => reply.status).sort()).toEqual([204, 401]);
  await expectError(await renew(grant.refresh_token, { client_id: agent }), 400, 'invalid_grant');
}, 30000);

test('Security narrows one personal host without renewing its day or giving it standing consent', async () => {
  const owner = await person();
  const offer = await begin(personalRequest);
  const { review } = await (await inspect(offer.user_code, owner.cookie)).json();
  expect(
    (await json('/device/verify/decide', { review, decision: 'approve', lifetime: 'day' }, owner.cookie)).status,
  ).toBe(200);
  await due();
  const grant = await (await redeemPersonal(offer.device_code)).json();
  expect(grant.refresh_expires_in).toBeGreaterThan(86000);
  expect(grant.refresh_expires_in).toBeLessThanOrEqual(86400);
  const page = await (
    await service.handler(
      new Request(issuer + '/security-page', {
        headers: { origin: issuer, cookie: owner.cookie },
      }),
    )
  ).json();
  const id = decodeJwt(grant.access_token).sid;
  const scopes = personalRequest.scope.split(' ');
  expect(page.sessions.rows).toContainEqual(
    expect.objectContaining({
      id,
      client_id: agent,
      device: { name: personalRequest.device_name, lifetime: 'day', scopes },
    }),
  );
  expect(
    (await database.query('SELECT scopes FROM auth_consent WHERE account_id=$1 AND client_id=$2', [owner.id, agent]))
      .rows,
  ).toEqual([{ scopes: [] }]);
  expect(
    (
      await json(
        '/device/reduce',
        {
          reviewed_session_id: page.viewer.session_id,
          session_id: id,
          reviewed_scopes: scopes,
          scopes: ['agent_memos:read'],
        },
        owner.cookie,
      )
    ).status,
  ).toBe(200);
  expect((await live(grant.access_token)).status).toBe(401);
  const next = await (await renew(grant.refresh_token, { client_id: agent })).json();
  expect(next).toMatchObject({
    agent_lifetime: 'day',
    approval_expires_at: grant.approval_expires_at,
    scope: 'agent_memos:read',
  });
  expect((await live(next.access_token)).status).toBe(204);
  expect((await json('/sessions/revoke', { session_id: id }, owner.cookie)).status).toBe(200);
  expect((await live(next.access_token)).status).toBe(401);
  await expectError(await renew(next.refresh_token, { client_id: agent }), 400, 'invalid_grant');
  expect(actors.get(owner.id)?.authnEpoch).toBe(1);
}, 30000);

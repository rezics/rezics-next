import { createProofKey, signDPoP } from '@rezics/auth-contract/dpop';
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT, decodeJwt, exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import {
  DEVICE_AUTHORIZATION_CLIENT_ID,
  PERSONAL_AGENT_CLIENT_ID,
  LIBRARY_DEVICE_SCOPES,
  managementOperationProfile,
} from '@rezics/auth-contract';
import type { Access } from '../../kernel/src/request/access.ts';
import { configureTestReceiptKeys } from '../../kernel/test/support/receipt-keys.ts';
import { installIdentityGrants } from '../../kernel/test/support/trusted-grants.ts';
import { kernelTestDatabase, testDatabase } from '../scripts/database.ts';
import {
  WEBSITE_CLIENT_ID,
  createAuthHost,
  createBarrierProofVerifier,
  createNativeWorkflowProofPorts,
  createProvisioningEvidenceVerifier,
  type AuthService,
} from '../src/index.ts';
import { withAuthTransport } from '../src/rate-limit.ts';
import { nativeKernelSetupTimeout, preloadNativeKernel } from './support/native-kernel.ts';

const issuer = 'https://authenticator.auth.test';
const audience = 'https://authenticator.api.test';
const password = 'authenticator fixture password';
const security = managementOperationProfile('security');
const gate = 'gate:account_authenticator';
const beforeAuthenticatorAdmission = new AsyncLocalStorage<(accountId: string) => Promise<void>>();
const platformId = '00000000-0000-8000-8000-000000000000';
const nativeMfa = ['pwd', 'otp', 'mfa'];
const websiteCallback = issuer + '/website/callback';
const websiteScopes = ['openid', 'offline_access', 'media:complete'];
let websiteKey: Awaited<ReturnType<typeof generateKeyPair>>;
let milliseconds: number;
const clock = () => new Date(milliseconds ?? Date.now());
const nextStep = () => (milliseconds += 30_000);

let authDatabase: ReturnType<typeof testDatabase>;
let kernelDatabase: ReturnType<typeof kernelTestDatabase>;
let authPool: Pool;
let kernelPool: Pool;
let host: Awaited<ReturnType<typeof createAuthHost>>;
let nativeAccess: Access;

async function loadKernel() {
  await preloadNativeKernel();
  return {
    ...(await import('../../kernel/src/access/index.ts')),
    ...(await import('../../kernel/src/access/native-account-bindings.ts')),
    ...(await import('../../kernel/src/access/lifecycle.ts')),
  };
}

beforeAll(async () => {
  authDatabase = testDatabase();
  kernelDatabase = kernelTestDatabase();
  authPool = new Pool({ connectionString: authDatabase.url });
  kernelPool = new Pool({ connectionString: kernelDatabase.url });
  configureTestReceiptKeys(kernelPool);
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = kernelDatabase.url;
  let native: Awaited<ReturnType<typeof loadKernel>>;
  try {
    native = await loadKernel();
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
  const actions = new Map([...native.LIFECYCLE_ACTIONS, ['account:manage', { anonymous: false }]]);
  let service: AuthService;
  nativeAccess = native.createAccess({
    actions,
    auth: {
      issuer,
      audience,
      jwksUrl: issuer + '/.well-known/jwks.json',
      fetch: async () => service.handler(new Request(issuer + '/.well-known/jwks.json')),
      async deviceStatusFetch(request) {
        expect(request.url).toBe(issuer + '/device/status');
        expect(request.headers.has('authorization') || request.headers.has('cookie')).toBe(false);
        expect(Object.keys(await request.clone().json()).sort()).toEqual([
          'binding',
          'catalogue',
          'client_id',
          'device_check',
          'exp',
          'grant_id',
          'replay',
        ]);
        return service.handler(request);
      },
    },
  });
  const bindings = native.createNativeAccountBindings({
    pool: kernelPool,
    access: nativeAccess,
    actions,
    routeKey: new Uint8Array(32).fill(95),
    referenceKeys: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(94)]]) },
    auth: () => service,
    proofs: {
      workflow: createNativeWorkflowProofPorts({ database: authPool }),
      provisioning: createProvisioningEvidenceVerifier({ database: authPool }),
      barriers: createBarrierProofVerifier({ database: authPool }),
    },
  });
  const authenticator = bindings.trustedAccess.authenticator!;
  bindings.trustedAccess.authenticator = {
    ...authenticator,
    async admit(accountId, epoch, deadline) {
      await beforeAuthenticatorAdmission.getStore()?.(accountId);
      return authenticator.admit(accountId, epoch, deadline);
    },
  };
  const key = { ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)), kid: 'mfa' };
  host = await createAuthHost({
    database: authPool,
    systemDatabasePool: authPool,
    issuer,
    audience,
    clock,
    social: {
      enabled: ['google'],
      async authorize(_provider, { state }) {
        return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ state });
      },
      async exchange(provider, { code }) {
        const identity = socialAccount.getStore();
        if (!identity || code !== 'fixture') throw new Error('Unexpected provider code');
        return { provider, subject: 'external-' + identity.accountId, email: identity.email };
      },
    },
    secret: 'persistent-authenticator-fixture-secret-32-bytes',
    signing: { activeKid: key.kid, privateKeys: [key] },
    trustedAccess: bindings.trustedAccess,
    access: bindings.workflowPorts,
    stagingKey: new Uint8Array(32).fill(91),
    maintenanceSchedule: '0 0 1 1 *',
    executorId: 'authenticator-' + randomUUID(),
  });
  service = host.service;
  websiteKey = await generateKeyPair('ES256', { extractable: true });
  await service.internal.registerWebsiteClient({
    redirectUris: [websiteCallback],
    postLogoutRedirectUris: [issuer + '/'],
    scopes: websiteScopes,
    publicJwks: {
      keys: [{ ...(await exportJWK(websiteKey.publicKey)), kid: 'mfa-website', alg: 'ES256', use: 'sig' }],
    },
  });
  await host.start();
}, nativeKernelSetupTimeout);

beforeEach(() => {
  // Bearer JWT issuance and Access validation run on wall time. Ordinary MFA
  // cases advance over synthetic TOTP steps while keeping auth_time before iat.
  milliseconds = Math.floor(Date.now() / 30_000) * 30_000 - 120_000;
});

afterAll(async () => {
  try {
    await host?.stop();
  } finally {
    try {
      await Promise.all([kernelPool?.end(), host ? undefined : authPool?.end()]);
    } finally {
      kernelDatabase?.close();
      authDatabase?.close();
    }
  }
}, 60_000);

function cookies(response: Response) {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
}

let requestSequence = 0;
function request(path: string, body?: unknown, cookie = '', peer = '198.51.100.' + ((++requestSequence % 254) + 1)) {
  return withAuthTransport(peer, () =>
    host.handler(
      new Request(issuer + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { origin: issuer, 'content-type': 'application/json', cookie },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    ),
  );
}

type Person = { accountId: string; email: string };
const socialAccount = new AsyncLocalStorage<Person>();
async function person(granted = true): Promise<Person> {
  const suffix = randomUUID().replaceAll('-', '');
  const email = suffix + '@authenticator.test';
  const { accountId } = await host.workflows.register({ key: suffix, handle: 'mfa_' + suffix, email, password });
  await installIdentityGrants(kernelPool, accountId, accountId, ['account:manage']);
  if (granted) await installIdentityGrants(kernelPool, platformId, accountId, [gate]);
  return { accountId, email };
}

async function revokeAuthenticatorGrant(accountId: string) {
  await kernelPool.query(
    `DELETE FROM access.resource_grant
     WHERE route=0 AND resource_id=$1 AND subject_kind='identity' AND subject_id=$2 AND subject_role='' AND action=$3`,
    [platformId, accountId, gate],
  );
}

function signin(person: Person, cookie = '', peer?: string) {
  return request('/signin', { ...security, email: person.email, password }, cookie, peer);
}

function sessionCookie(response: Response) {
  expect(response.status).toBe(200);
  const cookie = cookies(response);
  expect(cookie.length).toBeGreaterThan(0);
  return cookie;
}

async function challenge(response: Response) {
  expect(response.status).toBe(202);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.getSetCookie()).toEqual([]);
  const body = (await response.json()) as { challenge_id: string; status: string };
  expect(Object.keys(body).sort()).toEqual(['challenge_id', 'status']);
  expect(body.status).toBe('second_factor_required');
  expect(typeof body.challenge_id).toBe('string');
  return body.challenge_id;
}

function factor(id: string, method: 'totp' | 'backup_code', code: string, cookie = '', peer?: string) {
  return request('/signin/authenticator', { challenge_id: id, method, code }, cookie, peer);
}

async function token(cookie: string) {
  const response = await request('/token', {}, cookie);
  expect(response.status).toBe(200);
  return ((await response.json()) as { access_token: string }).access_token;
}

function authenticate(bearer: string) {
  return nativeAccess.authenticate(bearer, { pool: kernelPool, deadline: Date.now() + 10_000 });
}

async function websiteToken(cookie: string) {
  const verifier = randomBytes(48).toString('base64url');
  const url = new URL(issuer + '/authorize');
  url.search = new URLSearchParams({
    client_id: WEBSITE_CLIENT_ID,
    redirect_uri: websiteCallback,
    response_type: 'code',
    scope: websiteScopes.join(' '),
    state: 'website-return',
    nonce: randomUUID(),
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    resource: audience,
  }).toString();
  const authorized = await host.handler(new Request(url, { headers: { cookie } }));
  expect(authorized.status).toBe(302);
  const redirect = new URL(authorized.headers.get('location')!);
  expect(redirect.origin + redirect.pathname).toBe(websiteCallback);
  expect(redirect.searchParams.get('state')).toBe('website-return');
  const code = redirect.searchParams.get('code');
  expect(typeof code).toBe('string');
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({
    iss: WEBSITE_CLIENT_ID,
    sub: WEBSITE_CLIENT_ID,
    aud: issuer,
    iat: now,
    exp: now + 120,
    jti: randomBytes(24).toString('base64url'),
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'mfa-website' })
    .sign(websiteKey.privateKey);
  const exchange = await host.handler(
    new Request(issuer + '/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: WEBSITE_CLIENT_ID,
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: assertion,
        resource: audience,
        grant_type: 'authorization_code',
        redirect_uri: websiteCallback,
        code_verifier: verifier,
        code: code!,
      }),
    }),
  );
  expect(exchange.status).toBe(200);
  return ((await exchange.json()) as { access_token: string }).access_token;
}

/** Synthetic authenticator app using the published Base32 secret and RFC 6238 defaults. */
function codeFor(secret: string, at = milliseconds) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = Array.from(secret.toUpperCase().replace(/=+$/, ''), (character) => {
    const value = alphabet.indexOf(character);
    if (value === -1) throw new Error('Expected a Base32 setup secret');
    return value.toString(2).padStart(5, '0');
  }).join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const offset = hash[hash.length - 1] & 0x0f;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

type FactorStatus = { enabled: boolean; factor_id: string | null; step_up_required: boolean };
async function status(cookie: string) {
  const response = await request('/authenticator/status', {}, cookie);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  return (await response.json()) as FactorStatus;
}

async function enrollment(subject: Person, cookie: string, factorId: string | null = null, proof?: string) {
  const review = { reviewed_account_id: subject.accountId, factor_id: factorId };
  const begun = await request('/authenticator/setup', { ...review, ...(proof ? { code: proof } : {}) }, cookie);
  expect(begun.status).toBe(200);
  expect(begun.headers.get('cache-control')).toBe('no-store');
  const setup = (await begun.json()) as { setup_id: string; uri: string; secret: string };
  const uri = new URL(setup.uri);
  expect(uri.protocol).toBe('otpauth:');
  expect(uri.host).toBe('totp');
  expect(uri.searchParams.get('secret') === setup.secret).toBe(true);
  const confirm = { ...review, setup_id: setup.setup_id, code: codeFor(setup.secret) };
  return { setup, confirm };
}

async function backupCodes(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const result = (await response.json()) as { backup_codes: string[]; reauthenticate?: boolean };
  expect(result.backup_codes.length).toBeGreaterThanOrEqual(3);
  expect(new Set(result.backup_codes).size).toBe(result.backup_codes.length);
  return result;
}

async function enable(subject: Person, cookie: string) {
  const { setup, confirm } = await enrollment(subject, cookie);
  const result = await backupCodes(await request('/authenticator/confirm', confirm, cookie));
  expect(result.reauthenticate).toBe(true);
  return { secret: setup.secret, codes: result.backup_codes };
}

async function signinTotp(subject: Person, secret: string, peer?: string) {
  nextStep();
  const id = await challenge(await signin(subject, '', peer));
  return sessionCookie(await factor(id, 'totp', codeFor(secret), '', peer));
}

type SocialLink = { owner: Person; cookie: string; finishCookie?: string };
async function beginSocialAttempt(providerAccount: Person, link?: SocialLink) {
  const flow = randomBytes(32).toString('base64url');
  const cookie = link?.cookie ?? '';
  const start = await request(
    '/signin/social/start',
    {
      provider: 'google',
      flow,
      ...(link ? { action: 'link', reviewed_account_id: link.owner.accountId } : { action: 'signin' }),
    },
    cookie,
  );
  expect(start.status).toBe(200);
  const state = new URL(((await start.json()) as { url: string }).url).searchParams.get('state')!;
  const callback = await socialAccount.run(providerAccount, () =>
    request('/api/auth/callback/google?' + new URLSearchParams({ state, code: 'fixture' }), undefined, cookies(start)),
  );
  expect(callback.status).toBe(303);
  const current = link?.finishCookie ?? cookie;
  const completion = [current, cookies(callback)].filter(Boolean).join('; ');
  return (tab = flow) => request('/signin/social/finish', { flow: tab }, completion);
}

async function socialAttempt(providerAccount: Person, link?: SocialLink) {
  const finish = await beginSocialAttempt(providerAccount, link);
  return finish();
}

test('a linked provider proves only the primary and unlink retires pending and completed federated sign-ins', async () => {
  const owner = await person();
  const native = sessionCookie(await signin(owner));
  const other = await person();
  const otherCookie = sessionCookie(await signin(other));
  // Matching even the verified mailbox must never link a new provider subject.
  const finish = await beginSocialAttempt(owner);
  expect((await finish(randomBytes(32).toString('base64url'))).status).toBe(401);
  const unlinked = await finish();
  expect((await finish()).status).toBe(401);
  expect(unlinked.status).toBe(404);
  expect(await unlinked.json()).toEqual({ error: 'not_linked', provider: 'google', email: owner.email });
  const replaced = await socialAttempt(owner, {
    owner,
    cookie: native,
    finishCookie: sessionCookie(await signin(owner)),
  });
  expect(replaced.status).toBe(409);
  const finishLink = await socialAttempt(owner, { owner, cookie: native });
  expect(await finishLink.json()).toEqual({ linked: 'google' });
  const conflicting = await socialAttempt(owner, { owner: other, cookie: otherCookie });
  expect(conflicting.status).toBe(409);
  const social = sessionCookie(await socialAttempt(owner));
  const inventory = await request('/signin/social/links', undefined, social);
  expect(await inventory.json()).toEqual({ account_id: owner.accountId, providers: ['google'], linked: ['google'] });
  const device = await request('/signin/page', { query: '?return_to=%2Fdevice' }, social);
  expect(device.headers.has('X-Rezics-Social-Providers')).toBe(false);
  expect(await device.json()).toMatchObject({ continuation: { href: '/device', requires_sign_in: true } });

  const { codes } = await enable(owner, native);
  const reviewed = sessionCookie(await factor(await challenge(await signin(owner)), 'backup_code', codes[0]!));
  const pending = await challenge(await socialAttempt(owner));
  const complete = await challenge(await socialAttempt(owner));
  const response = await factor(complete, 'backup_code', codes[1]!);
  const federated = sessionCookie(response);
  const amr = ['federated', 'otp', 'mfa'];
  expect(await response.json()).toMatchObject({ account_id: owner.accountId, client_id: 'login', scope: [], amr });
  expect(decodeJwt(await websiteToken(federated))).toMatchObject({ sub: owner.accountId, amr });
  const remove = { reviewed_account_id: owner.accountId, provider: 'google' };
  expect((await request('/signin/social/unlink', remove, federated)).status).toBe(401);
  expect((await request('/passkeys/register/options', {}, federated)).status).toBe(401);
  expect((await request('/signin/social/unlink', remove, reviewed)).status).toBe(200);
  expect((await factor(pending, 'backup_code', codes[2]!)).status).toBe(401);
  expect((await request('/session', undefined, federated)).status).toBe(401);
  expect((await request('/session', undefined, reviewed)).status).toBe(200);
}, 120_000);

test('only a person with the exact platform grant can enroll, and enrollment revokes both old sessions and tokens', async () => {
  const subject = await person(false);
  const ordinary = sessionCookie(
    await request('/signin', { client_id: 'login', scope: [], email: subject.email, password }),
  );
  const second = sessionCookie(await signin(subject));
  const review = { reviewed_account_id: subject.accountId, factor_id: null };

  // Unadmitted sessions and broad grants do not expose the authenticator.
  expect((await request('/authenticator/status', {}, ordinary)).status).toBe(403);
  expect((await request('/authenticator/status', {}, second)).status).toBe(403);
  await installIdentityGrants(kernelPool, platformId, subject.accountId, ['gate:any']);
  expect((await request('/authenticator/status', {}, ordinary)).status).toBe(403);
  const needsGrant = await request('/authenticator/setup', review, second);
  expect(needsGrant.status).toBe(403);
  expect(await needsGrant.json()).toMatchObject({ error: 'platform_closed' });
  await installIdentityGrants(kernelPool, platformId, subject.accountId, [gate]);

  // An admitted ordinary session learns only how to enter its own security step-up.
  const { rows: ordinarySessions } = await authPool.query<{ id: string }>(
    'SELECT id FROM session WHERE "userId"=$1 AND "clientId"=$2',
    [subject.accountId, 'login'],
  );
  expect(ordinarySessions).toHaveLength(1);
  const advice = await request('/authenticator/status', {}, ordinary);
  expect(advice.status).toBe(200);
  expect(advice.headers.get('cache-control')).toBe('no-store');
  expect(await advice.json()).toEqual({
    account_id: subject.accountId,
    session_id: ordinarySessions[0]!.id,
    step_up_required: true,
  });
  expect((await request('/authenticator/setup', review, ordinary)).status).toBe(403);

  const first = sessionCookie(await signin(subject, ordinary));
  const firstBearer = await token(first);
  const secondBearer = await token(second);
  expect(await authenticate(firstBearer)).toMatchObject({ accountId: subject.accountId });
  expect(await authenticate(secondBearer)).toMatchObject({ accountId: subject.accountId });
  expect(await status(first)).toMatchObject({ enabled: false, factor_id: null, step_up_required: false });

  // An unconfirmed phone leaves the other password session unchanged.
  const { setup, confirm } = await enrollment(subject, first);
  expect((await status(second)).enabled).toBe(false);
  expect((await request('/session', undefined, second)).status).toBe(200);
  expect((await request('/authenticator/confirm', confirm, second)).status).toBe(409);
  expect((await status(second)).enabled).toBe(false);
  const result = await backupCodes(await request('/authenticator/confirm', confirm, first));
  expect(result.reauthenticate).toBe(true);

  for (const cookie of [first, second]) expect((await request('/session', undefined, cookie)).status).toBe(401);
  await expect(authenticate(firstBearer)).rejects.toMatchObject({ status: 401 });
  await expect(authenticate(secondBearer)).rejects.toMatchObject({ status: 401 });
  const cookie = await signinTotp(subject, setup.secret);
  expect(await status(cookie)).toMatchObject({ enabled: true, factor_id: expect.any(String) });
}, 120_000);

test('authenticator login creates no session before the second factor and rejects TOTP and challenge replay', async () => {
  const subject = await person();
  const initial = sessionCookie(await signin(subject));
  const { secret, codes } = await enable(subject, initial);
  nextStep();
  const first = await challenge(await signin(subject, '', '192.0.2.2'));
  const second = await challenge(await signin(subject, '', '192.0.2.3'));
  const code = codeFor(secret);
  expect((await request('/session')).status).toBe(401);
  const sessions = await authPool.query(
    'SELECT count(*)::int AS count FROM session WHERE "userId"=$1 AND "authMethods"=$2',
    [subject.accountId, nativeMfa.join(' ')],
  );
  expect(sessions.rows[0].count).toBe(0);

  const completed = await factor(first, 'totp', code);
  const cookie = sessionCookie(completed);
  const authTime = Math.floor(milliseconds / 1000);
  expect(await completed.json()).toMatchObject({ account_id: subject.accountId, auth_time: authTime, amr: nativeMfa });
  const bearer = await token(cookie);
  expect(decodeJwt(bearer)).toMatchObject({ sub: subject.accountId, amr: nativeMfa, auth_time: authTime });
  expect(await authenticate(bearer)).toMatchObject({ accountId: subject.accountId });
  // The same session completes the first-party Website's ordinary OAuth return.
  expect(decodeJwt(await websiteToken(cookie))).toMatchObject({
    sub: subject.accountId,
    amr: nativeMfa,
    auth_time: authTime,
  });
  const reused = await factor(second, 'totp', code);
  expect(reused.status).toBe(401);
  expect(reused.headers.getSetCookie()).toEqual([]);
  expect((await factor(first, 'backup_code', codes[0])).status).toBe(401);
}, 120_000);

test('the same backup code succeeds once across competing sign-ins and cannot refresh their winning challenge', async () => {
  const subject = await person();
  const { codes } = await enable(subject, sessionCookie(await signin(subject)));
  const challenges = await Promise.all([
    signin(subject, '', '192.0.2.4').then(challenge),
    signin(subject, '', '192.0.2.5').then(challenge),
  ]);
  expect(challenges[0] === challenges[1]).toBe(false);
  const attempts = await Promise.all(
    challenges.map((id, index) => factor(id, 'backup_code', codes[0], '', '192.0.2.' + (4 + index))),
  );
  expect(attempts.map((response) => response.status).sort()).toEqual([200, 401]);
  const winner = attempts.findIndex((response) => response.status === 200);
  expect(attempts[1 - winner].headers.getSetCookie()).toEqual([]);
  const cookie = sessionCookie(attempts[winner]);
  expect(decodeJwt(await token(cookie))).toMatchObject({ sub: subject.accountId, amr: nativeMfa });
  expect((await factor(challenges[winner], 'backup_code', codes[1])).status).toBe(401);
  expect((await factor(challenges[1 - winner], 'backup_code', codes[0])).status).toBe(401);
}, 120_000);

test('authenticator step-up refreshes its bound session after its own proof and leaves the other session stale', async () => {
  const subject = await person();
  const { secret, codes } = await enable(subject, sessionCookie(await signin(subject)));
  const first = await signinTotp(subject, secret, '192.0.2.6');
  const second = await signinTotp(subject, secret, '192.0.2.7');
  const secondBefore = await (await request('/session', undefined, second)).json();
  milliseconds += 601_000;
  expect((await status(first)).step_up_required).toBe(true);
  expect((await status(second)).step_up_required).toBe(true);

  const stepUp = await challenge(await signin(subject, first, '192.0.2.8'));
  expect((await factor(stepUp, 'backup_code', codes[0], second)).status).toBe(401);
  expect((await status(first)).step_up_required).toBe(true);
  const completed = await factor(stepUp, 'backup_code', codes[0], first);
  const renewed = sessionCookie(completed);
  expect(await completed.json()).toMatchObject({ auth_time: Math.floor(milliseconds / 1000), amr: nativeMfa });
  expect((await status(renewed)).step_up_required).toBe(false);
  expect((await request('/session', undefined, first)).status).toBe(401);
  expect(await (await request('/session', undefined, second)).json()).toEqual(secondBefore);
  expect((await status(second)).step_up_required).toBe(true);
}, 120_000);

test('a final Access refusal rolls back the new session, backup code and bound step-up challenge', async () => {
  const subject = await person();
  const { secret, codes } = await enable(subject, sessionCookie(await signin(subject)));
  const original = await signinTotp(subject, secret);
  const originalProof = await (await request('/session', undefined, original)).json();
  const sessionRows = () =>
    authPool.query<{ id: string }>('SELECT id FROM session WHERE "userId"=$1 ORDER BY id', [subject.accountId]);
  const before = (await sessionRows()).rows;
  expect(before).toHaveLength(1);

  milliseconds += 601_000;
  expect((await status(original)).step_up_required).toBe(true);
  const pending = await challenge(await signin(subject, original));
  let admissions = 0;
  const refused = await beforeAuthenticatorAdmission.run(
    async (accountId) => {
      if (accountId === subject.accountId && ++admissions === 2) await revokeAuthenticatorGrant(accountId);
    },
    () => factor(pending, 'backup_code', codes[0], original),
  );
  expect(admissions).toBe(2);
  expect(refused.status).toBe(403);
  expect(await refused.json()).toMatchObject({ error: 'platform_closed' });
  expect(refused.headers.getSetCookie()).toEqual([]);
  expect((await sessionRows()).rows).toEqual(before);
  const preserved = await request('/session', undefined, original);
  expect(preserved.status).toBe(200);
  expect(await preserved.json()).toEqual(originalProof);

  await installIdentityGrants(kernelPool, platformId, subject.accountId, [gate]);
  const completed = await factor(pending, 'backup_code', codes[0], original);
  const renewed = sessionCookie(completed);
  expect(await completed.json()).toMatchObject({ auth_time: Math.floor(milliseconds / 1000), amr: nativeMfa });
  expect((await status(renewed)).step_up_required).toBe(false);
  expect((await request('/session', undefined, original)).status).toBe(401);
  const other = await challenge(await signin(subject));
  expect((await factor(other, 'backup_code', codes[0])).status).toBe(401);
}, 120_000);

test('rotating backup codes makes old codes unusable while the new set signs in', async () => {
  const subject = await person();
  const { secret, codes } = await enable(subject, sessionCookie(await signin(subject)));
  const cookie = await signinTotp(subject, secret);
  const current = await status(cookie);
  nextStep();
  const rotated = await backupCodes(
    await request(
      '/authenticator/rotate',
      {
        reviewed_account_id: subject.accountId,
        factor_id: current.factor_id,
        code: codeFor(secret),
      },
      cookie,
    ),
  );
  expect(rotated.backup_codes.some((code) => codes.includes(code))).toBe(false);
  expect(await status(cookie)).toEqual(current);
  const pending = await challenge(await signin(subject));
  const stale = await factor(pending, 'backup_code', codes[0]);
  expect(stale.status).toBe(401);
  expect(stale.headers.getSetCookie()).toEqual([]);
  const renewed = sessionCookie(await factor(pending, 'backup_code', rotated.backup_codes[0]));
  expect(decodeJwt(await token(renewed))).toMatchObject({ sub: subject.accountId, amr: nativeMfa });
}, 120_000);

test('disabling the authenticator revokes issued authority and invalidates pending challenges', async () => {
  const subject = await person();
  const { secret, codes } = await enable(subject, sessionCookie(await signin(subject)));
  const first = await signinTotp(subject, secret);
  const second = await signinTotp(subject, secret);
  const staleTokens = await Promise.all([token(first), token(second)]);
  for (const bearer of staleTokens) expect(await authenticate(bearer)).toMatchObject({ accountId: subject.accountId });
  const pending = await challenge(await signin(subject));
  const current = await status(first);
  nextStep();

  const response = await request(
    '/authenticator/disable',
    {
      reviewed_account_id: subject.accountId,
      factor_id: current.factor_id,
      code: codeFor(secret),
    },
    first,
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ success: true });
  for (const cookie of [first, second]) expect((await request('/session', undefined, cookie)).status).toBe(401);
  for (const bearer of staleTokens) await expect(authenticate(bearer)).rejects.toMatchObject({ status: 401 });
  expect((await factor(pending, 'backup_code', codes[0])).status).toBe(401);
  const signed = await signin(subject);
  const replacement = sessionCookie(signed);
  expect(await signed.json()).toMatchObject({ amr: ['pwd'] });
  expect(await status(replacement)).toMatchObject({ enabled: false, factor_id: null });
}, 120_000);

test('factor failures from different peers, methods and challenges spend one bounded account budget', async () => {
  const subject = await person();
  const { secret, codes } = await enable(subject, sessionCookie(await signin(subject)));
  const validTotp = [-1, 0, 1].map((steps) => codeFor(secret, milliseconds + steps * 30_000));
  const incorrect = ['111111', '222222', '333333', '444444'].find((code) => !validTotp.includes(code))!;
  const challenges = await Promise.all([
    signin(subject, '', '192.0.2.20').then(challenge),
    signin(subject, '', '192.0.2.21').then(challenge),
  ]);
  // Enrollment confirmation spent the first of five verification attempts.
  for (let attempt = 0; attempt < 4; attempt++) {
    const refusal = await factor(challenges[attempt % 2], 'totp', incorrect, '', '192.0.2.' + (22 + attempt));
    expect(refusal.status).toBe(401);
    expect(refusal.headers.getSetCookie()).toEqual([]);
  }
  const denied = await factor(challenges[0], 'backup_code', codes[0], '', '192.0.2.99');
  expect(denied.status).toBe(429);
  expect(denied.headers.get('retry-after')).toBe('300');
  expect(await denied.json()).toEqual({ error: 'authentication_denied' });
  expect(denied.headers.getSetCookie()).toEqual([]);
}, 120_000);

test('replacing a phone retires the reviewed generation and admits the new authenticator', async () => {
  const subject = await person();
  const { secret } = await enable(subject, sessionCookie(await signin(subject)));
  const currentCookie = await signinTotp(subject, secret);
  const current = await status(currentCookie);
  const outstanding = await challenge(await signin(subject));
  nextStep();
  const oldCode = codeFor(secret);
  const { setup, confirm } = await enrollment(subject, currentCookie, current.factor_id, oldCode);
  expect(setup.secret === secret).toBe(false);
  expect(await status(currentCookie)).toEqual(current);

  const replacement = await backupCodes(await request('/authenticator/confirm', confirm, currentCookie));
  expect(replacement.reauthenticate).toBe(true);
  expect((await request('/session', undefined, currentCookie)).status).toBe(401);
  expect((await factor(outstanding, 'totp', oldCode)).status).toBe(401);
  const newCookie = await signinTotp(subject, setup.secret);
  const nextFactor = await status(newCookie);
  expect(nextFactor.enabled).toBe(true);
  expect(typeof nextFactor.factor_id).toBe('string');
  expect(nextFactor.factor_id === current.factor_id).toBe(false);
}, 120_000);

test('revoking the exact grant closes settings for an enrolled actor without clearing their factor', async () => {
  const subject = await person();
  const { secret, codes } = await enable(subject, sessionCookie(await signin(subject)));
  const cookie = await signinTotp(subject, secret);
  const factorBeforeRevocation = await status(cookie);
  const pending = await challenge(await signin(subject));
  await revokeAuthenticatorGrant(subject.accountId);
  expect((await request('/authenticator/status', {}, cookie)).status).toBe(403);
  nextStep();
  const rotation = await request(
    '/authenticator/rotate',
    { reviewed_account_id: subject.accountId, factor_id: factorBeforeRevocation.factor_id, code: codeFor(secret) },
    cookie,
  );
  expect(rotation.status).toBe(403);
  expect(await rotation.json()).toMatchObject({ error: 'platform_closed' });
  const deniedLogin = await factor(pending, 'backup_code', codes[0]);
  expect(deniedLogin.status).toBe(403);
  expect(deniedLogin.headers.getSetCookie()).toEqual([]);

  // Restoring the exact grant preserves the factor and the still-unused code.
  await installIdentityGrants(kernelPool, platformId, subject.accountId, [gate]);
  expect(await status(cookie)).toEqual(factorBeforeRevocation);
  expect((await factor(pending, 'backup_code', codes[0])).status).toBe(200);
}, 120_000);

test('device authorization requires a completed MFA browser and preserves its authentication evidence', async () => {
  const subject = await person();
  await installIdentityGrants(kernelPool, platformId, subject.accountId, ['gate:device_authorization']);
  await host.service.internal.registerClient({
    clientId: DEVICE_AUTHORIZATION_CLIENT_ID,
    firstParty: true,
    displayName: 'REZICS Library',
    scopes: [...LIBRARY_DEVICE_SCOPES],
  });
  const { secret } = await enable(subject, sessionCookie(await signin(subject)));

  const key = await createProofKey();
  async function authenticateDevice(token: string) {
    const target = new URL('/v1/libraryEntries', audience);
    const request = new Request(target, {
      headers: { authorization: 'DPoP ' + token, dpop: await signDPoP(key, 'GET', target, token) },
    });
    return nativeAccess.authenticate(token, { pool: kernelPool, deadline: Date.now() + 10000 }, request);
  }
  const deviceForm = async (path: string, fields: Record<string, string> = {}) =>
    host.handler(
      new Request(issuer + path, {
        method: 'POST',
        headers: { dpop: await signDPoP(key, 'POST', new URL(issuer + path)) },
        body: new URLSearchParams({ client_id: DEVICE_AUTHORIZATION_CLIENT_ID, resource: audience, ...fields }),
      }),
    );
  const started = await deviceForm('/device_authorization');
  expect(started.status).toBe(200);
  const { user_code, device_code } = (await started.json()) as { user_code: string; device_code: string };
  nextStep();
  const primary = await signin(subject);
  const challengeId = await challenge(primary);
  const primaryCookie = cookies(primary);
  const inspect = (cookie: string) => request('/device/verify/inspect', { user_code }, cookie);

  // A verified password creates a factor challenge and no browser session for reviewing the device.
  const blocked = await inspect(primaryCookie);
  expect(blocked.status).toBe(401);
  expect(await blocked.json()).toEqual({ error: 'access_denied' });
  const completed = await factor(challengeId, 'totp', codeFor(secret), primaryCookie);
  const browser = sessionCookie(completed);
  const proof = await completed.json();
  expect(proof).toMatchObject({
    account_id: subject.accountId,
    auth_time: Math.floor(milliseconds / 1000),
    amr: nativeMfa,
  });
  const inspected = await inspect(browser);
  expect(inspected.status).toBe(200);
  const { review } = (await inspected.json()) as { review: string };
  const decide = (cookie: string) => request('/device/verify/decide', { review, decision: 'approve' }, cookie);
  expect((await decide(primaryCookie)).status).toBe(401);
  const approved = await decide(browser);
  expect(approved.status).toBe(200);
  expect(await approved.json()).toEqual({ status: 'approved' });

  // Make the one approved device due without waiting for the production poll interval.
  await authPool.query(
    "UPDATE auth_device_authorization SET next_poll_at=clock_timestamp()-interval '1 second' WHERE status='approved'",
  );
  const redeemed = await deviceForm('/token', {
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    device_code,
  });
  expect(redeemed.status).toBe(200);
  const { access_token: bearer } = (await redeemed.json()) as { access_token: string };
  expect(decodeJwt(bearer)).toMatchObject({
    sub: subject.accountId,
    client_id: DEVICE_AUTHORIZATION_CLIENT_ID,
    amr: nativeMfa,
    auth_time: proof.auth_time,
  });
  expect(await authenticateDevice(bearer)).toMatchObject({ accountId: subject.accountId });

  // The same native Access instance has already verified this CLI signature.
  // A named device on the same account must retire independently, including cache hits.
  const connect = await deviceForm('/device_authorization', {
    device_name: 'Home',
    scope: 'app_data:read app_data:write',
  });
  const offer = await connect.json();
  const namedReview = await (await request('/device/verify/inspect', { user_code: offer.user_code }, browser)).json();
  expect(
    (await request('/device/verify/decide', { review: namedReview.review, decision: 'approve' }, browser)).status,
  ).toBe(200);
  await authPool.query(
    "UPDATE auth_device_authorization SET next_poll_at=clock_timestamp()-interval '1 second' WHERE status='approved'",
  );
  const named = await (
    await deviceForm('/token', {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: offer.device_code,
    })
  ).json();
  expect(await authenticateDevice(named.access_token)).toMatchObject({ scopes: ['app_data:read', 'app_data:write'] });
  const narrowed = await (
    await deviceForm('/token', {
      grant_type: 'refresh_token',
      refresh_token: named.refresh_token,
      scope: 'app_data:read',
    })
  ).json();
  await expect(authenticateDevice(named.access_token)).rejects.toMatchObject({ status: 401 });
  expect(await authenticateDevice(narrowed.access_token)).toMatchObject({ scopes: ['app_data:read'] });
  expect(decodeJwt(narrowed.access_token)).toMatchObject({ amr: nativeMfa, auth_time: proof.auth_time });
  expect(
    (await deviceForm('/revoke', { token: narrowed.refresh_token, token_type_hint: 'refresh_token' })).status,
  ).toBe(200);
  await expect(authenticateDevice(narrowed.access_token)).rejects.toMatchObject({ status: 401 });
  expect(await authenticateDevice(bearer)).toMatchObject({ accountId: subject.accountId });
  expect((await request('/session', undefined, browser)).status).toBe(200);
  expect((await request('/sessions/revoke', { session_id: decodeJwt(bearer).sid }, browser)).status).toBe(200);
  await expect(authenticateDevice(bearer)).rejects.toMatchObject({ status: 401 });
  expect((await request('/session', undefined, browser)).status).toBe(200);
}, 120_000);

test('a normal human can pair the built-in personal client without acquiring broad account actions', async () => {
  const subject = await person(false);
  const browser = sessionCookie(await signin(subject));
  const key = await createProofKey();
  const form = async (path: string, fields: Record<string, string>) =>
    host.handler(
      new Request(issuer + path, {
        method: 'POST',
        headers: { dpop: await signDPoP(key, 'POST', new URL(issuer + path)) },
        body: new URLSearchParams({ client_id: PERSONAL_AGENT_CLIENT_ID, resource: audience, ...fields }),
      }),
    );
  const offer = await (
    await form('/device_authorization', {
      device_name: 'My desk',
      scope: 'agent_memos:create',
    })
  ).json();
  const { review } = await (await request('/device/verify/inspect', { user_code: offer.user_code }, browser)).json();
  expect(
    (await request('/device/verify/decide', { review, decision: 'approve', lifetime: 'session' }, browser)).status,
  ).toBe(200);
  await authPool.query(
    "UPDATE auth_device_authorization SET next_poll_at=clock_timestamp()-interval '1 second' WHERE status='approved'",
  );
  const grant = await (
    await form('/token', {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: offer.device_code,
    })
  ).json();
  const token = grant.access_token;
  const memo = '/v1/accounts/' + subject.accountId + '/knowledge/memos';
  async function authenticateHost(path: string, operationId?: string) {
    const target = new URL(path, audience);
    const proof = await signDPoP(key, 'POST', target, token);
    return nativeAccess.authenticate(
      token,
      {
        pool: kernelPool,
        deadline: Date.now() + 10_000,
        ...(operationId && { operationId }),
      },
      new Request(target, { method: 'POST', headers: { authorization: 'DPoP ' + token, dpop: proof } }),
    );
  }
  expect(await authenticateHost(memo, 'knowledge_memo.create')).toMatchObject({
    accountId: subject.accountId,
    clientId: PERSONAL_AGENT_CLIENT_ID,
    scopes: ['account:update'],
  });
  await expect(authenticateHost(memo)).rejects.toMatchObject({ status: 401 });
  await expect(authenticateHost(memo + ':search', 'knowledge_memo.search')).rejects.toMatchObject({ status: 401 });
  await expect(authenticateHost(memo + '/' + randomUUID() + ':trash', 'knowledge_memo.trash')).rejects.toMatchObject({
    status: 401,
  });
  expect((await form('/revoke', { token: grant.refresh_token })).status).toBe(200);
  await expect(authenticateHost(memo, 'knowledge_memo.create')).rejects.toMatchObject({ status: 401 });
  expect((await request('/session', undefined, browser)).status).toBe(200);
}, 60_000);

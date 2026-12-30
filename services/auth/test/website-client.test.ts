import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  mountedWebsiteConfiguration,
  registerUsageReviewers,
  registerWebsiteDeployment,
} from '../scripts/website-composition.ts';
import { websiteRequestedScopes } from '../../../apps/web/src/session/website-scopes.ts';
import { websiteWorkerScopes } from '../../../apps/web/scripts/website-configuration.ts';
import { declaredAccountActions } from '../../kernel/src/access/action-declarations.ts';
import {
  createOperationCatalogue,
  LIBRARY_OPERATION_DECLARATIONS,
  FEED_OPERATION_DECLARATIONS,
} from '@rezics/operations';
import { createHash, randomBytes } from 'node:crypto';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { authDeploymentConfiguration, WEBSITE_CLIENT_ID as clientId } from '../src/index.ts';
import { createWebsiteIssuer, audience, scopes, type WebsiteIssuer } from './support/website-issuer.ts';

const people = ['00000000-0000-7000-8000-123400000091', '00000000-0000-7000-8000-123400000092'];
const operations = createOperationCatalogue([...LIBRARY_OPERATION_DECLARATIONS, ...FEED_OPERATION_DECLARATIONS]);
const mounted = new Map([
  ...scopes.map((action) => [action, { anonymous: false }] as const),
  ...[...declaredAccountActions()].filter(([action]) => /^(?:video:|music:|gate:video_|gate:music_)/.test(action)),
  ['library_resource:read', { anonymous: false }] as const,
  ['library_resource:write', { anonymous: false }] as const,
  ['game_save:read', { anonymous: false }] as const,
  ['game_save:write', { anonymous: false }] as const,
  ['inference:quote', { anonymous: false }] as const,
  ['inference:run', { anonymous: false }] as const,
  ['inference:reconcile', { anonymous: false }] as const,
  ['benchmark:reconcile', { anonymous: false }] as const,
  ...operations.all().map(
    (operation) =>
      [
        operation.action,
        {
          anonymous: operation.security.some((security) => security.scheme === 'anonymous'),
        },
      ] as const,
  ),
  ...[
    'organization:create',
    'account:manage',
    'account:delete',
    'composition:read',
    'rating:vote',
    'collection:update',
  ].map((action) => [action, { anonymous: true }] as const),
]);
let f: WebsiteIssuer;
beforeAll(async () => {
  f = await createWebsiteIssuer({ siteActions: mounted });
}, 30_000);
afterAll(async () => f?.close());

test('website first authorization materializes standing consent before code issuance and refresh preserves uploader proof', async () => {
  const { issuer, callback, pool, service, publicJwks, login } = f;
  const full = mountedWebsiteConfiguration(mounted);
  expect(full.scopes.filter((scope) => scope === 'composition:read')).toHaveLength(1);
  expect(full.scopes).not.toContain('composition.probe');
  expect(full.scopes).toEqual(expect.arrayContaining(['inference:quote', 'inference:run']));
  expect(full.scopes).not.toContain('inference:reconcile');
  expect(full.scopes).not.toContain('benchmark:reconcile');
  expect(full.scopes).toEqual(expect.arrayContaining(['rating:vote', 'library_entry:list', 'collection:update']));
  expect(full.scopes).toEqual(expect.arrayContaining(['game_save:read', 'game_save:write']));
  expect(full.scopes).toEqual(expect.arrayContaining(['library_resource:read', 'library_resource:write']));
  expect(full.scopes.filter((scope) => scope.startsWith('music:') || scope.startsWith('gate:music_'))).toEqual([
    'music:review',
    'music:upload',
    'music:view',
  ]);
  expect(full.scopes.filter((scope) => scope.startsWith('video:') || scope.startsWith('gate:video_'))).toEqual([
    'video:master',
    'video:moderate',
    'video:publish',
    'video:review',
    'video:upload',
    'video:view',
  ]);
  expect(clientId).toBe('rezics-website');
  let requestedScopes = scopes;
  const discoveryResponse = await fetch(`${issuer}/.well-known/openid-configuration`);
  expect(discoveryResponse.status).toBe(200);
  expect(await discoveryResponse.json()).toMatchObject({
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    revocation_endpoint: `${issuer}/revoke`,
    end_session_endpoint: `${issuer}/logout`,
    jwks_uri: `${issuer}/.well-known/jwks.json`,
    response_types_supported: ['code'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['private_key_jwt'],
    token_endpoint_auth_signing_alg_values_supported: ['ES256'],
  });
  const keys = createLocalJWKSet(await (await fetch(`${issuer}/.well-known/jwks.json`)).json());
  for (const accountId of people) {
    const { cookie } = await login(accountId);
    expect(cookie).toContain('session_token=');
    const state = randomBytes(24).toString('base64url');
    const request = f.authorization(cookie, {
      scope: websiteRequestedScopes(requestedScopes.join(' ')),
      state,
      nonce: state,
    });
    expect(
      (await pool.query('SELECT scopes FROM auth_consent WHERE account_id=$1 AND client_id=$2', [accountId, clientId]))
        .rowCount,
    ).toBe(0);
    const authorization = await request.response();
    expect(
      (await pool.query('SELECT scopes FROM auth_consent WHERE account_id=$1 AND client_id=$2', [accountId, clientId]))
        .rows[0]?.scopes,
    ).toEqual(expect.arrayContaining(scopes));
    expect([302, 303]).toContain(authorization.status);
    const location = new URL(authorization.headers.get('location')!);
    expect(`${location.origin}${location.pathname}`).toBe(callback);
    expect(location.searchParams.get('state')).toBe(state);
    expect(location.searchParams.has('access_token')).toBe(false);
    const code = location.searchParams.get('code');
    expect(code).toBeTruthy();
    const exchange = await f.exchange(code!, request.verifier);
    expect(exchange.status).toBe(200);
    const issued = await exchange.json();
    expect(issued).toMatchObject({ token_type: 'Bearer', expires_in: 300 });
    const access = await jwtVerify(issued.access_token, keys, {
      issuer,
      audience,
      algorithms: ['ES256'],
      typ: 'at+jwt',
    });
    expect(access.payload).toMatchObject({ sub: accountId, client_id: clientId, authn_epoch: 1, amr: ['pwd'] });
    const originalScopes = String(access.payload.scope).split(' ').sort();
    expect(originalScopes).toEqual([...requestedScopes].sort());
    if (accountId === people[0]) {
      const dir = await mkdtemp(resolve(import.meta.dir, '../../../.temp/website-registration-'));
      const file = resolve(dir, 'configuration.json');
      const registration = { publicJwks, redirectUris: [callback], postLogoutRedirectUris: [`${issuer}/`] };
      try {
        await registerUsageReviewers(service, mounted);
        const installedScopes = async () => {
          const registered = await pool.query('SELECT scopes FROM auth_client WHERE client_id=$1', [clientId]);
          return [...registered.rows[0].scopes].sort();
        };
        for (const purpose of ['inference', 'benchmark']) {
          const scope = purpose + ':reconcile';
          const client = await pool.query('SELECT scopes FROM auth_client WHERE client_id=$1', [
            'rezics-' + purpose + '-reviewer',
          ]);
          expect(client.rows[0].scopes).toEqual([scope]);
          await expect(
            service.internal.registerWebsiteClient({ ...registration, scopes: [...full.scopes, scope] }),
          ).rejects.toMatchObject({ code: 'invalid_request' });
          expect(await installedScopes()).toEqual([...scopes].sort());
        }
        await registerWebsiteDeployment(service, mounted, registration, file);
        expect(websiteWorkerScopes({ WEBSITE_CONFIGURATION_FILE: file })).toBe(full.WEBSITE_SCOPES);
        expect(await installedScopes()).toEqual([...full.scopes].sort());
        await expect(
          registerWebsiteDeployment(
            service,
            new Map([...mounted, ['unmounted:action', { anonymous: false }]]),
            registration,
            file,
          ),
        ).rejects.toMatchObject({ code: 'invalid_request' });
        expect(await installedScopes()).toEqual([...full.scopes].sort());
        expect(JSON.parse(await readFile(file, 'utf8')).WEBSITE_SCOPES).toBe(full.WEBSITE_SCOPES);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
      requestedScopes = full.scopes;
      // Registration did not mutate the already issued access credential or its cookie-session ceiling.
      expect(originalScopes).not.toContain('library_entry:list');
      expect(originalScopes).not.toContain('library_resource:read');
      expect(originalScopes).not.toContain('library_resource:write');
      expect(originalScopes).not.toContain('game_save:read');
      expect(originalScopes).not.toContain('game_save:write');
      const oldSession = await fetch(`${issuer}/session`, { headers: { cookie } });
      expect((await oldSession.json()).scope).not.toContain('library_entry:list');
    }
    const id = await jwtVerify(issued.id_token, keys, { issuer, audience: clientId, algorithms: ['ES256'] });
    expect(id.payload).toMatchObject({ sub: accountId, nonce: state });
    expect(id.payload.sid).toBeTruthy();
    await expect(jwtVerify(issued.id_token, keys, { issuer, audience, typ: 'at+jwt' })).rejects.toThrow();
    expect(typeof issued.refresh_token).toBe('string');
    const refresh = await f.refresh(issued.refresh_token);
    expect(refresh.status).toBe(200);
    const rotated = await refresh.json();
    expect(rotated.refresh_token).not.toBe(issued.refresh_token);
    const refreshed = await jwtVerify(rotated.access_token, keys, { issuer, audience, typ: 'at+jwt' });
    expect(String(refreshed.payload.scope).split(' ').sort()).toEqual(originalScopes);
    expect(refreshed.payload).toMatchObject({
      sub: accountId,
      client_id: clientId,
      authn_epoch: 1,
      auth_time: access.payload.auth_time,
    });
    const replay = await f.refresh(issued.refresh_token);
    expect(replay.status).toBe(400);
    const revoked = await f.refresh(rotated.refresh_token);
    expect(revoked.status).toBe(400);
  }
}, 30000);

test('every generic client registration refuses the website-only completion scope', async () => {
  await f.restart();
  const { service } = f;
  for (const firstParty of [true, false]) {
    await expect(
      service.internal.registerClient({ clientId: `other-${firstParty}`, firstParty, scopes: ['media:complete'] }),
    ).rejects.toThrow();
  }
});

test('deployment receiving refuses noncanonical origins and retired callback destinations', async () => {
  const { issuer, callback, service, publicJwks } = f;
  const deployment = authDeploymentConfiguration(
    {
      issuer,
      audience,
      kernelOrigin: issuer,
      turnstileSiteKey: 'installed-site-key',
      website: { publicJwks, origins: [issuer] },
    },
    mounted,
  );
  expect(() =>
    authDeploymentConfiguration(
      {
        issuer,
        audience,
        kernelOrigin: issuer,
        turnstileSiteKey: 'installed-site-key',
        website: { publicJwks, origins: [`${issuer}/path`] },
      },
      mounted,
    ),
  ).toThrow();
  // The internal client installer is also callable without the deployment projection.
  const excess = Array.from({ length: 17 }, (_, i) => `https://site-${i}.example.test`);
  for (const extra of [
    { redirectUris: excess.map((site) => site + '/auth/callback') },
    { postLogoutRedirectUris: excess.map((site) => site + '/') },
  ]) {
    await expect(service.internal.registerWebsiteClient({ ...deployment.registration, ...extra })).rejects.toThrow();
  }
  await service.internal.registerWebsiteClient(deployment.registration);
  const authorization = new URL(`${issuer}/authorize`);
  authorization.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callback,
    response_type: 'code',
    scope: deployment.website.WEBSITE_SCOPES,
    state: 'original-callback-state',
    nonce: 'original-callback-nonce',
    code_challenge: createHash('sha256').update('original-callback-verifier').digest('base64url'),
    code_challenge_method: 'S256',
    resource: audience,
  }).toString();
  // The old, unregistered destination cannot receive a code after reconfiguration.
  const refused = await fetch(authorization, { redirect: 'manual' });
  expect(refused.status).toBe(400);
  expect(refused.headers.has('location')).toBe(false);

  // The registered HTTP loopback destination must still reach sign-in without a session.
  const destination = `${issuer}/auth/callback`;
  authorization.searchParams.set('redirect_uri', destination);
  const accepted = await fetch(authorization, { redirect: 'manual' });
  expect([302, 303]).toContain(accepted.status);
  const login = new URL(accepted.headers.get('location') ?? '', issuer);
  expect(login.origin).toBe(issuer);
  expect(login.pathname).toBe('/login');
  expect(login.searchParams.getAll('redirect_uri')).toEqual([destination]);
  expect(login.searchParams.getAll('state')).toEqual(['original-callback-state']);
  expect(login.searchParams.has('code')).toBe(false);
});

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createLocalJWKSet, decodeJwt, exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { managementOperationProfile } from '@rezics/auth-contract';
import { VAULT_WEB_CLIENT_ID, WEBSITE_CLIENT_ID, type PublicJwks } from '../src/index.ts';
import { createWebsiteIssuer, mediaActions, audience, scopes, type WebsiteIssuer } from './support/website-issuer.ts';

const labels = new Map<string, { name: string; preferred_username: string }>();
let available = true;
let f: WebsiteIssuer;
beforeAll(async () => {
  f = await createWebsiteIssuer({
    max: 1,
    siteActions: mediaActions,
    async readChooserProfiles() {
      // Include unrelated labels so disclosure must be limited to admitted sessions.
      return labels;
    },
    beforeRead() {
      if (!available) throw new Error('Unavailable');
    },
  });
}, 30_000);
afterAll(async () => f?.close());

test('registry rejects hostile identities and key material and remains one durable authority', async () => {
  const { issuer, callback, pool, service, clientKey, publicJwks, register } = f;
  const privateJwk = await exportJWK(clientKey.privateKey);
  for (const key of [
    { ...publicJwks.keys[0], d: privateJwk.d },
    { ...publicJwks.keys[0], kid: '' },
    { ...publicJwks.keys[0], alg: 'HS256' },
    { ...publicJwks.keys[0], use: 'enc' },
    { ...publicJwks.keys[0], x: 'not-a-point' },
  ])
    await expect(register({ publicJwks: { keys: [key] } as PublicJwks })).rejects.toThrow();
  await expect(register({ publicJwks: { keys: [publicJwks.keys[0]!, publicJwks.keys[0]!] } })).rejects.toThrow();
  await expect(register({ scopes: [...scopes, 'unknown:action'] })).rejects.toThrow();
  await expect(register({ redirectUris: [`${callback}#fragment`] })).rejects.toThrow();
  await expect(register({ scopes: scopes.filter((s) => s !== 'media:read') })).rejects.toThrow();
  await expect(
    service.internal.registerClient({ clientId: WEBSITE_CLIENT_ID, firstParty: true, scopes: [] }),
  ).rejects.toThrow();
  expect(
    (
      await pool.query("SELECT 1 FROM auth_kind_consent_transition WHERE client_id=$1 AND state<>'applied'", [
        WEBSITE_CLIENT_ID,
      ])
    ).rowCount,
  ).toBe(0);
  await register();
  await f.restart();
  const metadata = await (await fetch(`${issuer}/.well-known/openid-configuration`)).json();
  expect(new Set(metadata.scopes_supported)).toEqual(new Set(scopes));
  const row = (await pool.query('SELECT scopes,jwks FROM auth_client WHERE client_id=$1', [WEBSITE_CLIENT_ID])).rows[0];
  expect(new Set(row.scopes)).toEqual(new Set(metadata.scopes_supported));
  expect(JSON.parse(row.jwks).keys[0]).not.toHaveProperty('d');
});

test('authorize refuses unknown redirects, grants, scopes, resource and PKCE before redirecting', async () => {
  const { issuer, callback, login, authorization } = f;
  const { cookie } = await login();
  for (const change of [
    { redirect_uri: `${callback}/extra` },
    { redirect_uri: 'https://attacker.test/' },
    { client_id: 'unknown' },
    { response_type: 'token' },
    { scope: `${scopes.join(' ')} unknown:action` },
    { state: null },
    { code_challenge_method: 'plain' },
    { code_challenge: null },
    { resource: null },
    { resource: `${audience}/` },
  ]) {
    const response = await authorization(cookie, change).response();
    expect(response.status).toBe(400);
    expect(response.headers.has('location')).toBe(false);
  }
  const duplicate = authorization(cookie);
  duplicate.url.searchParams.append('resource', audience);
  expect((await duplicate.response()).status).toBe(400);
  expect((await fetch(`${issuer}/api/auth/oauth2/authorize`, { headers: { cookie }, redirect: 'manual' })).status).toBe(
    404,
  );
});

test('invalid client proofs preserve the code and a valid assertion remains single-use across restart', async () => {
  const { issuer, callback, clientKey, login, grant, assertion, fields, post } = f;
  const { cookie } = await login();
  const code = await grant(cookie);
  const params = {
    grant_type: 'authorization_code',
    code: code.code,
    code_verifier: code.verifier,
    redirect_uri: callback,
  };
  const wrongKey = (await generateKeyPair('ES256')).privateKey;
  const now = Math.floor(Date.now() / 1000);
  for (const proof of [
    assertion({}, wrongKey),
    assertion({}, clientKey.privateKey, 'unknown'),
    assertion({ iss: 'other' }),
    assertion({ sub: 'other' }),
    assertion({ aud: `${issuer}/token` }),
    assertion({ aud: [issuer] }),
    assertion({ iat: now + 60 }),
    assertion({ iat: now - 60, exp: now - 1 }),
    assertion({ iat: now, exp: now + 121 }),
    assertion({ jti: '' }),
  ]) {
    expect((await post('/token', await fields(params, proof))).status).toBe(401);
  }
  const duplicate = await fields(params);
  duplicate.append('client_id', WEBSITE_CLIENT_ID);
  expect((await post('/token', duplicate)).status).toBe(400);
  const missingResource = await fields(params);
  missingResource.delete('resource');
  expect((await post('/token', missingResource)).status).toBe(400);
  // A rejected proof must leave this same code redeemable with its original verifier.
  const body = await fields(params);
  const [first, second] = await Promise.all([post('/token', body), post('/token', body)]);
  expect([first.status, second.status].sort()).toEqual([200, 401]);
  await f.restart();
  expect((await post('/token', body)).status).toBe(401);
});

test('refresh requires current consent and the session epoch even after authorization restores consent', async () => {
  const { pool, accounts, login, issue, refresh } = f;
  const { id, cookie } = await login();
  const issued = await issue(cookie);
  await pool.query('DELETE FROM auth_consent WHERE account_id=$1 AND client_id=$2', [id, WEBSITE_CLIENT_ID]);
  expect((await refresh(issued.refresh_token)).status).toBe(400);
  // A fresh authorization may materialize first-party consent, but never
  // upgrades the epoch authenticated by an older session or refresh token.
  await issue(cookie);
  available = false;
  try {
    expect((await refresh(issued.refresh_token)).status).toBe(503);
  } finally {
    available = true;
  }
  accounts.get(id)!.authnEpoch++;
  expect((await refresh(issued.refresh_token)).status).toBe(400);
});

test('revoking an API JWT commits Access invalidation and leaves the old refresh unusable', async () => {
  const { issuer, accounts, login, fields, post, issue, refresh } = f;
  const { id, cookie } = await login();
  const issued = await issue(cookie);
  const keys = createLocalJWKSet(await (await fetch(`${issuer}/.well-known/jwks.json`)).json());
  const old = await jwtVerify(issued.access_token, keys, { issuer, audience, typ: 'at+jwt' });
  expect(
    (await post('/revoke', await fields({ token: issued.access_token, token_type_hint: 'access_token' }))).status,
  ).toBe(200);
  expect(accounts.get(id)!.authnEpoch).toBeGreaterThan(Number(old.payload.authn_epoch));
  expect((await refresh(issued.refresh_token)).status).toBe(400);
});

test('website refresh revocation validates its resource before invalidating the family', async () => {
  const { accounts, login, fields, post, issue, refresh } = f;
  const { id, cookie } = await login(),
    issued = await issue(cookie),
    account = accounts.get(id)!,
    epoch = account.authnEpoch;
  const wrongResource = await fields({
    token: issued.refresh_token,
    token_type_hint: 'refresh_token',
    resource: `${audience}/`,
  });
  const refused = await post('/revoke', wrongResource);
  expect([refused.status, await refused.json(), account.authnEpoch]).toEqual([
    400,
    { error: 'invalid_request' },
    epoch,
  ]);
  expect(
    (await post('/revoke', await fields({ token: issued.refresh_token, token_type_hint: 'refresh_token' }))).status,
  ).toBe(200);
  expect(account.authnEpoch).toBeGreaterThan(epoch);
  expect((await refresh(issued.refresh_token)).status).toBe(400);
});

test('signing out other sessions preserves the current session and ends only the other sessions’ refresh authority', async () => {
  const { issuer, pool, service, accounts, login, sessionCookie, grant, exchange, issue, refresh } = f;
  const security = managementOperationProfile('security');
  await service.internal.registerClient({ clientId: security.client_id, firstParty: true, scopes: security.scope });
  const { id, cookie: otherCookie } = await login();
  const staleCookie = await sessionCookie(id, security);
  const foreign = await login();
  const epoch = accounts.get(id)!.authnEpoch;
  const foreignEpoch = accounts.get(foreign.id)!.authnEpoch;

  async function sessions(cookie: string): Promise<{ id: string; current: boolean }[]> {
    const response = await fetch(`${issuer}/sessions`, { headers: { cookie } });
    expect(response.status).toBe(200);
    return (await response.json()).sessions;
  }
  async function revokeOthers(cookie: string, currentSessionId: string) {
    const response = await fetch(`${issuer}/sessions/revoke-others`, {
      method: 'POST',
      headers: { origin: issuer, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ current_session_id: currentSessionId }),
    });
    return { status: response.status, body: await response.json(), cookies: response.headers.getSetCookie() };
  }

  // Fresh ordinary sign-in and stale Security sign-in both require step-up.
  const otherId = (await sessions(otherCookie)).find((session) => session.current)!.id;
  const staleId = (await sessions(staleCookie)).find((session) => session.current)!.id;
  await pool.query('UPDATE session SET "authTime"=$2 WHERE id=$1', [staleId, Math.floor(Date.now() / 1000) - 601]);
  const stepUp = { status: 401, body: { error: 'step_up_required', effect_status: 'not_applied' }, cookies: [] };
  expect(await revokeOthers(otherCookie, otherId)).toEqual(stepUp);
  expect(await revokeOthers(staleCookie, staleId)).toEqual(stepUp);

  // Open three distinct Website families on independent native sessions. A refused review leaves all three intact.
  const keptCookie = await sessionCookie(id, security);
  const keptId = (await sessions(keptCookie)).find((session) => session.current)!.id;
  const other = await issue(otherCookie);
  const kept = await issue(keptCookie);
  const unrelated = await issue(foreign.cookie);
  expect(decodeJwt(other.id_token).sid).toBe(otherId);
  expect(decodeJwt(kept.id_token).sid).toBe(keptId);
  expect(decodeJwt(unrelated.id_token).sub).toBe(foreign.id);
  const pending = await grant(otherCookie);
  expect(await revokeOthers(keptCookie, staleId)).toEqual({
    status: 409,
    body: { error: 'authentication_denied', code: 'stale_review' },
    cookies: [],
  });
  expect(new Set((await sessions(keptCookie)).map((session) => session.id))).toEqual(
    new Set([keptId, otherId, staleId]),
  );
  const rotated = await refresh(other.refresh_token);
  expect(rotated.status).toBe(200);
  const { refresh_token: otherRefresh } = await rotated.json();

  // Only the exact current session survives the owner-wide cut, without sending a replacement cookie.
  expect(await revokeOthers(keptCookie, keptId)).toEqual({ status: 200, body: { revoked_count: 2 }, cookies: [] });
  expect((await sessions(keptCookie)).map(({ id, current }) => ({ id, current }))).toEqual([
    { id: keptId, current: true },
  ]);
  expect((await fetch(`${issuer}/session`, { headers: { cookie: otherCookie } })).status).toBe(401);
  expect((await fetch(`${issuer}/session`, { headers: { cookie: staleCookie } })).status).toBe(401);
  expect((await fetch(`${issuer}/session`, { headers: { cookie: foreign.cookie } })).status).toBe(200);
  expect(accounts.get(id)!.authnEpoch).toBe(epoch);
  expect(accounts.get(foreign.id)!.authnEpoch).toBe(foreignEpoch);

  // The removed session cannot redeem an unspent code or its last valid refresh token.
  const refusedRefresh = await refresh(otherRefresh);
  expect([refusedRefresh.status, await refusedRefresh.json()]).toEqual([400, { error: 'invalid_grant' }]);
  const refusedCode = await exchange(pending.code, pending.verifier);
  expect([refusedCode.status, await refusedCode.json()]).toEqual([400, { error: 'invalid_grant' }]);
  expect((await refresh(kept.refresh_token)).status).toBe(200);
  expect((await refresh(unrelated.refresh_token)).status).toBe(200);
  expect(await revokeOthers(keptCookie, keptId)).toEqual({ status: 200, body: { revoked_count: 0 }, cookies: [] });
});

test('browser confirmation uses the public alias and signed cookie before ending the native session', async () => {
  const { issuer, login, post } = f;
  const { cookie } = await login();
  const url = new URL(`${issuer}/logout`);
  url.search = new URLSearchParams({
    client_id: WEBSITE_CLIENT_ID,
    post_logout_redirect_uri: `${issuer}/`,
    state: 'confirmed',
  }).toString();
  const confirmation = await fetch(url, { headers: { cookie, accept: 'text/html' }, redirect: 'manual' });
  expect(confirmation.status).toBe(200);
  expect(await confirmation.text()).toContain(`action="${issuer}/logout/confirm"`);
  expect(confirmation.headers.getSetCookie().every((c) => c.includes('Path=/logout/confirm'))).toBe(true);
  expect((await fetch(`${issuer}/session`, { headers: { cookie } })).status).toBe(200);
  const signed = confirmation.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const response = await post('/logout/confirm', new URLSearchParams({ action: 'confirm' }), {
    cookie: `${cookie}; ${signed}`,
    origin: issuer,
    accept: 'text/html',
  });
  expect(response.status).toBe(302);
  expect(response.headers.get('location')).toBe(`${issuer}/?state=confirmed`);
  expect((await fetch(`${issuer}/session`, { headers: { cookie } })).status).toBe(401);
});

test('an expired signed hint is accepted only for the exact recent native session', async () => {
  const { issuer, pool, signingKey, login, post, issue } = f;
  const { cookie } = await login();
  const issued = await issue(cookie);
  const claims = decodeJwt(issued.id_token);
  const expired = await new SignJWT({
    ...claims,
    iat: Math.floor(Date.now() / 1000) - 600,
    exp: Math.floor(Date.now() / 1000) - 300,
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'issuer' })
    .sign(signingKey.privateKey);
  const body = new URLSearchParams({
    id_token_hint: expired,
    client_id: WEBSITE_CLIENT_ID,
    post_logout_redirect_uri: `${issuer}/`,
    state: 'expired-hint',
  });
  const response = await post('/logout', body, { cookie });
  expect(response.status).toBe(302);
  expect(response.headers.get('location')).toBe(`${issuer}/?state=expired-hint`);
  expect((await post('/logout', body)).status).toBe(302);
  await pool.query("UPDATE auth_recent_oidc_session SET expires_at=now()-interval '1 second' WHERE session_id=$1", [
    claims.sid,
  ]);
  expect((await post('/logout', body)).status).toBe(400);
});

test('simultaneous code redemption and refresh reuse cannot leave a usable branch', async () => {
  const { login, grant, exchange, issue, refresh } = f;
  const { cookie } = await login();
  const code = await grant(cookie);
  const exchanges = await Promise.all([exchange(code.code, code.verifier), exchange(code.code, code.verifier)]);
  expect(exchanges.filter((r) => r.status === 200).length).toBeLessThanOrEqual(1);
  expect(exchanges.some((r) => r.status === 400)).toBe(true);
  for (const response of exchanges.filter((r) => r.status === 200))
    expect((await refresh((await response.json()).refresh_token)).status).toBe(400);

  const other = await login();
  const issued = await issue(other.cookie);
  const rotations = await Promise.all([refresh(issued.refresh_token), refresh(issued.refresh_token)]);
  expect(rotations.filter((r) => r.status === 200)).toHaveLength(1);
  expect(rotations.filter((r) => r.status === 400)).toHaveLength(1);
  await f.restart();
  for (const response of rotations.filter((r) => r.status === 200))
    expect((await refresh((await response.json()).refresh_token)).status).toBe(400);
});

test('rotation racing revocation and code redemption racing logout cannot revive authority', async () => {
  const { issuer, login, grant, fields, post, exchange, issue, refresh } = f;
  const person = await login();
  const issued = await issue(person.cookie);
  const [rotation, revocation] = await Promise.all([
    refresh(issued.refresh_token),
    post('/revoke', await fields({ token: issued.refresh_token, token_type_hint: 'refresh_token' })),
  ]);
  expect(revocation.status).toBe(200);
  expect([200, 400]).toContain(rotation.status);
  if (rotation.status === 200) expect((await refresh((await rotation.json()).refresh_token)).status).toBe(400);

  const other = await login();
  const hint = await issue(other.cookie);
  const pending = await grant(other.cookie);
  const [redemption, logout] = await Promise.all([
    exchange(pending.code, pending.verifier),
    post('/logout', new URLSearchParams({ id_token_hint: hint.id_token, client_id: WEBSITE_CLIENT_ID }), {
      cookie: other.cookie,
    }),
  ]);
  expect(logout.status).toBe(200);
  expect([200, 400]).toContain(redemption.status);
  if (redemption.status === 200) expect((await refresh((await redemption.json()).refresh_token)).status).toBe(400);
  expect((await fetch(`${issuer}/session`, { headers: { cookie: other.cookie } })).status).toBe(401);
});

test('Vault exchanges its own code for an account identity without Website or API authority', async () => {
  const client = VAULT_WEB_CLIENT_ID;
  const origin = 'https://vault.rezics.test';
  const callback = `${origin}/auth/callback`;
  const vault = await generateKeyPair('ES256', { extractable: true });
  const publicJwks = {
    keys: [{ ...(await exportJWK(vault.publicKey)), kid: 'vault', alg: 'ES256', use: 'sig' }],
  } as PublicJwks;
  await f.service.internal.registerVaultClient({ origin, publicJwks });
  await expect(f.service.internal.registerClient({ clientId: client, firstParty: true, scopes: [] })).rejects.toThrow();
  const { cookie, id } = await f.login();
  const params = { client_id: client, redirect_uri: callback, scope: 'openid', resource: null };
  try {
    await f.restart({ vault: true, website: false });
    const discovery = await (await fetch(`${f.issuer}/.well-known/openid-configuration`)).json();
    expect(discovery.scopes_supported).toEqual(['openid']);
    expect(discovery.grant_types_supported).toEqual(['authorization_code']);
    expect((await f.authorization(cookie).response()).status).toBe(400);
    for (const change of [
      { redirect_uri: f.callback },
      { scope: 'openid offline_access' },
      { resource: audience },
      { nonce: null },
    ])
      expect((await f.authorization(cookie, { ...params, ...change }).response()).status).toBe(400);

    const request = f.authorization(cookie, params);
    const granted = await request.response();
    expect(granted.status).toBe(302);
    const location = new URL(granted.headers.get('location')!);
    expect(location.origin + location.pathname).toBe(callback);
    expect(location.searchParams.get('state')).toBe(request.url.searchParams.get('state'));
    const code = location.searchParams.get('code')!;
    expect(code).toBeTruthy();
    const body = async (key = vault.privateKey) => {
      const fields = await f.fields(
        {
          client_id: client,
          grant_type: 'authorization_code',
          code,
          redirect_uri: callback,
          code_verifier: request.verifier,
        },
        f.assertion({ iss: client, sub: client }, key, 'vault'),
      );
      fields.delete('resource');
      return fields;
    };
    expect((await f.post('/token', await body(f.clientKey.privateKey))).status).toBe(401);
    const response = await f.post('/token', await body());
    expect(response.status).toBe(200);
    const tokens = await response.json();
    expect(tokens.scope).toBe('openid');
    expect(tokens).not.toHaveProperty('refresh_token');
    const keys = createLocalJWKSet(await (await fetch(discovery.jwks_uri)).json());
    const { payload } = await jwtVerify(tokens.id_token, keys, {
      algorithms: ['ES256'],
      issuer: f.issuer,
      audience: client,
    });
    expect(payload).toMatchObject({ sub: id, nonce: request.url.searchParams.get('nonce') });
    expect((await f.post('/token', await body())).status).toBe(400);
    const consent = await f.pool.query('SELECT scopes FROM auth_consent WHERE account_id=$1 AND client_id=$2', [
      id,
      client,
    ]);
    expect(consent.rows).toEqual([{ scopes: ['openid'] }]);

    const check = (session: unknown, key = f.vaultSessionSecret) =>
      fetch(f.issuer + '/internal/vault/session', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ account: id, session }),
      });
    expect(typeof payload.sid).toBe('string');
    expect((await check(payload.sid, 'invalid')).status).toBe(401);
    expect((await check(payload.sid)).status).toBe(204);
    await f.pool.query('DELETE FROM session WHERE id=$1', [payload.sid]);
    expect((await check(payload.sid)).status).toBe(403);

    await f.restart({ vault: false, website: true });
    expect((await check(payload.sid)).status).toBe(404);
    expect((await f.authorization(cookie, params).response()).status).toBe(400);
  } finally {
    await f.restart();
  }
});

test('the chooser swaps retained logins without issuing sessions or reviving a revoked selection', async () => {
  const alice = await f.login();
  const bob = await f.login();
  const east = { name: 'Alex Chen', preferred_username: 'alex-east' };
  const west = { name: 'Alex Chen', preferred_username: 'alex-west' };
  labels.set(alice.id, east);
  labels.set(bob.id, west);
  const choose = (cookie: string, action: string, current?: string, target?: string) =>
    fetch(f.issuer + '/signin/accounts', {
      method: 'POST',
      headers: { origin: f.issuer, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ action, current, target }),
    });
  const cookies = (response: Response) =>
    response.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
  const first = await (await choose(alice.cookie, 'list')).json();
  expect(first.account).toBe(alice.id);
  expect(first.profile).toEqual(east);
  expect(first.others).toEqual([]);
  const retained = await choose(alice.cookie, 'add', first.current);
  expect(retained.status).toBe(200);
  const saved = retained.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith('rezics-accounts='))!
    .split(';')[0];
  const switched = bob.cookie + '; ' + saved;
  const list = await (await choose(switched, 'list')).json();
  expect(list.account).toBe(bob.id);
  expect(list.profile).toEqual(west);
  expect(list.others).toEqual([
    { account_id: alice.id, email: alice.id + '@example.test', id: first.current, profile: east },
  ]);
  expect((await choose(switched, 'select', first.current, first.current)).status).toBe(409);
  const selected = await choose(switched, 'select', list.current, first.current);
  expect(selected.status).toBe(200);
  const active = cookies(selected);
  expect(await (await choose(active, 'list')).json()).toEqual({
    current: first.current,
    account: alice.id,
    profile: east,
    others: [{ id: list.current, account_id: bob.id, profile: west, email: bob.id + '@example.test' }],
  });
  expect((await choose(active, 'forget', first.current, list.current)).status).toBe(200);
  expect((await choose(active, 'select', first.current, list.current)).status).toBe(409);
  expect((await (await choose(active, 'list')).json()).others).toEqual([]);
});

test('sign out everywhere retires only the reviewed account and its Website refresh authority', async () => {
  const security = managementOperationProfile('security');
  await f.service.internal.registerClient({ clientId: security.client_id, firstParty: true, scopes: security.scope });
  const owner = await f.login();
  const active = await f.sessionCookie(owner.id, security);
  const other = await f.login();
  const prior = await f.issue(owner.cookie);
  const current = await f.issue(active);
  const separate = await f.issue(other.cookie);
  const epoch = f.accounts.get(owner.id)!.authnEpoch;
  const revoke = (session: unknown) =>
    fetch(f.issuer + '/sessions/revoke-all', {
      method: 'POST',
      headers: { origin: f.issuer, cookie: active, 'content-type': 'application/json' },
      body: JSON.stringify({ current_session_id: session }),
    });
  expect((await revoke(decodeJwt(prior.id_token).sid)).status).toBe(409);
  expect(f.accounts.get(owner.id)!.authnEpoch).toBe(epoch);
  const result = await revoke(decodeJwt(current.id_token).sid);
  expect(result.status).toBe(200);
  expect(result.headers.getSetCookie().some((cookie) => /Max-Age=0/i.test(cookie))).toBe(true);
  expect(f.accounts.get(owner.id)!.authnEpoch).toBeGreaterThan(epoch);
  expect((await f.pool.query('SELECT id FROM session WHERE "userId"=$1', [owner.id])).rowCount).toBe(0);
  expect((await f.refresh(current.refresh_token)).status).toBe(400);
  expect((await f.refresh(prior.refresh_token)).status).toBe(400);
  expect((await f.refresh(separate.refresh_token)).status).toBe(200);
});

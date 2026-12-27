import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import type { AccessAccount } from '../src/index.ts';
import { createWebsiteIssuer, mediaActions, audience, type WebsiteIssuer } from './support/website-issuer.ts';

let accessFailureAt = Infinity;
let accessReads = 0;
let f: WebsiteIssuer;
beforeAll(async () => {
  f = await createWebsiteIssuer({
    max: 1,
    siteActions: mediaActions,
    beforeRead() {
      if (++accessReads >= accessFailureAt) throw new Error('Access unavailable: private detail');
    },
  });
}, 30_000);
afterAll(async () => f?.close());

async function refused(response: Response, code: string, status = 400) {
  expect(response.status).toBe(status);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.has('location')).toBe(false);
  expect(await response.json()).toEqual({ error: code });
}
const refreshFields = (token = 'unknown') => f.fields({ grant_type: 'refresh_token', refresh_token: token });

test('malformed token requests return invalid_request with no details', async () => {
  const { callback, fields, post } = f;
  for (const change of [
    (body: URLSearchParams) => body.append('resource', audience),
    (body: URLSearchParams) => body.set('unknown', 'private'),
    (body: URLSearchParams) => body.set('refresh_token', 'x'.repeat(8193)),
    (body: URLSearchParams) => body.set('client_assertion', 'x'.repeat(17000)),
    (body: URLSearchParams) => body.delete('grant_type'),
    (body: URLSearchParams) => body.delete('refresh_token'),
    (body: URLSearchParams) => body.delete('resource'),
  ]) {
    const body = await refreshFields();
    change(body);
    await refused(await post('/token', body), 'invalid_request');
  }
  await refused(await post('/token', await refreshFields(), { 'content-type': 'text/plain' }), 'invalid_request');
  for (const name of ['code', 'redirect_uri', 'code_verifier']) {
    const body = await fields({
      grant_type: 'authorization_code',
      code: 'unknown',
      redirect_uri: callback,
      code_verifier: randomBytes(48).toString('base64url'),
    });
    body.delete(name);
    await refused(await post('/token', body), 'invalid_request');
  }
});

test('failed and replayed client authentication returns 401 invalid_client', async () => {
  const { callback, login, grant, fields, post } = f;
  for (const change of [
    (body: URLSearchParams) => body.delete('client_assertion'),
    (body: URLSearchParams) => body.set('client_assertion', 'private.invalid.assertion'),
    (body: URLSearchParams) => body.set('client_assertion_type', 'wrong'),
    (body: URLSearchParams) => body.set('client_id', 'unknown'),
  ]) {
    const body = await refreshFields();
    change(body);
    await refused(await post('/token', body), 'invalid_client', 401);
  }
  const { cookie } = await login();
  const code = await grant(cookie);
  const body = await fields({
    grant_type: 'authorization_code',
    code: code.code,
    code_verifier: code.verifier,
    redirect_uri: callback,
  });
  expect((await post('/token', body)).status).toBe(200);
  await refused(await post('/token', body), 'invalid_client', 401);
});

test('unknown, expired, revoked and rotated refresh grants return invalid_grant', async () => {
  const { pool, login, issue, refresh } = f;
  await refused(await refresh('unknown'), 'invalid_grant');
  const { cookie } = await login();
  const expired = await issue(cookie);
  await pool.query('UPDATE "oauthRefreshToken" SET "expiresAt"=now()-interval \'1 second\' WHERE token=$1', [
    createHash('sha256').update(expired.refresh_token).digest('base64url'),
  ]);
  await refused(await refresh(expired.refresh_token), 'invalid_grant');
  const issued = await issue(cookie);
  const rotation = await refresh(issued.refresh_token);
  expect(rotation.status).toBe(200);
  const rotated = await rotation.json();
  await refused(await refresh(issued.refresh_token), 'invalid_grant');
  await refused(await refresh(rotated.refresh_token), 'invalid_grant');
});

test('unknown, expired, replayed, PKCE and redirect-mismatched codes return invalid_grant', async () => {
  const { callback, pool, login, grant, fields, post, exchange } = f;
  await refused(await exchange('unknown', randomBytes(48).toString('base64url')), 'invalid_grant');
  const { cookie } = await login();
  const expired = await grant(cookie);
  await pool.query('UPDATE verification SET "expiresAt"=now()-interval \'1 second\' WHERE identifier=$1', [
    createHash('sha256').update(expired.code).digest('base64url'),
  ]);
  await refused(await exchange(expired.code, expired.verifier), 'invalid_grant');
  const badPkce = await grant(cookie);
  await refused(await exchange(badPkce.code, randomBytes(48).toString('base64url')), 'invalid_grant');
  const mismatch = await grant(cookie);
  await refused(
    await post(
      '/token',
      await fields({
        grant_type: 'authorization_code',
        code: mismatch.code,
        code_verifier: mismatch.verifier,
        redirect_uri: `${callback}/wrong`,
      }),
    ),
    'invalid_grant',
  );
  const code = await grant(cookie);
  const redeemed = await exchange(code.code, code.verifier);
  expect(redeemed.status).toBe(200);
  // Only reuse with the original PKCE proof can revoke the family, even after rotation.
  await refused(await exchange(code.code, randomBytes(48).toString('base64url')), 'invalid_grant');
  const rotated = await f.refresh((await redeemed.json()).refresh_token);
  expect(rotated.status).toBe(200);
  await refused(await exchange(code.code, code.verifier), 'invalid_grant');
  await refused(await f.refresh((await rotated.json()).refresh_token), 'invalid_grant');
});

test('Access-invalidated accounts return invalid_grant', async () => {
  const { accounts, login, issue, refresh } = f;
  for (const change of [
    (account: AccessAccount) => account.authnEpoch++,
    (account: AccessAccount) => account.authnEpoch--,
    (account: AccessAccount) => (account.fenced = true),
    (account: AccessAccount) => (account.state = 'pending'),
  ]) {
    const { id, cookie } = await login();
    const issued = await issue(cookie);
    change(accounts.get(id)!);
    await refused(await refresh(issued.refresh_token), 'invalid_grant');
  }
});

test('unsupported grants, expanded scopes and other resources have distinct refusal codes', async () => {
  const { login, post, issue, token } = f;
  await refused(await token({ grant_type: 'client_credentials' }), 'unsupported_grant_type');
  const { cookie } = await login();
  const issued = await issue(cookie);
  // Narrow once. A refused expansion cannot consume the surviving grant.
  const response = await token({
    grant_type: 'refresh_token',
    refresh_token: issued.refresh_token,
    scope: 'openid offline_access media:read',
  });
  expect(response.status).toBe(200);
  const narrowed = await response.json();
  for (const scope of ['unknown:action', 'media:create']) {
    await refused(
      await token({ grant_type: 'refresh_token', refresh_token: narrowed.refresh_token, scope }),
      'invalid_scope',
    );
  }
  const body = await refreshFields(narrowed.refresh_token);
  body.set('resource', `${audience}/`);
  await refused(await post('/token', body), 'invalid_target');
  expect((await f.refresh(narrowed.refresh_token)).status).toBe(200);
});

test('database and Access failures during refresh return 503 without private details', async () => {
  const { pool, login, issue, refresh } = f;
  const { cookie } = await login();
  const issued = await issue(cookie);
  const query = spyOn(pool, 'query').mockImplementationOnce(() => {
    throw new Error('Database private detail');
  });
  try {
    await refused(await refresh(issued.refresh_token), 'temporarily_unavailable', 503);
  } finally {
    query.mockRestore();
  }
  // Both preflight and native issuance rechecks must keep transient failures 5xx.
  for (const reads of [1, 2]) {
    accessFailureAt = accessReads + reads;
    try {
      await refused(await refresh(issued.refresh_token), 'temporarily_unavailable', 503);
    } finally {
      accessFailureAt = Infinity;
    }
  }
});

test('a database issuance exception returns 503 and never a protocol refusal', async () => {
  const { pool, login, issue, refresh } = f;
  const { cookie } = await login();
  const issued = await issue(cookie);
  await pool.query(`CREATE FUNCTION fail_website_issuance() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'private issuance database detail'; END $$`);
  await pool.query(`CREATE TRIGGER fail_website_issuance BEFORE INSERT ON "oauthRefreshToken"
    FOR EACH ROW EXECUTE FUNCTION fail_website_issuance()`);
  try {
    await refused(await refresh(issued.refresh_token), 'temporarily_unavailable', 503);
  } finally {
    await pool.query('DROP TRIGGER fail_website_issuance ON "oauthRefreshToken"');
    await pool.query('DROP FUNCTION fail_website_issuance()');
  }
});

test('a request reader failure returns 503 and non-token dependency failures do too', async () => {
  const { issuer, pool, service } = f;
  const response = await service.handler(
    new Request(`${issuer}/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new ReadableStream({
        pull() {
          throw new Error('private reader failure');
        },
      }),
    }),
  );
  await refused(response, 'temporarily_unavailable', 503);
  const query = spyOn(pool, 'query').mockImplementationOnce(() => {
    throw new Error('private database failure');
  });
  try {
    await refused(await service.handler(new Request(`${issuer}/logout`)), 'temporarily_unavailable', 503);
  } finally {
    query.mockRestore();
  }
});

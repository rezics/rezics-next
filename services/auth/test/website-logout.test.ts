import { afterAll, beforeAll, expect, test } from 'bun:test';
import { WEBSITE_CLIENT_ID as clientId } from '../src/index.ts';
import { createWebsiteIssuer, type WebsiteIssuer } from './support/website-issuer.ts';

const people = ['00000000-0000-7000-8000-123400000081', '00000000-0000-7000-8000-123400000082'];
let f: WebsiteIssuer;
beforeAll(async () => {
  f = await createWebsiteIssuer();
}, 30_000);
afterAll(async () => f?.close());

function logout(fields: Record<string, string>) {
  const url = new URL(`${f.issuer}/logout`);
  url.search = new URLSearchParams(fields).toString();
  return url;
}

async function sessionStatus(cookie: string) {
  return (await fetch(`${f.issuer}/session`, { headers: { cookie } })).status;
}

async function nativeSessions(accountId: string) {
  return Number((await f.pool.query('SELECT count(*) FROM session WHERE "userId"=$1', [accountId])).rows[0].count);
}

test('revocation and RP-initiated logout end real Auth authority and redirect only to registered URIs', async () => {
  const { issuer, accounts, invalidations, login, grant, post, exchange, issue, refresh } = f;
  const [first, second] = people as [string, string];
  const { cookie: firstCookie } = await login(first);
  const { cookie: secondCookie } = await login(second);
  const { code, verifier, url: authorize } = await grant(firstCookie);
  const exchangeResponse = await exchange(code, verifier);
  expect(exchangeResponse.status).toBe(200);
  const issued = await exchangeResponse.json();
  const other = await issue(secondCookie);
  const initialEpoch = accounts.get(first)!.authnEpoch;

  // RFC 7009 revocation runs the Access floor before success and ends the family.
  const revoke = await post('/revoke', await f.fields({ token: issued.refresh_token }));
  expect(revoke.status).toBe(200);
  expect(invalidations).toEqual([first]);
  const revokedEpoch = accounts.get(first)!.authnEpoch;
  expect(revokedEpoch).toBe(initialEpoch + 1);
  expect((await refresh(issued.refresh_token)).status).toBe(400);
  // The raised floor already denies the old session's authority.
  expect(await sessionStatus(firstCookie)).toBe(401);

  // A different person's hint, or none, never ends the current session silently.
  for (const fields of [
    { id_token_hint: issued.id_token, post_logout_redirect_uri: `${issuer}/`, state: 'cross' },
    { client_id: clientId, post_logout_redirect_uri: `${issuer}/` },
  ]) {
    const response = await fetch(logout(fields), { headers: { cookie: secondCookie }, redirect: 'manual' });
    expect(response.status).toBe(400);
    expect(response.headers.get('location')).toBeNull();
  }
  expect(await sessionStatus(secondCookie)).toBe(200);
  // Forged hints and unregistered redirects are refused without redirecting.
  const forged = `${issued.id_token.slice(0, -4)}AAAA`;
  for (const fields of [
    { id_token_hint: forged, post_logout_redirect_uri: `${issuer}/` },
    { id_token_hint: issued.id_token, post_logout_redirect_uri: 'https://elsewhere.test/' },
    { id_token_hint: other.id_token, client_id: 'login', post_logout_redirect_uri: `${issuer}/` },
  ]) {
    const response = await fetch(logout(fields), { headers: { cookie: firstCookie }, redirect: 'manual' });
    expect(response.status).toBe(400);
    expect(response.headers.get('location')).toBeNull();
  }
  // Refused requests end no native session.
  expect(await nativeSessions(first)).toBe(1);
  expect(await nativeSessions(second)).toBe(1);

  // A matching hint ends the real Better Auth session, echoing state only to the
  // exactly registered URI, and clears the issuer session cookie.
  const ended = await fetch(
    logout({
      id_token_hint: issued.id_token,
      client_id: clientId,
      post_logout_redirect_uri: `${issuer}/`,
      state: 'done',
    }),
    { headers: { cookie: firstCookie }, redirect: 'manual' },
  );
  expect(ended.status).toBe(302);
  expect(ended.headers.get('location')).toBe(`${issuer}/?state=done`);
  expect(ended.headers.getSetCookie().some((value) => /session_token=;.*Max-Age=0/.test(value))).toBe(true);
  // Revocation already retired this session's epoch. Logout deletes the native session at that floor.
  expect(invalidations).toEqual([first]);
  expect(accounts.get(first)!.authnEpoch).toBe(revokedEpoch);
  expect(await nativeSessions(first)).toBe(0);
  // The old issuer session cannot be silently reused for a new code.
  const again = await fetch(authorize, { headers: { cookie: firstCookie }, redirect: 'manual' });
  expect(again.headers.get('location')?.startsWith('/login?')).toBe(true);
  expect(new URL(again.headers.get('location')!, issuer).searchParams.has('code')).toBe(false);
  expect(await sessionStatus(secondCookie)).toBe(200);
  expect(await nativeSessions(second)).toBe(1);
}, 30000);

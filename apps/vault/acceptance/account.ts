// Run in a disposable Bun process after building Vault Web. No network or development credentials.
import assert from 'node:assert/strict';
import { vaultId } from '@rezics/browser-contract/workspace';
import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
const issuer = 'https://auth.example.org';
const origin = 'https://vault.example.org';
const sync = 'https://sync.example.org';
const account = randomUUID();
const access = 'http://platform:8080';
const sessionOrigin = 'http://account-api:8083';
const sid = randomUUID();
const issuerKeys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const clientKey = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
const secret = () => randomBytes(32).toString('base64url');
const relay = secret(),
  sessionKey = secret(),
  accessKey = secret();
Object.assign(process.env, {
  AUTH_ISSUER: issuer,
  VAULT_ORIGIN: origin,
  VAULT_SYNC_ORIGIN: sync,
  VAULT_CLIENT_KEY: JSON.stringify({ ...clientKey, kid: 'client' }),
  VAULT_PAIRING_SECRET: relay,
  VAULT_ACCESS_ORIGIN: access,
  VAULT_ACCESS_SECRET: accessKey,
  VAULT_SESSION_ORIGIN: sessionOrigin,
  VAULT_SESSION_SECRET: sessionKey,
});
const review = crypto.randomUUID(),
  handoff = crypto.randomUUID(),
  deadline = new Date(Date.now() + 60000).toISOString();
let protectedLogin = false;
let grant = '',
  nonce = '',
  live = true,
  disconnects = 0,
  approvals = 0;
const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url');
globalThis.fetch = Object.assign(
  async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    switch (req.url) {
      case issuer + '/.well-known/openid-configuration':
        return Response.json({
          issuer,
          authorization_endpoint: issuer + '/authorize',
          token_endpoint: issuer + '/token',
          jwks_uri: issuer + '/jwks',
        });
      case issuer + '/jwks':
        return Response.json({
          keys: [{ ...issuerKeys.publicKey.export({ format: 'jwk' }), kid: 'issuer', alg: 'ES256', use: 'sig' }],
        });
      case issuer + '/token': {
        const body = new URLSearchParams(await req.text());
        assert.equal(body.get('redirect_uri'), origin + '/auth/callback');
        assert.ok(body.get('client_assertion') && body.get('code_verifier'));
        const now = Math.floor(Date.now() / 1000);
        const data =
          encode({ alg: 'ES256', kid: 'issuer' }) +
          '.' +
          encode({ iss: issuer, aud: 'rezics-vault-web', sub: account, sid, nonce, iat: now, exp: now + 300 });
        const signature = sign('sha256', Buffer.from(data), { key: issuerKeys.privateKey, dsaEncoding: 'ieee-p1363' });
        return Response.json({
          id_token: data + '.' + signature.toString('base64url'),
          access_token: secret(),
          token_type: 'Bearer',
        });
      }
      case sessionOrigin + '/internal/vault/session':
        assert.equal(req.headers.get('authorization'), 'Bearer ' + sessionKey);
        const sessionBody = (await req.json()) as { code?: string; review?: string };
        assert.deepEqual(
          sessionBody,
          sessionBody.code
            ? {
                account,
                session: sid,
                code: 'ABCD0123EFFF',
                callback: origin + '/auth/callback',
                generation: grant,
                ...(sessionBody.review ? { review } : {}),
              }
            : { account, session: sid },
        );
        if (protectedLogin && sessionBody.code) {
          if (!sessionBody.review) return Response.json({ review }, { status: 202 });
          return new Response(null, {
            status: 204,
            headers: { 'X-Vault-Handoff': handoff, 'X-Vault-Deadline': deadline },
          });
        }
        return new Response(null, { status: live ? 204 : 403 });
      case sync + '/v1/login/disconnect':
        assert.equal(req.headers.get('authorization'), 'Bearer ' + relay);
        assert.deepEqual(await req.json(), { account, generation: grant, session: sid });
        disconnects++;
        return Response.json({ signedOut: true });
      case access + '/internal/vault/access':
        assert.equal(req.headers.get('authorization'), 'Bearer ' + accessKey);
        assert.deepEqual(await req.json(), { account });
        return grant ? Response.json({ generation: grant }) : new Response(null, { status: 403 });
      case sync + '/v1/login/approve':
        assert.equal(req.headers.get('authorization'), 'Bearer ' + relay);
        assert.deepEqual(await req.json(), {
          account,
          code: 'ABCD0123EFFF',
          generation: grant,
          session: sid,
          ...(protectedLogin ? { handoff, deadline } : {}),
        });
        approvals++;
        return Response.json({ approved: true });
      default:
        throw Error('Unexpected request');
    }
  },
  { preconnect: fetch.preconnect },
) as typeof fetch;
const { handle } = await import('../host/server.ts');
const visit = (path: string, cookie = '', body?: URLSearchParams) =>
  handle(new Request(origin + path, { headers: { cookie, origin }, ...(body ? { method: 'POST', body } : {}) }));
const cookie = (response: Response) => response.headers.getSetCookie()[0]!.split(';')[0]!;
async function login() {
  const start = await visit('/auth/vault');
  const auth = new URL(start.headers.get('location')!);
  assert.equal(auth.origin, issuer);
  assert.equal(auth.searchParams.get('scope'), 'openid');
  nonce = auth.searchParams.get('nonce')!;
  const path = '/auth/callback?code=granted&state=' + auth.searchParams.get('state');
  const result = await visit(path, cookie(start));
  assert.equal((await visit(path, cookie(start))).status, 400);
  return result;
}
// The sign-in and closed-beta notices must render before a session exists.
const style = await (await visit('/auth/style.css')).text();
const font = /url\(\.\/([^)]*\.woff2)\)/.exec(style);
assert.ok(font);
assert.equal((await visit('/auth/' + font[1])).status, 200);
assert.equal((await visit('/auth/missing.woff2')).status, 404);
assert.equal((await login()).status, 403);
grant = secret();
// A live issuer login can outlast Vault Web. A silent OIDC round trip
// verifies the exact subject and cannot approve a device or undo sign-out.
const resume = (subject: string, cookie = '', id = vaultId) =>
  handle(
    new Request(origin + '/auth/session', {
      method: 'POST',
      body: new URLSearchParams({ account: subject }),
      headers: { cookie, origin: 'chrome-extension://' + id },
    }),
  );
assert.equal((await resume(account, '', 'other')).status, 403);
assert.equal((await resume(account, '__Host-vault-signed-out=1')).status, 403);
for (const subject of [randomUUID(), account]) {
  const start = await resume(subject);
  const url = new URL(start.headers.get('location')!);
  assert.equal(url.origin, issuer);
  assert.equal(url.searchParams.get('prompt'), 'none');
  nonce = url.searchParams.get('nonce')!;
  const result = await visit('/auth/callback?code=granted&state=' + url.searchParams.get('state'), cookie(start));
  if (subject !== account) assert.equal(result.status, 403);
  else {
    assert.equal(result.headers.get('location'), '/auth/session');
    assert.equal((await resume(randomUUID(), cookie(result))).status, 403);
    assert.equal((await resume(account, cookie(result))).headers.get('location'), '/auth/session');
  }
}
assert.equal(approvals, 0);
const signed = await login();
assert.equal(signed.headers.get('location'), '/auth/vault');
const session = cookie(signed);
const form = await visit('/auth/vault', session);
const html = await form.text();
assert.ok(html.includes('<title>Connect a device · REZICS Vault</title>'));
assert.ok(html.includes(account) && !html.includes(relay) && !html.includes(sid));
const body = new URLSearchParams({ code: 'abcd 0123-Efff' });
assert.equal((await visit('/auth/vault', session, body)).status, 403);
body.set('csrf_token', /name="csrf_token" value="([^"]+)"/.exec(html)![1]!);
assert.equal((await visit('/auth/vault', session, body)).status, 200);
assert.equal(approvals, 1);
assert.equal((await visit('/auth/session')).status, 403);
const viewer = await visit('/auth/session', session);
assert.match(viewer.headers.get('cache-control')!, /no-store/);
assert.deepEqual(await viewer.json(), { account, csrf: body.get('csrf_token') });
const approved = await handle(
  new Request(origin + '/auth/vault', {
    method: 'POST',
    body,
    headers: { cookie: session, origin, accept: 'application/json' },
  }),
);
assert.deepEqual(await approved.json(), { approved: true });
assert.equal(approvals, 2);
const bundled = (id: string, subject: string) =>
  handle(
    new Request(origin + '/auth/vault', {
      method: 'POST',
      body: new URLSearchParams([...body.entries(), ['account', subject]]),
      headers: { cookie: session, origin: 'chrome-extension://' + id, accept: 'application/json' },
    }),
  );
assert.equal((await bundled(vaultId, 'another')).status, 403);
assert.equal((await bundled('untrusted', account)).status, 403);
assert.equal((await bundled(vaultId, account)).status, 200);
assert.equal((await visit('/', session)).status, 200);
// A stale grant invalidates the whole session. Check both entry points independently.
const otherSession = cookie(await login());
grant = secret();
assert.equal((await visit('/auth/session', otherSession)).status, 403);
assert.equal((await visit('/auth/vault', session, body)).status, 403);
assert.equal(approvals, 3);

// A protected session cannot approve a code before the exact issuer review or replay the callback.
protectedLogin = true;
const protectedBrowser = cookie(await login());
const protectedViewer = await (await visit('/auth/session', protectedBrowser)).json();
const decision = await visit(
  '/auth/vault',
  protectedBrowser,
  new URLSearchParams({ code: 'ABCD0123EFFF', csrf_token: protectedViewer.csrf }),
);
assert.equal(decision.headers.get('location'), issuer + '/vault-pair#' + review);
assert.equal((await visit('/auth/vault/confirmed?review=' + crypto.randomUUID(), protectedBrowser)).status, 403);
assert.equal(approvals, 3);
assert.equal((await visit('/auth/vault/confirmed?review=' + review, protectedBrowser)).status, 200);
assert.equal((await visit('/auth/vault/confirmed?review=' + review, protectedBrowser)).status, 403);
assert.equal(approvals, 4);
assert.equal(
  (await visit('/auth/continue?review=' + handoff, protectedBrowser)).headers.get('location'),
  '/#handoff=' + handoff,
);
protectedLogin = false;

// Different native login, stale tab and explicit product sign-out all retire old forms.
const fresh = cookie(await login());
assert.equal((await visit('/auth/vault', fresh, body)).status, 403);
assert.equal((await visit('/auth/sign-out', fresh, body)).status, 403);
assert.equal(disconnects, 0);
const { csrf } = (await (await visit('/auth/session', fresh)).json()) as { csrf: string };
const switchForm = new URLSearchParams({ csrf_token: csrf });
assert.equal((await visit('/auth/switch', fresh)).status, 200);
const switched = await visit('/auth/switch?pair=1', fresh, switchForm);
const choice = new URL(switched.headers.get('location')!);
assert.equal(choice.pathname, '/login');
assert.equal(choice.searchParams.get('prompt'), 'select_account');
assert.equal((await visit('/auth/session', fresh)).status, 403);
assert.equal(disconnects, 1);
const browser = cookie(await login());
const viewerNow = (await (await visit('/auth/session', browser)).json()) as { csrf: string };
const end = await visit('/auth/sign-out', browser, new URLSearchParams({ csrf_token: viewerNow.csrf }));
assert.ok((await end.text()).includes('<title>Signed out of Vault · REZICS Vault</title>'));
assert.equal(disconnects, 2);
const marker = end.headers
  .getSetCookie()
  .find((c) => c.startsWith('__Host-vault-signed-out=1'))!
  .split(';')[0];
assert.match(await (await visit('/', marker)).text(), /Sign in to Vault/);
assert.equal((await visit('/auth/session', browser)).status, 403);
const expired = cookie(await login());
live = false;
assert.equal((await visit('/auth/session', expired)).status, 400);
assert.equal((await login()).status, 400);
assert.equal(approvals, 4);

// Run in a disposable Bun process after building Vault Web. No network or development credentials.
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
const issuer = 'https://auth.example.org';
const origin = 'https://vault.example.org';
const sync = 'https://sync.example.org';
const account = randomUUID();
const access = 'http://platform:8080';
const issuerKeys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const clientKey = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
const secret = () => randomBytes(32).toString('base64url');
const relay = secret(),
  accessKey = secret();
Object.assign(process.env, {
  AUTH_ISSUER: issuer,
  VAULT_ORIGIN: origin,
  VAULT_SYNC_ORIGIN: sync,
  VAULT_CLIENT_KEY: JSON.stringify({ ...clientKey, kid: 'client' }),
  VAULT_PAIRING_SECRET: relay,
  VAULT_ACCESS_ORIGIN: access,
  VAULT_ACCESS_SECRET: accessKey,
});
let grant = '',
  nonce = '',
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
          encode({ iss: issuer, aud: 'rezics-vault-web', sub: account, nonce, iat: now, exp: now + 300 });
        const signature = sign('sha256', Buffer.from(data), { key: issuerKeys.privateKey, dsaEncoding: 'ieee-p1363' });
        return Response.json({
          id_token: data + '.' + signature.toString('base64url'),
          access_token: secret(),
          token_type: 'Bearer',
        });
      }
      case access + '/internal/vault/access':
        assert.equal(req.headers.get('authorization'), 'Bearer ' + accessKey);
        assert.deepEqual(await req.json(), { account });
        return grant ? Response.json({ generation: grant }) : new Response(null, { status: 403 });
      case sync + '/v1/login/approve':
        assert.equal(req.headers.get('authorization'), 'Bearer ' + relay);
        assert.deepEqual(await req.json(), { account, code: 'ABCD0123EFFF', generation: grant });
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
const cookie = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]!;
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
assert.equal((await login()).status, 403);
grant = secret();
const signed = await login();
assert.equal(signed.headers.get('location'), '/auth/vault');
const session = cookie(signed);
const form = await visit('/auth/vault', session);
const html = await form.text();
assert.ok(html.includes(account) && !html.includes(relay));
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
assert.equal((await visit('/', session)).status, 200);
// A stale grant invalidates the whole session. Check both entry points independently.
const otherSession = cookie(await login());
grant = secret();
assert.equal((await visit('/auth/session', otherSession)).status, 403);
assert.equal((await visit('/auth/vault', session, body)).status, 403);
assert.equal(approvals, 2);

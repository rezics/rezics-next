/** Official hosted entry point. The offline app and self-hosted Sync need no REZICS deployment. */
import { join } from 'node:path';
import * as oidc from 'openid-client';
import { pairingPage, accessPage } from './pairing.tsx';

function origin(name: string, internal = false) {
  const value = process.env[name];
  const url = new URL(value ?? '');
  if (url.origin !== value || !(url.protocol === 'https:' || (internal && value === 'http://platform:8080')))
    throw Error('Expected a bare origin for ' + name);
  return url.origin;
}

function secret(name: string) {
  const value = process.env[name];
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) throw Error('Invalid ' + name);
  return value;
}

const website = origin('VAULT_ORIGIN');
const sync = origin('VAULT_SYNC_ORIGIN');
const issuer = origin('AUTH_ISSUER');
const access = origin('VAULT_ACCESS_ORIGIN', true);
const accessSecret = secret('VAULT_ACCESS_SECRET');
const pairingSecret = secret('VAULT_PAIRING_SECRET');
if (accessSecret === pairingSecret || new Set([website, sync, issuer]).size !== 3)
  throw Error('Isolate Vault origins and keys');
const callback = website + '/auth/callback';
const jwk = JSON.parse(process.env.VAULT_CLIENT_KEY ?? '{}') as JsonWebKey & { kid?: string };
if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.d || !jwk.kid || (jwk.alg && jwk.alg !== 'ES256'))
  throw Error('Invalid VAULT_CLIENT_KEY');
const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
let provider: Promise<oidc.Configuration> | undefined;
function client() {
  return (provider ??= oidc
    .discovery(
      new URL(issuer),
      'rezics-vault-web',
      {
        token_endpoint_auth_method: 'private_key_jwt',
        token_endpoint_auth_signing_alg: 'ES256',
        id_token_signed_response_alg: 'ES256',
      },
      oidc.PrivateKeyJwt({ key, kid: jwk.kid }),
      {
        execute: [oidc.enableNonRepudiationChecks],
        timeout: 6,
      },
    )
    .catch((cause) => {
      provider = undefined;
      throw cause;
    }));
}

const dist = join(import.meta.dir, '../dist');
const html = (await Bun.file(join(dist, 'index.html')).text()).replace(
  '</head>',
  '<meta name="vault-sync" content="' + sync + '"></head>',
);
const assets = new Set([...new Bun.Glob('assets/*').scanSync({ cwd: dist })].map((file) => '/' + file));
const style = [...assets].find((file) => file.endsWith('.css') && html.includes(file.slice(1)));
if (!style) throw Error('Build the Vault Web app before serving');
const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};
const redirect = (location: string) => new Response(null, { status: 303, headers: { ...headers, location } });
const denied = () => new Response(null, { status: 403, headers });

// One process. Restarts require sign-in again, never device re-enrollment.
// Evict the oldest ephemeral records rather than retaining abandoned login attempts.
type Login = { verifier: string; nonce: string; state: string; pair: boolean };
type Session = { account: string; csrf: string; generation: string };
function records<T>(name: string, seconds: number) {
  const values = new Map<string, { expires: number; data: T }>();
  const cookie = '__Host-vault-' + name;
  const id = (request: Request) => new Bun.CookieMap(request.headers.get('cookie') ?? '').get(cookie) ?? '';
  return {
    read(request: Request, consume = false) {
      const token = id(request);
      const entry = values.get(token);
      if (!entry) return;
      if (consume || entry.expires <= Date.now()) values.delete(token);
      if (entry.expires > Date.now()) return entry.data;
    },
    set(response: Response, data: T) {
      if (values.size >= 4096) values.delete(values.keys().next().value!);
      const token = oidc.randomState();
      values.set(token, { expires: Date.now() + seconds * 1000, data });
      response.headers.append(
        'Set-Cookie',
        cookie + '=' + token + '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + seconds,
      );
      return response;
    },
  };
}
const logins = records<Login>('login', 600);
const sessions = records<Session>('session', 900);

async function login(pair: boolean, choose: boolean) {
  const verifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const url = oidc.buildAuthorizationUrl(await client(), {
    scope: 'openid',
    response_type: 'code',
    redirect_uri: callback,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
  });
  if (url.origin !== issuer) throw Error('Unexpected authorization origin');
  if (choose) {
    url.pathname = '/login';
    url.searchParams.set('prompt', 'select_account');
  }
  return logins.set(redirect(url.href), { verifier, state, nonce, pair });
}

function post(url: string, token: string, data: object) {
  return fetch(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(data),
  });
}

async function generation(account: string) {
  const response = await post(access + '/internal/vault/access', accessSecret, { account });
  if (response.status === 403) return;
  if (!response.ok) throw Error('Access unavailable');
  const { generation } = (await response.json()) as { generation?: string };
  if (!generation || typeof generation !== 'string' || generation.length > 512) throw Error('Invalid decision');
  return generation;
}

async function complete(request: Request, query: string) {
  const pending = logins.read(request, true);
  if (!pending) return accessPage(400);
  let account: string | undefined;
  const config = await client();
  try {
    const tokens = await oidc.authorizationCodeGrant(config, new URL(callback + query), {
      pkceCodeVerifier: pending.verifier,
      expectedState: pending.state,
      expectedNonce: pending.nonce,
      idTokenExpected: true,
    });
    account = tokens.claims()?.sub;
  } catch {
    return accessPage(400);
  }
  if (!account) return accessPage(400);
  sessions.read(request, true);
  const current = await generation(account);
  if (!current) return accessPage(403, pending.pair);
  const session = { account, generation: current, csrf: oidc.randomState() };
  return sessions.set(redirect(pending.pair ? '/auth/vault' : '/'), session);
}

async function pair(request: Request, session: Session) {
  const { account, csrf } = session;
  const page = (outcome: Parameters<typeof pairingPage>[0]['outcome']) =>
    pairingPage({ account, csrf, origin: sync, outcome });
  if (request.method === 'GET') return page('form');
  if (
    request.headers.get('origin') !== website ||
    request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded'
  )
    return denied();
  const values = new URLSearchParams(await request.text());
  if (values.getAll('csrf_token').length !== 1 || values.get('csrf_token') !== csrf) return denied();
  const raw = values.get('code') ?? '';
  if (values.getAll('code').length !== 1 || raw.length > 32 || !/^[0-9a-f](?:[ -]*[0-9a-f]){11}$/i.test(raw.trim()))
    return page({ status: 400, error: 'Enter the 12 characters shown in Vault.' });
  const code = raw.replace(/[ -]/g, '').toUpperCase();
  try {
    const response = await post(sync + '/v1/login/approve', pairingSecret, {
      account,
      code,
      generation: session.generation,
    });
    if (response.ok && ((await response.json()) as { approved?: boolean }).approved === true)
      return request.headers.get('accept') === 'application/json'
        ? Response.json({ approved: true }, { headers })
        : page('approved');
    if (response.status === 401) return accessPage(403, true);
    if (response.status === 403 || response.status === 410)
      return page({
        status: 400,
        error: 'Check the code in Vault. If it expired or was already used, request a new code.',
      });
  } catch {
    // An interrupted reply may follow a committed approval.
  }
  return page({
    status: 503,
    error: 'Could not confirm approval. Check Vault first, then retry if it is still waiting.',
  });
}

export async function handle(request: Request) {
  const { pathname: path, search, searchParams } = new URL(request.url);
  const pairing = path === '/auth/vault';
  const viewer = path === '/auth/session';
  if (request.method !== 'GET' && !(pairing && request.method === 'POST')) return new Response(null, { status: 405 });
  if (path === '/health') return new Response('ok');
  if (path === '/auth/style.css') return new Response(Bun.file(join(dist, style!)), { headers });
  if (path === '/auth/callback') return complete(request, search);
  if (path === '/auth/switch') return login(searchParams.get('pair') === '1', true);
  const shell = path === '/' || path === '/index.html';
  if (!shell && !pairing && !viewer && path !== '/sw.js' && !assets.has(path))
    return new Response(null, { status: 404 });
  const session = sessions.read(request);
  if (!session) {
    if (request.method === 'POST') return accessPage(400);
    return shell || pairing ? login(pairing, false) : denied();
  }
  // One grant decision per shell or pairing action. Cached static dependencies carry no account data.
  if ((shell || pairing || viewer) && (await generation(session.account)) !== session.generation) {
    sessions.read(request, true);
    return accessPage(403, pairing);
  }
  // Never embed account-specific tokens in the offline shell or service worker cache.
  if (viewer) return Response.json({ account: session.account, csrf: session.csrf }, { headers });
  if (pairing) return pair(request, session);
  if (shell)
    return new Response(html, {
      headers: {
        ...headers,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      },
    });
  return new Response(Bun.file(join(dist, path)), { headers });
}

if (import.meta.main)
  Bun.serve({
    port: 8080,
    hostname: '0.0.0.0',
    maxRequestBodySize: 4096,
    fetch: handle,
    error: () => accessPage(503),
  });

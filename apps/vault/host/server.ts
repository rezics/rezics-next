/** Official hosted entry point. The offline app and self-hosted Sync need no REZICS deployment. */
import { join } from 'node:path';
import { vaultId } from '@rezics/browser-contract/workspace';
import * as oidc from 'openid-client';
import { pairingPage, accessPage, accountPage } from './pairing.tsx';

function origin(name: string, internal?: string) {
  const value = process.env[name];
  const url = new URL(value ?? '');
  if (url.origin !== value || !(url.protocol === 'https:' || (!!internal && value === internal)))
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
const access = origin('VAULT_ACCESS_ORIGIN', 'http://platform:8080');
const sessionOrigin = origin('VAULT_SESSION_ORIGIN', 'http://account-api:8083');
const sessionSecret = secret('VAULT_SESSION_SECRET');
const accessSecret = secret('VAULT_ACCESS_SECRET');
const pairingSecret = secret('VAULT_PAIRING_SECRET');
if (new Set([sessionSecret, accessSecret, pairingSecret]).size !== 3 || new Set([website, sync, issuer]).size !== 3)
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
type Login = {
  verifier: string;
  nonce: string;
  state: string;
  pair: boolean;
  manage: boolean;
  handoff?: string;
  browserAccount?: string;
};
type Session = {
  account: string;
  csrf: string;
  generation: string;
  session: string;
  closing?: boolean;
  approval?: Promise<Response>;
  pending?: { review: string; code: string };
};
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
    clear(response: Response) {
      response.headers.append('Set-Cookie', cookie + '=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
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
const browserLogins = records<Login>('browser-login', 120);
const sessions = records<Session>('session', 900);
const signedOut = '__Host-vault-signed-out';
const loggedOut = (request: Request) => new Bun.CookieMap(request.headers.get('cookie') ?? '').get(signedOut) === '1';

function rememberLogout(response: Response, value: boolean) {
  // A preference only. Visiting Vault again must not silently undo a deliberate sign-out.
  response.headers.append(
    'Set-Cookie',
    signedOut + (value ? '=1' : '=') + '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + (value ? 2592000 : 0),
  );
}

async function login(pair: boolean, choose: boolean, manage = false, handoff?: string, browserAccount?: string) {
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
  if (browserAccount) url.searchParams.set('prompt', 'none');
  return (browserAccount ? browserLogins : logins).set(redirect(url.href), {
    verifier,
    state,
    nonce,
    pair,
    manage,
    handoff,
    browserAccount,
  });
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

async function live(account: string, session: string) {
  const response = await post(sessionOrigin + '/internal/vault/session', sessionSecret, { account, session });
  if (response.status === 403) return false;
  if (response.status !== 204) throw Error('Account unavailable');
  return true;
}

async function complete(request: Request, query: string) {
  // A late redirect must not consume another attempt or replace a signed-in browser.
  const state = new URLSearchParams(query).get('state');
  const attempts = browserLogins.read(request)?.state === state ? browserLogins : logins;
  if (sessions.read(request) || attempts.read(request)?.state !== state) return accessPage(400);
  const pending = attempts.read(request, true);
  if (!pending) return accessPage(400);
  let account: string | undefined;
  let sid: unknown;
  const config = await client();
  try {
    const tokens = await oidc.authorizationCodeGrant(config, new URL(callback + query), {
      pkceCodeVerifier: pending.verifier,
      expectedState: pending.state,
      expectedNonce: pending.nonce,
      idTokenExpected: true,
    });
    account = tokens.claims()?.sub;
    sid = tokens.claims()?.sid;
  } catch {
    return accessPage(400);
  }
  if (!account || typeof sid !== 'string' || !sid || sid.length > 256) return accessPage(400);
  if (pending.browserAccount && (account !== pending.browserAccount || loggedOut(request))) return denied();
  const [current, valid] = await Promise.all([generation(account), live(account, sid)]);
  if (!valid) return accessPage(400, pending.pair);
  if (!current) return accessPage(403, pending.pair);
  const session = { account, session: sid, generation: current, csrf: oidc.randomState() };
  const response = sessions.set(
    redirect(
      pending.browserAccount
        ? '/auth/session'
        : pending.handoff
          ? '/#handoff=' + pending.handoff
          : pending.pair
            ? '/auth/vault'
            : pending.manage
              ? '/auth/account'
              : '/',
    ),
    session,
  );
  rememberLogout(response, false);
  return response;
}

function approval({ account, session, generation }: Session) {
  return { account, session, generation };
}

async function submit(request: Request, session: Session, path: string, resumePair: boolean) {
  const origin = request.headers.get('origin');
  const bundled =
    origin === 'chrome-extension://' + vaultId &&
    path === '/auth/vault' &&
    request.headers.get('accept') === 'application/json';
  if (
    (origin !== website && !bundled) ||
    request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded'
  )
    return denied();
  const values = new URLSearchParams(await request.text());
  if (
    (bundled && (values.getAll('account').length !== 1 || values.get('account') !== session.account)) ||
    values.getAll('csrf_token').length !== 1 ||
    values.get('csrf_token') !== session.csrf ||
    sessions.read(request) !== session ||
    session.closing
  )
    return denied();
  if (path === '/auth/vault') {
    if (session.approval) return denied();
    session.approval = approve(request, session, values);
    try {
      return await session.approval;
    } finally {
      session.approval = undefined;
    }
  }
  // Stop admitting approvals before revoking pending tickets and connected devices.
  session.closing = true;
  try {
    await session.approval;
    const result = await post(sync + '/v1/login/disconnect', pairingSecret, approval(session));
    if (!result.ok || ((await result.json()) as { signedOut?: boolean }).signedOut !== true) return accessPage(503);
    sessions.read(request, true);
    logins.read(request, true);
    const response = path === '/auth/switch' ? await login(resumePair, true) : accountPage(issuer);
    if (path !== '/auth/switch') logins.clear(response);
    sessions.clear(response);
    rememberLogout(response, true);
    return response;
  } finally {
    session.closing = false;
  }
}

async function approve(request: Request, session: Session, values: URLSearchParams, review?: string) {
  const page = (outcome: Parameters<typeof pairingPage>[0]['outcome']) =>
    pairingPage({ account: session.account, csrf: session.csrf, origin: sync, outcome });
  const raw = values.get('code') ?? '';
  if (values.getAll('code').length !== 1 || raw.length > 32 || !/^[0-9a-f](?:[ -]*[0-9a-f]){11}$/i.test(raw.trim()))
    return page({ status: 400, error: 'Enter the 12 characters shown in Vault.' });
  const code = raw.replace(/[ -]/g, '').toUpperCase();
  try {
    const decision = await post(sessionOrigin + '/internal/vault/session', sessionSecret, {
      ...approval(session),
      code,
      review,
      callback,
    });
    if (session.closing || sessions.read(request) !== session) return denied();
    if (decision.status === 202 && !review) {
      const result = (await decision.json()) as { review: string };
      if (!/^[0-9a-f-]{36}$/.test(result.review)) return denied();
      session.pending = { review: result.review, code };
      const confirmation = issuer + '/vault-pair#' + result.review;
      return request.headers.get('accept') === 'application/json'
        ? Response.json({ confirmation }, { status: 202, headers })
        : redirect(confirmation);
    }
    if (decision.status !== 204) return decision.status === 403 ? denied() : accessPage(503, true);
    const handoff = decision.headers.get('X-Vault-Handoff');
    const deadline = decision.headers.get('X-Vault-Deadline');
    const response = await post(sync + '/v1/login/approve', pairingSecret, {
      ...(handoff && deadline && review ? { handoff, deadline } : {}),
      ...approval(session),
      code,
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
  if (path === '/auth/continue' && request.method === 'GET') {
    const review = searchParams.get('review');
    if (!review || !/^[0-9a-f-]{36}$/.test(review)) return denied();
    return sessions.read(request) ? redirect('/#handoff=' + review) : login(false, false, false, review);
  }
  const confirmed = path === '/auth/vault/confirmed';
  const pairing = path === '/auth/vault' || confirmed;
  const viewer = path === '/auth/session';
  // The bundled browser may have a live Account cookie after this site's
  // shorter session has expired. Reuse OIDC and keep approval a separate POST.
  if (viewer && request.method === 'POST') {
    if (
      request.headers.get('origin') !== 'chrome-extension://' + vaultId ||
      loggedOut(request) ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded'
    )
      return denied();
    const form = new URLSearchParams(await request.text());
    const subject = form.get('account');
    if (!subject || subject.length > 256 || form.size !== 1) return denied();
    const current = sessions.read(request);
    if (current) return current.account === subject && !current.closing ? redirect('/auth/session') : denied();
    return login(false, false, false, undefined, subject);
  }
  const choose = path === '/auth/switch';
  const account = path === '/auth/account';
  const logout = path === '/auth/sign-out';
  if (!(request.method === 'GET' && !logout) && !((pairing || choose || logout) && request.method === 'POST'))
    return new Response(null, { status: 405 });
  if (path === '/health') return new Response('ok');
  if (path === '/auth/vault.svg')
    return new Response(Bun.file(new URL(import.meta.resolve('@rezics/ui/brand/vault.svg'))), { headers });
  if (path === '/auth/style.css') return new Response(Bun.file(join(dist, style!)), { headers });
  // The shared stylesheet resolves its relative fonts beside this public alias.
  if (path.startsWith('/auth/') && path.endsWith('.woff2')) {
    const asset = '/assets/' + path.slice('/auth/'.length);
    if (assets.has(asset)) return new Response(Bun.file(join(dist, asset)), { headers });
  }
  if (path === '/auth/callback') return complete(request, search);
  const resumePair = searchParams.get('pair') === '1';
  const shell = path === '/' || path === '/index.html';
  if (!shell && !pairing && !viewer && !choose && !account && !logout && path !== '/sw.js' && !assets.has(path))
    return new Response(null, { status: 404 });
  const session = sessions.read(request);
  if (!session) {
    if (confirmed) return denied();
    if (request.method === 'POST') return accessPage(400);
    if (choose) return login(resumePair, true);
    if (!shell && !pairing && !account) return denied();
    if (loggedOut(request)) return accountPage(issuer, undefined, pairing);
    return login(pairing, false, account);
  }
  // Sign-out can still disconnect a login when Access or Account is unavailable.
  if (request.method === 'POST' && (logout || choose)) return submit(request, session, path, resumePair);
  if (shell || pairing || viewer || account || choose) {
    const [grant, valid] = await Promise.all([generation(session.account), live(session.account, session.session)]);
    if (session.closing || sessions.read(request) !== session) return denied();
    if (!valid || grant !== session.generation) {
      sessions.read(request, true);
      return accessPage(valid ? 403 : 400, pairing);
    }
  }
  if (account || choose) return accountPage(issuer, session, resumePair);
  // Never embed account-specific tokens in the offline shell or service worker cache.
  if (viewer) return Response.json({ account: session.account, csrf: session.csrf }, { headers });
  if (confirmed) {
    const pending = session.pending;
    if (request.method !== 'GET' || !pending || session.approval || searchParams.get('review') !== pending.review)
      return denied();
    session.pending = undefined;
    session.approval = approve(request, session, new URLSearchParams({ code: pending.code }), pending.review);
    try {
      return await session.approval;
    } finally {
      session.approval = undefined;
    }
  }
  if (pairing) {
    if (request.method === 'POST') return submit(request, session, path, false);
    return pairingPage({ account: session.account, csrf: session.csrf, origin: sync, outcome: 'form' });
  }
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

if (import.meta.main) {
  const server = Bun.serve({
    port: 8080,
    hostname: '0.0.0.0',
    maxRequestBodySize: 4096,
    fetch: handle,
    error: () => accessPage(503),
  });
  // Stop accepting requests and let in-flight sign-outs and callbacks finish.
  process.once('SIGTERM', () => void server.stop().then(() => process.exit(0)));
}

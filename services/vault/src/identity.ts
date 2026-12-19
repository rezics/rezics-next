import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Elysia } from 'elysia';
import * as oidc from 'openid-client';
import { Pool } from 'pg';
import { EncryptJWT, jwtDecrypt } from 'jose';
import { pairingForm, pairingResult } from './pairing-page.ts';

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4, statement_timeout: 5000 });
pool.on('error', () => console.error('Vault lost an idle pairing connection.'));
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const reject = (status = 403) => Response.json({ error: 'Pairing unavailable.' }, { status });
const { VAULT_WEBSITE, VAULT_PAIRING_SECRET, VAULT_ISSUER, VAULT_CLIENT_ID, VAULT_CLIENT_SECRET, VAULT_REDIRECT_URI } =
  process.env;
const deviceId = (req: Request) => req.headers.get('X-Vault-Device') ?? '';
const validDevice = (id: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);

export async function authenticate(request: Request) {
  const bearer = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '');
  const device = deviceId(request);
  if (!bearer || !validDevice(device)) return null;
  const { rows } = await pool.query<{ account: string; delegation: string | null; digest: string }>(
    `SELECT account,delegation,digest FROM vault_sessions WHERE digest=$1 AND device=$2 AND expires>now()`,
    [digest(bearer[1]!), device],
  );
  return rows[0] ? { ...rows[0], device } : null;
}

function website() {
  if (!VAULT_WEBSITE || !VAULT_PAIRING_SECRET || VAULT_PAIRING_SECRET.length < 43 || VAULT_ISSUER) return;
  const url = new URL(VAULT_WEBSITE);
  if (url.origin === VAULT_WEBSITE && (url.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(url.hostname)))
    return url;
}

async function approve(account: string, code: string) {
  const result = await pool.query(
    'UPDATE vault_pairing SET account=$1 WHERE challenge=$2 AND expires>now() AND account IS NULL',
    [account, digest(code)],
  );
  return result.rowCount === 1;
}

// A self-host can use an independent confidential OpenID client instead of the REZICS website.
let discovered: Promise<oidc.Configuration> | undefined;
function redirectUri() {
  const callback = new URL(VAULT_REDIRECT_URI ?? '');
  if (callback.protocol !== 'https:' || callback.href !== callback.origin + '/v1/login/callback')
    throw Error('Configure an HTTPS Vault callback.');
  return callback;
}

function provider() {
  if (
    !VAULT_ISSUER ||
    !VAULT_CLIENT_ID ||
    !VAULT_REDIRECT_URI ||
    !VAULT_CLIENT_SECRET ||
    VAULT_WEBSITE ||
    new URL(VAULT_ISSUER).protocol !== 'https:'
  )
    throw Error('Configure a single account provider.');
  redirectUri();
  return (discovered ??= oidc
    .discovery(
      new URL(VAULT_ISSUER),
      VAULT_CLIENT_ID,
      VAULT_CLIENT_SECRET,
      oidc.ClientSecretBasic(VAULT_CLIENT_SECRET),
      { execute: [oidc.enableNonRepudiationChecks] },
    )
    .catch((err) => {
      discovered = undefined;
      throw err;
    }));
}

function authorizationEndpoint(config: oidc.Configuration) {
  const endpoint = new URL(config.serverMetadata().authorization_endpoint ?? '');
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    !/^[a-z0-9.:[\]-]+$/.test(endpoint.host)
  )
    throw Error('Configure an HTTPS authorization endpoint.');
  return endpoint;
}

// Only the temporary browser handoff depends on the running API process. After a restart the
// original device can still pair using the same unexpired code and a new sign-in attempt.
const cookieKey = randomBytes(32);
function withCookie(response: Response, value = '') {
  response.headers.set(
    'Set-Cookie',
    '__Host-vault-pair=' + value + '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=' + (value ? 600 : 0),
  );
  return response;
}

async function cancel(ticket: string) {
  const deleted = await pool.query('DELETE FROM vault_pairing WHERE ticket=$1 AND account IS NULL', [ticket]);
  return deleted.rowCount ? pairingResult('canceled') : pairingResult('unavailable', 409);
}

async function browserApproval(request: Request, input: { code?: unknown; action?: unknown }) {
  try {
    const callback = redirectUri();
    if (request.headers.get('origin') !== callback.origin) return pairingResult('interrupted', 403);
    const raw = typeof input?.code === 'string' ? input.code.trim() : '';
    const code =
      raw.length <= 35 && /^[0-9a-f](?:[ -]*[0-9a-f]){11}$/i.test(raw) ? raw.replace(/[ -]/g, '').toUpperCase() : '';
    const canceling = input?.action === 'cancel';
    if (!code) {
      if (canceling) return pairingResult('closed');
      return pairingForm(authorizationEndpoint(await provider()), 'format');
    }
    // Pin the current ticket so a later request with the same displayed code stays independent.
    const {
      rows: [pair],
    } = await pool.query<{ ticket: string; expired: boolean; approved: boolean }>(
      'SELECT ticket,expires<=now() AS expired,account IS NOT NULL AS approved FROM vault_pairing WHERE challenge=$1',
      [digest(code)],
    );
    if (!pair) return pairingForm(authorizationEndpoint(await provider()), 'unknown');
    if (pair.expired) return pairingResult('unavailable', 410);
    if (pair.approved) return pairingResult('unavailable', 409);
    if (canceling) return await cancel(pair.ticket);
    const config = await provider();
    authorizationEndpoint(config);
    const verifier = oidc.randomPKCECodeVerifier(),
      state = oidc.randomState(),
      nonce = oidc.randomNonce();
    const url = oidc.buildAuthorizationUrl(config, {
      response_type: 'code',
      scope: 'openid',
      prompt: 'login',
      redirect_uri: callback.href,
      code_challenge_method: 'S256',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      state,
      nonce,
    });
    const handoff = await new EncryptJWT({ state, nonce, verifier, ticket: pair.ticket })
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setExpirationTime('10m')
      .encrypt(cookieKey);
    return withCookie(
      new Response(null, {
        status: 303,
        headers: { Location: url.href, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
      }),
      handoff,
    );
  } catch {
    return pairingResult('offline', 503);
  }
}

async function browserCallback(request: Request) {
  if (VAULT_WEBSITE) return reject(404);
  const cookie = /(?:^|;[ \t]*)__Host-vault-pair=([A-Za-z0-9._-]+)(?:;|$)/.exec(
    request.headers.get('cookie') ?? '',
  )?.[1];
  if (!cookie) return pairingResult('interrupted', 400);
  const handoff = await jwtDecrypt(cookie, cookieKey, {
    keyManagementAlgorithms: ['dir'],
    contentEncryptionAlgorithms: ['A256GCM'],
    requiredClaims: ['exp'],
  }).catch(() => null);
  if (!handoff) return withCookie(pairingResult('interrupted', 400));
  const { state, nonce, verifier, ticket } = handoff.payload;
  const query = new URL(request.url).searchParams;
  // A stale callback from another tab must not consume the current browser's handoff.
  if (
    typeof state !== 'string' ||
    typeof nonce !== 'string' ||
    typeof verifier !== 'string' ||
    typeof ticket !== 'string' ||
    query.getAll('state').length !== 1 ||
    query.get('state') !== state
  )
    return pairingResult('interrupted', 400);
  try {
    const url = redirectUri();
    url.search = query.toString();
    const tokens = await oidc.authorizationCodeGrant(await provider(), url, {
      expectedState: state,
      expectedNonce: nonce,
      pkceCodeVerifier: verifier,
      idTokenExpected: true,
    });
    const claims = tokens.claims();
    if (!claims?.sub) return withCookie(pairingResult('interrupted', 400));
    const result = await pool.query(
      'UPDATE vault_pairing SET account=$1 WHERE ticket=$2 AND expires>now() AND account IS NULL',
      [JSON.stringify([claims.iss, claims.sub]), ticket],
    );
    if (result.rowCount) return withCookie(pairingResult('approved'));
    const approved = await pool.query(
      'SELECT 1 FROM vault_pairing WHERE ticket=$1 AND account IS NOT NULL AND expires>now()',
      [ticket],
    );
    return withCookie(pairingResult('unavailable', approved.rowCount ? 409 : 410));
  } catch (error) {
    if (error instanceof oidc.AuthorizationResponseError && error.error === 'access_denied') {
      return withCookie(await cancel(ticket).catch(() => pairingResult('offline', 503)));
    }
    return withCookie(pairingResult('interrupted', 400));
  }
}

const start = async (request: Request) => {
  const device = deviceId(request);
  if (!validDevice(device)) return reject(400);
  const ticket = token(),
    code = randomBytes(6).toString('hex').toUpperCase();
  const site = website();
  let url: string;
  if (site) url = new URL('/auth/vault', site).href;
  else {
    authorizationEndpoint(await provider());
    url = new URL('/v1/login/approve', redirectUri()).href;
  }
  await pool.query('DELETE FROM vault_pairing WHERE expires<=now()');
  await pool.query('DELETE FROM vault_sessions WHERE expires<=now()');
  await pool.query('INSERT INTO vault_pairing (ticket,device,challenge) VALUES($1,$2,$3)', [
    digest(ticket),
    device,
    digest(code),
  ]);
  return { ticket, code, url };
};

export const identityRoutes = new Elysia({ name: 'vault-identity' })
  .post('/v1/login/start', ({ request }) => start(request))
  .post('/v1/login/approve', async ({ request, body }) => {
    const input = body as { code?: unknown; account?: unknown; action?: unknown };
    const site = website();
    if (site) {
      const auth = request.headers.get('authorization') ?? '';
      if (
        !timingSafeEqual(Buffer.from(digest(auth)), Buffer.from(digest('Bearer ' + VAULT_PAIRING_SECRET))) ||
        !input ||
        typeof input.account !== 'string' ||
        !input.account ||
        input.account.length > 512 ||
        typeof input.code !== 'string'
      )
        return reject();
      return (await approve(input.account, input.code)) ? { approved: true } : reject();
    }
    return browserApproval(request, input);
  })
  .get('/v1/login/approve', async () => {
    if (VAULT_WEBSITE) return reject(404);
    try {
      return pairingForm(authorizationEndpoint(await provider()));
    } catch {
      return pairingResult('offline', 503);
    }
  })
  .get('/v1/login/callback', ({ request }) => browserCallback(request))
  .post('/v1/login/finish', async ({ request, body }) => {
    const device = deviceId(request),
      ticket = (body as { ticket?: string })?.ticket;
    const delegation = (body as { delegation?: string })?.delegation;
    if (delegation !== undefined && (typeof delegation !== 'string' || !validDevice(delegation))) return reject();
    if (!validDevice(device) || typeof ticket !== 'string') return reject();
    const session = token();
    const inserted = await pool.query(
      `WITH approved AS (
     DELETE FROM vault_pairing WHERE ticket=$1 AND device=$2 AND expires>now() AND account IS NOT NULL
     RETURNING account,device
   ) INSERT INTO vault_sessions(digest,account,device,delegation) SELECT $3,account,device,$4 FROM approved RETURNING account`,
      [digest(ticket), device, digest(session), delegation ?? null],
    );
    if (inserted.rowCount) return { token: session, account: inserted.rows[0].account };
    const pending = await pool.query('SELECT 1 FROM vault_pairing WHERE ticket=$1 AND device=$2 AND expires>now()', [
      digest(ticket),
      device,
    ]);
    return pending.rowCount ? { pending: true } : reject(410);
  })
  .post('/v1/login/end', async ({ request }) => {
    await pool.query('DELETE FROM vault_sessions WHERE digest=$1', [
      digest(request.headers.get('authorization')?.slice(7) ?? ''),
    ]);
    return { signedOut: true };
  });

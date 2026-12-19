import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Elysia } from 'elysia';
import * as oidc from 'openid-client';
import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4, statement_timeout: 5000 });
pool.on('error', () => console.error('Vault lost an idle pairing connection.'));
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const reject = (status = 403) => Response.json({ error: 'Pairing unavailable.' }, { status });
const { VAULT_WEBSITE, VAULT_PAIRING_SECRET, VAULT_ISSUER, VAULT_CLIENT_ID, VAULT_CLIENT_SECRET, VAULT_REDIRECT_URI } =
  process.env;
const deviceId = (req: Request) => req.headers.get('X-Vault-Device') ?? '';
const validDevice = (id: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);

export async function authenticate(request: Request): Promise<{ account: string; device: string } | null> {
  const bearer = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '');
  const device = deviceId(request);
  if (!bearer || !validDevice(device)) return null;
  const { rows } = await pool.query<{ account: string }>(
    `SELECT account FROM vault_sessions WHERE digest=$1 AND device=$2 AND expires>now()`,
    [digest(bearer[1]!), device],
  );
  return rows[0] ? { account: rows[0].account, device } : null;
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
function provider() {
  if (
    !VAULT_ISSUER ||
    !VAULT_CLIENT_ID ||
    !VAULT_REDIRECT_URI ||
    !VAULT_CLIENT_SECRET ||
    VAULT_WEBSITE ||
    new URL(VAULT_REDIRECT_URI).protocol !== 'https:' ||
    new URL(VAULT_ISSUER).protocol !== 'https:'
  )
    throw Error('Configure a single account provider.');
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
const html = (body: string, cookie: string) =>
  new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>REZICS Vault</title><main><h1>REZICS Vault</h1>' +
      body +
      '</main></html>',
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        'Set-Cookie':
          '__Host-vault-pair=' + cookie + '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=' + (cookie ? 600 : 0),
      },
    },
  );
const start = async (request: Request) => {
  const device = deviceId(request);
  if (!validDevice(device)) return reject(400);
  const ticket = token(),
    code = randomBytes(6).toString('hex').toUpperCase();
  const site = website();
  let url: string;
  if (site) url = new URL('/auth/vault', site).href;
  else {
    await provider();
    url = new URL('/v1/login/approve', VAULT_REDIRECT_URI).href;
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
    const input = body as { code: string; account: string };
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
    const origin = new URL(VAULT_REDIRECT_URI!).origin;
    if (
      request.headers.get('origin') !== origin ||
      typeof input?.code !== 'string' ||
      !/^[0-9A-F]{12}$/.test(input.code)
    )
      return reject();
    const config = await provider();
    const verifier = oidc.randomPKCECodeVerifier(),
      state = oidc.randomState(),
      nonce = oidc.randomNonce();
    const url = oidc.buildAuthorizationUrl(config, {
      response_type: 'code',
      scope: 'openid',
      prompt: 'login',
      redirect_uri: VAULT_REDIRECT_URI!,
      code_challenge_method: 'S256',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      state,
      nonce,
    });
    const response = html('', [state, nonce, verifier, input.code].join('.'));
    response.headers.set('Location', url.href);
    response.headers.delete('Content-Security-Policy');
    return new Response(null, { status: 303, headers: response.headers });
  })
  .get('/v1/login/approve', () =>
    website()
      ? reject(404)
      : html(
          '<form method="post"><p>Enter the code from your own Vault app to connect that device. Never use a code sent by someone else.</p><label>Device code <input name="code" required pattern="[A-F0-9]{12}" autocomplete="off"></label><button>Continue to sign in</button></form>',
          '',
        ),
  )
  .get('/v1/login/callback', async ({ request }) => {
    const cookie = /(?:^|; )__Host-vault-pair=([A-Za-z0-9._-]+)/.exec(request.headers.get('cookie') ?? '')?.[1];
    const [state, nonce, verifier, code] = cookie?.split('.') ?? [];
    if (!state || !nonce || !verifier || !code || !VAULT_REDIRECT_URI) return reject();
    const url = new URL(VAULT_REDIRECT_URI);
    url.search = new URL(request.url).search;
    try {
      const tokens = await oidc.authorizationCodeGrant(await provider(), url, {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: verifier,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (claims?.sub && (await approve(JSON.stringify([claims.iss, claims.sub]), code)))
        return html('<p>Device approved. Return to Vault.</p>', '');
    } catch {
      /* Do not log authorization codes or tokens. */
    }
    return reject();
  })
  .post('/v1/login/finish', async ({ request, body }) => {
    const device = deviceId(request),
      ticket = (body as { ticket?: string })?.ticket;
    if (!validDevice(device) || typeof ticket !== 'string') return reject();
    const session = token();
    const inserted = await pool.query(
      `WITH approved AS (
     DELETE FROM vault_pairing WHERE ticket=$1 AND device=$2 AND expires>now() AND account IS NOT NULL
     RETURNING account,device
   ) INSERT INTO vault_sessions(digest,account,device) SELECT $3,account,device FROM approved RETURNING account`,
      [digest(ticket), device, digest(session)],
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

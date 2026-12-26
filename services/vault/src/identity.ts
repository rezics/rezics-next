import { sessionMessage, type Domain } from '@rezics/vault/protocol';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Elysia } from 'elysia';
import * as oidc from 'openid-client';
import { Pool } from 'pg';
import { EncryptJWT, jwtDecrypt } from 'jose';
import { approvalBinding, generation, hosted, requireApproval, requireGeneration } from './access.ts';
import { pairingForm, pairingResult } from './pairing-page.ts';
import { Query, requireThat } from './store.ts';
import { delegatedAccount } from './takeover.ts';

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4, statement_timeout: 5000 });
pool.on('error', () => console.error('Vault lost an idle pairing connection.'));
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const reject = (status = 403) => Response.json({ error: 'Pairing unavailable.' }, { status });
const { VAULT_ISSUER, VAULT_CLIENT_ID, VAULT_CLIENT_SECRET, VAULT_REDIRECT_URI } = process.env;
const deviceId = (req: Request) => req.headers.get('X-Vault-Device') ?? '';
const validDevice = (id: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);

export function closeIdentity() {
  return pool.end();
}

const lookup = new Query(pool);
type Approval = { domain: Domain; installation: string; account: string | null; generation: string | null };
type SessionRow = {
  domain: Domain;
  installation: string;
  account: string;
  generation: string | null;
  delegation: string | null;
  digest: string;
  owner: string | null;
  owner_generation: string | null;
};

async function checkProof(request: Request, body: unknown, token?: string, expected?: string) {
  const installation = request.headers.get('X-Vault-Installation') ?? '';
  const proof = request.headers.get('X-Vault-Session-Proof') ?? '';
  requireThat(!expected || installation === expected, 401);
  requireThat(/^[A-Za-z0-9+/]{87}=$/.test(installation) && proof.length === 139, 401);
  const [time, nonce, signature] = proof.split('.');
  const issued = Number(time);
  requireThat(
    time &&
      /^\d{13}$/.test(time) &&
      nonce &&
      validDevice(nonce) &&
      signature &&
      /^[A-Za-z0-9+/]{86}==$/.test(signature) &&
      Math.abs(Date.now() - issued) <= 120000,
    401,
  );
  const url = new URL(request.url);
  const message = await sessionMessage(
    deviceId(request),
    installation,
    token,
    request.method,
    url.pathname + url.search,
    body,
    nonce,
    issued,
  );
  const publicKey = Buffer.from(installation, 'base64');
  requireThat(publicKey[0] === 4 && publicKey.toString('base64') === installation, 401);
  const key = await crypto.subtle
    .importKey('raw', publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    .catch(() => null);
  requireThat(
    key &&
      (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(signature, 'base64'), message)),
    401,
  );
  // Concurrent copies compete for the same nonce. Database time bounds both acceptance and retention.
  requireThat(
    await lookup.first(
      `WITH cleanup AS (
       DELETE FROM vault_session_proofs WHERE ctid IN
         (SELECT ctid FROM vault_session_proofs WHERE expires < now() ORDER BY expires LIMIT 16 FOR UPDATE SKIP LOCKED)
     ) INSERT INTO vault_session_proofs (installation,nonce,expires)
       SELECT $1,$2,to_timestamp($3::double precision/1000)+interval '2 minutes'
       WHERE to_timestamp($3::double precision/1000) BETWEEN now()-interval '2 minutes' AND now()+interval '2 minutes'
       ON CONFLICT DO NOTHING RETURNING nonce`,
      installation,
      nonce,
      issued,
    ),
    401,
  );
  return installation;
}

export async function authenticate(request: Request, body?: unknown, heartbeat?: 'stream' | 'hint') {
  const bearer = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '');
  const device = deviceId(request);
  if (!bearer || !validDevice(device)) return null;
  const row = await lookup.first<SessionRow>(
    `SELECT s.domain,s.installation,s.account,s.delegation,s.digest,s.generation,s.owner_generation,p.account AS owner
       FROM vault_sessions s LEFT JOIN vault_emergency e ON e.id=s.delegation
       LEFT JOIN vault_profiles p ON p.id=e.owner
       WHERE s.digest=$1 AND s.device=$2 AND s.expires>now()`,
    digest(bearer[1]!),
    device,
  );
  if (!row) return null;
  // Only internal checks on an already authenticated event stream reuse the opening request.
  if (!heartbeat) await checkProof(request, body, bearer[1], row.installation);
  // Resolve both grants before taking database locks. The request transaction
  // checks the same owner and the live delegation again under a shared lock.
  if (row.delegation) requireThat(row.owner, 403);
  await Promise.all([
    requireApproval(row.account, row.generation, heartbeat !== 'hint'),
    row.owner && requireGeneration(row.owner, row.owner_generation),
  ]);
  return { ...row, device };
}

async function approve(account: string, code: string, grant: string, handoff?: string, deadline?: string) {
  // A revoke and re-grant between the Web check and this request must not authorize an old browser.
  await requireApproval(account, grant);
  const result = await pool.query(
    'UPDATE vault_pairing SET account=$1,generation=$3,handoff=$4,handoff_deadline=$5 WHERE challenge=$2 AND expires>now() AND account IS NULL',
    [account, digest(code), grant, handoff ?? null, deadline ?? null],
  );
  return result.rowCount === 1;
}

async function redeem(request: Request, body: unknown, device: string, ticket: string, delegation?: string) {
  const approved = await lookup.first<Approval>(
    'SELECT domain,account,generation,installation FROM vault_pairing WHERE ticket=$1 AND device=$2 AND expires>now()',
    ticket,
    device,
  );
  if (!approved) return reject(410);
  await checkProof(request, body, undefined, approved.installation);
  if (!approved.account) return { pending: true };
  requireThat(!delegation || approved.domain === 'independent', 403);
  const owner = delegation ? await delegatedAccount(lookup, delegation, approved.account, device) : null;
  const [, ownerGrant] = await Promise.all([
    requireApproval(approved.account, approved.generation),
    owner ? generation(owner) : null,
  ]);
  // Revocation deletes the delegation. Lock it through issuance and consume
  // this exact unexpired approval once, only after Access has replied.
  const session = token();
  const inserted = await pool.query(
    `WITH approved AS (
       DELETE FROM vault_pairing WHERE ticket=$1 AND device=$2 AND expires>now()
         AND account=$3 AND generation IS NOT DISTINCT FROM $4
         AND ($6::uuid IS NULL OR EXISTS (
           SELECT 1 FROM vault_emergency WHERE id=$6 AND status='granted' FOR SHARE
         ))
       RETURNING account,device,generation,installation,handoff,handoff_deadline,domain
     ) INSERT INTO vault_sessions(digest,account,device,delegation,generation,owner_generation,installation,handoff,handoff_deadline,domain)
       SELECT $5,account,device,$6,generation,$7,installation,handoff,handoff_deadline,domain FROM approved`,
    [ticket, device, approved.account, approved.generation, digest(session), delegation ?? null, ownerGrant],
  );
  return inserted.rowCount ? { token: session, account: approved.account } : reject(410);
}

// A self-host can use an independent confidential OpenID client.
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
    hosted() ||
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
  if (hosted()) return reject(404);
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

const start = async (request: Request, body: unknown) => {
  const device = deviceId(request);
  if (!validDevice(device)) return reject(400);
  const installation = await checkProof(request, body);
  const ticket = token(),
    code = randomBytes(6).toString('hex').toUpperCase();
  const site = hosted();
  const domain = (body as { domain?: unknown })?.domain;
  requireThat(domain === 'independent' || (domain === 'managed' && site), 403);
  let url: string;
  if (site) url = new URL('/auth/vault', site.website).href;
  else {
    authorizationEndpoint(await provider());
    url = new URL('/v1/login/approve', redirectUri()).href;
  }
  await pool.query('DELETE FROM vault_pairing WHERE expires<=now()');
  await pool.query('DELETE FROM vault_sessions WHERE expires<=now()');
  await pool.query('INSERT INTO vault_pairing (ticket,device,challenge,installation,domain) VALUES($1,$2,$3,$4,$5)', [
    digest(ticket),
    device,
    digest(code),
    installation,
    domain,
  ]);
  return { ticket, code, url };
};

function websiteApproval(request: Request, body: unknown) {
  const site = hosted();
  const auth = request.headers.get('authorization') ?? '';
  requireThat(
    site && timingSafeEqual(Buffer.from(digest(auth)), Buffer.from(digest('Bearer ' + site.pairingSecret))),
    403,
  );
  const input = body as { account?: unknown; generation?: unknown; session?: unknown };
  requireThat(typeof input?.account === 'string' && input.account && input.account.length <= 512, 403);
  return { account: input.account, binding: approvalBinding(input.generation, input.session) };
}

export const identityRoutes = new Elysia({ name: 'vault-identity' })
  .post('/v1/login/start', ({ request, body }) => start(request, body))
  .post('/v1/login/approve', async ({ request, body }) => {
    const input = body as { code?: unknown; action?: unknown };
    if (!hosted()) return browserApproval(request, input);
    const { account, binding } = websiteApproval(request, body);
    if (typeof input.code !== 'string' || !/^[A-F0-9]{12}$/.test(input.code)) return reject();
    const { handoff, deadline } = body as { handoff?: string; deadline?: string };
    if (handoff !== undefined || deadline !== undefined) {
      if (
        typeof handoff !== 'string' ||
        !validDevice(handoff) ||
        typeof deadline !== 'string' ||
        !Number.isFinite(Date.parse(deadline)) ||
        Date.parse(deadline) > Date.now() + 600000
      )
        return reject();
    }
    return (await approve(account, input.code, binding, handoff, deadline)) ? { approved: true } : reject();
  })
  .post('/v1/login/disconnect', async ({ request, body }) => {
    const { account, binding } = websiteApproval(request, body);
    // A racing redemption deletes the ticket and inserts the session together.
    // Use a new statement snapshot after waiting on that delete.
    await pool.query('DELETE FROM vault_pairing WHERE account=$1 AND generation=$2', [account, binding]);
    await pool.query('DELETE FROM vault_sessions WHERE account=$1 AND generation=$2', [account, binding]);
    return { signedOut: true };
  })
  .get('/v1/login/approve', async () => {
    if (hosted()) return reject(404);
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
    return redeem(request, body, device, digest(ticket), delegation);
  })
  .post('/v1/login/end', async ({ request }) => {
    const token = request.headers.get('authorization')?.slice(7) ?? '';
    const installation = await checkProof(request, undefined, token);
    await pool.query('DELETE FROM vault_sessions WHERE digest=$1 AND device=$2 AND installation=$3', [
      digest(token),
      deviceId(request),
      installation,
    ]);
    return { signedOut: true };
  });

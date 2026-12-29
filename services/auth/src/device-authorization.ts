import { verifyDPoP } from '@rezics/auth-contract/dpop';
import {
  DEVICE_AUTHORIZATION_CLIENT_ID as clientId,
  DEVICE_AUTHORIZATION_SCOPES as deviceScopes,
  type SessionProof,
  DEVICE_STATUS_PATH,
  isDeviceName,
  isLibraryDeviceScopeSet,
} from '@rezics/auth-contract';
import { deviceGrants, deviceIdleSeconds, type DeviceGrantOptions, type DeviceTokens } from './device-grants.ts';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createLocalJWKSet, errors, jwtVerify } from 'jose';
import type { PublicJwks } from './index.ts';
import { chargeAccountAttempt, chargeTransportAttempt } from './rate-limit.ts';

const grantType = 'urn:ietf:params:oauth:grant-type:device_code';
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const codePattern = /^[A-HJ-NP-Z2-9]{10}$/;
const digestPattern = /^[A-Za-z0-9_-]{43}$/;
const reviewPattern = /^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/;
const expiresIn = 600;
const interval = 5;

type Evidence = { id: string; proof: SessionProof };
type Attempt = {
  device_hash: string;
  dpop_jkt: string;
  device_name: string | null;
  requested_scope: string;
  status: 'pending' | 'approved' | 'denied' | 'consumed';
  expires_at: Date;
  source_session_id: string | null;
  source_binding: string | null;
};
class DeviceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
function deny(status: number, code: string): never {
  throw new DeviceError(status, code);
}
function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}
function compare(expected: string, received: string): boolean {
  return expected.length === received.length && timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}
export function deviceAuthorization(
  input: DeviceGrantOptions & {
    readForm(request: Request): Promise<URLSearchParams>;
    readJson(request: Request): Promise<Record<string, unknown>>;
    readClient(): Promise<{ displayName: string } | null>;
    browserEvidence(headers: Headers): Promise<Evidence>;
    browserLabel(evidence: Evidence): Promise<string>;
    sourceEvidence(sessionId: string): Promise<Evidence>;
    mint(
      evidence: Evidence,
      recheckPlatform: () => Promise<void>,
      consume: () => Promise<void>,
      scopes: string[],
      lifetime: number,
      establish: (id: string) => Promise<DeviceTokens>,
    ): Promise<DeviceTokens>;
    getJwks(): Promise<PublicJwks>;
  },
) {
  const { database, secret, issuer, access } = input;
  const grants = deviceGrants(input, deny);
  const seal = (purpose: string, ...values: unknown[]) =>
    createHmac('sha256', secret)
      .update(JSON.stringify(['device-authorization-v1', issuer, purpose, ...values]))
      .digest('base64url');
  const evidenceBinding = (evidence: Evidence, row: Pick<Attempt, 'device_name' | 'requested_scope' | 'dpop_jkt'>) =>
    seal('source', evidence.id, evidence.proof, row.device_name, row.requested_scope, row.dpop_jkt);

  async function answer(work: () => Promise<Response>) {
    try {
      return await work();
    } catch (error) {
      if (error instanceof DeviceError) return json({ error: error.code }, error.status);
      const status = (error as { status?: unknown } | null)?.status;
      if (status === 400 || status === 413 || status === 415) return json({ error: 'invalid_request' }, status);
      if (status === 401 || status === 403) return json({ error: 'access_denied' }, status);
      return json({ error: 'temporarily_unavailable' }, 503);
    }
  }
  async function currentClient(refusalStatus = 401) {
    const client = await input.readClient();
    return client ?? deny(refusalStatus, 'invalid_client');
  }
  function clientFields(fields: URLSearchParams, permitted: string[]) {
    for (const key of fields.keys())
      if (!['client_id', 'resource', ...permitted].includes(key)) deny(400, 'invalid_request');
    if (fields.get('client_id') !== clientId) deny(401, 'invalid_client');
    const resource = fields.get('resource');
    if (!resource) deny(400, 'invalid_request');
    if (resource !== input.audience) deny(400, 'invalid_target');
  }
  async function platform(evidence: Evidence, deadline: number, status: number) {
    if (!access.canUseDeviceAuthorization) deny(503, 'temporarily_unavailable');
    if (
      !(await access.canUseDeviceAuthorization({
        accountId: evidence.proof.account_id,
        authnEpoch: evidence.proof.authn_epoch,
        deadline,
      }))
    )
      deny(status, 'access_denied');
  }
  async function proofKey(request: Request, path: string) {
    const proof = await verifyDPoP(request.headers.get('dpop'), 'POST', new URL(issuer + path));
    if (!proof || !(await grants.consumeProof(proof.replay))) deny(400, 'invalid_dpop_proof');
    return proof.jkt;
  }

  async function start(request: Request) {
    const fields = await input.readForm(request);
    clientFields(fields, ['scope', 'device_name']);
    const name = fields.get('device_name');
    if (name !== null && !isDeviceName(name)) deny(400, 'invalid_request');
    const scopes = fields.get('scope')?.split(' ') ?? (name === null ? [...deviceScopes] : []);
    if (
      !isLibraryDeviceScopeSet(scopes) ||
      (name === null &&
        (scopes.length !== deviceScopes.length || !deviceScopes.every((scope) => scopes.includes(scope))))
    )
      deny(400, 'invalid_scope');
    const requestedScope = scopes.sort().join(' ');
    if (!access.canUseDeviceAuthorization) deny(503, 'temporarily_unavailable');
    if (!(await chargeTransportAttempt(database, secret, issuer, 'device-issue', 60, 30, 300))) deny(429, 'slow_down');
    await currentClient();
    const jkt = await proofKey(request, '/device_authorization');
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const deviceCode = randomBytes(32).toString('base64url');
      const userCode = Array.from(randomBytes(10), (byte) => alphabet[byte & 31]).join('');
      const result = await database.query(
        `INSERT INTO auth_device_authorization(device_hash,user_hash,expires_at,next_poll_at,device_name,requested_scope,dpop_jkt)
         VALUES ($1,$2,statement_timestamp()+$3*interval '1 second',statement_timestamp()+$4*interval '1 second',$5,$6,$7)
         ON CONFLICT DO NOTHING`,
        [seal('device', deviceCode), seal('user', userCode), expiresIn, interval, name, requestedScope, jkt],
      );
      if (result.rowCount) {
        return json({
          device_code: deviceCode,
          user_code: `${userCode.slice(0, 5)}-${userCode.slice(5)}`,
          verification_uri: `${issuer}/device`,
          expires_in: expiresIn,
          interval,
        });
      }
    }
    return deny(503, 'temporarily_unavailable');
  }
  async function inspect(body: Record<string, unknown>, browser: Evidence, deadline: number) {
    if (Object.keys(body).length !== 1 || typeof body.user_code !== 'string' || body.user_code.length > 32)
      deny(400, 'invalid_request');
    const { account_id: accountId } = browser.proof;
    const charge = await chargeAccountAttempt(database, accountId, seal('user-attempt', accountId), 60, 12);
    if (!charge.rows[0]?.allowed) deny(429, 'slow_down');
    await platform(browser, deadline, 403);
    const code = body.user_code.toUpperCase().replace(/[\t -]/g, '');
    if (!codePattern.test(code)) deny(400, 'invalid_request');
    const row = (
      await database.query<Pick<Attempt, 'device_hash' | 'device_name' | 'requested_scope' | 'dpop_jkt'>>(
        `SELECT device_hash,device_name,requested_scope,dpop_jkt FROM auth_device_authorization
         WHERE user_hash=$1 AND status='pending' AND expires_at>statement_timestamp()`,
        [seal('user', code)],
      )
    ).rows[0];
    if (!row) deny(404, 'invalid_grant');
    const client = await currentClient(403);
    const review = `${row.device_hash}.${seal('review', row.device_hash, evidenceBinding(browser, row), client.displayName)}`;
    return json({
      review,
      clientName: client.displayName,
      accountLabel: await input.browserLabel(browser),
      scopes: row.requested_scope.split(' '),
      deviceName: row.device_name,
    });
  }
  async function decide(body: Record<string, unknown>, browser: Evidence, deadline: number) {
    const { review, decision } = body;
    if (
      Object.keys(body).length !== 2 ||
      typeof review !== 'string' ||
      !reviewPattern.test(review) ||
      (decision !== 'approve' && decision !== 'deny')
    )
      deny(400, 'invalid_request');
    const [deviceHash, signature] = review.split('.') as [string, string];
    const client = await currentClient(403);
    const row = (
      await database.query<Pick<Attempt, 'device_name' | 'requested_scope' | 'dpop_jkt'>>(
        `SELECT device_name,requested_scope,dpop_jkt FROM auth_device_authorization
         WHERE device_hash=$1 AND status='pending' AND expires_at>statement_timestamp()`,
        [deviceHash],
      )
    ).rows[0];
    if (!row) deny(409, 'stale_review');
    const sourceBinding = evidenceBinding(browser, row);
    if (!compare(seal('review', deviceHash, sourceBinding, client.displayName), signature)) deny(409, 'stale_review');
    await platform(browser, deadline, 403);
    const approved = decision === 'approve';
    const connection = await database.connect();
    try {
      await connection.query('BEGIN');
      const source = await connection.query(
        `SELECT id FROM session WHERE id=$1 AND "userId"=$2 AND "authnEpoch"=$3
           AND "authTime"=$4 AND "expiresAt">clock_timestamp() FOR UPDATE`,
        [browser.id, browser.proof.account_id, browser.proof.authn_epoch, browser.proof.auth_time],
      );
      if (!source.rowCount) deny(409, 'stale_review');
      if (approved) {
        await connection.query(
          'DELETE FROM auth_device_authorization WHERE source_session_id=$1 AND expires_at<=clock_timestamp()',
          [browser.id],
        );
      }
      const result = await connection.query(
        `WITH free_slot AS (
           SELECT slot FROM generate_series(1,8) AS slot
           WHERE NOT EXISTS (
             SELECT 1 FROM auth_device_authorization WHERE source_session_id=$3 AND source_slot=slot
           ) ORDER BY slot LIMIT 1
         )
         UPDATE auth_device_authorization SET status=$2,
           device_name=CASE WHEN $2='approved' THEN device_name END,
           source_session_id=CASE WHEN $2='approved' THEN $3 END,
           source_binding=CASE WHEN $2='approved' THEN $4 END,
           source_slot=CASE WHEN $2='approved' THEN (SELECT slot FROM free_slot) END
         WHERE device_hash=$1 AND status='pending' AND expires_at>clock_timestamp()
           AND device_name IS NOT DISTINCT FROM $5 AND requested_scope=$6 AND dpop_jkt=$7
           AND ($2='denied' OR EXISTS (SELECT 1 FROM free_slot))`,
        [
          deviceHash,
          approved ? 'approved' : 'denied',
          browser.id,
          sourceBinding,
          row.device_name,
          row.requested_scope,
          row.dpop_jkt,
        ],
      );
      if (!result.rowCount) deny(409, 'stale_review');
      await connection.query('COMMIT');
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
    return json({ status: approved ? 'approved' : 'denied' });
  }
  async function poll(fields: URLSearchParams, deadline: number, jkt: string) {
    clientFields(fields, ['grant_type', 'device_code']);
    if (fields.get('grant_type') !== grantType) deny(400, 'unsupported_grant_type');
    const deviceCode = fields.get('device_code') ?? '';
    if (!digestPattern.test(deviceCode)) deny(400, 'invalid_grant');
    await currentClient();
    const deviceHash = seal('device', deviceCode);
    const row = (
      await database.query<Attempt & { slow: boolean; expired: boolean }>(
        `WITH prior AS MATERIALIZED (
           SELECT * FROM auth_device_authorization WHERE device_hash=$1 AND dpop_jkt=$2 FOR UPDATE
         ), observed AS MATERIALIZED (
           SELECT prior.*,clock_timestamp() AS instant FROM prior
         ), paced AS (
           UPDATE auth_device_authorization AS d SET
             interval_seconds=LEAST(600,observed.interval_seconds+
               CASE WHEN observed.next_poll_at>observed.instant THEN 5 ELSE 0 END),
             next_poll_at=observed.instant+LEAST(600,observed.interval_seconds+
               CASE WHEN observed.next_poll_at>observed.instant THEN 5 ELSE 0 END)*interval '1 second'
           FROM observed WHERE d.device_hash=observed.device_hash
             AND observed.expires_at>observed.instant AND observed.status IN ('pending','approved')
           RETURNING d.device_hash
         )
         SELECT observed.*,next_poll_at>instant AND paced.device_hash IS NOT NULL AS slow,
                expires_at<=instant AS expired FROM observed LEFT JOIN paced USING (device_hash)`,
        [deviceHash, jkt],
      )
    ).rows[0];
    if (!row || row.expired) deny(400, 'expired_token');
    if (row.slow) deny(400, 'slow_down');
    if (row.status === 'denied') deny(400, 'access_denied');
    if (row.status === 'pending') deny(400, 'authorization_pending');
    if (row.status !== 'approved' || !row.source_session_id || !row.source_binding) deny(400, 'invalid_grant');

    const browser = await input.sourceEvidence(row.source_session_id);
    if (!compare(row.source_binding, evidenceBinding(browser, row))) deny(400, 'access_denied');
    const recheckPlatform = () => platform(browser, deadline, 400);
    await recheckPlatform();
    const token = await input.mint(
      browser,
      recheckPlatform,
      async () => {
        const result = await database.query(
          `UPDATE auth_device_authorization SET status='consumed',source_session_id=NULL,source_binding=NULL,
             source_slot=NULL,device_name=NULL
           WHERE device_hash=$1 AND status='approved' AND source_session_id=$2 AND source_binding=$3 AND dpop_jkt=$4
             AND expires_at>clock_timestamp()`,
          [deviceHash, browser.id, row.source_binding, jkt],
        );
        if (!result.rowCount) deny(400, 'invalid_grant');
      },
      row.requested_scope.split(' '),
      row.device_name === null ? 300 : deviceIdleSeconds,
      (id) => grants.establish(id, row.device_name, jkt),
    );
    return json(token);
  }

  async function revoke(fields: URLSearchParams, jkt: string) {
    clientFields(fields, ['token', 'token_type_hint']);
    const token = fields.get('token');
    if (!token) deny(400, 'invalid_request');
    // RFC 7009 hints do not override the authenticated token type.
    if (await grants.revokeRefresh(token, jkt)) return json(null);
    const keys = createLocalJWKSet(await input.getJwks());
    let claims;
    try {
      ({ payload: claims } = await jwtVerify(token, keys, {
        issuer,
        audience: input.audience,
        algorithms: ['ES256'],
        typ: 'at+jwt',
        requiredClaims: ['sub', 'iat', 'exp', 'sid', 'authn_epoch', 'grant_id'],
      }));
    } catch (error) {
      if (!(error instanceof errors.JOSEError)) throw error;
    }
    if (
      claims?.client_id === clientId &&
      (claims.cnf as { jkt?: unknown } | undefined)?.jkt === jkt &&
      claims.aud === input.audience &&
      typeof claims.sub === 'string' &&
      typeof claims.sid === 'string' &&
      claims.sid.length > 0 &&
      claims.sid.length <= 1024 &&
      typeof claims.grant_id === 'string' &&
      digestPattern.test(claims.grant_id) &&
      typeof claims.authn_epoch === 'number' &&
      Number.isSafeInteger(claims.authn_epoch) &&
      claims.authn_epoch > 0
    ) {
      await database.query(
        'DELETE FROM session WHERE id=$1 AND "userId"=$2 AND "clientId"=$3 AND "authnEpoch"=$4 AND device_grant_id=$5 AND dpop_jkt=$6',
        [claims.sid, claims.sub, clientId, claims.authn_epoch, claims.grant_id, jkt],
      );
    }
    return json(null);
  }

  return {
    async handler(request: Request, url: URL, deadline: number) {
      const browserPath = ['/device/verify/inspect', '/device/verify/decide', '/device/reduce'].includes(url.pathname);
      if (url.pathname !== '/device_authorization' && url.pathname !== DEVICE_STATUS_PATH && !browserPath) return;
      return answer(async () => {
        if (request.method !== 'POST' || url.origin !== issuer || url.search || request.headers.has('authorization'))
          deny(400, 'invalid_request');
        if (!browserPath) {
          if (request.headers.has('cookie') || request.headers.has('origin')) deny(400, 'invalid_request');
          if (url.pathname === DEVICE_STATUS_PATH) return grants.status(await input.readJson(request), deadline);
          return start(request);
        }
        if (request.headers.get('origin') !== issuer || request.headers.get('sec-fetch-site') === 'cross-site')
          deny(403, 'access_denied');
        const body = await input.readJson(request);
        const browser = await input.browserEvidence(request.headers);
        if (url.pathname === '/device/reduce') {
          await grants.reduce(body, browser);
          return json({ status: 'reduced' });
        }
        return url.pathname.endsWith('/inspect') ? inspect(body, browser, deadline) : decide(body, browser, deadline);
      });
    },
    protocol(request: Request, path: string, fields: URLSearchParams, deadline: number): Promise<Response> | undefined {
      if (fields.get('client_id') !== clientId && !(path === '/token' && fields.get('grant_type') === grantType))
        return;
      return answer(async () => {
        if (request.headers.has('cookie') || request.headers.has('authorization') || request.headers.has('origin'))
          deny(400, 'invalid_request');
        if (!(await chargeTransportAttempt(database, secret, issuer, 'device-token', 60, 300, 3000)))
          deny(429, 'slow_down');
        const jkt = await proofKey(request, path);
        if (path === '/revoke') return revoke(fields, jkt);
        if (fields.get('grant_type') === 'refresh_token') {
          clientFields(fields, ['grant_type', 'refresh_token', 'scope']);
          return json(await grants.refresh(fields.get('refresh_token') ?? '', fields.get('scope'), deadline, jkt));
        }
        return poll(fields, deadline, jkt);
      });
    },
    async discovery() {
      if (!access.canUseDeviceAuthorization || !(await input.readClient())) return;
      return { endpoint: `${issuer}/device_authorization`, grantType };
    },
  };
}

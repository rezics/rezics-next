import {
  DEVICE_AUTHORIZATION_CLIENT_ID as clientId,
  DEVICE_AUTHORIZATION_SCOPES as deviceScopes,
  type SessionProof,
  type TrustedAccessPorts,
} from '@rezics/auth-contract';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createLocalJWKSet, errors, jwtVerify } from 'jose';
import type { Pool } from 'pg';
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
  status: 'pending' | 'approved' | 'denied' | 'consumed';
  expires_at: Date;
  source_session_id: string | null;
  source_binding: string | null;
};
type Invalidation = Parameters<NonNullable<TrustedAccessPorts['invalidateAccount']>>[0];
type Access = Pick<TrustedAccessPorts, 'canUseDeviceAuthorization' | 'invalidateAccount' | 'readAccount'>;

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
function invalidated(current: Awaited<ReturnType<Access['readAccount']>>, accountId: string, epoch: number) {
  return current?.accountId === accountId && current.authnEpoch > epoch;
}

export function deviceAuthorization(input: {
  issuer: string;
  audience: string;
  secret: string;
  database: Pool;
  access: Access;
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
  ): Promise<{ accessToken: string; expiresIn: number }>;
  getJwks(): Promise<PublicJwks>;
}) {
  const { database, secret, issuer, access } = input;
  const invalidation = new AsyncLocalStorage<{ input: Invalidation; live: boolean }>();
  const seal = (purpose: string, ...values: unknown[]) =>
    createHmac('sha256', secret)
      .update(JSON.stringify(['device-authorization-v1', issuer, purpose, ...values]))
      .digest('base64url');
  const evidenceBinding = (evidence: Evidence) => seal('source', evidence.id, evidence.proof);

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
  async function start(request: Request) {
    const fields = await input.readForm(request);
    clientFields(fields, ['scope']);
    if (fields.has('scope')) {
      const scopes = fields.get('scope')!.split(' ');
      if (scopes.length !== deviceScopes.length || !deviceScopes.every((scope) => scopes.includes(scope)))
        deny(400, 'invalid_scope');
    }
    if (!access.canUseDeviceAuthorization) deny(503, 'temporarily_unavailable');
    if (!(await chargeTransportAttempt(database, secret, issuer, 'device-issue', 60, 30, 300))) deny(429, 'slow_down');
    await currentClient();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const deviceCode = randomBytes(32).toString('base64url');
      const userCode = Array.from(randomBytes(10), (byte) => alphabet[byte & 31]).join('');
      const result = await database.query(
        `INSERT INTO auth_device_authorization(device_hash,user_hash,expires_at,next_poll_at)
         VALUES ($1,$2,statement_timestamp()+$3*interval '1 second',statement_timestamp()+$4*interval '1 second')
         ON CONFLICT DO NOTHING`,
        [seal('device', deviceCode), seal('user', userCode), expiresIn, interval],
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
      await database.query<Pick<Attempt, 'device_hash'>>(
        `SELECT device_hash FROM auth_device_authorization
         WHERE user_hash=$1 AND status='pending' AND expires_at>statement_timestamp()`,
        [seal('user', code)],
      )
    ).rows[0];
    if (!row) deny(404, 'invalid_grant');
    const client = await currentClient(403);
    const review = `${row.device_hash}.${seal('review', row.device_hash, evidenceBinding(browser), client.displayName)}`;
    return json({
      review,
      clientName: client.displayName,
      accountLabel: await input.browserLabel(browser),
      scopes: deviceScopes,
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
    const sourceBinding = evidenceBinding(browser);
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
           source_session_id=CASE WHEN $2='approved' THEN $3 END,
           source_binding=CASE WHEN $2='approved' THEN $4 END,
           source_slot=CASE WHEN $2='approved' THEN (SELECT slot FROM free_slot) END
         WHERE device_hash=$1 AND status='pending' AND expires_at>clock_timestamp()
           AND ($2='denied' OR EXISTS (SELECT 1 FROM free_slot))`,
        [deviceHash, approved ? 'approved' : 'denied', browser.id, sourceBinding],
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
  async function poll(fields: URLSearchParams, deadline: number) {
    clientFields(fields, ['grant_type', 'device_code']);
    if (fields.get('grant_type') !== grantType) deny(400, 'unsupported_grant_type');
    const deviceCode = fields.get('device_code') ?? '';
    if (!digestPattern.test(deviceCode)) deny(400, 'invalid_grant');
    await currentClient();
    const deviceHash = seal('device', deviceCode);
    const row = (
      await database.query<Attempt & { slow: boolean; expired: boolean }>(
        `WITH prior AS MATERIALIZED (
           SELECT * FROM auth_device_authorization WHERE device_hash=$1 FOR UPDATE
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
        [deviceHash],
      )
    ).rows[0];
    if (!row || row.expired) deny(400, 'expired_token');
    if (row.slow) deny(400, 'slow_down');
    if (row.status === 'denied') deny(400, 'access_denied');
    if (row.status === 'pending') deny(400, 'authorization_pending');
    if (row.status !== 'approved' || !row.source_session_id || !row.source_binding) deny(400, 'invalid_grant');

    const browser = await input.sourceEvidence(row.source_session_id);
    if (!compare(row.source_binding, evidenceBinding(browser))) deny(400, 'access_denied');
    const recheckPlatform = () => platform(browser, deadline, 400);
    await recheckPlatform();
    const token = await input.mint(browser, recheckPlatform, async () => {
      const result = await database.query(
        `UPDATE auth_device_authorization SET status='consumed', source_session_id=NULL, source_binding=NULL, source_slot=NULL
         WHERE device_hash=$1 AND status='approved' AND source_session_id=$2 AND source_binding=$3
         AND expires_at>clock_timestamp()`,
        [deviceHash, browser.id, row.source_binding],
      );
      if (!result.rowCount) deny(400, 'invalid_grant');
    });
    return json({
      access_token: token.accessToken,
      token_type: 'Bearer',
      expires_in: token.expiresIn,
      scope: deviceScopes.join(' '),
    });
  }

  async function revokeSession(accountId: string, epoch: number, sessionId: string) {
    if (!access.invalidateAccount) deny(503, 'temporarily_unavailable');
    const current = await access.readAccount(accountId);
    if (!current || current.accountId !== accountId || current.authnEpoch < epoch) return;
    if (!invalidated(current, accountId, epoch)) {
      const proof = {
        input: Object.freeze({
          accountId,
          previousEpoch: epoch,
          reason: 'session-revocation' as const,
          deviceSessionId: sessionId,
        }),
        live: true,
      };
      try {
        const receipt = await invalidation.run(proof, () => access.invalidateAccount!(proof.input));
        if (receipt.accountId !== accountId || !receipt.receiptId || receipt.minimumAuthnEpoch <= epoch)
          deny(503, 'temporarily_unavailable');
      } catch (error) {
        if (!invalidated(await access.readAccount(accountId), accountId, epoch)) throw error;
      } finally {
        proof.live = false;
      }
      if (!invalidated(await access.readAccount(accountId), accountId, epoch)) deny(503, 'temporarily_unavailable');
    }
    await database.query('DELETE FROM session WHERE id=$1 AND "userId"=$2 AND "clientId"=$3', [
      sessionId,
      accountId,
      clientId,
    ]);
  }
  async function revoke(fields: URLSearchParams) {
    clientFields(fields, ['token', 'token_type_hint']);
    const token = fields.get('token');
    if (!token) deny(400, 'invalid_request');
    const hint = fields.get('token_type_hint');
    if (hint && hint !== 'access_token' && hint !== 'refresh_token') deny(400, 'invalid_request');
    const keys = createLocalJWKSet(await input.getJwks());
    let claims;
    try {
      ({ payload: claims } = await jwtVerify(token, keys, {
        issuer,
        audience: input.audience,
        algorithms: ['ES256'],
        typ: 'at+jwt',
        requiredClaims: ['sub', 'iat', 'exp', 'sid', 'authn_epoch'],
      }));
    } catch (error) {
      if (!(error instanceof errors.JOSEError)) throw error;
    }
    if (
      claims?.client_id === clientId &&
      claims.aud === input.audience &&
      typeof claims.sub === 'string' &&
      typeof claims.sid === 'string' &&
      claims.sid.length > 0 &&
      claims.sid.length <= 1024 &&
      typeof claims.authn_epoch === 'number' &&
      Number.isSafeInteger(claims.authn_epoch) &&
      claims.authn_epoch > 0
    ) {
      await revokeSession(claims.sub, claims.authn_epoch, claims.sid);
    }
    return json(null);
  }

  return {
    async handler(request: Request, url: URL, deadline: number) {
      const browserPath = url.pathname === '/device/verify/inspect' || url.pathname === '/device/verify/decide';
      if (url.pathname !== '/device_authorization' && !browserPath) return;
      return answer(async () => {
        if (request.method !== 'POST' || url.origin !== issuer || url.search || request.headers.has('authorization'))
          deny(400, 'invalid_request');
        if (!browserPath) {
          if (request.headers.has('cookie') || request.headers.has('origin')) deny(400, 'invalid_request');
          return start(request);
        }
        if (request.headers.get('origin') !== issuer || request.headers.get('sec-fetch-site') === 'cross-site')
          deny(403, 'access_denied');
        const body = await input.readJson(request);
        const browser = await input.browserEvidence(request.headers);
        return url.pathname.endsWith('/inspect') ? inspect(body, browser, deadline) : decide(body, browser, deadline);
      });
    },
    protocol(request: Request, path: string, fields: URLSearchParams, deadline: number): Promise<Response> | undefined {
      if (fields.get('client_id') !== clientId && !(path === '/token' && fields.get('grant_type') === grantType))
        return;
      return answer(async () => {
        if (request.headers.has('cookie') || request.headers.has('authorization') || request.headers.has('origin'))
          deny(400, 'invalid_request');
        return path === '/token' ? poll(fields, deadline) : revoke(fields);
      });
    },
    async discovery() {
      if (!access.canUseDeviceAuthorization || !(await input.readClient())) return;
      return { endpoint: `${issuer}/device_authorization`, grantType };
    },
    revokeSession,
    verifyInvalidation(opaque: unknown) {
      const proof = invalidation.getStore();
      return proof?.live === true && proof.input === opaque;
    },
  };
}

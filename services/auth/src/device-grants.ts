import {
  type DeviceClientId,
  type PersonalAgentLifetime,
  PERSONAL_AGENT_CLIENT_ID,
  PERSONAL_AGENT_NAME,
  deviceScopeCeiling,
  isPersonalAgentLifetime,
  personalAgentLifetimeSeconds,
  deviceStatusBinding,
  isDeviceName,
  isInteractiveAuthenticationMethods,
  isDeviceScopeSet,
  type SessionProof,
  type TrustedAccessPorts,
} from '@rezics/auth-contract';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { JWTPayload } from 'jose';
import type { Pool, PoolClient } from 'pg';
import { signSessionAccessToken } from './session-proof-capability.ts';

export type DeviceTokens = {
  access_token: string;
  token_type: 'DPoP';
  expires_in: number;
  scope: string;
  account_id?: string;
  grant_id?: string;
  refresh_token?: string;
  refresh_expires_in?: number;
  agent_lifetime?: PersonalAgentLifetime;
  approval_expires_at?: number;
};

export type DeviceGrantOptions = {
  issuer: string;
  audience: string;
  secret: string;
  database: Pool;
  access: Pick<TrustedAccessPorts, 'canUseDeviceAuthorization'>;
  signDeviceToken(claims: JWTPayload): Promise<string>;
  withIssuance<T>(client: string, action: () => Promise<T>): Promise<T>;
  withConsent<T>(owner: string, client: string, action: (connection: PoolClient) => Promise<T>): Promise<T>;
};

type Grant = {
  id: string;
  userId: string;
  grantedScope: string;
  authTime: number;
  authMethods: string;
  authnEpoch: number;
  expiresAt: Date;
  createdAt: Date;
  agent_lifetime: PersonalAgentLifetime | null;
  device_grant_id: string;
  dpop_jkt: string;
  device_generation: number;
  device_name: string | null;
};
const columns = `s.id,s."userId",s."grantedScope",s."authTime",s."authMethods",s."authnEpoch",s."expiresAt",s."createdAt",s.agent_lifetime,
                 s.dpop_jkt,s.device_grant_id,s.device_generation,s.device_name`;
const refreshPattern = /^rd1\.([A-Za-z0-9_-]{43})\.(0|[1-9][0-9]{0,9})\.([A-Za-z0-9_-]{43})$/;
const digestPattern = /^[A-Za-z0-9_-]{43}$/;
export const deviceIdleSeconds = 30 * 24 * 60 * 60;

/** A family is one bounded native session. Rotation needs only a counter.
 * An authenticated earlier counter proves reuse without a token history.
 */
export function deviceGrants(
  input: DeviceGrantOptions,
  clientId: DeviceClientId,
  deny: (status: number, error: string) => never,
) {
  const { database, access } = input;
  const ceiling = [...deviceScopeCeiling(clientId)].sort();
  const mac = (purpose: string, ...args: unknown[]) =>
    createHmac('sha256', input.secret)
      .update(JSON.stringify(['launcher-v1', purpose, input.issuer, input.audience, clientId, ...args]))
      .digest('base64url');
  const same = (a: string, b: string) => timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const binding = (g: Grant) =>
    createHash('sha256')
      .update(
        deviceStatusBinding(
          g.id,
          g.userId,
          g.authnEpoch,
          g.authTime,
          g.authMethods.split(' '),
          g.grantedScope,
          g.dpop_jkt,
        ),
      )
      .digest('base64url');

  function parseRefresh(value: string, jkt: string) {
    const match = refreshPattern.exec(value);
    if (!match) return null;
    const grantId = match[1]!;
    const generation = Number(match[2]);
    if (generation > 2147483647 || !same(mac('refresh', grantId, generation, jkt), match[3]!)) return null;
    return { grantId, generation };
  }

  async function current(grantId: string, lock = false) {
    const result = await database.query<Grant>(
      `SELECT ${columns}
       FROM session s
       JOIN auth_client c ON c.client_id=s."clientId"
       JOIN auth_client_coverage v ON v.client_id=c.client_id
       JOIN auth_consent a ON a.account_id=s."userId" AND a.client_id=c.client_id
       WHERE s.device_grant_id=$1 AND s."clientId"=$2 AND s."expiresAt">clock_timestamp()
         AND s."createdAt"+interval '2160 hours'>clock_timestamp()
         AND c.first_party AND NOT c.disabled AND NOT c.erasure_fenced AND v.ready AND c.scopes=$3::text[]
         AND ($4::text IS NULL OR (c.display_name_writer=1 AND c.display_name=$4))
         AND cardinality(a.scopes)=0 AND a.pending_reference IS NULL
         AND a.pending_scopes IS NULL
         AND NOT EXISTS (SELECT 1 FROM auth_client_reduction r WHERE r.client_id=c.client_id)
         AND NOT EXISTS (SELECT 1 FROM auth_kind_consent_transition t WHERE t.state<>'applied'
           AND (t.transition_kind='restore' OR (t.client_id=$2 AND (t.account_id IS NULL OR t.account_id=s."userId"))))
       ${lock ? 'FOR UPDATE OF s' : ''}`,
      [grantId, clientId, ceiling, clientId === PERSONAL_AGENT_CLIENT_ID ? PERSONAL_AGENT_NAME : null],
    );
    return result.rows[0];
  }

  async function admitted(g: Grant, deadline: number) {
    if (!access.canUseDeviceAuthorization) deny(503, 'temporarily_unavailable');
    return access.canUseDeviceAuthorization({ clientId, accountId: g.userId, authnEpoch: g.authnEpoch, deadline });
  }

  async function tokens(g: Grant): Promise<DeviceTokens> {
    const scope = g.grantedScope.split(' ');
    const amr = g.authMethods.split(' ');
    if (!isDeviceScopeSet(clientId, scope) || !isInteractiveAuthenticationMethods(amr)) deny(400, 'invalid_grant');
    const lifetime = g.agent_lifetime;
    if (clientId === PERSONAL_AGENT_CLIENT_ID && (!isPersonalAgentLifetime(lifetime) || !g.device_name))
      deny(400, 'invalid_grant');
    const proof: SessionProof = {
      account_id: g.userId,
      client_id: clientId,
      scope,
      auth_time: g.authTime,
      authn_epoch: g.authnEpoch,
      amr,
    };
    let expiration = 0;
    const accessToken = await signSessionAccessToken(
      {
        sign(claims) {
          expiration = claims.exp;
          return input.signDeviceToken({
            ...claims,
            sid: g.id,
            cnf: { jkt: g.dpop_jkt },
            grant_id: g.device_grant_id,
            device_check: mac('status', g.device_grant_id, binding(g), claims.exp),
          });
        },
      },
      input,
      proof,
      g.expiresAt.getTime(),
    );
    const now = Date.now();
    const expiresIn = Math.floor(expiration - now / 1000);
    if (expiresIn < 1) deny(400, 'invalid_grant');
    const result: DeviceTokens = {
      access_token: accessToken,
      token_type: 'DPoP',
      expires_in: expiresIn,
      scope: g.grantedScope,
    };
    if (g.device_name !== null) {
      if (!isDeviceName(g.device_name)) deny(400, 'invalid_grant');
      if (lifetime) {
        result.agent_lifetime = lifetime;
        result.approval_expires_at =
          lifetime === 'extended'
            ? Math.floor(g.createdAt.getTime() / 1000) + personalAgentLifetimeSeconds(lifetime)
            : Math.floor(g.expiresAt.getTime() / 1000);
      }
      result.account_id = g.userId;
      result.grant_id = g.device_grant_id;
      result.refresh_token = `rd1.${g.device_grant_id}.${g.device_generation}.${mac('refresh', g.device_grant_id, g.device_generation, g.dpop_jkt)}`;
      result.refresh_expires_in = Math.min(deviceIdleSeconds, Math.floor((g.expiresAt.getTime() - now) / 1000));
    }
    return result;
  }

  async function consumeProof(digest: string) {
    // Also reclaim a bounded number on use so busy API traffic cannot outrun the scheduled sweep.
    const result = await database.query(
      `WITH expired AS MATERIALIZED (
         SELECT digest FROM auth_dpop_replay WHERE expires_at < statement_timestamp()
         ORDER BY expires_at, digest LIMIT 2 FOR UPDATE SKIP LOCKED
       ), removed AS (
         DELETE FROM auth_dpop_replay WHERE digest IN (SELECT digest FROM expired)
       )
       INSERT INTO auth_dpop_replay(digest) VALUES ($1) ON CONFLICT DO NOTHING`,
      [digest],
    );
    return result.rowCount === 1;
  }

  return {
    consumeProof,
    /** Called inside the transaction consuming the approved code and creating the session. */
    async establish(id: string, deviceName: string | null, jkt: string, lifetime: PersonalAgentLifetime | null) {
      const result = await database.query<Grant>(
        `UPDATE session s SET device_grant_id=$2,device_name=$3,dpop_jkt=$5,agent_lifetime=$6
         WHERE id=$1 AND "clientId"=$4 AND device_grant_id IS NULL RETURNING ${columns}`,
        [id, randomBytes(32).toString('base64url'), deviceName, clientId, jkt, lifetime],
      );
      return tokens(result.rows[0] ?? deny(400, 'invalid_grant'));
    },

    async refresh(value: string, requested: string | null, deadline: number, jkt: string) {
      const { grantId, generation } = parseRefresh(value, jkt) ?? deny(400, 'invalid_grant');
      const before = await current(grantId);
      if (!before?.device_name || before.dpop_jkt !== jkt || generation > before.device_generation)
        deny(400, 'invalid_grant');
      if (generation < before.device_generation) {
        await database.query('DELETE FROM session WHERE device_grant_id=$1 AND "clientId"=$2 AND dpop_jkt=$3', [
          grantId,
          clientId,
          jkt,
        ]);
        deny(400, 'invalid_grant');
      }
      if (!(await admitted(before, deadline))) deny(400, 'access_denied');
      const result = await input.withIssuance(clientId, () =>
        input.withConsent(before.userId, clientId, async (connection) => {
          const row = await current(grantId, true);
          if (!row?.device_name || row.dpop_jkt !== jkt || row.id !== before.id || row.userId !== before.userId)
            return null;
          if (row.device_generation !== generation) {
            // Commit the deletion before returning invalid_grant to the losing caller.
            await connection.query('DELETE FROM session WHERE id=$1', [row.id]);
            return null;
          }
          const prior = row.grantedScope.split(' ');
          const next = requested === null ? prior : requested.split(' ');
          if (!isDeviceScopeSet(clientId, next) || next.some((scope) => !prior.includes(scope)))
            deny(400, 'invalid_scope');
          const updated = await connection.query<Grant>(
            `UPDATE session s SET device_generation=device_generation+1,"grantedScope"=$2,
               "updatedAt"=clock_timestamp(),
               "expiresAt"=CASE WHEN agent_lifetime IS NULL OR agent_lifetime='extended'
                 THEN least(clock_timestamp()+interval '720 hours',"createdAt"+interval '2160 hours')
                 ELSE "expiresAt" END
             WHERE id=$1 AND "expiresAt">clock_timestamp() AND "createdAt"+interval '2160 hours'>clock_timestamp()
             RETURNING ${columns}`,
            [row.id, next.sort().join(' ')],
          );
          return updated.rows[0] ? tokens(updated.rows[0]) : null;
        }),
      );
      return result ?? deny(400, 'invalid_grant');
    },

    async revokeRefresh(value: string, jkt: string) {
      const family = parseRefresh(value, jkt);
      if (!family) return false;
      await database.query(
        'DELETE FROM session WHERE device_grant_id=$1 AND "clientId"=$2 AND device_name IS NOT NULL AND dpop_jkt=$3',
        [family.grantId, clientId, jkt],
      );
      return true;
    },

    /** Kernel sends a purpose-specific proof only. It cannot be redeemed or used as a bearer. */
    async status(body: Record<string, unknown>, deadline: number) {
      const { grant_id: id, device_check: proof, binding: digest, exp, replay } = body;
      if (
        Object.keys(body).length !== 7 ||
        body.client_id !== clientId ||
        typeof body.catalogue !== 'boolean' ||
        typeof replay !== 'string' ||
        !digestPattern.test(replay) ||
        typeof exp !== 'number' ||
        !Number.isSafeInteger(exp) ||
        typeof digest !== 'string' ||
        !digestPattern.test(digest) ||
        typeof id !== 'string' ||
        typeof proof !== 'string' ||
        !digestPattern.test(id) ||
        !digestPattern.test(proof)
      )
        deny(400, 'invalid_request');
      if (exp <= Date.now() / 1000 || !same(mac('status', id, digest, exp), proof)) deny(401, 'invalid_token');
      const row = await current(id);
      if (!row || !same(binding(row), digest) || !(await admitted(row, deadline))) deny(401, 'invalid_token');
      if (!(await consumeProof(replay))) deny(401, 'invalid_token');
      // Only the mounted OpenAPI route can bypass consumption in Kernel. A racing second
      // proof must lose here, before either caller can use the one-request approval again.
      if (row.agent_lifetime === 'once' && !body.catalogue) {
        const consumed = await database.query(
          `DELETE FROM session WHERE id=$1 AND device_grant_id=$2 AND "clientId"=$3
             AND "grantedScope"=$4 AND "expiresAt">clock_timestamp() AND agent_lifetime='once'`,
          [row.id, id, clientId, row.grantedScope],
        );
        if (consumed.rowCount !== 1) deny(401, 'invalid_token');
      }
      return new Response(null, {
        status: 204,
        headers: { 'Cache-Control': 'private, no-store', 'X-Rezics-Device-Status': 'active' },
      });
    },

    async reduce(body: Record<string, unknown>, browser: { id: string; proof: SessionProof }) {
      const { session_id: id, reviewed_session_id: viewer, reviewed_scopes: reviewed, scopes } = body;
      if (
        Object.keys(body).length !== 4 ||
        typeof id !== 'string' ||
        !id ||
        id.length > 1024 ||
        viewer !== browser.id ||
        !isDeviceScopeSet(clientId, reviewed) ||
        !isDeviceScopeSet(clientId, scopes) ||
        scopes.length >= reviewed.length ||
        scopes.some((scope) => !reviewed.includes(scope))
      )
        deny(400, 'invalid_request');
      const result = await database.query(
        `UPDATE session s SET "grantedScope"=$1
         WHERE id=$2 AND "userId"=$3 AND "clientId"=$4 AND device_name IS NOT NULL
           AND "grantedScope"=$5 AND "expiresAt">clock_timestamp()
           AND EXISTS (SELECT 1 FROM session WHERE id=$6 AND "userId"=$3 AND "expiresAt">clock_timestamp())`,
        [scopes.sort().join(' '), id, browser.proof.account_id, clientId, reviewed.sort().join(' '), viewer],
      );
      if (!result.rowCount) deny(409, 'stale_review');
    },
  };
}

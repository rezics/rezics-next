export { readNativeAccessTime } from './native-time.ts';
import { mainAuthority, verifyMainActor } from '../command/main-protocol.ts';
import { assertMainReadable } from '../command/main-stage.ts';
import { within, remaining } from './deadline.ts';
export { deadlineClient, within } from './deadline.ts';
import {
  accessCheckout,
  addAccessWork,
  EMPTY_ACCESS_WORK,
  type AccessWork,
  type AccessWorkAccounting,
} from './work.ts';
import { readNativePermissionAccount } from './account-authority.ts';
import { authoritativeTimeValue } from '../command/command.ts';
import {
  PERSONAL_AGENT_CLIENT_ID,
  isDeviceClientId,
  personalAgentActions,
  MAX_CONSENTED_SCOPES,
  MAX_CONSENTED_SCOPE_OCTETS,
} from '@rezics/auth-contract';
import { activeDevice } from './device-status.ts';
import { identityExpired, type IdentityExpiry } from './identity-expiry.ts';
import { systemClock, type KernelClock } from '../clock.ts';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from './unavailable.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import {
  createRemoteJWKSet,
  customFetch,
  errors,
  jwksCache,
  jwtVerify,
  type ExportedJWKSCache,
  type FetchImplementation,
  type JWTPayload,
} from 'jose';
import {
  AuthenticationError,
  type Access,
  type AccessContext,
  type AccountActor,
  type AuthenticationContext,
} from './check.ts';
import { consumeDurableIdentity, type DurableIdentity } from './durable-identity.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import { approvedIdentityClaims, type ApprovedIdentity } from './approved-identity.ts';
import { readAccount, type Account } from './account-data.ts';
import { readAssignment } from './delegation-read.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { PoolClient } from 'pg';
import { bindAccountRateIdentity, stageDurableRateIdentity } from './write-rate-identity.ts';
import { ProblemError } from '../http/problem-error.ts';
import {
  AUTHENTICATION_JWKS_LIMITS,
  authenticationIdentityWorkBound,
  authenticationVerificationWorkBound,
  installOriginalAuthenticator,
  runOriginalAuthentication,
  type OriginalAuthenticationInvocation,
} from './authentication-work.ts';

export { requireAccessDeadline };

export type AuthenticationConfig = {
  issuer: string;
  audience: string;
  jwksUrl: string;
  /** Public JWKS transport only. No credential, token or private key is passed. */
  fetch?: FetchImplementation;
  /** Private same-issuer transport for non-redeemable device status proofs. */
  deviceStatusFetch?: (request: Request) => Promise<Response>;
};

type Identity = IdentityExpiry & {
  account: Account;
  pool: AccessContext['pool'];
  deadline: number;
  observedAt: number;
  requestContext?: AccessContext;
  requestWork?: AccessContext['work'];
  requestTime?: AuthoritativeTime;
  durableTime?: AuthoritativeTime;
  durableAction?: string;
};
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const uuidPattern = new RegExp(`^${uuid}$`);
const requestedByPattern = new RegExp(`^urn:rezics:request:(${uuid}):(${uuid})$`);
const routeOf = (id: string) => Number.parseInt(id.slice(24, 28), 16);
const invalid = () => new AuthenticationError(401, 'Bearer error="invalid_token"');

const scopePattern = /^[\x21\x23-\x5b\x5d-\x7e]+$/;
const VERIFIED_TOKEN_LIMIT = 256;
const VERIFIED_TOKEN_MAX_LENGTH = 4_096;
const VERIFIED_TOKEN_MAX_AGE_MS = 30_000;
type VerifiedToken = Awaited<ReturnType<typeof jwtVerify>>;
type CachedVerification = Readonly<{ result: VerifiedToken; checkedAt: number; validUntil: number }>;

type AuthenticationMetrics = {
  jwksFetches: number;
  fetchedKeyCounts: number[];
  scannedKeys: number;
  jwksUsage: AccessWork;
};
type AuthenticationInvocation = Readonly<{
  token: string;
  pool: AccessContext['pool'];
  deadline: number;
  work?: AccessWorkAccounting;
  metrics: AuthenticationMetrics;
}>;

function authenticationMetrics(): AuthenticationMetrics {
  return { jwksFetches: 0, fetchedKeyCounts: [], scannedKeys: 0, jwksUsage: EMPTY_ACCESS_WORK };
}

/** Read only a bounded public JWKS response; keep JOSE's own parser and key selection authoritative. */
async function boundedJwksResponse(
  response: Response,
  deadline: number,
): Promise<Readonly<{ response: Response; bytes: number; keys: number }>> {
  if (response.status !== 200 || response.body === null) return { response, bytes: 0, keys: 0 };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await within(deadline, () => reader.read());
      if (done) break;
      size += value.byteLength;
      if (size > AUTHENTICATION_JWKS_LIMITS.responseBytes) {
        await within(deadline, () => reader.cancel());
        throw new TypeError('JWKS response exceeds the supported byte limit');
      }
      chunks.push(value);
    }
  } catch (error) {
    try {
      await within(deadline, () => reader.cancel());
    } catch {
      // Preserve the first read, size or deadline failure.
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const parsed = JSON.parse(new TextDecoder().decode(body)) as unknown;
  const keys =
    typeof parsed === 'object' && parsed !== null && 'keys' in parsed && Array.isArray(parsed.keys)
      ? parsed.keys.length
      : 0;
  if (keys > AUTHENTICATION_JWKS_LIMITS.keys)
    throw new TypeError(`JWKS contains more than ${AUTHENTICATION_JWKS_LIMITS.keys} supported keys`);
  return {
    response: new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    }),
    bytes: size,
    keys,
  };
}

function settings(config?: AuthenticationConfig): AuthenticationConfig {
  const value = config ?? {
    issuer: process.env.AUTH_ISSUER ?? '',
    audience: process.env.AUTH_AUDIENCE ?? '',
    jwksUrl: process.env.AUTH_JWKS_URL ?? '',
  };
  const issuer = new URL(value.issuer);
  const audience = new URL(value.audience);
  const jwks = new URL(value.jwksUrl);
  const localHttp = issuer.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(issuer.hostname);
  if (
    (issuer.protocol !== 'https:' && !localHttp) ||
    issuer.origin !== value.issuer ||
    audience.protocol !== 'https:' ||
    audience.username ||
    audience.password ||
    audience.hash ||
    jwks.protocol !== issuer.protocol ||
    jwks.origin !== issuer.origin ||
    jwks.href !== value.jwksUrl ||
    jwks.username ||
    jwks.password ||
    /[?#]/.test(value.jwksUrl)
  )
    throw invalid();
  return { ...value };
}

function claims(payload: JWTPayload, config: AuthenticationConfig, at: Date, scopeClaimLimit: number): void {
  const now = Math.floor(at.getTime() / 1000);
  if (
    payload.iss !== config.issuer ||
    payload.aud !== config.audience ||
    typeof payload.sub !== 'string' ||
    payload.sub.length !== 36 ||
    !uuidPattern.test(payload.sub) ||
    typeof payload.client_id !== 'string' ||
    !payload.client_id ||
    payload.client_id.length > 1024 ||
    typeof payload.scope !== 'string' ||
    payload.scope.length > scopeClaimLimit ||
    (payload.scope !== '' &&
      (payload.scope.split(' ').length > MAX_CONSENTED_SCOPES ||
        payload.scope.split(' ').some((scope) => !scope || scope.length > 128 || !scopePattern.test(scope)))) ||
    !Number.isSafeInteger(payload.authn_epoch) ||
    (payload.authn_epoch as number) <= 0 ||
    !Number.isSafeInteger(payload.iat) ||
    payload.iat! <= 0 ||
    payload.iat! > now ||
    !Number.isSafeInteger(payload.exp) ||
    payload.exp! <= now ||
    payload.exp! <= payload.iat! ||
    payload.exp! - payload.iat! > 300 ||
    !Number.isSafeInteger(payload.auth_time) ||
    (payload.auth_time as number) < 0 ||
    (payload.auth_time as number) > payload.iat! ||
    !Array.isArray(payload.amr) ||
    !payload.amr.length ||
    payload.amr.length > 100 ||
    payload.amr.some(
      (method) => typeof method !== 'string' || !method || method.length > 128 || !scopePattern.test(method),
    ) ||
    Object.hasOwn(payload, 'act')
  )
    throw invalid();
}

/** Each factory owns its key cache and its opaque, immutable request identities. */
export function createAuthenticator(configuration?: AuthenticationConfig, clock: KernelClock = systemClock) {
  const scopeClaimLimit = MAX_CONSENTED_SCOPE_OCTETS;
  const approvalScope = Object.freeze({});
  const durableScope = Object.freeze({});
  const identities = new WeakMap<AccountActor, Identity>();
  const calls = new AsyncLocalStorage<AuthenticationInvocation>();
  const keySet: Partial<ExportedJWKSCache> = {};
  const verifiedTokens = new Map<string, CachedVerification>();
  let cachedKeySet: ExportedJWKSCache['jwks'] | undefined;
  let verifier:
    | {
        config: AuthenticationConfig;
        keys: ReturnType<typeof createRemoteJWKSet>;
        meteredKeys: ReturnType<typeof createRemoteJWKSet>;
      }
    | undefined;
  function resolveVerifier() {
    if (!verifier) {
      const config = settings(configuration);
      const transport = config.fetch ?? globalThis.fetch;
      const keys = createRemoteJWKSet(new URL(config.jwksUrl), {
        cacheMaxAge: AUTHENTICATION_JWKS_LIMITS.cacheMilliseconds,
        cooldownDuration: AUTHENTICATION_JWKS_LIMITS.cooldownMilliseconds,
        timeoutDuration: AUTHENTICATION_JWKS_LIMITS.timeoutMilliseconds,
        [jwksCache]: keySet as ExportedJWKSCache,
        [customFetch]: async (url, init) => {
          const invocation = calls.getStore();
          if (!invocation) throw invalid();
          const stats = { bytes: 0, keys: 0 };
          const dispatch = async () => {
            invocation.metrics.jwksFetches++;
            const response = await within(invocation.deadline, () =>
              transport(url, {
                ...init,
                signal: AbortSignal.any([init.signal, AbortSignal.timeout(remaining(invocation.deadline))]),
              }),
            );
            const bounded = await boundedJwksResponse(response, invocation.deadline);
            stats.bytes = bounded.bytes;
            stats.keys = bounded.keys;
            invocation.metrics.fetchedKeyCounts.push(bounded.keys);
            invocation.metrics.jwksUsage = addAccessWork(invocation.metrics.jwksUsage, {
              keys: 0,
              points: 1,
              witnesses: 0,
              rows: bounded.keys,
              bytes: bounded.bytes,
              emptySeeks: 0,
            });
            return bounded.response;
          };
          if (!invocation.work) return dispatch();
          return invocation.work.run(
            'access.authentication.jwks-fetch',
            {
              keys: 0,
              points: 1,
              witnesses: 0,
              rows: AUTHENTICATION_JWKS_LIMITS.keys,
              bytes: AUTHENTICATION_JWKS_LIMITS.responseBytes,
              emptySeeks: 0,
            },
            dispatch,
            () => ({
              keys: 0,
              points: 1,
              witnesses: 0,
              rows: stats.keys,
              bytes: stats.bytes,
              emptySeeks: 0,
            }),
            'owner',
            invocation.deadline,
          );
        },
      });
      let cachedKeyCount = 0;
      const meteredKeys = Object.defineProperties(
        async (...args: Parameters<typeof keys>) => {
          const invocation = calls.getStore();
          if (!invocation) throw invalid();
          const wasFresh = keys.fresh;
          const before = keySet.jwks;
          const previousKeyCount = before?.keys.length ?? cachedKeyCount;
          const headerKid = args[0]?.kid;
          const matchedCachedKey =
            typeof headerKid === 'string' && before?.keys.some((candidate) => candidate.kid === headerKid) === true;
          const fetchStart = invocation.metrics.jwksFetches;
          const setStart = invocation.metrics.fetchedKeyCounts.length;
          const receivedCounts = () => invocation.metrics.fetchedKeyCounts.slice(setStart);
          const fetchCount = () => invocation.metrics.jwksFetches - fetchStart;
          const currentKeyCount = () => keySet.jwks?.keys.length ?? cachedKeyCount;
          const setCachedCount = (fallback: number) => {
            cachedKeyCount = currentKeyCount() || fallback;
          };
          try {
            const key = await keys(...args);
            const after = receivedCounts();
            const fetched = fetchCount();
            const current = currentKeyCount();
            const scans = wasFresh
              ? previousKeyCount + (!matchedCachedKey ? current : 0)
              : fetched >= 2
                ? (after[0] ?? previousKeyCount) + (after[1] ?? after.at(-1) ?? current)
                : (after[0] ?? current);
            invocation.metrics.scannedKeys += scans;
            setCachedCount(after.at(-1) ?? current);
            return key;
          } catch (error) {
            const after = receivedCounts();
            const fetched = fetchCount();
            const current = currentKeyCount();
            let scans = 0;
            if (error instanceof errors.JWKSNoMatchingKey) {
              if (wasFresh) scans = previousKeyCount + (after.at(-1) ?? current);
              else if (fetched >= 2) scans = (after[0] ?? previousKeyCount) + (after[1] ?? after.at(-1) ?? current);
              else if (fetched === 1) scans = (after[0] ?? current) + current;
              else scans = current * 2;
              setCachedCount(after.at(-1) ?? current);
            } else if (error instanceof errors.JWKSMultipleMatchingKeys) {
              scans = wasFresh ? previousKeyCount : (after[0] ?? current);
              setCachedCount(after.at(-1) ?? current);
            } else if (wasFresh) {
              // A fresh local set is selected before any optional no-match reload.
              scans = previousKeyCount + (fetched >= 1 && keys.fresh && !matchedCachedKey ? current : 0);
              setCachedCount(after.at(-1) ?? current);
            } else if (keys.fresh) {
              scans = fetched >= 2 ? (after[0] ?? current) + (after[1] ?? current) : (after[0] ?? current);
              setCachedCount(after.at(-1) ?? current);
            }
            invocation.metrics.scannedKeys += scans;
            throw error;
          }
        },
        {
          coolingDown: { get: () => keys.coolingDown },
          fresh: { get: () => keys.fresh },
          reload: { value: keys.reload },
          reloading: { get: () => keys.reloading },
          jwks: { value: keys.jwks },
        },
      ) as typeof keys;
      verifier = { config, keys, meteredKeys };
    }
    return verifier;
  }

  type NativeAuthenticationContext = AccessContext & AuthenticationContext;
  const isRequestAbort = (context: NativeAuthenticationContext, error: unknown) =>
    context.signal?.aborted && Object.is(error, context.signal.reason);

  function readAuthenticationIdentity<T>(
    context: NativeAuthenticationContext,
    read: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    return accessCheckout(context.work, () =>
      withBoundedReadConnection(context.pool, context.deadline, read, {
        ...(context.signal && { signal: context.signal }),
        deadlineError: () => new AccessUnavailableError('deadline'),
        mapError: (error) => {
          throwAccessUnavailable(error, context.deadline);
          return isRequestAbort(context, error) ? error : new AccessUnavailableError('overloaded');
        },
        isUncertainSettledQueryError: () => true,
      }),
    );
  }

  const authenticateCurrent = async (
    token: string,
    context: NativeAuthenticationContext,
    dpopRequest?: Request,
  ): Promise<AccountActor> => {
    try {
      remaining(context.deadline);
      context.signal?.throwIfAborted();
      const { config, keys, meteredKeys } = resolveVerifier();
      const at = new Date();
      const checkedAt = at.getTime();
      const tokenDigest =
        token.length <= VERIFIED_TOKEN_MAX_LENGTH
          ? createHash('sha256').update(token, 'utf16le').digest('base64url')
          : undefined;
      let verifiedAgainst: ExportedJWKSCache['jwks'] | undefined;
      const verify = async () => {
        const currentKeySet = keys.fresh && !keys.reloading ? keySet.jwks : undefined;
        if (cachedKeySet !== currentKeySet) {
          verifiedTokens.clear();
          cachedKeySet = currentKeySet;
        }
        if (tokenDigest !== undefined) {
          const cached = verifiedTokens.get(tokenDigest);
          if (cached && checkedAt >= cached.checkedAt && checkedAt < cached.validUntil) return cached.result;
          verifiedTokens.delete(tokenDigest);
        }
        const result = await jwtVerify(token, context.work ? meteredKeys : keys, {
          currentDate: at,
          issuer: config.issuer,
          audience: config.audience,
          algorithms: ['ES256'],
          typ: 'at+jwt',
          requiredClaims: ['iss', 'aud', 'sub', 'client_id', 'scope', 'authn_epoch', 'iat', 'exp', 'auth_time', 'amr'],
        });
        // A concurrent reload can replace the exact key set that selected this key.
        // Only remember results verified throughout one stable, fresh set.
        if (currentKeySet === keySet.jwks && keys.fresh && !keys.reloading) verifiedAgainst = currentKeySet;
        return result;
      };
      let verified: VerifiedToken;
      if (!context.work) verified = await within(context.deadline, verify);
      else {
        const invocation = calls.getStore();
        if (!invocation) return context.work.unavailable('Auth ES256 verification invocation binding');
        if (
          invocation.token !== token ||
          invocation.pool !== context.pool ||
          invocation.deadline !== context.deadline ||
          invocation.work !== context.work
        )
          return context.work.unavailable('Auth ES256 verification invocation binding');
        const metrics = invocation.metrics;
        const outcome = await context.work.run(
          'access.authentication.jose-verify',
          authenticationVerificationWorkBound(token),
          async () => {
            try {
              return { state: 'verified' as const, value: await within(context.deadline, verify) };
            } catch (error) {
              if (error instanceof AccessUnavailableError) throw error;
              return { state: 'invalid' as const, error };
            }
          },
          (result) =>
            result.state === 'verified' || result.state === 'invalid'
              ? addAccessWork(
                  {
                    keys: metrics.scannedKeys,
                    points: 1,
                    witnesses: 0,
                    rows: 0,
                    bytes: Buffer.byteLength(token, 'utf8'),
                    emptySeeks: 0,
                  },
                  metrics.jwksUsage,
                )
              : undefined,
          'owner',
          context.deadline,
        );
        if (outcome.state === 'invalid') throw outcome.error;
        verified = outcome.value;
      }
      const { payload, protectedHeader } = verified;
      if (protectedHeader.typ !== 'at+jwt' || typeof protectedHeader.kid !== 'string' || !protectedHeader.kid)
        throw invalid();
      claims(payload, config, at, scopeClaimLimit);
      let scopes = payload.scope ? (payload.scope as string).split(' ') : [];
      if (payload.client_id === PERSONAL_AGENT_CLIENT_ID) {
        // No mounted operation means no authority (including direct ports and upgraded sockets).
        const actions = context.operationId && personalAgentActions(scopes, context.operationId);
        if (!actions || !dpopRequest) throw invalid();
        scopes = actions;
      }
      if (isDeviceClientId(payload.client_id)) {
        if (!dpopRequest || !(await activeDevice(config, payload, context, dpopRequest, token))) throw invalid();
      } else if (dpopRequest || Object.hasOwn(payload, 'cnf')) throw invalid();
      const accountId = payload.sub!;
      // Authentication keeps its single actor point read on the account anchor.
      const observedAt = Date.now();
      const account = await readAuthenticationIdentity(context, (client) =>
        readAccount(client, routeOf(accountId), accountId, context.work),
      );
      if (
        !account ||
        account.accountId !== accountId ||
        account.route !== routeOf(accountId) ||
        account.kind !== 'actor' ||
        (account.state !== 'active' && account.state !== 'suspended') ||
        account.fenced !== false ||
        BigInt(payload.authn_epoch as number) < account.minimumAuthnEpoch
      )
        throw invalid();
      let requestedBy: string | null = null;
      if (Object.hasOwn(payload, 'requested_by')) {
        const request = typeof payload.requested_by === 'string' ? requestedByPattern.exec(payload.requested_by) : null;
        if (!request || request[0] !== payload.requested_by) throw invalid();
        if (!mainAuthority(context.pool)) {
          const assignment = await readAuthenticationIdentity(context, (client) =>
            readAssignment(client, payload.requested_by as string, accountId, clock, context.work),
          );
          if (assignment.kind !== 'resolved') throw invalid();
        }
        requestedBy = payload.requested_by as string;
      }
      const expires = payload.exp! * 1000;
      remaining(context.deadline);
      if (new Date().getTime() >= expires) throw invalid();
      if (account.state === 'suspended') throw new ProblemError('account_suspended');
      context.signal?.throwIfAborted();
      if (
        tokenDigest !== undefined &&
        verifiedAgainst !== undefined &&
        verifiedAgainst === cachedKeySet &&
        verifiedAgainst === keySet.jwks &&
        keys.fresh &&
        !keys.reloading
      ) {
        verifiedTokens.set(tokenDigest, {
          result: verified,
          checkedAt,
          validUntil: Math.min(expires, checkedAt + VERIFIED_TOKEN_MAX_AGE_MS),
        });
        if (verifiedTokens.size > VERIFIED_TOKEN_LIMIT) verifiedTokens.delete(verifiedTokens.keys().next().value!);
      }
      const actor: AccountActor = Object.freeze({
        kind: 'account',
        accountId,
        clientId: payload.client_id as string,
        scopes: Object.freeze(scopes),
        requestedBy,
        authnEpoch: payload.authn_epoch as number,
      });
      const authority = mainAuthority(context.pool);
      if (authority) {
        await verifyMainActor(authority, actor, account.minimumAuthnEpoch, expires, context.deadline);
        await assertMainReadable(context.pool, accountId, context.deadline);
      }
      identities.set(actor, {
        account: Object.freeze(account),
        pool: context.pool,
        deadline: context.deadline,
        expires,
        expiryClock: 'wall',
        observedAt,
        requestContext: context,
        ...(context.work ? { requestWork: context.work } : {}),
        ...(context.time ? { requestTime: context.time } : {}),
      });
      bindAccountRateIdentity(actor, { ...context, actor }, account, expires, clock, 'wall');
      return actor;
    } catch (error) {
      throwAccessUnavailable(error, context.deadline);
      if (isRequestAbort(context, error)) throw error;
      if (error instanceof ProblemError && error.code === 'account_suspended') throw error;
      if (dpopRequest && error instanceof AuthenticationError && error.challenge.startsWith('DPoP ')) throw error;
      if (dpopRequest) throw new AuthenticationError(401, 'DPoP error="invalid_token"');
      throw invalid();
    }
  };
  const authenticate: Access['authenticate'] = async (
    token,
    context: NativeAuthenticationContext,
    dpopRequest?: Request,
  ) => {
    if (!context.work) {
      const invocation: AuthenticationInvocation = {
        token,
        pool: context.pool,
        deadline: context.deadline,
        metrics: authenticationMetrics(),
      };
      return calls.run(invocation, () => authenticateCurrent(token, context, dpopRequest));
    }
    const invocation: OriginalAuthenticationInvocation & { metrics: AuthenticationMetrics } = {
      token,
      pool: context.pool,
      deadline: context.deadline,
      work: context.work,
      metrics: authenticationMetrics(),
    };
    try {
      const result = await runOriginalAuthentication(authenticate, invocation, () =>
        calls.run(invocation, async () => {
          try {
            return { state: 'actor' as const, actor: await authenticateCurrent(token, context, dpopRequest) };
          } catch (error) {
            if (
              error instanceof AuthenticationError ||
              (error instanceof ProblemError && error.code === 'account_suspended')
            )
              return { state: 'denied' as const, error };
            throw error;
          }
        }),
      );
      if (result.value.state === 'denied') throw result.value.error;
      return result.value.actor;
    } catch (error) {
      throwAccessUnavailable(error, context.deadline);
      if (isRequestAbort(context, error)) throw error;
      if (error instanceof ProblemError && error.code === 'account_suspended') throw error;
      if (dpopRequest && error instanceof AuthenticationError && error.challenge.startsWith('DPoP ')) throw error;
      if (dpopRequest) throw new AuthenticationError(401, 'DPoP error="invalid_token"');
      throw invalid();
    }
  };
  installOriginalAuthenticator(authenticate);
  return {
    authenticate,
    /** Refresh only an identity already verified by THIS authenticator/pool.
     * No cryptography or key-fetch callback is treated as zero work. */
    async refresh(actor: AccountActor, context: AccessContext): Promise<boolean> {
      const proof = identities.get(actor);
      if (!proof || proof.pool !== context.pool || !context.work) return false;
      const deadline = Math.min(context.deadline, proof.deadline);
      try {
        remaining(deadline);
        const time = context.time;
        if (!time) return context.work.unavailable('Auth native account refresh requires a live AuthoritativeTime');
        authoritativeTimeValue(time);
        if (identityExpired(proof, clock)) return false;
        const { value: current } = await context.work.invocation(
          'access.authentication-account-refresh',
          authenticationIdentityWorkBound(false),
          () =>
            accessCheckout(context.work!, () =>
              withBoundedReadConnection(
                context.pool,
                deadline,
                (client) => readNativePermissionAccount(client, actor.accountId, context.work!),
                {
                  deadlineError: () => new AccessUnavailableError('deadline'),
                  mapError: (error) => {
                    throwAccessUnavailable(error, deadline);
                    return new AccessUnavailableError('overloaded');
                  },
                  isUncertainSettledQueryError: () => true,
                },
              ),
            ),
          deadline,
        );
        remaining(deadline);
        authoritativeTimeValue(time);
        const authority = mainAuthority(context.pool);
        if (authority && current) {
          await verifyMainActor(authority, actor, current.minimumAuthnEpoch, proof.expires, deadline);
          await assertMainReadable(context.pool, actor.accountId, deadline);
        }
        return (
          !identityExpired(proof, clock) &&
          !!current &&
          current.kind === 'actor' &&
          current.state === 'active' &&
          !current.fenced &&
          Number.isSafeInteger(actor.authnEpoch) &&
          actor.authnEpoch > 0 &&
          BigInt(actor.authnEpoch) >= current.minimumAuthnEpoch &&
          current.operatorAccountId === proof.account.operatorAccountId
        );
      } catch (error) {
        context.work.fail(error);
        throw error;
      }
    },
    approvalScope,
    durableScope,
    /** Private operation proof, not a row/Actor registration API. */
    async restoreDurable(
      proof: DurableIdentity,
      context: AccessContext,
      time: AuthoritativeTime,
    ): Promise<AccountActor> {
      // Main v1 has no durable/delegated command protocol.
      if (mainAuthority(context.pool)) throw invalid();
      const facts = consumeDurableIdentity(proof, durableScope, context, time);
      if (!facts) throw invalid();
      const { actor, account, deadline } = facts;
      remaining(deadline);
      identities.set(actor, {
        account,
        pool: context.pool,
        deadline,
        expires: Infinity,
        expiryClock: 'kernel',
        observedAt: Date.now(),
        durableTime: time,
        durableAction: facts.action,
      });
      stageDurableRateIdentity(actor, { pool: context.pool, actor, deadline }, account, time);
      return actor;
    },
    discardDurable(actor: AccountActor): void {
      if (identities.get(actor)?.durableTime) identities.delete(actor);
    },
    /** Internal native approval proof only. Reconstructed actors have no proof. */
    async restoreApproval(proof: ApprovedIdentity, context: AccessContext): Promise<AccountActor> {
      try {
        if (mainAuthority(context.pool)) throw invalid();
        const facts = approvedIdentityClaims(proof, approvalScope, context.pool);
        if (!facts) throw invalid();
        const { actor, expires } = facts;
        const work = context.work;
        remaining(context.deadline);
        if (work && work.deadline !== context.deadline)
          return work.unavailable('Auth approval restoration frame/deadline mismatch');
        if (clock().getTime() >= expires) throw invalid();
        const observedAt = Date.now();
        // This closed native body accepts no foreign callback. Completed denials
        // settle their actual reads; transport failures still consume the bound.
        const restoreCurrent = async (): Promise<Account | null> => {
          const account = await accessCheckout(work, () =>
            withBoundedReadConnection(
              context.pool,
              context.deadline,
              (client) => readAccount(client, routeOf(actor.accountId), actor.accountId, work),
              {
                deadlineError: () => new AccessUnavailableError('deadline'),
                mapError: (error) => {
                  throwAccessUnavailable(error, context.deadline);
                  return new AccessUnavailableError('overloaded');
                },
                isUncertainSettledQueryError: () => true,
              },
            ),
          );
          if (
            !account ||
            account.kind !== 'actor' ||
            account.state !== 'active' ||
            account.fenced ||
            !Number.isSafeInteger(actor.authnEpoch) ||
            actor.authnEpoch <= 0 ||
            BigInt(actor.authnEpoch) < account.minimumAuthnEpoch
          )
            return null;
          if (actor.requestedBy !== null) {
            const assignment = await accessCheckout(work, () =>
              withBoundedReadConnection(
                context.pool,
                context.deadline,
                (client) => readAssignment(client, actor.requestedBy, actor.accountId, clock, work),
                {
                  deadlineError: () => new AccessUnavailableError('deadline'),
                  mapError: (error) => {
                    throwAccessUnavailable(error, context.deadline);
                    return new AccessUnavailableError('overloaded');
                  },
                  isUncertainSettledQueryError: () => true,
                },
              ),
            );
            if (assignment.kind !== 'resolved') return null;
          }
          return account;
        };
        const account = work
          ? (
              await work.invocation(
                'access.approval-restoration',
                authenticationIdentityWorkBound(actor.requestedBy !== null),
                restoreCurrent,
                context.deadline,
              )
            ).value
          : await restoreCurrent();
        if (!account) throw invalid();
        remaining(context.deadline);
        if (clock().getTime() >= expires) throw invalid();
        identities.set(actor, {
          account: Object.freeze(account),
          pool: context.pool,
          deadline: context.deadline,
          expires,
          expiryClock: 'kernel',
          observedAt,
        });
        bindAccountRateIdentity(actor, { ...context, actor }, account, expires, clock, 'kernel');
        return actor;
      } catch (error) {
        throwAccessUnavailable(error, context.deadline);
        throw invalid();
      }
    },
    identity(actor: AccountActor): Identity | undefined {
      return identities.get(actor);
    },
  };
}

import { createProofKey, proofClockSkewSeconds, signDPoP } from '@rezics/auth-contract/dpop';
import {
  DEVICE_AUTHORIZATION_CLIENT_ID,
  DEVICE_AUTHORIZATION_SCOPES,
  PERSONAL_AGENT_CLIENT_ID,
  type DeviceClientId,
  type PersonalAgentLifetime,
  isDeviceName,
  isDeviceScopeSet,
  isPersonalAgentLifetime,
  personalAgentLifetimeSeconds,
} from '@rezics/auth-contract';
import { decodeJwt } from 'jose';
import { setTimeout as delay } from 'node:timers/promises';

type ProofKey = Awaited<ReturnType<typeof createProofKey>>;

/** Sign the final Kernel URL and method after client path rewriting, including each retry. */
export function deviceAccess(origin: string, token: string, key: ProofKey) {
  return {
    token,
    signedFetch(fetcher = fetch) {
      return (async (input, init) => {
        const source = input instanceof Request ? input : undefined;
        const url = new URL(source?.url ?? String(input));
        if (url.origin !== origin || url.username || url.password || !url.pathname.startsWith('/v1/'))
          throw new Error('Untrusted REZICS API target.');
        const method = (init?.method ?? source?.method ?? 'GET').toUpperCase();
        const headers = new Headers(init?.headers ?? source?.headers);
        headers.delete('cookie');
        headers.set('authorization', 'DPoP ' + token);
        headers.set('dpop', await signDPoP(key, method, url, token));
        return fetcher(source ?? url.href, {
          ...init,
          method,
          headers,
          redirect: 'error',
          credentials: 'omit',
          cache: 'no-store',
        });
      }) as typeof fetch;
    },
  };
}

const productionIssuer = 'https://auth.rezics.com';
const productionResource = 'https://api.rezics.com';
const developmentResource = 'https://api.rezics.test';
const deviceGrant = 'urn:ietf:params:oauth:grant-type:device_code';
const requestTimeout = 10_000;
const responseLimit = 16_384;
const idleLimit = 30 * 24 * 60 * 60;

type Timing = {
  now(): number;
  wait(ms: number, signal: AbortSignal): Promise<unknown>;
};

const realTime: Timing = {
  now: () => performance.now(),
  wait: (ms, signal) => delay(ms, undefined, { signal }),
};

function isDevelopmentOrigin(url: URL) {
  return url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
}

function deviceEndpoints(issuerSetting: string | undefined, catalogSetting: string) {
  const issuer = URL.parse(issuerSetting ?? productionIssuer);
  const catalog = URL.parse(catalogSetting);
  if (
    !issuer ||
    !catalog ||
    issuer.href !== `${issuer.origin}/` ||
    catalog.username ||
    catalog.password ||
    catalog.search ||
    catalog.hash ||
    !['/', '/v1', '/v1/'].includes(catalog.pathname)
  ) {
    throw new Error('Configure a REZICS issuer origin and Kernel URL.');
  }
  if (issuer.origin === productionIssuer && catalog.origin === productionResource) {
    return { issuer, resource: productionResource };
  }
  if (isDevelopmentOrigin(issuer) && isDevelopmentOrigin(catalog)) {
    return { issuer, resource: developmentResource };
  }
  throw new Error('Use the REZICS production endpoints together, or configure both endpoints for the local stack.');
}

async function readReply(response: Response): Promise<Record<string, unknown>> {
  if (!response.body) throw new Error('REZICS returned an invalid device authorization response.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > responseLimit) break;
      text += decoder.decode(value, { stream: true });
    }
    if (size <= responseLimit) {
      const result: unknown = JSON.parse(text + decoder.decode());
      if (result && typeof result === 'object' && !Array.isArray(result)) return result as Record<string, unknown>;
    }
  } catch {
    // Keep issuer response bytes out of the terminal.
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  throw new Error('REZICS returned an invalid device authorization response.');
}

function isSecondCount(value: unknown, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= maximum;
}

function refreshToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9._-]{32,256}$/iu.test(value);
}

function accessToken(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 8_192 && /^[A-Za-z0-9._~+/\-]+=*$/u.test(value);
}

function readOffer(reply: Record<string, unknown>, verificationUri: string) {
  const { device_code, user_code, expires_in } = reply;
  const interval = reply.interval === undefined ? 5 : reply.interval;
  if (
    typeof device_code !== 'string' ||
    !/^[A-Za-z0-9_-]{32,256}$/u.test(device_code) ||
    typeof user_code !== 'string' ||
    !/^[A-Z0-9-]{4,32}$/u.test(user_code) ||
    reply.verification_uri !== verificationUri ||
    !isSecondCount(expires_in, 1_800) ||
    !isSecondCount(interval, 1_800)
  ) {
    throw new Error('REZICS returned an invalid device authorization offer.');
  }
  return { deviceCode: device_code, userCode: user_code, expiresIn: expires_in, interval };
}

function readAccessToken(reply: Record<string, unknown>, expected: readonly string[]) {
  const { access_token, token_type, expires_in, scope } = reply;
  if (
    !accessToken(access_token) ||
    typeof token_type !== 'string' ||
    token_type.toLowerCase() !== 'dpop' ||
    !isSecondCount(expires_in, 300) ||
    typeof scope !== 'string' ||
    scope.split(' ').sort().join(' ') !== [...expected].sort().join(' ')
  ) {
    throw new Error('REZICS returned an invalid device session.');
  }
  return access_token;
}

/** Only Library has a short, unnamed read command. */
export function createLibraryDeviceClient(
  issuerSetting: string | undefined,
  catalogSetting: string,
  fetcher?: typeof fetch,
  time?: Timing,
) {
  const { named, authorize } = deviceClient(
    DEVICE_AUTHORIZATION_CLIENT_ID,
    issuerSetting,
    catalogSetting,
    fetcher,
    time,
  );
  return { ...named, authorize };
}

export function createPersonalAgentClient(
  issuerSetting?: string,
  catalogSetting = productionResource,
  fetcher?: typeof fetch,
  time?: Timing,
) {
  return deviceClient(PERSONAL_AGENT_CLIENT_ID, issuerSetting, catalogSetting, fetcher, time).named;
}

function deviceClient(
  clientId: DeviceClientId,
  issuerSetting: string | undefined,
  catalogSetting: string,
  fetcher: typeof fetch = fetch,
  time: Timing = realTime,
) {
  const { issuer, resource } = deviceEndpoints(issuerSetting, catalogSetting);
  const verificationUri = new URL('/device', issuer).href;

  async function post(path: string, data: Record<string, string>, signal: AbortSignal, key: ProofKey) {
    const url = new URL(path, issuer);
    return fetcher(url, {
      headers: { DPoP: await signDPoP(key, 'POST', url) },
      method: 'POST',
      body: new URLSearchParams({ client_id: clientId, resource, ...data }),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'manual',
      signal,
    });
  }

  async function exchange(
    request: Record<string, string>,
    showCode: (code: string, uri: string) => void,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    const key = await createProofKey();
    const startedAt = time.now();
    const start = await post(
      '/device_authorization',
      request,
      AbortSignal.any([signal, AbortSignal.timeout(requestTimeout)]),
      key,
    ).catch(() => {
      signal.throwIfAborted();
      throw new Error('Could not reach the REZICS issuer.');
    });
    if (!start.ok) {
      await start.body?.cancel().catch(() => {});
      throw new Error(
        start.status === 429
          ? 'REZICS is limiting new device authorizations. Wait before starting a new command.'
          : 'REZICS could not start device authorization.',
      );
    }
    const offer = readOffer(await readReply(start), verificationUri);
    signal.throwIfAborted();
    const expiresAt = startedAt + offer.expiresIn * 1_000;
    let interval = offer.interval * 1_000;
    if (time.now() < expiresAt) showCode(offer.userCode, verificationUri);
    while (time.now() < expiresAt) {
      await time.wait(Math.min(interval, expiresAt - time.now()), signal);
      const remaining = expiresAt - time.now();
      if (remaining <= 0) break;
      const pollTimeout = AbortSignal.timeout(Math.min(requestTimeout, Math.ceil(remaining)));
      const sentAt = Date.now();
      const poll = await post(
        '/token',
        { grant_type: deviceGrant, device_code: offer.deviceCode },
        AbortSignal.any([signal, pollTimeout]),
        key,
      ).catch(() => undefined);
      if (!poll?.ok) signal.throwIfAborted();
      if (poll && poll.status >= 300 && poll.status < 400) {
        await poll.body?.cancel().catch(() => {});
        throw new Error('REZICS could not complete device authorization.');
      }
      const reply = await (poll &&
        readReply(poll).catch((error: unknown) => {
          if (!pollTimeout.aborted) throw error;
        }));
      // If a reply survived cancellation, give the named client its chance to revoke.
      if (poll?.ok && reply) return { reply, key, sentAt };
      signal.throwIfAborted();
      if (!poll || !reply) {
        interval *= 2;
        continue;
      }
      if (reply.error === 'authorization_pending') continue;
      if (reply.error === 'slow_down') {
        interval += 5_000;
        continue;
      }
      if (reply.error === 'access_denied') throw new Error('REZICS device authorization was denied.');
      if (reply.error === 'expired_token') break;
      throw new Error('REZICS could not complete device authorization.');
    }
    signal.throwIfAborted();
    throw new Error('The REZICS device code expired. Run the command again for a new code.');
  }

  async function authorize(showCode: (code: string, uri: string) => void, signal: AbortSignal) {
    const scopes = DEVICE_AUTHORIZATION_SCOPES;
    const { reply, key } = await exchange({ scope: scopes.join(' ') }, showCode, signal);
    signal.throwIfAborted();
    const token = readAccessToken(reply, scopes);
    return {
      ...deviceAccess(new URL(catalogSetting).origin, token, key),
      revoke: () => revoke(token, 'access_token', key),
    };
  }

  async function approveDevice(
    name: string,
    requested: readonly string[],
    showCode: (code: string, uri: string) => void,
    signal: AbortSignal,
  ) {
    if (!isDeviceName(name) || !isDeviceScopeSet(clientId, requested))
      throw new Error('Choose a device name and permissions for this application.');
    const scopes = [...requested];
    const { reply, key, sentAt } = await exchange({ scope: scopes.join(' '), device_name: name }, showCode, signal);
    try {
      signal.throwIfAborted();
      return readSession(clientId, reply, scopes, key, sentAt);
    } catch (error) {
      // A successful first redemption has no saved family for a later disconnect. Use
      // only this issuer's reply and the fresh proof key, even when validation failed.
      if (clientId === PERSONAL_AGENT_CLIENT_ID) {
        if (refreshToken(reply.refresh_token)) await revoke(reply.refresh_token, 'refresh_token', key).catch(() => {});
        else if (accessToken(reply.access_token)) await revoke(reply.access_token, 'access_token', key).catch(() => {});
      }
      throw error;
    }
  }

  async function renewDevice(previous: DeviceGrant) {
    const sentAt = Date.now();
    if (!validGrant(previous, clientId) || previous.refreshUntil <= sentAt)
      throw new Error('Device access could not be renewed.');
    // A lost response can mean rotation succeeded. Never replay the old refresh token.
    const response = await post(
      '/token',
      { grant_type: 'refresh_token', refresh_token: previous.refresh },
      AbortSignal.timeout(requestTimeout),
      previous.key,
    ).catch(() => undefined);
    if (!response?.ok) {
      await response?.body?.cancel().catch(() => {});
      throw new Error('Device access could not be renewed.');
    }
    return readSession(clientId, await readReply(response), previous.scopes, previous.key, sentAt, previous);
  }

  async function revoke(token: string, hint: 'access_token' | 'refresh_token', key: ProofKey) {
    const response = await post(
      '/revoke',
      { token_type_hint: hint, token },
      AbortSignal.timeout(requestTimeout),
      key,
    ).catch(() => undefined);
    await response?.body?.cancel().catch(() => {});
    if (!response?.ok) throw new Error('Could not confirm REZICS session revocation.');
  }

  const named = {
    async revoke(grant: DeviceGrant) {
      if (!validGrant(grant, clientId)) throw new Error('Invalid device grant.');
      return revoke(grant.refresh, 'refresh_token', grant.key);
    },
    approveDevice,
    renewDevice,
    origin: issuer.origin,
    catalog: new URL(catalogSetting).origin,
    resource,
  };
  return { named, authorize };
}

export type DeviceGrant = {
  // Library owns its existing vault shape. The separate agent store requires all three agent fields.
  clientId?: typeof PERSONAL_AGENT_CLIENT_ID;
  key: ProofKey;
  accountId: string;
  grantId: string;
  refresh: string;
  refreshUntil: number;
  lifetime?: PersonalAgentLifetime;
  approvedUntil?: number;
  scopes: string[];
};

export function validLibraryDeviceGrant(value: unknown): value is DeviceGrant {
  return validGrant(value, DEVICE_AUTHORIZATION_CLIENT_ID);
}

export function validPersonalAgentGrant(
  value: unknown,
): value is DeviceGrant & { lifetime: PersonalAgentLifetime; approvedUntil: number } {
  return validGrant(value, PERSONAL_AGENT_CLIENT_ID);
}

function validGrant(value: unknown, clientId: DeviceClientId): value is DeviceGrant {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const grant = value as DeviceGrant;
  if (!Number.isSafeInteger(grant.refreshUntil)) return false;
  if (clientId === PERSONAL_AGENT_CLIENT_ID) {
    const { lifetime, approvedUntil } = grant;
    const now = Date.now();
    if (
      grant.clientId !== PERSONAL_AGENT_CLIENT_ID ||
      !isPersonalAgentLifetime(lifetime) ||
      typeof approvedUntil !== 'number' ||
      !Number.isSafeInteger(approvedUntil) ||
      approvedUntil <= 0 ||
      approvedUntil % 1000 !== 0 ||
      approvedUntil > now + (personalAgentLifetimeSeconds(lifetime) + proofClockSkewSeconds) * 1000 ||
      grant.refreshUntil > approvedUntil ||
      grant.refreshUntil > now + Math.min(idleLimit, personalAgentLifetimeSeconds(lifetime)) * 1000
    )
      return false;
  } else if ('clientId' in grant || 'lifetime' in grant || 'approvedUntil' in grant) return false;
  return (
    grant.key?.kty === 'EC' &&
    grant.key.crv === 'P-256' &&
    [grant.key.d, grant.key.x, grant.key.y].every((v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(v)) &&
    typeof grant.accountId === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(grant.accountId) &&
    typeof grant.grantId === 'string' &&
    /^[a-z0-9_-]{43}$/iu.test(grant.grantId) &&
    refreshToken(grant.refresh) &&
    isDeviceScopeSet(clientId, grant.scopes)
  );
}

function readSession(
  clientId: DeviceClientId,
  reply: Record<string, unknown>,
  allowed: readonly string[],
  key: ProofKey,
  sentAt: number,
  previous?: DeviceGrant,
) {
  const { account_id, grant_id, refresh_token, refresh_expires_in, expires_in, scope } = reply;
  const invalid = new Error('REZICS returned an invalid device session.');
  if (
    typeof account_id !== 'string' ||
    typeof grant_id !== 'string' ||
    typeof refresh_token !== 'string' ||
    typeof scope !== 'string' ||
    !isSecondCount(refresh_expires_in, idleLimit) ||
    !isSecondCount(expires_in, 300)
  )
    throw invalid;
  const scopes = scope.split(' ');
  const token = readAccessToken(reply, scopes);
  if (token === refresh_token) throw invalid;
  const grant: DeviceGrant = {
    key,
    accountId: account_id,
    grantId: grant_id,
    refresh: refresh_token,
    refreshUntil: sentAt + refresh_expires_in * 1000,
    scopes,
  };
  if (clientId === PERSONAL_AGENT_CLIENT_ID) {
    const { agent_lifetime: lifetime, approval_expires_at: absolute } = reply;
    // Compare issuer deadlines in the issuer's clock. The fresh response comes
    // from the pinned token endpoint. Kernel verifies the token on every use.
    let issuedAt: number | undefined;
    try {
      issuedAt = decodeJwt(token).iat;
    } catch {
      throw invalid;
    }
    const now = Date.now();
    if (
      !isPersonalAgentLifetime(lifetime) ||
      typeof issuedAt !== 'number' ||
      !Number.isSafeInteger(issuedAt) ||
      issuedAt < Math.floor(sentAt / 1000) - proofClockSkewSeconds ||
      issuedAt > Math.floor(now / 1000) + proofClockSkewSeconds ||
      typeof absolute !== 'number' ||
      !Number.isSafeInteger(absolute) ||
      absolute * 1000 <= now ||
      absolute - issuedAt > personalAgentLifetimeSeconds(lifetime) ||
      refresh_expires_in > absolute - issuedAt ||
      expires_in > refresh_expires_in ||
      (previous && (previous.lifetime !== lifetime || previous.approvedUntil !== absolute * 1000))
    )
      throw invalid;
    grant.clientId = clientId;
    grant.lifetime = lifetime;
    grant.approvedUntil = absolute * 1000;
    // Never add clock tolerance to a usable deadline. Only extended access can slide.
    grant.refreshUntil = Math.min(grant.refreshUntil, grant.approvedUntil);
    if (previous && lifetime !== 'extended') grant.refreshUntil = Math.min(grant.refreshUntil, previous.refreshUntil);
    if (grant.refreshUntil <= now) throw invalid;
  }
  if (
    !validGrant(grant, clientId) ||
    grant.scopes.some((scope) => !allowed.includes(scope)) ||
    (previous
      ? previous.accountId !== account_id || previous.grantId !== grant_id || previous.refresh === refresh_token
      : grant.scopes.length !== allowed.length)
  )
    throw invalid;
  return { grant, token, expiresAt: Math.min(grant.refreshUntil, sentAt + expires_in * 1000) };
}

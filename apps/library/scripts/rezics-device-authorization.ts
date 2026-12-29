import { createProofKey, signDPoP } from '@rezics/auth-contract/dpop';
import type { DeviceAccess } from '@rezics/launcher-core';
import {
  DEVICE_AUTHORIZATION_CLIENT_ID as clientId,
  DEVICE_AUTHORIZATION_SCOPES as scopes,
  isLibraryDeviceScopeSet,
} from '@rezics/auth-contract';
import { setTimeout as delay } from 'node:timers/promises';

type ProofKey = Awaited<ReturnType<typeof createProofKey>>;

/** Sign the final Kernel URL and method after client path rewriting, including each retry. */
export function deviceAccess(origin: string, token: string, key: ProofKey): DeviceAccess {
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
    typeof access_token !== 'string' ||
    access_token.length > 8_192 ||
    !/^[A-Za-z0-9._~+/\-]+=*$/u.test(access_token) ||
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

export function createRezicsDeviceClient(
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
      const poll = await post(
        '/token',
        { grant_type: deviceGrant, device_code: offer.deviceCode },
        AbortSignal.any([signal, pollTimeout]),
        key,
      ).catch(() => undefined);
      signal.throwIfAborted();
      if (poll && poll.status >= 300 && poll.status < 400) {
        await poll.body?.cancel().catch(() => {});
        throw new Error('REZICS could not complete device authorization.');
      }
      const reply = await (poll &&
        readReply(poll).catch((error: unknown) => {
          if (!pollTimeout.aborted) throw error;
        }));
      signal.throwIfAborted();
      if (!poll || !reply) {
        interval *= 2;
        continue;
      }
      if (poll.ok) return { reply, key };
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
    const { reply, key } = await exchange({ scope: scopes.join(' ') }, showCode, signal);
    const token = readAccessToken(reply, scopes);
    return {
      ...deviceAccess(new URL(catalogSetting).origin, token, key),
      revoke: () => revoke(token, 'access_token', key),
    };
  }

  async function approveDevice(
    name: string,
    requested: string[],
    showCode: (code: string, uri: string) => void,
    signal: AbortSignal,
  ) {
    const { reply, key } = await exchange({ scope: requested.join(' '), device_name: name }, showCode, signal);
    return readSession(reply, requested, key);
  }

  async function renewDevice(previous: DeviceGrant) {
    // A lost response can mean rotation succeeded. Never replay the old refresh token.
    const response = await post(
      '/token',
      { grant_type: 'refresh_token', refresh_token: previous.refresh },
      AbortSignal.timeout(requestTimeout),
      previous.key,
    );
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error('Device access could not be renewed.');
    }
    return readSession(await readReply(response), previous.scopes, previous.key, previous);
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

  return {
    authorize,
    revoke: (grant: DeviceGrant) => revoke(grant.refresh, 'refresh_token', grant.key),
    approveDevice,
    renewDevice,
    origin: issuer.origin,
    catalog: new URL(catalogSetting).origin,
  };
}

export type DeviceGrant = {
  key: ProofKey;
  accountId: string;
  grantId: string;
  refresh: string;
  refreshUntil: number;
  scopes: string[];
};

export function validGrant(grant: DeviceGrant, allowed: readonly string[]) {
  return (
    grant.key?.kty === 'EC' &&
    grant.key.crv === 'P-256' &&
    [grant.key.d, grant.key.x, grant.key.y].every((v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(v)) &&
    typeof grant.accountId === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(grant.accountId) &&
    typeof grant.grantId === 'string' &&
    /^[a-z0-9_-]{43}$/iu.test(grant.grantId) &&
    typeof grant.refresh === 'string' &&
    /^[a-z0-9._-]{32,256}$/iu.test(grant.refresh) &&
    Number.isSafeInteger(grant.refreshUntil) &&
    isLibraryDeviceScopeSet(grant.scopes) &&
    grant.scopes.every((scope) => allowed.includes(scope))
  );
}

function readSession(
  reply: Record<string, unknown>,
  allowed: readonly string[],
  key: ProofKey,
  previous?: DeviceGrant,
) {
  const { account_id, grant_id, refresh_token, refresh_expires_in, expires_in, scope } = reply;
  const invalid = new Error('REZICS returned an invalid device session.');
  if (
    typeof account_id !== 'string' ||
    typeof grant_id !== 'string' ||
    typeof refresh_token !== 'string' ||
    typeof scope !== 'string' ||
    !isSecondCount(refresh_expires_in, 2_592_000) ||
    !isSecondCount(expires_in, 300)
  )
    throw invalid;
  const grant = {
    key,
    accountId: account_id,
    grantId: grant_id,
    refresh: refresh_token,
    refreshUntil: Date.now() + refresh_expires_in * 1000,
    scopes: scope.split(' '),
  };
  if (
    !validGrant(grant, allowed) ||
    (previous
      ? previous.accountId !== account_id || previous.grantId !== grant_id || previous.refresh === refresh_token
      : grant.scopes.length !== allowed.length)
  )
    throw invalid;
  const token = readAccessToken(reply, grant.scopes);
  if (token === refresh_token) throw invalid;
  return { grant, token, expiresAt: Date.now() + expires_in * 1000 };
}

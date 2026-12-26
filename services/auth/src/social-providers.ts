import { authorizationCodeRequest, createAuthorizationURL } from '@better-auth/core/oauth2';
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import { normalizeEmailChangeAddress } from './email-change.ts';
import { issuerOrigin } from './issuer.ts';

export const socialProviderNames = ['google', 'github', 'microsoft', 'discord', 'x'] as const;
export type SocialProvider = (typeof socialProviderNames)[number];
export type SocialIdentity = { provider: SocialProvider; subject: string; email?: string };
export interface SocialProviders {
  enabled: readonly SocialProvider[];
  authorize(provider: SocialProvider, input: { state: string; verifier: string; nonce: string }): Promise<string>;
  exchange(provider: SocialProvider, input: { code: string; verifier: string; nonce: string }): Promise<SocialIdentity>;
}

export function isSocialProvider(value: unknown): value is SocialProvider {
  return socialProviderNames.some((provider) => value === provider);
}

const microsoftAuthority = 'https://login.microsoftonline.com';
const microsoftIssuer = `${microsoftAuthority}/{tenantid}/v2.0`;
const pkceVerifier = /^[A-Za-z0-9._~-]{43,128}$/;
const endpoints = {
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scopes: ['openid', 'email'],
  },
  github: {
    authorize: 'https://github.com/login/oauth/authorize',
    token: 'https://github.com/login/oauth/access_token',
    scopes: ['user:email'],
  },
  microsoft: {
    authorize: `${microsoftAuthority}/common/oauth2/v2.0/authorize`,
    token: `${microsoftAuthority}/common/oauth2/v2.0/token`,
    scopes: ['openid'],
  },
  discord: {
    authorize: 'https://discord.com/oauth2/authorize',
    token: 'https://discord.com/api/oauth2/token',
    scopes: ['identify', 'email'],
  },
  x: {
    authorize: 'https://x.com/i/oauth2/authorize',
    token: 'https://api.x.com/2/oauth2/token',
    // GET /2/users/me requires both read scopes.
    scopes: ['users.read', 'tweet.read'],
  },
};

type ProviderFetch = (url: string, init: RequestInit) => Promise<Response>;

function invalid(): never {
  throw new Error('Social sign-in failed');
}

// Apply the same limits to token, profile and signing-key responses, including chunked bodies.
function boundedFetch(request: ProviderFetch): ProviderFetch {
  return async (url, init) => {
    const response = await request(url, {
      ...init,
      redirect: 'error',
      signal: init.signal ?? AbortSignal.timeout(5000),
    });
    const reader = response.body?.getReader() ?? invalid();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      if (response.status !== 200) invalid();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 128 * 1024) invalid();
        chunks.push(value);
      }
      return new Response(Buffer.concat(chunks, size));
    } finally {
      void reader.cancel().catch(() => {});
    }
  };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function verifiedEmail(email: unknown, verified: unknown) {
  const address = verified === true && typeof email === 'string' && normalizeEmailChangeAddress(email);
  return address ? { email: address } : {};
}

async function oidcIdentity(
  provider: 'google' | 'microsoft',
  keys: ReturnType<typeof createRemoteJWKSet>,
  token: unknown,
  clientId: string,
  nonce: string,
): Promise<SocialIdentity> {
  if (typeof token !== 'string') invalid();
  const { payload, protectedHeader } = await jwtVerify(token, keys, {
    algorithms: ['RS256'],
    audience: clientId,
    requiredClaims: ['iss', 'sub', 'exp', 'nonce'],
    maxTokenAge: '10m',
    clockTolerance: 30,
  });
  const { sub, iss, tid, azp, aud } = payload;
  if (
    payload.nonce !== nonce ||
    (azp !== undefined && azp !== clientId) ||
    (Array.isArray(aud) && aud.length !== 1) ||
    typeof sub !== 'string' ||
    !/^[!-~]{1,255}$/.test(sub)
  )
    invalid();

  if (provider === 'google') {
    if (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') invalid();
    const hosted = typeof payload.hd === 'string' && payload.hd.length > 0;
    const gmail = typeof payload.email === 'string' && payload.email.endsWith('@gmail.com');
    return {
      provider,
      subject: sub,
      ...verifiedEmail(payload.email, payload.email_verified === true && (hosted || gmail)),
    };
  }

  // The common key set contains both tenant-specific keys and keys valid across tenants.
  if (typeof tid !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(tid)) invalid();
  if (iss !== microsoftIssuer.replace('{tenantid}', tid) || !protectedHeader.kid) invalid();
  const matching = keys.jwks()?.keys.filter((key) => key.kid === protectedHeader.kid);
  if (matching?.length !== 1) invalid();
  const keyIssuer = record(matching[0]).issuer;
  if (keyIssuer !== microsoftIssuer && keyIssuer !== iss) invalid();
  return { provider, subject: `${tid}:${sub}` };
}

async function profileIdentity(
  provider: 'github' | 'discord' | 'x',
  request: ProviderFetch,
  accessToken: unknown,
): Promise<SocialIdentity> {
  if (typeof accessToken !== 'string' || !accessToken) invalid();
  const headers = { authorization: `Bearer ${accessToken}`, accept: 'application/json', 'user-agent': 'REZICS-Auth' };
  const get = async (url: string): Promise<unknown> => (await request(url, { headers })).json();
  if (provider === 'github') {
    const { id } = record(await get('https://api.github.com/user'));
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) invalid();
    const emails = await get('https://api.github.com/user/emails').catch(() => null);
    const primary = Array.isArray(emails) ? emails.find((entry) => entry?.primary === true) : undefined;
    return { provider, subject: String(id), ...verifiedEmail(primary?.email, primary?.verified) };
  }

  const user =
    provider === 'x'
      ? record(record(await get('https://api.x.com/2/users/me')).data)
      : record(await get('https://discord.com/api/v10/users/@me'));
  if (typeof user.id !== 'string' || !/^[1-9][0-9]{0,19}$/.test(user.id)) invalid();
  return { provider, subject: user.id, ...(provider === 'discord' ? verifiedEmail(user.email, user.verified) : {}) };
}

export function socialProvidersFromEnv(
  env: Readonly<Record<string, string | undefined>>,
  issuer: string,
  fetchProvider: ProviderFetch = fetch,
): SocialProviders {
  issuerOrigin(issuer);
  const clients = new Map<SocialProvider, { clientId: string; clientSecret: string; redirectURI: string }>();
  for (const provider of socialProviderNames) {
    const prefix = `AUTH_${provider.toUpperCase()}_CLIENT_`;
    const clientId = env[`${prefix}ID`]?.trim();
    const clientSecret = env[`${prefix}SECRET`]?.trim();
    if (!clientId && !clientSecret) continue;
    if (!clientId || !clientSecret) throw new Error(`Incomplete ${provider} OAuth credentials`);
    clients.set(provider, { clientId, clientSecret, redirectURI: `${issuer}/api/auth/callback/${provider}` });
  }

  const request = boundedFetch(fetchProvider);
  const keys = {
    google: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), { [customFetch]: request }),
    microsoft: createRemoteJWKSet(new URL(`${microsoftAuthority}/common/discovery/v2.0/keys`), {
      [customFetch]: request,
    }),
  };

  return {
    enabled: Object.freeze([...clients.keys()]),
    async authorize(provider, { state, verifier, nonce }) {
      const options = clients.get(provider) ?? invalid();
      if (!state || !pkceVerifier.test(verifier) || !nonce) invalid();
      const url = await createAuthorizationURL({
        id: provider,
        options: { clientId: options.clientId },
        authorizationEndpoint: endpoints[provider].authorize,
        scopes: endpoints[provider].scopes,
        redirectURI: options.redirectURI,
        state,
        codeVerifier: verifier,
        nonce: provider === 'google' || provider === 'microsoft' ? nonce : undefined,
      });
      return url.href;
    },
    async exchange(provider, { code, verifier, nonce }) {
      const options = clients.get(provider) ?? invalid();
      if (!code || !pkceVerifier.test(verifier) || !nonce) invalid();
      try {
        const grant = await authorizationCodeRequest({
          options,
          code,
          codeVerifier: verifier,
          redirectURI: options.redirectURI,
          authentication: provider === 'x' ? 'basic' : 'post',
        });
        const response = await request(endpoints[provider].token, { method: 'POST', ...grant });
        const tokens = record(await response.json());
        if ('error' in tokens) invalid();
        if (provider === 'google' || provider === 'microsoft')
          return await oidcIdentity(provider, keys[provider], tokens.id_token, options.clientId, nonce);
        return await profileIdentity(provider, request, tokens.access_token);
      } catch {
        // Upstream errors may contain token claims, response bodies or request credentials.
        invalid();
      }
    },
  };
}

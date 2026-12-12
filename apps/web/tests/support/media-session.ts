import type { KernelClient } from '@rezics/client';
import { createHash, randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { clientId, mediaScopes, sessionClient } from './session-client';

export const session = '__Host-rezics_session';
export const login = '__Host-rezics_login';
export const setCookie = (response: Response, name: string) =>
  response.headers.getSetCookie().find((line) => line.startsWith(`${name}=`));
export const cookieValue = (response: Response, name: string) =>
  setCookie(response, name)
    ?.split(';')[0]!
    .slice(name.length + 1);

type MediaRoutes = ReturnType<KernelClient['media']>;
type KernelProblem = Extract<NonNullable<Awaited<ReturnType<MediaRoutes['get']>>['error']>, { status: 404 }>['value'];
type Grant = {
  challenge: string;
  nonce: string;
  redirectUri: string;
  sub: string;
  expiresIn: number;
  idNonce?: string;
};
export type GrantOptions = Partial<Pick<Grant, 'sub' | 'idNonce' | 'expiresIn'>>;
type Family = { sub: string; current: string; expiresIn: number; revoked: boolean };

// These suites request all media scopes but receive only media:complete.
export async function mediaSession({ includeMediaRoot = false } = {}) {
  const { clientKeys, clientJwk, issuerKeys, issuerJwk, clientEnv } = await sessionClient(mediaScopes);
  const codes = new Map<string, Grant>();
  const families = new Map<string, Family>();
  const assertions = new Set<string>();
  const tokenRequests: string[] = [];
  const grantResources: string[] = [];
  const accessTokens: string[] = [];
  const idTokens: string[] = [];
  const revoked: string[] = [];
  const kernelCalls: { path: string; authorization: string | null }[] = [];
  let counter = 0;

  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

  // An OpenID provider as Auth will serve the website client, and the kernel's media calls, recording what they receive.
  const fake = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const url = new URL(request.url);
      const issuer = `${url.origin}/auth`;
      const tokenEndpoint = `${issuer}/token`;
      const client = async (form: URLSearchParams) => {
        if (form.get('client_assertion_type') !== 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer') return false;
        try {
          // Auth's contract: the registered kid, iss = sub = the client, aud exactly the issuer, at most 120 seconds.
          const { payload, protectedHeader } = await jwtVerify(form.get('client_assertion') ?? '', clientKeys.publicKey, {
            issuer: clientId,
            subject: clientId,
            audience: issuer,
            algorithms: ['ES256'],
            maxTokenAge: '120s',
          });
          if (
            protectedHeader.kid !== clientJwk.kid ||
            payload.aud !== issuer ||
            !payload.jti ||
            assertions.has(payload.jti) ||
            !payload.exp ||
            !payload.iat ||
            payload.exp - payload.iat > 120
          )
            return false;
          assertions.add(payload.jti);
          return true;
        } catch {
          return false;
        }
      };
      const issue = async (family: Family, nonce?: string) => {
        counter += 1;
        const access = `access-${counter}`,
          refresh = `refresh-${counter}`;
        family.current = refresh;
        families.set(refresh, family);
        accessTokens.push(access);
        const body: Record<string, unknown> = {
          access_token: access,
          token_type: 'Bearer',
          expires_in: family.expiresIn,
          refresh_token: refresh,
          scope: 'openid offline_access media:complete',
        };
        if (nonce !== undefined) {
          body.id_token = await new SignJWT({ nonce })
            .setProtectedHeader({ alg: 'ES256', kid: 'issuer-1' })
            .setIssuer(issuer)
            .setSubject(family.sub)
            .setAudience(clientId)
            .setIssuedAt()
            .setExpirationTime('5m')
            .sign(issuerKeys.privateKey);
          idTokens.push(body.id_token as string);
        }
        return json(body);
      };

      if (url.pathname === '/auth/.well-known/openid-configuration')
        return json({
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: tokenEndpoint,
          jwks_uri: `${issuer}/jwks`,
          revocation_endpoint: `${issuer}/revoke`,
          end_session_endpoint: `${issuer}/end-session`,
          response_types_supported: ['code'],
          code_challenge_methods_supported: ['S256'],
          id_token_signing_alg_values_supported: ['ES256'],
          token_endpoint_auth_methods_supported: ['private_key_jwt'],
          token_endpoint_auth_signing_alg_values_supported: ['ES256'],
        });
      if (url.pathname === '/auth/jwks') return json({ keys: [issuerJwk] });
      if (url.pathname === '/auth/token' && request.method === 'POST') {
        const form = new URLSearchParams(await request.text());
        tokenRequests.push(form.get('grant_type') ?? '');
        grantResources.push(`${form.get('grant_type')} ${form.getAll('resource').join(' ')}`);
        if (!(await client(form))) return json({ error: 'invalid_client' }, 401);
        if (form.get('grant_type') === 'authorization_code') {
          const grant = codes.get(form.get('code') ?? '');
          codes.delete(form.get('code') ?? '');
          const verifier = form.get('code_verifier') ?? '';
          if (
            !grant ||
            form.get('redirect_uri') !== grant.redirectUri ||
            createHash('sha256').update(verifier).digest('base64url') !== grant.challenge
          )
            return json({ error: 'invalid_grant' }, 400);
          return issue(
            { sub: grant.sub, current: '', expiresIn: grant.expiresIn, revoked: false },
            grant.idNonce ?? grant.nonce,
          );
        }
        if (form.get('grant_type') === 'refresh_token') {
          const family = families.get(form.get('refresh_token') ?? '');
          // Reusing a rotated refresh token revokes its whole family.
          if (!family || family.revoked || family.current !== form.get('refresh_token')) {
            if (family) family.revoked = true;
            return json({ error: 'invalid_grant' }, 400);
          }
          return issue(family);
        }
        return json({ error: 'unsupported_grant_type' }, 400);
      }
      if (url.pathname === '/auth/revoke' && request.method === 'POST') {
        const form = new URLSearchParams(await request.text());
        if (!(await client(form))) return json({ error: 'invalid_client' }, 401);
        revoked.push(form.get('token') ?? '');
        const family = families.get(form.get('token') ?? '');
        if (family) family.revoked = true;
        return new Response(null, { status: 200 });
      }
      if ((includeMediaRoot && url.pathname === '/v1/media') || url.pathname.startsWith('/v1/media/')) {
        kernelCalls.push({ path: url.pathname + url.search, authorization: request.headers.get('authorization') });
        return Response.json(
          {
            type: 'https://rezics.com/problems/not_found',
            title: 'Not Found',
            status: 404,
            code: 'not_found',
            retryable: false,
            effect_status: 'not_applicable',
            request_id: randomUUID(),
          } satisfies KernelProblem,
          { status: 404, headers: { 'content-type': 'application/problem+json' } },
        );
      }
      return json({ error: 'not_found' }, 404);
    },
  });

  // Starts a sign-in, answers it as Auth would after the person signs in there, and returns the callback.
  async function signIn(
    origin: string,
    returnTo = '/ja',
    grant: GrantOptions = {},
    callback: (params: URLSearchParams, code: string) => string = (params, code) =>
      `code=${code}&state=${params.get('state')}`,
    screen?: 'signup',
  ) {
    const query = new URLSearchParams({ return_to: returnTo });
    if (screen) query.set('screen', screen);
    const start = await fetch(`${origin}/auth/sign-in?${query}`, { redirect: 'manual' });
    const location = new URL(start.headers.get('location')!);
    const params = location.searchParams;
    const code = `code-${randomUUID()}`;
    codes.set(code, {
      challenge: params.get('code_challenge')!,
      nonce: params.get('nonce')!,
      redirectUri: params.get('redirect_uri')!,
      sub: 'alice',
      expiresIn: 3600,
      ...grant,
    });
    const loginCookie = cookieValue(start, login);
    const answer = await fetch(`${params.get('redirect_uri')}?${callback(params, code)}`, {
      redirect: 'manual',
      headers: loginCookie ? { cookie: `${login}=${loginCookie}` } : {},
    });
    return { origin, start, location, answer, session: cookieValue(answer, session) };
  }

  return {
    fake,
    clientEnv,
    signIn,
    kernelCalls,
    accessTokens,
    idTokens,
    tokenRequests,
    grantResources,
    revoked,
    get currentRefresh() {
      return `refresh-${counter}`;
    },
    revokeCurrent() {
      families.get(`refresh-${counter}`)!.revoked = true;
    },
  };
}

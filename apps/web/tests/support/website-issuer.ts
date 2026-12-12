import { expect } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';

const clientId = 'rezics-website';
export const sessionCookieName = '__Host-rezics_session';
const login = '__Host-rezics_login';
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const setCookie = (response: Response, name: string) =>
  response.headers.getSetCookie().find((line) => line.startsWith(`${name}=`));
const cookieValue = (response: Response, name: string) =>
  setCookie(response, name)
    ?.split(';')[0]
    ?.slice(name.length + 1);

type Grant = { challenge: string; nonce: string; redirectUri: string; sub: string; expiresIn: number; access?: string };
type Family = { sub: string; current: string; expiresIn: number; revoked: boolean };

// Every website suite owns its keys, single-use grants, assertion history and refresh families.
export async function websiteIssuer(scopes: readonly string[]) {
  const clientKeys = await generateKeyPair('ES256', { extractable: true });
  const clientJwk = {
    ...(await exportJWK(clientKeys.privateKey)),
    alg: 'ES256',
    kid: 'website-1',
  };
  const issuerKeys = await generateKeyPair('ES256', { extractable: true });
  const issuerJwk = {
    ...(await exportJWK(issuerKeys.publicKey)),
    alg: 'ES256',
    kid: 'issuer-1',
    use: 'sig',
  };

  const codes = new Map<string, Grant>();
  const families = new Map<string, Family>();
  const assertions = new Set<string>();
  const subjects = new Map<string, string>();
  const revocations: string[] = [];
  let counter = 0;
  const clientEnv = {
    WEBSITE_CLIENT_ID: clientId,
    WEBSITE_CLIENT_KEY: JSON.stringify(clientJwk),
    API_RESOURCE: 'https://api.rezics.test',
    WEBSITE_SCOPES: scopes.join(' '),
  };

  async function handle(request: Request, url: URL) {
    const issuer = `${url.origin}/auth`;

    const client = async (form: URLSearchParams) => {
      if (form.get('client_assertion_type') !== 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer') return false;
      try {
        // A client assertion targets this issuer once and expires within two minutes.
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
    const issue = async (family: Family, grant?: Grant) => {
      counter += 1;
      const access = `access-${counter}`;
      const refresh = `refresh-${counter}`;
      family.current = refresh;
      families.set(refresh, family);
      subjects.set(access, family.sub);
      if (grant) grant.access = access;
      const body: Record<string, unknown> = {
        access_token: access,
        token_type: 'Bearer',
        expires_in: family.expiresIn,
        refresh_token: refresh,
        scope: ['openid', 'offline_access', ...scopes].join(' '),
      };
      if (grant) {
        body.id_token = await new SignJWT({ nonce: grant.nonce })
          .setProtectedHeader({ alg: 'ES256', kid: 'issuer-1' })
          .setIssuer(issuer)
          .setSubject(family.sub)
          .setAudience(clientId)
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(issuerKeys.privateKey);
      }
      return json(body);
    };

    if (url.pathname === '/auth/.well-known/openid-configuration')
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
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
      if (!(await client(form))) return json({ error: 'invalid_client' }, 401);
      if (form.get('grant_type') === 'authorization_code') {
        const code = form.get('code') ?? '';
        const grant = codes.get(code);
        codes.delete(code);
        const verifier = form.get('code_verifier') ?? '';
        if (
          !grant ||
          form.get('redirect_uri') !== grant.redirectUri ||
          createHash('sha256').update(verifier).digest('base64url') !== grant.challenge
        )
          return json({ error: 'invalid_grant' }, 400);
        return issue(
          {
            sub: grant.sub,
            current: '',
            expiresIn: grant.expiresIn,
            revoked: false,
          },
          grant,
        );
      }
      if (form.get('grant_type') === 'refresh_token') {
        const family = families.get(form.get('refresh_token') ?? '');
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
      const token = form.get('token') ?? '';
      revocations.push(token);
      const family = families.get(token);
      if (family) family.revoked = true;
      return new Response(null, { status: 200 });
    }

    return new Response(null, { status: 404 });
  }

  function actor(request: Request) {
    return subjectFor(request.headers.get('authorization'));
  }

  function subjectFor(header: string | null) {
    return header?.startsWith('Bearer ') ? subjects.get(header.slice('Bearer '.length)) : undefined;
  }

  function authorize(params: URLSearchParams, sub: string) {
    const code = `code-${randomUUID()}`;
    const grant: Grant = {
      challenge: params.get('code_challenge')!,
      nonce: params.get('nonce')!,
      redirectUri: params.get('redirect_uri')!,
      sub,
      expiresIn: 3600,
    };
    codes.set(code, grant);
    return { grant, callback: `${grant.redirectUri}?code=${code}&state=${params.get('state')}` };
  }

  async function signIn(
    origin: string,
    returnTo = '/en',
    sub = 'alice',
    onRedirect?: (params: URLSearchParams) => void,
  ) {
    const start = await fetch(`${origin}/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`, {
      redirect: 'manual',
    });
    const params = new URL(start.headers.get('location')!).searchParams;
    onRedirect?.(params);
    const { grant, callback } = authorize(params, sub);
    const cookie = cookieValue(start, login);
    const answer = await fetch(callback, {
      redirect: 'manual',
      headers: cookie ? { cookie: `${login}=${cookie}` } : {},
    });
    expect(answer.status, 'OpenID callback setup').toBe(303);
    const session = cookieValue(answer, sessionCookieName);
    if (!session || !grant.access) throw new Error('Sign-in did not issue a session and access token');
    return { session, access: grant.access };
  }

  function callbackFor(params: URLSearchParams, sub: string) {
    return authorize(params, sub).callback;
  }

  return { clientEnv, handle, actor, subjectFor, signIn, callbackFor, revocations };
}

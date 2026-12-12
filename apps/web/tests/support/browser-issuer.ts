import { createHash, randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { clientId, mediaScopes as scopes, sessionClient } from './session-client';

type Grant = { challenge: string; nonce: string; redirectUri: string };
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function browserIssuer(
  fallback: (request: Request, url: URL) => Response | Promise<Response> = () => json({ error: 'not_found' }, 404),
) {
  const { clientKeys, issuerKeys, issuerJwk, clientEnv } = await sessionClient(scopes);
  const codes = new Map<string, Grant>();
  const liveRefreshTokens = new Set<string>();
  const signInRefreshTokens: string[] = [];
  const idTokens: string[] = [];
  const revoked: string[] = [];
  const endSessions: URLSearchParams[] = [];
  const state = { authRequests: 0, stalled: false, expiresIn: 3600 };
  let counter = 0;

  // Auth as it serves the website client. The person is already signed in there, so authorization answers at once.
  const fake = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      state.authRequests += 1;
      const url = new URL(request.url);
      // While stalled, Auth accepts connections and never answers.
      if (state.stalled) return new Promise<Response>(() => {});
      const issuer = `${url.origin}/auth`;
      const authenticated = async (form: URLSearchParams) => {
        try {
          await jwtVerify(form.get('client_assertion') ?? '', clientKeys.publicKey, {
            issuer: clientId,
            subject: clientId,
            audience: issuer,
            algorithms: ['ES256'],
            maxTokenAge: '120s',
          });
          return true;
        } catch {
          return false;
        }
      };

      if (url.pathname === '/auth/.well-known/openid-configuration')
        return json({
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/jwks`,
          revocation_endpoint: `${issuer}/revoke`,
          end_session_endpoint: `${issuer}/logout`,
          response_types_supported: ['code'],
          code_challenge_methods_supported: ['S256'],
          id_token_signing_alg_values_supported: ['ES256'],
          token_endpoint_auth_methods_supported: ['private_key_jwt'],
          token_endpoint_auth_signing_alg_values_supported: ['ES256'],
        });
      if (url.pathname === '/auth/jwks') return json({ keys: [issuerJwk] });
      if (url.pathname === '/auth/authorize') {
        const params = url.searchParams;
        const code = `code-${randomUUID()}`;
        codes.set(code, {
          challenge: params.get('code_challenge')!,
          nonce: params.get('nonce')!,
          redirectUri: params.get('redirect_uri')!,
        });
        const back = new URL(params.get('redirect_uri')!);
        back.searchParams.set('code', code);
        back.searchParams.set('state', params.get('state')!);
        return new Response(null, { status: 302, headers: { location: back.href } });
      }
      if (url.pathname === '/auth/token' && request.method === 'POST') {
        const form = new URLSearchParams(await request.text());
        if (!(await authenticated(form))) return json({ error: 'invalid_client' }, 401);
        counter += 1;
        const tokens: Record<string, unknown> = {
          access_token: `access-${counter}`,
          token_type: 'Bearer',
          expires_in: state.expiresIn,
          refresh_token: `refresh-${counter}`,
          scope: ['openid', 'offline_access', ...scopes].join(' '),
        };
        if (form.get('grant_type') === 'authorization_code') {
          const grant = codes.get(form.get('code') ?? '');
          codes.delete(form.get('code') ?? '');
          if (
            !grant ||
            form.get('redirect_uri') !== grant.redirectUri ||
            createHash('sha256')
              .update(form.get('code_verifier') ?? '')
              .digest('base64url') !== grant.challenge
          )
            return json({ error: 'invalid_grant' }, 400);
          tokens.id_token = await new SignJWT({ nonce: grant.nonce })
            .setProtectedHeader({ alg: 'ES256', kid: 'issuer-1' })
            .setIssuer(issuer)
            .setSubject('alice')
            .setAudience(clientId)
            .setIssuedAt()
            .setExpirationTime('5m')
            .sign(issuerKeys.privateKey);
          idTokens.push(tokens.id_token as string);
          signInRefreshTokens.push(tokens.refresh_token as string);
        } else if (
          form.get('grant_type') !== 'refresh_token' ||
          !liveRefreshTokens.delete(form.get('refresh_token') ?? '')
        )
          return json({ error: 'invalid_grant' }, 400);
        liveRefreshTokens.add(tokens.refresh_token as string);
        return json(tokens);
      }
      if (url.pathname === '/auth/revoke' && request.method === 'POST') {
        const form = new URLSearchParams(await request.text());
        if (!(await authenticated(form))) return json({ error: 'invalid_client' }, 401);
        revoked.push(form.get('token') ?? '');
        liveRefreshTokens.delete(form.get('token') ?? '');
        return new Response(null, { status: 200 });
      }
      if (url.pathname === '/auth/logout') {
        endSessions.push(url.searchParams);
        return new Response(null, {
          status: 302,
          headers: { location: url.searchParams.get('post_logout_redirect_uri') ?? issuer },
        });
      }
      return fallback(request, url);
    },
  });

  return { fake, clientEnv, state, signInRefreshTokens, idTokens, revoked, endSessions };
}

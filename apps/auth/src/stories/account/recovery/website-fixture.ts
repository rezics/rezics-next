import type { SessionEnv } from '../../../../../web/src/session/client';
import { RECOVERY_RETURN_COOKIE } from '../../../../../web/src/session/cookies';
import { websiteRecoverySignInPath } from '../../../../../web/src/session/return-target';
import { authRequest } from '../../../../../web/src/session/routes';
import type { Login } from '../../../../../web/src/session/store';

export const storyWebsiteOrigin = 'https://website.recovery-story.invalid';
const issuerOrigin = 'https://issuer.recovery-story.invalid';
const settingsPath = '/en/settings';

// Supply a fixture-only header to the in-process worker. Browser HTTP cannot set Cookie from script.
class WebsiteRequest extends Request {
  private readonly workerHeaders = new Headers();

  constructor(url: string, cookie?: string) {
    super(url);
    if (cookie) this.workerHeaders.set('cookie', cookie);
  }

  override get headers(): Headers {
    return this.workerHeaders;
  }
}

function discovery(input: RequestInfo | URL): Response | undefined {
  const url = input instanceof Request ? input.url : String(input);
  if (url !== `${issuerOrigin}/.well-known/openid-configuration`) return;
  return Response.json({
    issuer: issuerOrigin,
    authorization_endpoint: `${issuerOrigin}/authorize`,
    token_endpoint: `${issuerOrigin}/token`,
    jwks_uri: `${issuerOrigin}/jwks`,
    response_types_supported: ['code'],
    code_challenge_methods_supported: ['S256'],
    id_token_signing_alg_values_supported: ['ES256'],
    token_endpoint_auth_methods_supported: ['private_key_jwt'],
    token_endpoint_auth_signing_alg_values_supported: ['ES256'],
  });
}

export function createWebsiteFixture() {
  const writes: { id: string; login: Login }[] = [];
  const sessions = {
    idFromName: (name: string) => name,
    get: (id: string) => ({
      async create(login: Login) {
        writes.push({ id, login });
      },
    }),
  } as unknown as SessionEnv['SESSIONS'];
  let env: SessionEnv | undefined;
  let prior: Awaited<ReturnType<typeof open>> | undefined;

  async function open(href: string, cookie?: string) {
    if (!env) throw new Error('Website fixture has not been started');
    const nextWrite = writes.length;
    const response = await authRequest(new WebsiteRequest(href, cookie), env);
    const location = response.headers.get('location');
    if (response.status !== 302 || !location) throw new Error('Website fixture did not start a login');
    const write = writes[nextWrite];
    if (!write || writes.length !== nextWrite + 1) throw new Error('Expected one Website fixture login');
    return { ...write, location: new URL(location) };
  }

  return {
    discover: discovery,
    async start() {
      const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
        'sign',
        'verify',
      ]);
      const clientKey = await crypto.subtle.exportKey('jwk', privateKey);
      env = {
        AUTH_ISSUER: issuerOrigin,
        API_RESOURCE: `${storyWebsiteOrigin}/api`,
        WEBSITE_SCOPES: 'openid offline_access',
        WEBSITE_CLIENT_ID: 'rezics-website',
        WEBSITE_CLIENT_KEY: JSON.stringify({ ...clientKey, alg: 'ES256', kid: 'storybook' }),
        SESSIONS: sessions,
      };
      const signIn = new URL('/auth/sign-in', storyWebsiteOrigin);
      signIn.searchParams.set('return_to', settingsPath);
      prior = await open(signIn.href);
      if (prior.login.returnTo !== settingsPath) throw new Error('Website fixture did not retain the original route');
    },
    async resume(href: string, retainHint: boolean): Promise<string> {
      if (!prior) throw new Error('Website fixture has no original login');
      if (href !== storyWebsiteOrigin + websiteRecoverySignInPath)
        throw new Error('Recovery sent a different Web sign-in URL');
      // Browser Response filters Set-Cookie. Seed the synthetic browser from the observed route.
      const recoveryCookie = `${RECOVERY_RETURN_COOKIE}=${encodeURIComponent(prior.login.returnTo)}`;
      const fresh = await open(href, retainHint ? recoveryCookie : undefined);
      const parameters = fresh.location.searchParams;
      const challenge = parameters.get('code_challenge');
      if (
        fresh.id === prior.id ||
        fresh.login.state === prior.login.state ||
        fresh.login.nonce === prior.login.nonce ||
        fresh.login.verifier === prior.login.verifier ||
        fresh.location.origin !== issuerOrigin ||
        fresh.location.pathname !== '/login' ||
        parameters.get('prompt') !== 'select_account' ||
        parameters.get('state') !== fresh.login.state ||
        parameters.get('nonce') !== fresh.login.nonce ||
        parameters.get('code_challenge_method') !== 'S256' ||
        !challenge ||
        challenge === prior.location.searchParams.get('code_challenge')
      ) {
        throw new Error('Website recovery did not issue a fresh interactive PKCE transaction');
      }
      if (fresh.login.returnTo !== (retainHint ? settingsPath : '/'))
        throw new Error('Website recovery selected the wrong return route');
      return fresh.login.returnTo;
    },
  };
}

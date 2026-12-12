import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import * as oidc from 'openid-client';
import { websiteRequestedScopes } from '../src/session/website-scopes';

function localOrigin(value: string) {
  const url = new URL(value);
  return url.origin === value && url.protocol === 'http:' && url.hostname === '127.0.0.1';
}

// The Bun walk loads Web's discovery and confidential-client code without importing the Worker's
// DurableObject types into the scripts compiler. Only discovery bindings cross this boundary.
type WebsiteDiscovery = {
  authClient(bindings: {
    AUTH_ISSUER: string;
    WEBSITE_CLIENT_ID: string;
    WEBSITE_CLIENT_KEY: string;
  }): Promise<oidc.Configuration>;
};

/** Obtain an independent Kernel bearer through the same registered Website grant used by Web. */
export async function walkWebsiteIdentity(
  stack: { issuer: string; web: string; kernel?: string },
  account: { email: string; password: string },
  bindings?: Record<string, string | undefined>,
): Promise<{ bearer: string; accountId: string }> {
  let stage = 'stack binding';
  try {
    bindings ??= parseEnv(await readFile(new URL('../.dev.vars', import.meta.url), 'utf8'));
    if (
      !localOrigin(stack.issuer) ||
      !localOrigin(stack.web) ||
      (stack.kernel !== undefined && (!localOrigin(stack.kernel) || bindings.KERNEL_ORIGIN !== stack.kernel)) ||
      bindings.AUTH_ISSUER !== stack.issuer ||
      bindings.SITE_ORIGINS !== stack.web ||
      bindings.WEBSITE_CLIENT_ID !== 'rezics-website' ||
      !bindings.WEBSITE_CLIENT_KEY ||
      !bindings.WEBSITE_SCOPES ||
      bindings.API_RESOURCE !== 'https://api.rezics.test'
    )
      throw new Error();

    stage = 'issuer discovery';
    const client: WebsiteDiscovery = await import(new URL('../src/session/client.ts', import.meta.url).href);
    const config = await client.authClient({
      AUTH_ISSUER: stack.issuer,
      WEBSITE_CLIENT_ID: bindings.WEBSITE_CLIENT_ID,
      WEBSITE_CLIENT_KEY: bindings.WEBSITE_CLIENT_KEY,
    });
    const metadata = config.serverMetadata();
    if (
      metadata.authorization_endpoint !== `${stack.issuer}/authorize` ||
      metadata.token_endpoint !== `${stack.issuer}/token` ||
      metadata.jwks_uri !== `${stack.issuer}/.well-known/jwks.json`
    )
      throw new Error();

    // A password establishes a human session. Cookie issuance cannot impersonate the Website client.
    stage = 'password sign-in';
    const signin = await fetch(`${stack.issuer}/signin`, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin: stack.issuer, 'content-type': 'application/json' },
      body: JSON.stringify({ email: account.email, password: account.password, client_id: 'login', scope: [] }),
      signal: AbortSignal.timeout(60_000),
    });
    if (signin.status !== 200) throw new Error();
    const proof = (await signin.json()) as Record<string, unknown>;
    const cookie = signin.headers
      .getSetCookie()
      .map((entry) => entry.split(';')[0])
      .join('; ');
    if (
      !cookie ||
      typeof proof.account_id !== 'string' ||
      !proof.account_id ||
      proof.client_id !== 'login' ||
      !Array.isArray(proof.scope) ||
      proof.scope.length !== 0 ||
      !Array.isArray(proof.amr) ||
      proof.amr.length !== 1 ||
      proof.amr[0] !== 'pwd'
    )
      throw new Error();

    stage = 'authorization';
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const redirect = new URL('/auth/callback', stack.web);
    const authorization = oidc.buildAuthorizationUrl(config, {
      response_type: 'code',
      redirect_uri: redirect.href,
      resource: bindings.API_RESOURCE,
      scope: websiteRequestedScopes(bindings.WEBSITE_SCOPES),
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
    });
    const response = await fetch(authorization, {
      headers: { cookie, origin: stack.issuer },
      redirect: 'manual',
      signal: AbortSignal.timeout(60_000),
    });
    const location = response.headers.get('location');
    if (!location || ![302, 303].includes(response.status)) throw new Error();
    const callback = new URL(location, stack.issuer);
    if (
      callback.origin !== redirect.origin ||
      callback.pathname !== redirect.pathname ||
      callback.username ||
      callback.password ||
      callback.hash ||
      callback.searchParams.has('error')
    )
      throw new Error();

    stage = 'authorization-code exchange';
    const tokens = await oidc.authorizationCodeGrant(
      config,
      callback,
      { pkceCodeVerifier: verifier, expectedState: state, expectedNonce: nonce, idTokenExpected: true },
      { resource: bindings.API_RESOURCE },
    );
    if (
      tokens.claims()?.sub !== proof.account_id ||
      !tokens.access_token ||
      !tokens.refresh_token ||
      !tokens.id_token ||
      !tokens.expires_in
    )
      throw new Error();
    return { bearer: tokens.access_token, accountId: proof.account_id };
  } catch {
    // Provider exceptions can carry an authorization URL, a request body or a token response.
    throw new Error(`Website walk identity failed during ${stage}`);
  }
}

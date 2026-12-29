import { oauthProvider } from '@better-auth/oauth-provider';
import { isHttpLoopback } from './issuer.ts';

/** Native models resolve to the existing, single client and consent authority. */
export const websiteSchema = {
  oauthClient: {
    modelName: 'auth_client',
    fields: { clientId: 'client_id', skipConsent: 'first_party' },
  },
  oauthConsent: {
    modelName: 'auth_consent',
    fields: { userId: 'account_id', clientId: 'client_id' },
  },
};

/**
 * The official provider supports the confidential Website and Vault clients.
 * The API resource row and its client link are written by website registration,
 * so the provider seeds no resources at startup.
 */
export function websiteProvider(issuer: URL, scopes: string[], claims?: () => Promise<Record<string, unknown>>) {
  const provider = oauthProvider({
    schema: websiteSchema,
    loginPage: '/login',
    consentPage: '/consent',
    scopes,
    grantTypes: ['authorization_code', 'refresh_token'],
    assertionMaxLifetime: 120,
    accessTokenExpiresIn: 300,
    idTokenExpiresIn: 300,
    codeExpiresIn: 120,
    refreshTokenReuseInterval: 0,
    // Password reset ends native sessions and advances the Access floor. Each
    // grant requires that same live session, including offline_access. Skip
    // the provider's additional request-time walk of all historical tokens.
    revokeGrantsOnPasswordReset: false,
    allowDynamicClientRegistration: false,
    allowUnauthenticatedClientRegistration: false,
    allowClientKeyRotation: false,
    clientPrivileges: () => false,
    resourcePrivileges: () => false,
    // The provider checks transport before matching the registered URI, even for local development.
    ...(isHttpLoopback(issuer) && { allowInsecureRedirectUri: isHttpLoopback }),
    validateRedirectUri: (uri, registeredUris) => registeredUris.includes(uri),
    ...(claims ? { customAccessTokenClaims: claims } : {}),
    authenticationContext: {
      acrValuesSupported: ['0'],
      resolve: ({ session }) => ({ amr: String(session.authMethods).split(' ') }),
    },
  });
  const initialize = provider.init;
  return {
    ...provider,
    async init(context: Parameters<typeof initialize>[0]) {
      await initialize(context);
      // Neither native OAuth client has front/back-channel logout delivery.
      // The provider's optional delivery hooks enumerate the session's complete
      // token history even when no notifications are registered. Do not install
      // those hooks: RP-initiated logout still deletes the real native session,
      // Access-first deletion hooks raise its floor, and every token admission
      // requires that same live session. Physical token retention is a batch job.
    },
  };
}

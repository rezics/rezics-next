import { exportJWK, generateKeyPair } from 'jose';

export const clientId = 'rezics-website';
export const resource = 'https://api.rezics.test';
export const mediaScopes = ['media:create', 'media:read_reservation', 'media:read', 'media:complete', 'media:delete'];

export async function sessionClient(scopes: readonly string[]) {
  // The website client's key, which only the Worker holds, and the issuer's signing key.
  const clientKeys = await generateKeyPair('ES256', { extractable: true });
  const clientJwk = { ...(await exportJWK(clientKeys.privateKey)), alg: 'ES256', kid: 'website-1' };
  const issuerKeys = await generateKeyPair('ES256', { extractable: true });
  const issuerJwk = { ...(await exportJWK(issuerKeys.publicKey)), alg: 'ES256', kid: 'issuer-1', use: 'sig' };

  const clientEnv = {
    WEBSITE_CLIENT_ID: clientId,
    WEBSITE_CLIENT_KEY: JSON.stringify(clientJwk),
    API_RESOURCE: resource,
    WEBSITE_SCOPES: scopes.join(' '),
  };
  return { clientKeys, clientJwk, issuerKeys, issuerJwk, clientEnv };
}

import { expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { socialProvidersFromEnv } from '../src/social-providers.ts';

const issuer = 'https://auth.rezics.test';
const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const attempt = { verifier, nonce: 'browser-nonce', code: 'login-code' };

test('Microsoft binds subjects to the tenant and checks the signer, issuer and login nonce', async () => {
  const personal = '9188040d-6c67-4c5b-b112-36a304b66dad';
  const work = 'fead1034-f93a-48db-9f59-0b825f26b504';
  const authority = (tenant: string) => `https://login.microsoftonline.com/${tenant}/v2.0`;
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const publicJwk = await exportJWK(publicKey);
  const keys = [
    { ...publicJwk, kid: 'personal', issuer: authority(personal) },
    { ...publicJwk, kid: 'common', issuer: authority('{tenantid}') },
  ];
  const sign = (kid: string, tid: string, iss = authority(tid)) =>
    new SignJWT({ tid, nonce: attempt.nonce, email: 'unverified@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid })
      .setIssuer(iss)
      .setAudience('client')
      .setSubject('same-sub')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);

  let idToken = await sign('personal', personal);
  const providers = socialProvidersFromEnv(
    { AUTH_MICROSOFT_CLIENT_ID: 'client', AUTH_MICROSOFT_CLIENT_SECRET: 'test-secret' },
    issuer,
    async (url) => Response.json(url.endsWith('/keys') ? { keys } : { id_token: idToken }),
  );
  const exchange = () => providers.exchange('microsoft', attempt);
  expect(await exchange()).toEqual({ provider: 'microsoft', subject: `${personal}:same-sub` });
  idToken = await sign('common', work);
  expect(await exchange()).toEqual({ provider: 'microsoft', subject: `${work}:same-sub` });
  await expect(providers.exchange('microsoft', { ...attempt, nonce: 'another' })).rejects.toThrow();
  idToken = await sign('common', work, authority(personal));
  await expect(exchange()).rejects.toThrow();
  idToken = await sign('personal', work);
  await expect(exchange()).rejects.toThrow();
});

test('X uses a confidential PKCE exchange and preserves the full user ID without offline access', async () => {
  const id = '1765432109876543210';
  const providers = socialProvidersFromEnv(
    { AUTH_X_CLIENT_ID: 'client', AUTH_X_CLIENT_SECRET: 'test-secret' },
    issuer,
    async (url, init) => {
      expect(init.redirect).toBe('error');
      const auth = new Headers(init.headers).get('authorization');
      if (url === 'https://api.x.com/2/oauth2/token') {
        expect(auth).toBe(`Basic ${btoa('client:test-secret')}`);
        const form = new URLSearchParams(init.body as URLSearchParams);
        expect(form.get('code_verifier')).toBe(verifier);
        expect(form.get('redirect_uri')).toBe(`${issuer}/api/auth/callback/x`);
        return Response.json({ access_token: 'only-for-user-lookup' });
      }
      expect(url).toBe('https://api.x.com/2/users/me');
      expect(auth).toBe('Bearer only-for-user-lookup');
      return Response.json({ data: { id, username: 'mutable' } });
    },
  );
  const { searchParams } = new URL(await providers.authorize('x', { ...attempt, state: 'state' }));
  expect(searchParams.get('scope')).toBe('users.read tweet.read');
  expect(searchParams.get('code_challenge_method')).toBe('S256');
  expect(searchParams.get('code_challenge')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  expect(await providers.exchange('x', attempt)).toEqual({ provider: 'x', subject: id });
});

test('GitHub accepts a stable ID and returns only the verified primary email when available', async () => {
  let verified = false;
  const providers = socialProvidersFromEnv(
    { AUTH_GITHUB_CLIENT_ID: 'client', AUTH_GITHUB_CLIENT_SECRET: 'test-secret' },
    issuer,
    async (url) => {
      if (url.endsWith('/access_token')) return Response.json({ access_token: 'token', refresh_token: 'refresh' });
      if (url.endsWith('/user')) return Response.json({ id: 1234, email: 'public@example.com' });
      return Response.json([
        { primary: true, verified, email: 'primary@example.com' },
        { primary: false, verified: true, email: 'secondary@example.com' },
      ]);
    },
  );
  expect(await providers.exchange('github', attempt)).toEqual({ provider: 'github', subject: '1234' });
  verified = true;
  expect(await providers.exchange('github', attempt)).toEqual({
    provider: 'github',
    subject: '1234',
    email: 'primary@example.com',
  });
});

import { expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeNativeKernelTests } from './support/native-kernel.ts';
import { cookies, issuer, passkeyFixture } from './support/passkey-fixture.ts';

beforeNativeKernelTests();

test('bound issuer sessions require the short grant and only their original browser key can rotate it', async () => {
  const f = await passkeyFixture();
  try {
    const login = await f.request('/signin', {
      account_id: await f.person(),
      password: 'correct horse battery staple',
      client_id: 'login',
      scope: ['account:manage'],
    });
    const cookie = cookies(login);
    const jti = /challenge="([^"]+)"/.exec(login.headers.get('Secure-Session-Registration')!)![1]!;
    const { publicKey, privateKey } = await generateKeyPair('ES256');
    const proof = await new SignJWT({ jti })
      .setProtectedHeader({ alg: 'ES256', typ: 'dbsc+jwt', jwk: await exportJWK(publicKey) })
      .sign(privateKey);
    const post = (path: string, headers: Record<string, string>) =>
      f.service.handler(new Request(issuer + path, { method: 'POST', headers: { cookie, ...headers } }));
    const register = () => post('/sessions/bind', { 'Secure-Session-Response': proof });
    const first = await register();
    expect(first.status).toBe(200);
    expect((await register()).status).toBe(403);
    expect((await f.request('/session', undefined, cookie)).status).toBe(401);
    const complete = cookie + '; ' + cookies(first);
    expect((await f.request('/session', undefined, complete)).status).toBe(200);
    const id = (await first.json()).session_identifier;
    const refresh = (jwt?: string) =>
      post('/sessions/refresh', {
        'Sec-Secure-Session-Id': JSON.stringify(id),
        ...(jwt ? { 'Secure-Session-Response': JSON.stringify(jwt) } : {}),
      });
    const challenge = await refresh();
    expect(challenge.status).toBe(403);
    const payload = { jti: JSON.parse(challenge.headers.get('Secure-Session-Challenge')!) };
    const sign = (key: CryptoKey) =>
      new SignJWT(payload).setProtectedHeader({ typ: 'dbsc+jwt', alg: 'ES256' }).sign(key);
    expect((await refresh(await sign((await generateKeyPair('ES256')).privateKey))).status).toBe(403);
    const valid = await sign(privateKey);
    const renewed = await refresh(valid);
    expect(renewed.status).toBe(200);
    expect((await refresh(valid)).status).toBe(403);
    expect((await f.request('/session', undefined, complete)).status).toBe(401);
    expect((await f.request('/session', undefined, cookie + '; ' + cookies(renewed))).status).toBe(200);
  } finally {
    await f.close();
  }
});

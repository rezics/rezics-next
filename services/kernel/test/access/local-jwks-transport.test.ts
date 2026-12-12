import { expect, test } from 'bun:test';
import { ConfigError } from '../../src/commerce/config.ts';
import { createKernelRuntimeDefaults } from '../../src/composition/runtime-defaults.ts';
import { localJwksTransport, readMembershipWorkConfig } from '../../src/access/membership-work-config.ts';

const session = `1:${Buffer.alloc(32, 2).toString('base64url')}`;
const receipt = `1:${Buffer.alloc(32, 3).toString('base64url')}`;
const keys = {
  KERNEL_ROUTE_KEY: Buffer.alloc(32, 1).toString('base64url'),
  KERNEL_SESSION_KEYS: session,
  KERNEL_RECEIPT_KEYS: receipt,
};
const jwksGet = {
  headers: new Headers(),
  method: 'GET' as const,
  redirect: 'manual' as const,
  signal: new AbortController().signal,
};

const issuer = 'http://127.0.0.1:20011';
const publicAuth = {
  AUTH_ISSUER: issuer,
  AUTH_AUDIENCE: 'https://api.rezics.test',
  AUTH_JWKS_URL: `${issuer}/.well-known/jwks.json`,
};

test('worker, walk stack and Kernel HTTP forward only the configured issuer JWKS document to native Auth', async () => {
  const document = { keys: [{ kty: 'EC', kid: 'native' }] };
  const native = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) =>
      new URL(request.url).pathname === '/.well-known/jwks.json'
        ? Response.json(document)
        : new Response(null, { status: 404 }),
  });
  try {
    const local = { REZICS_LOCAL_STACK_NATIVE_ORIGIN: `http://127.0.0.1:${native.port}` };
    const env = { ...keys, ...publicAuth, ...local };
    const walk = {
      ...publicAuth,
      AUTH_JWKS_URL: `${issuer}/jwks`,
      REZICS_WALK_STACK_SLOT: '1',
      KERNEL_ROUTE_KEY: keys.KERNEL_ROUTE_KEY,
      KERNEL_WORKFLOW_REFERENCE_KEYS: JSON.stringify({
        current: 7,
        keys: { 7: Buffer.alloc(32, 71).toString('base64url') },
      }),
    };
    expect(readMembershipWorkConfig(walk).auth.fetch).toBeUndefined();
    for (const [auth, url] of [
      [readMembershipWorkConfig(env).auth, publicAuth.AUTH_JWKS_URL],
      [createKernelRuntimeDefaults({ env }).auth!, publicAuth.AUTH_JWKS_URL],
      [readMembershipWorkConfig({ ...walk, ...local }).auth, walk.AUTH_JWKS_URL],
    ] as const) {
      expect(auth.jwksUrl).toBe(url);
      expect(await (await auth.fetch!(url, jwksGet)).json()).toEqual(document);
      for (const refused of [`${issuer}/signin`, 'https://example.test/.well-known/jwks.json'])
        await expect(auth.fetch!(refused, jwksGet)).rejects.toThrow(
          'Local JWKS transport serves only the configured issuer JWKS URL',
        );
    }
  } finally {
    await native.stop(true);
  }
});

test('HTTPS issuers keep production JWKS identity and ignore a leftover native origin', () => {
  const auth = {
    issuer: 'https://auth.rezics.test',
    audience: 'https://api.rezics.test',
    jwksUrl: 'https://auth.rezics.test/.well-known/jwks.json',
  };
  expect(localJwksTransport({ REZICS_LOCAL_STACK_NATIVE_ORIGIN: 'http://127.0.0.1:20012' }, auth)).toEqual(auth);
  expect(() =>
    readMembershipWorkConfig({
      ...keys,
      AUTH_ISSUER: 'https://auth.rezics.test',
      AUTH_AUDIENCE: 'https://api.rezics.test',
      AUTH_JWKS_URL: 'https://other.test/.well-known/jwks.json',
    }),
  ).toThrow(ConfigError);
});

test('membership refuses foreign JWKS origins even with a native loopback transport', () => {
  const native = 'http://127.0.0.1:20012';
  for (const transport of [{}, { REZICS_LOCAL_STACK_NATIVE_ORIGIN: native }]) {
    for (const origin of [native, 'http://192.168.1.8:20012'])
      expect(() =>
        readMembershipWorkConfig({
          ...keys,
          ...publicAuth,
          ...transport,
          AUTH_JWKS_URL: origin + '/.well-known/jwks.json',
        }),
      ).toThrow(new ConfigError('AUTH_JWKS_URL'));
  }
});

test('a malformed native origin is refused before any JWKS request', () => {
  expect(() =>
    localJwksTransport(
      { REZICS_LOCAL_STACK_NATIVE_ORIGIN: 'https://example.test' },
      {
        issuer: 'http://127.0.0.1:20011',
        audience: 'https://api.rezics.test',
        jwksUrl: 'http://127.0.0.1:20011/.well-known/jwks.json',
      },
    ),
  ).toThrow(ConfigError);
});

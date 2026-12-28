import { expect, test } from 'bun:test';
import { signInPageBounds } from '@rezics/auth-contract';
import { signInPage } from '../src/signin-page.ts';

const origin = 'https://auth.example.test';
const signedOut = { kind: 'signed-out' } as const;

test('sign-in page projects installed methods and a safe interactive continuation', () => {
  expect(
    signInPage('client_id=search&scope=work%3Aread&prompt=login&sig=old&exp=1', origin, {
      kind: 'signed-in',
      account_id: 'account-a',
      email: 'person@example.test',
    }),
  ).toEqual({
    methods: { password: true, passkey: true },
    viewer: { kind: 'signed-in', account_id: 'account-a', email: 'person@example.test' },
    continuation: { href: '/authorize?client_id=search&scope=work%3Aread', requires_sign_in: true },
  });
});

test('sign-in page bounds its query and drops unsafe local returns', () => {
  expect(signInPage('return_to=https%3A%2F%2Fevil.example', origin, signedOut)?.continuation.href).toBe('/security');
  expect(signInPage('return_to=%2Fdata', origin, signedOut)?.continuation.href).toBe('/data');
  expect(signInPage('return_to=%2Fdata%3Fcategory%3Dapps', origin, signedOut)?.continuation.href).toBe('/security');
  const query = '?scope='.padEnd(signInPageBounds.queryBytes, 'x');
  expect(signInPage(query, origin, signedOut)?.continuation.href).toBe('/authorize' + query);
  expect(signInPage(query.slice(0, -1) + 'é', origin, signedOut)).toBeNull();
  // Each tilde expands to three bytes when the continuation is serialized.
  expect(signInPage('?scope=' + '~'.repeat(signInPageBounds.continuationBytes / 3), origin, signedOut)).toBeNull();
});

test('a developer login returns only to the console or an issuer-local app review', () => {
  const client_id = 'app-4a3515dd-3b22-4e32-8264-2af070368f04';
  const review =
    '/connect/authorize?' +
    new URLSearchParams({ client_id, redirect_uri: 'https://reader.example/return', scope: 'openid' });
  for (const return_to of ['/developers', review]) {
    const query = new URLSearchParams({ return_to, prompt: 'select_account' }).toString();
    expect(signInPage(query, origin, signedOut)?.continuation).toEqual({ href: return_to, requires_sign_in: true });
  }
  expect(signInPage('return_to=/connect/authorize%3Fclient_id%3Dlogin', origin, signedOut)?.continuation.href).toBe(
    '/security',
  );
});

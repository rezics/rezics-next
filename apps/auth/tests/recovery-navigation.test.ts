import { expect, test } from 'bun:test';
import { signInPageBounds } from '@rezics/auth-contract';
import {
  recoveryContinuation,
  websiteSignInRequest,
  recoveryEntryHref,
  recoveryRestartHref,
  recoverySignInHref,
} from '../src/recovery-navigation';

const origin = 'https://web.rezics.test';
const website = () =>
  new URLSearchParams({
    response_type: 'code',
    client_id: 'rezics-website',
    redirect_uri: `${origin}/auth/callback`,
    scope: 'openid offline_access',
    resource: 'https://kernel.rezics.test',
    state: 's'.repeat(43),
    nonce: 'n'.repeat(43),
    code_challenge: 'c'.repeat(43),
    code_challenge_method: 'S256',
  });

test('a standard Website sign-in offers only the fixed recovery marker', () => {
  const fields = website();
  fields.set('sig', 'issuer-signature');
  fields.set('exp', '2000000000');
  expect(recoveryEntryHref(fields.toString(), origin)).toBe('/recovery?continue=website');
  expect(recoveryEntryHref(fields.toString(), `${origin}/`)).toBe('/recovery?continue=website');
  expect(websiteSignInRequest(fields.toString(), origin)?.cancelHref).toBe(
    `${origin}/auth/callback?error=access_denied&state=${fields.get('state')}`,
  );
  fields.delete('scope');
  const fullQuery = `?${fields}&scope=openid+offline_access+`.padEnd(signInPageBounds.queryBytes, 'x');
  expect(recoveryEntryHref(fullQuery, origin)).toBe('/recovery?continue=website');
  expect(recoveryEntryHref(fullQuery + 'x', origin)).toBe('/recovery');
});

test('cancel returns only to the matching registered site while a fresh recovery has no product selector', () => {
  // All 16 canonical origins have a 253-byte hostname and an explicit five-digit port.
  const domain = ['a'.repeat(63), 'b'.repeat(63), 'c'.repeat(61)].join('.');
  const registered = Array.from({ length: 16 }, (_, i) => `https://${String(i).padStart(63, 'x')}.${domain}:65535`);
  const product = registered[15]!;
  const sites = registered.join(',');
  const fields = website();
  fields.set('redirect_uri', product + '/auth/callback');
  expect(websiteSignInRequest(fields.toString(), sites)?.cancelHref).toBe(
    `${product}/auth/callback?error=access_denied&state=${fields.get('state')}`,
  );
  expect(recoveryEntryHref(fields.toString(), sites)).toBe('/recovery?continue=website');
  expect(recoverySignInHref('website', sites)).toBe(`${registered[0]}/auth/sign-in?resume_recovery=1`);
  for (const invalid of [
    origin,
    `${product},https://*.rezics.test`,
    `${product},${product}`,
    `${product},http://other.test`,
    `${product},${origin}/path`,
    `${product},${Array.from({ length: 16 }, (_, i) => `https://site-${i}.test`).join(',')}`,
  ])
    expect(websiteSignInRequest(fields.toString(), invalid)).toBeUndefined();
  fields.append('redirect_uri', origin + '/auth/callback');
  expect(websiteSignInRequest(fields.toString(), sites)).toBeUndefined();
});

test('local, device, ambiguous, and unconfigured sign-in queries use bare recovery', () => {
  expect(recoveryEntryHref('', origin)).toBe('/recovery');
  expect(recoveryEntryHref('?return_to=%2Fdevice', origin)).toBe('/recovery');
  expect(recoveryEntryHref(website().toString(), undefined)).toBe('/recovery');
  expect(recoveryEntryHref(website().toString(), 'https://different.test')).toBe('/recovery');
  for (const [key, value] of [
    ['client_id', 'another-client'],
    ['redirect_uri', `${origin}/auth/callback?next=https://outside.test`],
    ['response_type', 'token'],
    ['code_challenge_method', 'plain'],
    ['code_challenge', 'too-short'],
    ['state', 'not/safely-encoded'],
    ['nonce', ''],
    ['return_to', '/device'],
  ] as const) {
    const fields = website();
    fields.set(key, value);
    expect(recoveryEntryHref(fields.toString(), origin)).toBe('/recovery');
    expect(websiteSignInRequest(fields.toString(), origin)).toBeUndefined();
  }
  const ambiguous = website();
  ambiguous.append('state', 's'.repeat(43));
  expect(recoveryEntryHref(ambiguous.toString(), origin)).toBe('/recovery');
});

test('mail and restart accept one fixed marker and select only configured Website sign-in', () => {
  const continuation = recoveryContinuation('?continue=website');
  expect(continuation).toBe('website');
  expect(recoveryRestartHref(continuation)).toBe('/recovery?continue=website');
  expect(recoverySignInHref(continuation, origin)).toBe(`${origin}/auth/sign-in?resume_recovery=1`);
  expect(recoverySignInHref(continuation, `${origin}/path`)).toBe('/login');
  for (const search of ['', '?continue=web', '?continue=website&continue=website', '?continue=website&return_to=%2F']) {
    const ignored = recoveryContinuation(search);
    expect(ignored).toBeUndefined();
    expect(recoveryRestartHref(ignored)).toBe('/recovery');
    expect(recoverySignInHref(ignored, origin)).toBe('/login');
  }
});

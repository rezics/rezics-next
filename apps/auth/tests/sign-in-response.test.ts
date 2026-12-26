import { afterEach, expect, test } from 'bun:test';
import {
  managementOperationProfile,
  parseSignInProof,
  signInProofBytes,
  signInResponseBytes,
  type SignInProfile,
} from '@rezics/auth-contract';
import { signInResult } from '../src/sign-in';
import { receiveSignInOptions, submitSignIn, submitSignInFactor } from '../src/sign-in-transport';

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});
const ordinary = { client_id: 'login', scope: [] };
const proof = (profile: SignInProfile = ordinary, method = 'pwd') => ({
  account_id: '\u0000"秘密'.repeat(100),
  client_id: profile.client_id,
  scope: [...profile.scope].sort(),
  authn_epoch: 0,
  auth_time: 123,
  amr: [method],
});
const options = { rpId: 'rezics.com', challenge: 'A'.repeat(43), timeout: 60000, userVerification: 'required' };
function serve(value: unknown, status = 200) {
  globalThis.fetch = (async () => Response.json(value, { status })) as typeof fetch;
}
test('fixed profiles receive complete native proof with opaque escaped identity and path-specific methods', async () => {
  for (const profile of [ordinary, managementOperationProfile('transfer')]) {
    for (const method of ['pwd', 'pop']) {
      const body = proof(profile, method);
      expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeLessThanOrEqual(signInProofBytes(profile));
      serve(body);
      expect((await submitSignIn(method === 'pwd' ? '/signin' : '/signin/passkey', {}, profile)).ok).toBe(true);
      expect(parseSignInProof(body, ordinary, method === 'pwd' ? 'pop' : 'pwd')).toBeNull();
    }
  }
});
test('malformed and excess acknowledgements never confirm', async () => {
  for (const body of [
    {},
    { success: true },
    { ...proof(), extra: true },
    { ...proof(), scope: ['account:manage'] },
    { ...proof(), account_id: 'x'.repeat(1025) },
    { ...proof(), amr: ['pop'] },
    { ...proof(), auth_time: -1 },
  ]) {
    serve(body);
    expect(await submitSignIn('/signin', {}, ordinary)).toMatchObject({ ok: false, code: 'unavailable' });
  }
});
test('native throttle, suspension and denial envelopes remain bounded; ambiguous errors stay unavailable', async () => {
  for (const [status, body, code] of [
    [401, { error: 'authentication_denied' }, 'authentication_denied'],
    [429, { code: 'rate_limited' }, 'unavailable'],
    [429, { error: 'rate_limited' }, 'unavailable'],
    [401, { error: 'invalid_authenticator_code' }, 'unavailable'],
    [403, { error: 'account_suspended', code: 'ACCOUNT_SUSPENDED' }, 'ACCOUNT_SUSPENDED'],
    [401, { error: 'authentication_denied', extra: true }, 'unavailable'],
  ] as const) {
    globalThis.fetch = (async () => Response.json(body, { status, headers: { 'retry-after': '37' } })) as typeof fetch;
    expect(await submitSignIn('/signin', {}, ordinary)).toMatchObject({ ok: false, code });
  }
  globalThis.fetch = (async () =>
    Response.json(
      { error: 'authentication_denied' },
      { status: 429, headers: { 'retry-after': '37' } },
    )) as typeof fetch;
  const challenge = { id: 'C'.repeat(43), primary: 'pwd' as const };
  const factor = () => submitSignInFactor(challenge, 'totp', '123456', ordinary);
  for (const response of [
    await receiveSignInOptions(),
    await submitSignIn('/signin', {}, ordinary),
    await submitSignIn('/signin/passkey', {}, ordinary),
    await factor(),
  ]) {
    expect(response).toMatchObject({ ok: false, status: 429, code: 'authentication_denied', retryAfter: '37' });
    expect(signInResult(response)).toEqual({ ok: false, reason: 'rate-limited', retryAfter: '37' });
  }
  serve({ error: 'invalid_authenticator_code' }, 401);
  expect(signInResult(await factor(), true)).toEqual({ ok: false, reason: 'factor-invalid' });
});
test('actual bytes, split UTF-8, absent and lying lengths are admitted before JSON decoding', async () => {
  const bytes = new TextEncoder().encode(JSON.stringify(proof()));
  for (const length of [undefined, '1']) {
    globalThis.fetch = (async () =>
      new Response(
        new ReadableStream({
          start(c) {
            for (const byte of bytes) c.enqueue(new Uint8Array([byte]));
            c.close();
          },
        }),
        { headers: length ? { 'content-length': length } : {} },
      )) as typeof fetch;
    expect((await submitSignIn('/signin', {}, ordinary)).ok).toBe(true);
  }
  for (const bytes of [
    new Uint8Array([0xff]),
    new TextEncoder().encode('{'),
    new Uint8Array(signInProofBytes(ordinary) + 1),
  ]) {
    globalThis.fetch = (async () => new Response(bytes, { headers: { 'content-length': '1' } })) as typeof fetch;
    expect((await submitSignIn('/signin', {}, ordinary)).ok).toBe(false);
  }
});
test('options admit only configured discoverable output, with no retry', async () => {
  for (const body of [options, { ...options, allowCredentials: [] }, { ...options, challenge: 'x'.repeat(44) }]) {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return Response.json(body);
    }) as typeof fetch;
    expect((await receiveSignInOptions()).ok).toBe(body === options);
    expect(calls).toBe(1);
  }
  expect(JSON.stringify(options).length).toBe(signInResponseBytes.options);
});
test('one five-second lifetime settles abort-ignoring fetch and body without a resend', async () => {
  for (const stalledBody of [false, true]) {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return stalledBody
        ? new Response(new ReadableStream({ pull: () => new Promise(() => {}) }))
        : new Promise<Response>(() => {});
    }) as typeof fetch;
    const start = Date.now();
    expect((await submitSignIn('/signin', {}, ordinary)).ok).toBe(false);
    expect(Date.now() - start).toBeLessThan(6000);
    expect(calls).toBe(1);
  }
}, 12000);

test('factor completion admits only the same profile and full proof of both factors', async () => {
  const id = 'C'.repeat(43);
  for (const method of ['pwd', 'pop'] as const) {
    const path = method === 'pwd' ? '/signin' : '/signin/passkey';
    serve({ status: 'second_factor_required', challenge_id: `${id}D` }, 202);
    expect(await submitSignIn(path, {}, ordinary)).toMatchObject({ ok: false, status: 503 });
    serve({ status: 'second_factor_required', challenge_id: id }, 202);
    expect(await submitSignIn(path, {}, ordinary)).toMatchObject({
      ok: false,
      status: 202,
      challenge: { id, primary: method },
    });
    serve(proof(ordinary, method));
    expect(await submitSignInFactor({ id, primary: method }, 'totp', '123456', ordinary)).toMatchObject({ ok: false });
    const stepUp = managementOperationProfile('security');
    serve({ ...proof(stepUp, method), amr: [method, 'otp', 'mfa'] });
    expect(await submitSignInFactor({ id, primary: method }, 'totp', '123456', ordinary)).toMatchObject({ ok: false });
    expect(await submitSignInFactor({ id, primary: method }, 'totp', '123456', stepUp)).toMatchObject({ ok: true });
  }
});

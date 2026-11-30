import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  matchesNativeHandoff,
  nativeHandoffCompletePath,
  nativeHandoffReturnPath,
  nativeHandoffSeconds,
  nativeHostedBookReturn,
  nativeLoginBinding,
  readNativeHandoffCompletion,
} from '../src/session/native-handoff';

const origin = 'https://web.example';
const attempt = 'a'.repeat(43);
const grant = 'b'.repeat(43);
const verifier = 'c'.repeat(43);
const challenge = createHash('sha256').update(verifier).digest('base64url');
const catalogue = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const release = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const occurrence = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const post = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const revision = '0192f3a0-6c1e-7b2a-9d4e-000000000005';
const digest = 'ab'.repeat(32);
const hosted = `/zh-Hant/books/${catalogue}/read`;
const contents = `${hosted}?release=${release}&view=contents`;
const chapter = `${hosted}?release=${release}&occurrence=${occurrence}&bodyPost=${post}&bodyRevision=${revision}&bodySha256=${digest}&bodyLanguage=en`;
const edition = `/fr/editions/${catalogue}`;
const invalid = { problem: { status: 400, code: 'invalid_request' } };

function login(returnTo = chapter, site = origin) {
  const url = new URL('/auth/sign-in', site);
  url.search = new URLSearchParams({
    native_attempt: attempt,
    native_challenge: challenge,
    return_to: returnTo,
  }).toString();
  return url;
}

function complete(options: { url?: string; body?: string | URLSearchParams; headers?: Record<string, string> } = {}) {
  return new Request(options.url ?? origin + nativeHandoffCompletePath, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin, ...options.headers },
    body: options.body ?? new URLSearchParams({ attempt, grant, verifier }),
  });
}

test('native auth binds the configured HTTPS origin and keeps the existing exact routes', () => {
  expect(nativeHandoffReturnPath).toBe('/auth/mobile/return');
  expect(nativeHandoffSeconds).toBe(60);
  expect(nativeLoginBinding(new URL('/auth/sign-in?return_to=%2Fen%2Flibrary', origin))).toBeUndefined();
  for (const destination of [contents, chapter, edition]) {
    expect(nativeHostedBookReturn(destination, origin)).toBe(destination);
    expect(nativeLoginBinding(login(destination), origin)).toEqual({ attempt, challenge, origin });
  }
});

test('native auth refuses defaulted, partial, cross-host and changed destination operands', () => {
  const missing = login();
  missing.searchParams.delete('native_challenge');
  const duplicate = login();
  duplicate.searchParams.append('native_attempt', attempt);
  const competingReturn = login();
  competingReturn.searchParams.append('return_to', edition);
  const malformed = login();
  malformed.searchParams.set('native_attempt', 'not-a-generated-id');
  const unsafe = [
    `//other.example${chapter}`,
    `https://web.example${chapter}`,
    `/zh-Hant/books/../books/${catalogue}/read?release=${release}`,
    `/${chapter}`,
    `${edition}/`,
    `/fr/editions/${catalogue.toUpperCase()}`,
    `${edition}?next=/private`,
    `${contents}#other`,
    hosted,
    `${hosted}?release=${release}&view=chapter`,
    `${hosted}?release=${release}&view=catalogues`,
    `${contents}&release=${revision}`,
    `${contents}&unknown=another-selection`,
    `${hosted}?release=${release}&occurrence=${occurrence}&bodyPost=${post}`,
    '/en/library',
  ];
  for (const destination of unsafe)
    expect(() => nativeHostedBookReturn(destination, origin)).toThrow('invalid_request');
  for (const url of [missing, duplicate, competingReturn, malformed, login(chapter, 'https://other.example')])
    expect(() => nativeLoginBinding(url, origin)).toThrow('invalid_request');
  const http = 'http://web.example';
  expect(() => nativeLoginBinding(login(chapter, http), http)).toThrow('invalid_request');
  expect(() => nativeLoginBinding(login())).toThrow('invalid_request');
});

test('a same-origin WebView form redeems through a navigation POST', async () => {
  const response = await readNativeHandoffCompletion(
    complete({ headers: { 'sec-fetch-site': 'same-origin' } }),
    origin,
  );
  expect(response).toEqual({ attempt, grant, challenge, origin });
  expect(response).not.toHaveProperty('verifier');
  expect(matchesNativeHandoff(response, { attempt, challenge, origin })).toBe(true);
  expect(matchesNativeHandoff(response, { attempt: grant, challenge, origin })).toBe(false);
  expect(matchesNativeHandoff(response, { attempt, challenge: verifier, origin })).toBe(false);
  expect(matchesNativeHandoff(response, { attempt, challenge, origin: 'https://other.example' })).toBe(false);
});

test('completion rejects alternate origins, duplicate fields, query data and oversize bodies', async () => {
  const type = 'application/x-www-form-urlencoded';
  const path = nativeHandoffCompletePath;
  const body = new URLSearchParams({ attempt, grant, verifier });
  const duplicate = new URLSearchParams(body);
  duplicate.append('grant', grant);
  const extra = new URLSearchParams(body);
  extra.set('return_to', edition);
  for (const request of [
    complete({ url: `${origin}${path}?attempt=${attempt}` }),
    complete({ url: `${origin}${path}?` }),
    complete({ url: `https://other.example${path}` }),
    new Request(origin + path, { method: 'POST', body }),
    complete({ headers: { origin: 'null' } }),
    complete({ headers: { 'content-type': type, origin: 'https://other.example' } }),
    complete({ headers: { 'content-type': type, 'sec-fetch-site': 'cross-site' } }),
    complete({ headers: { 'content-type': type, 'content-length': '10000' } }),
    complete({ headers: { 'content-type': 'application/json' } }),
    complete({ body: duplicate }),
    complete({ body: extra }),
    complete({ body: `${body}&padding=${'x'.repeat(1000)}` }),
    complete({ body: new URLSearchParams({ attempt, grant, verifier: 'short' }) }),
  ])
    await expect(readNativeHandoffCompletion(request, origin)).rejects.toMatchObject(invalid);
});

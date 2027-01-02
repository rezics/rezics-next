import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  matchesNativeHandoff,
  nativeHandoffCompletePath,
  nativeHandoffPreparation,
  nativeHandoffPreparePath,
  nativeHandoffReturnPath,
  nativeHandoffSeconds,
  nativeLoginBinding,
  nativeReturnTarget,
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
const play = chapter.replace('/read?', '/play?');
const edition = `/fr/editions/${catalogue}`;
const subjectId = 'aaaaaaaa-bbbb-0000-0000-cccccccccccc';
const realmId = '11111111-2222-0000-0000-333333333333';
const subject = `/zh-Hant/subjects/${subjectId}`;
const subjectSlug = `${subject}/${encodeURIComponent('東京-夜讀')}`;
const collection = `/fr/collections/${catalogue}`;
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
  for (const destination of [contents, chapter, edition, play, `${hosted.replace('/read', '/play')}?release=${release}&language=en`]) {
    expect(nativeReturnTarget(destination, origin)).toBe(destination);
    expect(nativeReturnTarget(destination, origin, true)).toBe(destination);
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
    hosted.replace('/read', '/play'),
    `${play}&trial=private`,
    `${play}&release=${revision}`,
    `${hosted}?release=${release}&view=chapter`,
    `${hosted}?release=${release}&view=catalogues`,
    `${contents}&release=${revision}`,
    `${contents}&unknown=another-selection`,
    `${hosted}?release=${release}&occurrence=${occurrence}&bodyPost=${post}`,
    '/en/library',
  ];
  for (const destination of unsafe) expect(() => nativeReturnTarget(destination, origin)).toThrow('invalid_request');
  for (const url of [missing, duplicate, competingReturn, malformed, login(chapter, 'https://other.example')])
    expect(() => nativeLoginBinding(url, origin)).toThrow('invalid_request');
  const http = 'http://web.example';
  expect(() => nativeLoginBinding(login(chapter, http), http)).toThrow('invalid_request');
  expect(() => nativeLoginBinding(login())).toThrow('invalid_request');
});

test('shared native returns require opt-in and preserve exact Subject and Collection addresses', () => {
  const versionEightCollection = '/en/collections/0192f3a0-6c1e-8b2a-9d4e-000000000001';
  for (const destination of [
    subject,
    `${subject}?realm=${realmId}`,
    subjectSlug,
    `${subjectSlug}?realm=${realmId}`,
    `${subject}/${encodeURIComponent('𠮷'.repeat(60))}`,
    collection,
    `${collection}?layout=grid`,
    `${versionEightCollection}?layout=list`,
  ]) {
    expect(() => nativeReturnTarget(destination, origin)).toThrow('invalid_request');
    expect(() => nativeLoginBinding(login(destination), origin)).toThrow('invalid_request');
    expect(nativeReturnTarget(destination, origin, true)).toBe(destination);
    expect(nativeLoginBinding(login(destination), origin, true)).toEqual({ attempt, challenge, origin });
  }
});

test('enabled shared returns refuse malformed identities, unsupported route tails and query operands', () => {
  const unsafe = [
    `/zz/subjects/${subjectId}/sample`,
    `/en/subjects/${subjectId.toUpperCase()}/sample`,
    `${subject}/`,
    `${subject}/sample/edit`,
    `${subject}/sample--title`,
    `${subject}/-sample`,
    `${subject}/sample-`,
    `${subject}/sample%2Ftitle`,
    `${subject}/sample%5Ctitle`,
    `${subject}/sample%00title`,
    `${subject}/sample%FFtitle`,
    `${subject}/${encodeURIComponent('𠮷'.repeat(61))}`,
    `${subjectSlug}?realm=${realmId}&realm=${subjectId}`,
    `${subjectSlug}?realm=%31${realmId.slice(1)}`,
    `${subjectSlug}?realm=wrong`,
    `${subjectSlug}?board=${realmId}`,
    `${subjectSlug}?return_to=${encodeURIComponent(collection)}`,
    `${subjectSlug}?realm=${realmId}#same-route`,
    `/fr/collections/${catalogue.toUpperCase()}`,
    '/fr/collections/0192f3a0-6c1e-4b2a-9d4e-000000000001',
    `${collection}/edit`,
    `${collection}?layout=wide`,
    `${collection}?layout=grid&layout=list`,
    `${collection}?%6Cayout=grid`,
    `${collection}?layout=grid&returnTo=${encodeURIComponent(subjectSlug)}`,
    `${collection}#member`,
    `//other.example${collection}`,
  ];
  for (const destination of unsafe)
    expect(() => nativeReturnTarget(destination, origin, true)).toThrow('invalid_request');
  expect(() =>
    nativeLoginBinding(login(`${subjectSlug}?realm=${realmId}`, 'https://other.example'), origin, true),
  ).toThrow('invalid_request');
});

test('native handoff preparation is a fixed inert same-origin form document', async () => {
  expect(nativeHandoffPreparePath).toBe('/auth/mobile/prepare');
  const response = nativeHandoffPreparation(new Request(origin + nativeHandoffPreparePath), origin, true);
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toMatch(/^text\/html(?:;|$)/u);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(response.headers.get('referrer-policy')).toBe('same-origin');
  expect(response.headers.get('set-cookie')).toBeNull();
  expect(response.headers.get('location')).toBeNull();
  const directives = response.headers
    .get('content-security-policy')
    ?.split(';')
    .map((directive) => directive.trim());
  expect(directives).toContain("default-src 'none'");
  expect(directives).toContain("form-action 'self'");
  expect(directives).toContain("base-uri 'none'");
  expect(directives).toContain("frame-ancestors 'none'");
  const html = await response.text();
  expect(html).toMatch(/\bdata-native-sign-in-prepare\b/u);
  expect(html).not.toMatch(/<(?:script|form|iframe|img|link)\b/iu);
});

test('native handoff preparation stays unavailable outside its enabled exact HTTPS GET', async () => {
  const path = nativeHandoffPreparePath;
  const http = 'http://web.example';
  for (const [request, configuredOrigin, enabled] of [
    [new Request(origin + path), origin, false],
    [new Request(origin + path), undefined, true],
    [new Request(http + path), http, true],
    [new Request(`https://other.example${path}`), origin, true],
    [new Request(`${origin}${path}/`), origin, true],
    [new Request(`${origin}${path}?`), origin, true],
    [new Request(`${origin}${path}?return_to=${encodeURIComponent(subjectSlug)}`), origin, true],
    [new Request(origin + path, { method: 'POST' }), origin, true],
    [new Request(origin + path, { method: 'HEAD' }), origin, true],
  ] as const) {
    const response = nativeHandoffPreparation(request, configuredOrigin, enabled);
    expect(response.status).toBe(404);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('location')).toBeNull();
    expect(await response.text()).not.toContain('data-native-sign-in-prepare');
  }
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

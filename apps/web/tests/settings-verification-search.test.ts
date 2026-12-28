import * as start from '../.storybook/react-start';
import { expect, mock, test } from 'bun:test';

// Focused server-action dependency injection, not native authorization evidence.
const request = new Request('https://site.example.test/en/settings');
let release: unknown;
let releaseReads = 0;
let subjects: { id: string; type: string; labels: Record<string, string>; summary: null }[] = [];
let suggestionFailure: unknown;
const queries: string[] = [];
const exactReads: string[] = [];
let searchOpen = true;
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({ getRequest: () => request, setResponseHeader: () => {} }));
mock.module('../src/kernel/client', () => ({
  kernelClient: (_locale: string, credential: string) => ({
    platform: { exposure: { get: async () => ({ status: 200, data: { admitted: searchOpen ? ['search'] : [] } }) } },
    definitions: {
      active: { get: async () => ({ data: { digest: 'current' } }) },
      releases: () => ({
        get: async () => {
          releaseReads++;
          if (release instanceof Error) throw release;
          return { data: { digest: 'current', release } };
        },
      }),
    },
    subjects: Object.assign(
      ({ id }: { id: string }) => ({
        get: async ({ fetch }: { fetch: RequestInit }) => {
          expect(credential).toBe('Bearer private-viewer');
          expect(fetch.redirect).toBe('manual');
          exactReads.push(id);
          const subject = subjects.find((item) => item.id === id);
          return subject
            ? { status: 200, data: { subject: { ...subject, release: 'current' }, summary: null } }
            : { status: 404 };
        },
      }),
      {
        $suggest: {
          get: async ({
            query,
            headers,
            fetch,
          }: {
            query: { q: string; filter: string; limit: number };
            headers: { authorization: string };
            fetch: { signal: AbortSignal };
          }) => {
            expect(headers.authorization).toBe('Bearer private-viewer');
            expect(fetch.signal.aborted).toBe(false);
            queries.push(query.q);
            if (suggestionFailure !== undefined) throw suggestionFailure;
            const allowed: string[] = JSON.parse(query.filter).type.in;
            return {
              data: { subjects: subjects.filter((hit) => allowed.includes(hit.type)).slice(0, query.limit) },
              error: undefined,
              status: 200,
            };
          },
        },
      },
    ),
  }),
  requestLocale: () => 'en',
}));
mock.module('../src/session/request', () => ({
  prepareSession: async () => {},
  sessionSubject: () => 'alice',
  viewerCredential: () => 'Bearer private-viewer',
}));
const { searchVerificationSubjects } = await import('../src/settings/verification-actions');
const { m } = await import('../src/paraglide/messages.js');
const { MediaProblem } = await import('../src/media/kernel');
const candidate = (type: string) => ({ id: type, type, labels: { en: type }, summary: null });
const types = {
  'schema:Person': { bases: [] },
  'schema:Organization': { bases: [] },
  'schema:Book': { bases: [] },
  Author: { bases: ['schema:Person'] },
  Studio: { bases: ['schema:Organization'] },
};

test('required unavailable or malformed eligibility fails privately; real native empty remains empty', async () => {
  for (const unavailable of [
    new Error('private release URL and source failure'),
    undefined,
    { types: null },
    { types: {} },
    { types: { ...types, 'schema:Person': null } },
    { types: { ...types, 'schema:Person': { bases: 'schema:Thing' } } },
    { types: { ...types, 'schema:Person': { bases: [null] } } },
  ]) {
    release = unavailable;
    subjects = [candidate('schema:Person')];
    const before = queries.length;
    const result = await searchVerificationSubjects({ data: { query: 'Avery' } });
    expect(result).toMatchObject({
      ok: false,
      failure: { kind: 'unavailable', status: 0, message: m.settings_verification_search_unavailable() },
    });
    expect(JSON.stringify(result)).not.toContain('private release URL and source failure');
    expect(queries.length - before).toBe(1);
  }
  release = new Error('private release unavailable');
  subjects = [];
  const before = releaseReads;
  expect(await searchVerificationSubjects({ data: { query: 'Unknown' } })).toEqual({ ok: true, value: [] });
  expect(releaseReads).toBe(before);
});

test('native refusal preserves bounded response fields without exposing exception details', async () => {
  const native = new MediaProblem(
    {
      type: 'https://example.test/problems/rate_limited',
      title: 'private response body',
      status: 429,
      code: 'rate_limited',
    },
    { 'Retry-After': '60' },
  );
  Object.defineProperty(native.problem, 'retryable', { value: true, enumerable: true });
  suggestionFailure = native;
  const result = await searchVerificationSubjects({ data: { query: 'Avery' } });
  suggestionFailure = undefined;
  expect(result).toMatchObject({
    ok: false,
    failure: {
      kind: 'refused',
      status: 429,
      code: 'rate_limited',
      retryable: true,
      retryAfter: '60',
      message: m.settings_verification_search_refused(),
    },
  });
  expect(JSON.stringify(result)).not.toContain('private response body');
  expect(JSON.stringify(result)).not.toContain('https://example.test/problems/rate_limited');
});

test('eight unrelated matches cannot crowd out a verifiable Person or Organization', async () => {
  release = { types };
  subjects = [
    ...Array.from({ length: 8 }, () => candidate('schema:Book')),
    candidate('Author'),
    candidate('Studio'),
    candidate('schema:Organization'),
    candidate('schema:Person'),
  ];
  const before = queries.length;
  const beforeRelease = releaseReads;
  expect(await searchVerificationSubjects({ data: { query: 'Avery' } })).toEqual({
    ok: true,
    value: [
      { id: 'schema:Organization', title: 'schema:Organization', type: m.settings_verification_organization() },
      { id: 'schema:Person', title: 'schema:Person', type: m.settings_verification_person() },
    ],
  });
  expect(queries.length - before).toBe(1);
  expect(releaseReads - beforeRelease).toBe(1);
});

test('an exact reference resolves the ninth namesake privately under the same Search access and type checks', async () => {
  release = { types, properties: {} };
  subjects = Array.from({ length: 9 }, (_, index) => ({
    ...candidate('schema:Person'),
    id: `0192f3a0-6c1e-7b2a-9d4e-00000000000${index}`,
    labels: { en: 'Avery' },
  }));
  const last = subjects[8]!;
  const before = queries.length;
  const lookup = () => searchVerificationSubjects({ data: { query: `/en/subjects/${last.id}` } });
  expect(await lookup()).toEqual({
    ok: true,
    value: [{ id: last.id, title: 'Avery', type: m.settings_verification_person() }],
  });
  last.type = 'schema:Book';
  expect(await lookup()).toEqual({ ok: true, value: [] });
  searchOpen = false;
  try {
    expect(await lookup()).toMatchObject({ ok: false, failure: { kind: 'closed' } });
  } finally {
    searchOpen = true;
  }
  expect(exactReads).toEqual([last.id, last.id]);
  expect(queries.length).toBe(before);
});

test('the server search validator preserves complete Unicode at the same input boundary', async () => {
  subjects = [];
  for (const [input, expected] of [
    [`${'a'.repeat(63)}😀extra`, `${'a'.repeat(63)}😀`],
    [`${'a'.repeat(64)}😀extra`, 'a'.repeat(64)],
    [`${'a'.repeat(63)}\uD83D`, 'a'.repeat(63)],
    ['😀'.repeat(51), '😀'.repeat(50)],
  ]) {
    await searchVerificationSubjects({ data: { query: input! } });
    expect(queries.at(-1)).toBe(expected);
    expect(queries.at(-1)!.isWellFormed()).toBe(true);
  }
});

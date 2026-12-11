import { afterAll, expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';

const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000050';
const tag = '0192f3a0-6c1e-7b2a-9d4e-000000000051';
const subject = 'reader';
const locale = 'en';
const request = new Request('https://web.test/en/realms/' + realmId);
const inputs = { realmId, locale, subject, sort: 'new' as const };
const reads: Request[] = [];
let activeSubject = subject;
let cacheControl: string | undefined;
let preparation: Request | undefined;
let tagStatus = 200;

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({
  ...start,
  getRequest: () => request,
  setResponseHeader: (key: string, value: string) => {
    if (key.toLowerCase() === 'cache-control') cacheControl = value;
  },
}));
mock.module('../src/paraglide/runtime.js', () => ({ locales: ['en'] }));
mock.module('../src/session/request', () => ({
  prepareSession: async (value: Request) => {
    preparation = value;
  },
  sessionSubject: (value: Request) => (value === preparation ? activeSubject : null),
  viewerCredential: (value: Request) => (value === preparation ? 'Bearer prepared-reader' : null),
}));
mock.module('../src/kernel/client', () => ({
  kernelClient: (_locale: string, authorization?: string) =>
    createKernelClient('https://kernel.test', {
      headers: authorization ? { authorization } : {},
      fetch: (async (input, init) => {
        const call = new Request(input, init);
        reads.push(call);
        const url = new URL(call.url);
        if (url.pathname === `/v1/realms/${realmId}`)
          return Response.json({ realm: { realmId, title: 'Readers', state: 'active' } });
        if (url.pathname === `/v1/publication-places/${realmId}/threads`)
          return Response.json({ placeId: realmId, pinnedThreads: [], threads: [], next: null });
        if (url.pathname === `/v1/realms/${realmId}/threadTags`) {
          if (tagStatus === 403) return Response.json({ code: 'denied' }, { status: tagStatus });
          if (tagStatus === 400) return Response.json({ code: 'invalid_cursor' }, { status: tagStatus });
          return Response.json({ realmId, tags: [], nextTagCursor: null, selection: null });
        }
        throw new Error('Unexpected read');
      }) as typeof fetch,
    }),
}));
const { loadRealmDiscussions } = await import('../src/community/realm-community/discussion-server');
const { readRealmTags } = await import('../src/community/realm-community/tag-transport');
afterAll(() => mock.restore());

test('replacement during session preparation refuses both lists without making a native request', async () => {
  activeSubject = 'successor';
  reads.length = 0;
  expect(await loadRealmDiscussions({ data: inputs })).toEqual({ state: 'denied' });
  expect(await readRealmTags({ data: { realmId, locale, subject, tag } })).toMatchObject({ kind: 'denied' });
  expect(reads).toHaveLength(0);
  expect(cacheControl).toBe('private, no-store');
});

test('guests have anonymous place reads and signed-in requests use only the prepared reader', async () => {
  activeSubject = subject;
  reads.length = 0;
  preparation = undefined;
  expect(await loadRealmDiscussions({ data: { ...inputs, subject: null } })).toMatchObject({ state: 'ready' });
  expect(preparation).toBeUndefined();
  expect(reads.map((call) => call.headers.get('authorization'))).toEqual([null, null]);
  reads.length = 0;
  expect(await loadRealmDiscussions({ data: inputs })).toMatchObject({ state: 'ready' });
  expect(reads.map((call) => call.headers.get('authorization'))).toEqual([
    'Bearer prepared-reader',
    'Bearer prepared-reader',
  ]);
});

test('the tag read passes both positions intact and distinguishes cursor expiry from grant loss', async () => {
  activeSubject = subject;
  const data = { realmId, locale, subject, tag, tagCursor: 'directory', threadCursor: 'selection' };
  reads.length = 0;
  tagStatus = 200;
  expect(await readRealmTags({ data })).toMatchObject({ kind: 'ready' });
  const url = new URL(reads[0]!.url);
  expect(Object.fromEntries(url.searchParams)).toEqual({ tag, tagCursor: 'directory', threadCursor: 'selection' });
  expect(reads[0]!.headers.get('authorization')).toBe('Bearer prepared-reader');
  tagStatus = 400;
  expect(await readRealmTags({ data })).toEqual({ kind: 'stale' });
  tagStatus = 403;
  expect(await readRealmTags({ data })).toEqual({ kind: 'denied', refreshExposure: true });
  expect(reads).toHaveLength(3);
});

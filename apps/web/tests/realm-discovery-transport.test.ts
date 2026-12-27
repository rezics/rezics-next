import { afterAll, expect, mock, test } from 'bun:test';
import { discussionForm } from './helpers/discussion-form';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';

const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000050';
const subjectType = 'skos:Concept';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000051';
const subject = 'reader';
const locale = 'en';
const request = new Request('https://web.test/en/realms/' + realmId);
const inputs = { realmId, locale, subject, sort: 'new' as const };
const reads: Request[] = [];
let activeSubject = subject;
let cacheControl: string | undefined;
let preparation: Request | undefined;
let discoveryStatus = 200;
let formStatus = 200;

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
        if (url.pathname === `/v1/realms/${realmId}/discussionForm`)
          return formStatus === 200
            ? Response.json(discussionForm(realmId))
            : Response.json({ code: 'not_found' }, { status: formStatus });
        if (url.pathname === `/v1/realms/${realmId}/discussionSubjects`) {
          if (discoveryStatus === 403) return Response.json({ code: 'denied' }, { status: discoveryStatus });
          if (discoveryStatus === 400) return Response.json({ code: 'invalid_cursor' }, { status: discoveryStatus });
          return Response.json({
            realmId,
            types: [],
            coverage: 'incomplete',
            subjects: [],
            discussions: [],
            nextThreadCursor: null,
            nextDirectoryCursor: null,
            selection: null,
          });
        }
        throw new Error('Unexpected read');
      }) as typeof fetch,
    }),
}));
const { loadRealmDiscussions } = await import('../src/community/realm-community/discussion-server');
const { readDiscussionSubjects } = await import('../src/community/realm-community/linked-subject-transport');
afterAll(() => mock.restore());

test('replacement during session preparation refuses both lists without making a native request', async () => {
  activeSubject = 'successor';
  reads.length = 0;
  expect(await loadRealmDiscussions({ data: inputs })).toEqual({ state: 'denied' });
  expect(await readDiscussionSubjects({ data: { realmId, locale, subject, subjectType, subjectId } })).toMatchObject({
    kind: 'denied',
  });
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

test('the Subject read passes both positions intact and distinguishes cursor expiry from grant loss', async () => {
  activeSubject = subject;
  const data = {
    realmId,
    locale,
    subject,
    subjectType,
    subjectId,
    directoryCursor: 'directory',
    threadCursor: 'selection',
  };
  reads.length = 0;
  discoveryStatus = 200;
  expect(await readDiscussionSubjects({ data })).toMatchObject({ kind: 'ready' });
  const url = new URL(reads[0]!.url);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    subjectType,
    subjectId,
    directoryCursor: 'directory',
    threadCursor: 'selection',
  });
  expect(reads[0]!.headers.get('authorization')).toBe('Bearer prepared-reader');
  discoveryStatus = 400;
  expect(await readDiscussionSubjects({ data })).toEqual({ kind: 'stale' });
  discoveryStatus = 403;
  expect(await readDiscussionSubjects({ data })).toEqual({ kind: 'denied', refreshExposure: true });
  expect(reads).toHaveLength(3);
});

test('the posting form requires the exact prepared account without reading the managed directory', async () => {
  const { readDiscussionForm } = await import('../src/threads/discussion-form-transport');
  const data = { realmId, accountId: subject, locale };
  reads.length = 0;
  activeSubject = 'replacement';
  expect(await readDiscussionForm({ data })).toEqual({ kind: 'denied' });
  expect(reads).toHaveLength(0);
  activeSubject = subject;
  expect(await readDiscussionForm({ data })).toEqual({ kind: 'ready', page: discussionForm(realmId), typeLabels: {} });
  expect(reads).toHaveLength(1);
  const request = reads[0]!;
  expect(new URL(request.url).pathname).toBe('/v1/realms/' + realmId + '/discussionForm');
  expect(new URL(request.url).search).toBe('');
  expect(request.headers.get('authorization')).toBe('Bearer prepared-reader');
  expect(cacheControl).toBe('private, no-store');
  formStatus = 404;
  expect(await readDiscussionForm({ data })).toEqual({ kind: 'denied' });
  expect(reads.map((call) => call.url)).toEqual([request.url, request.url]);
});

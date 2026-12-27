import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import type { SessionEnv } from '../src/session/client';
import { SESSION_COOKIE } from '../src/session/cookies';
import {
  changeCommunityPollRequest,
  readCommunityPollRequest,
  readExactPollSubject,
  validatePollCommand,
  validatePollSubjectReader,
  type PollCommand,
} from '../src/threads/community-poll-request';
import { classifySubjectInput } from '../src/subject/pasted-reference';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const threadId = id(1);
const viewerId = id(2);
const csrfToken = 'A'.repeat(22);
const key = '10000000-0000-4000-8000-000000000001';
const sessionEnv = {
  AUTH_ISSUER: 'https://auth.test',
  API_RESOURCE: 'https://kernel.test',
  SITE_ORIGINS: 'https://site.test',
  WEBSITE_SCOPES: 'openid',
  WEBSITE_CLIENT_ID: 'web',
  WEBSITE_CLIENT_KEY: 'fixture',
  SESSIONS: {
    idFromName: (value: string) => value,
    get: () => ({
      credential: async () => ({ status: 'active', subject: viewerId, accessToken: 'fixture-bearer', csrfToken }),
    }),
  },
} as unknown as SessionEnv;

function browser(method: string) {
  return new Request('https://site.test/poll', {
    method,
    headers: {
      cookie: `${SESSION_COOKIE}=${'a'.repeat(43)}`,
      origin: 'https://site.test',
      'X-CSRF-Token': csrfToken,
    },
  });
}

test('reads poll in the admitted caller mode and binds private vote and close commands to the live session', async () => {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      calls.push(request);
      return request.method === 'GET' ? Response.json({ poll: null }) : new Response(null, { status: 204 });
    },
  });
  const guest = { threadId, viewerId: null };
  expect(await readCommunityPollRequest(guest, browser('GET'), sessionEnv, client)).toEqual({
    state: 'current',
    poll: null,
  });
  expect(calls[0]!.headers.get('authorization')).toBeNull();
  expect(await readCommunityPollRequest({ threadId, viewerId }, browser('GET'), sessionEnv, client)).toEqual({
    state: 'current',
    poll: null,
  });
  expect(calls[1]!.headers.get('authorization')).toBe('Bearer fixture-bearer');

  const ballot: PollCommand = {
    threadId,
    viewerId,
    idempotencyKey: key,
    kind: 'ballot',
    optionId: id(3),
    expectedRevision: 4,
  };
  expect(validatePollCommand(ballot)).toEqual(ballot);
  expect(await changeCommunityPollRequest({ ...ballot, viewerId: id(9) }, browser('POST'), sessionEnv, client)).toBe(
    'denied',
  );
  expect(calls).toHaveLength(2);

  expect(await changeCommunityPollRequest(ballot, browser('POST'), sessionEnv, client)).toBe('changed');
  const cast = calls[2]!;
  expect(cast.method).toBe('PUT');
  expect(new URL(cast.url).pathname).toBe(`/v1/threads/${threadId}/poll/ballot`);
  expect(cast.headers.get('idempotency-key')).toBe(JSON.stringify(key));
  expect(await cast.json()).toEqual({ optionId: ballot.optionId, expectedRevision: ballot.expectedRevision });

  const close = { threadId, viewerId, idempotencyKey: key, kind: 'close' } as const;
  expect(await changeCommunityPollRequest(close, browser('POST'), sessionEnv, client)).toBe('changed');
  expect(calls[3]!.method).toBe('POST');
  expect(new URL(calls[3]!.url).pathname).toBe(`/v1/threads/${threadId}/poll:close`);
});

test('thread publication carries the exact Character reference with its empty opening snapshot', async () => {
  const { fromPlainText } = await import('@rezics/document');
  const { startThreadRequest } = await import('../src/threads/post-writes');
  const subjectId = id(3);
  const body = fromPlainText('', 'blocks');
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json({ thread: { id: threadId } }, { status: 201 });
    },
  });
  const result = await startThreadRequest(
    {
      placeId: id(4),
      title: 'Favourite character',
      body,
      idempotencyKey: key,
      subjectIds: [],
      poll: {
        question: 'Who is your favourite?',
        options: [
          { kind: 'subject', subjectId },
          { kind: 'text', label: 'Other' },
        ],
      },
    },
    browser('POST'),
    sessionEnv,
    client,
    () => ({ ok: false, reason: 'unavailable' }),
  );
  expect(result).toEqual({ ok: true, thread: { id: threadId } });
  expect(requests).toHaveLength(1);
  const request = requests[0]!;
  expect(new URL(request.url).pathname).toBe('/v1/threads');
  expect(request.method).toBe('POST');
  expect(await request.json()).toEqual({
    placeId: id(4),
    title: 'Favourite character',
    body,
    licence: 'LicenseRef-rezics-terms',
    visibility: 'published',
    poll: {
      question: 'Who is your favourite?',
      options: [
        { kind: 'subject', subjectId },
        { kind: 'text', label: 'Other' },
      ],
    },
  });
});

test('only an exact matching Subject is offered for a REZICS link or UUID', async () => {
  const subjectId = id(3);
  expect(classifySubjectInput('Haruko', 'https://site.test')).toEqual({ kind: 'name' });
  expect(classifySubjectInput(subjectId.toUpperCase(), 'https://site.test')).toEqual({ kind: 'exact', subjectId });
  expect(
    classifySubjectInput(`https://rezics.com/zh-Hant/subjects/${subjectId}/haruko?view=credits`, 'https://site.test'),
  ).toEqual({ kind: 'exact', subjectId });
  expect(classifySubjectInput(`/en/subjects/${subjectId}/haruko`, 'https://site.test')).toEqual({
    kind: 'exact',
    subjectId,
  });
  expect(classifySubjectInput(`https://foreign.test/en/subjects/${subjectId}/haruko`, 'https://site.test')).toEqual({
    kind: 'invalid',
  });

  const calls: Request[] = [];
  const type = 'https://www.wikidata.org/entity/Q95074';
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      calls.push(request);
      if (calls.length === 2)
        return new Response(null, { status: 308, headers: { location: `https://kernel.test/v1/subjects/${id(4)}` } });
      return Response.json({ subject: { id: calls.length === 3 ? id(4) : subjectId, type, labels: { en: 'Haruko' } } });
    },
  });
  const reader = validatePollSubjectReader({ subjectId, viewerId, locale: 'en' });
  expect(await readExactPollSubject({ ...reader, viewerId: id(9) }, browser('GET'), sessionEnv, client)).toBeNull();
  expect(calls).toHaveLength(0);
  expect(await readExactPollSubject(reader, browser('GET'), sessionEnv, client)).toMatchObject({
    id: subjectId,
    title: 'Haruko',
    types: [type],
  });
  expect(new URL(calls[0]!.url).pathname).toBe(`/v1/subjects/${subjectId}`);
  expect(calls[0]!.headers.get('authorization')).toBe('Bearer fixture-bearer');
  expect(calls[0]!.redirect).toBe('manual');
  expect(await readExactPollSubject(reader, browser('GET'), sessionEnv, client)).toBeNull();
  expect(calls).toHaveLength(2);
  expect(await readExactPollSubject(reader, browser('GET'), sessionEnv, client)).toBeNull();
  expect(calls).toHaveLength(3);
});

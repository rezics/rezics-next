import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import * as start from '../.storybook/react-start';
import { QueryClient } from '@tanstack/react-query';
import {
  matchesPublicDirectory,
  matchesPublicLabels,
  matchesPublicSubjects,
} from '../src/community/realm-community/public-discussion-schema';

const realmId = crypto.randomUUID();
const threadId = crypto.randomUUID();
const openingRevisionId = crypto.randomUUID();
const accountId = crypto.randomUUID();
const target = { realmId, threadId, openingRevisionId };
const response = { ...target, labels: [] };
let request = new Request('https://site.test');
let active = true;
const headers = new Headers();
const env = {
  KERNEL_ORIGIN: 'https://kernel.test',
  AUTH_ISSUER: 'https://auth.test',
  API_RESOURCE: 'https://kernel.test',
  WEBSITE_SCOPES: 'openid',
  WEBSITE_CLIENT_ID: 'web',
  WEBSITE_CLIENT_KEY: '{}',
  SESSIONS: {
    idFromName: (id: string) => id,
    get: () => ({
      credential: async () =>
        active ? { status: 'active', subject: accountId, accessToken: 'fixture' } : { status: 'absent' },
    }),
  },
};
mock.module('cloudflare:workers', () => ({ env }));
const typeNames = mock(async (_types: string[], _locale: string) => new Map([['schema:Book', 'Livre']]));
mock.module('../src/subject/definitions', () => ({ typeNames }));
mock.module('@tanstack/react-start', () => ({
  ...start,
  createIsomorphicFn: () => ({ server: (handler: unknown) => ({ client: () => handler }) }),
}));
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () => request,
  setResponseHeader: (name: string, value: string) => headers.set(name, value),
}));
afterAll(() => mock.restore());
const { readPublicDiscussionLabels, readPublicDiscussionClassifications } =
  await import('../src/community/realm-community/public-discussion-transport');
const { readManagedClassifications } = await import('../src/community/realm-community/managed-transport');
const { readDiscussionSubjects } = await import('../src/community/realm-community/linked-subject-transport');
const { publicDiscussionExposureKey, publicDiscussionOpen } = await import('../src/kernel/exposure');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');

test('private reply search keeps the opening query, reply filter and active order for discussions', async () => {
  const { searchBoard } = await import('../src/threads/board-selection-search');
  const calls: Request[] = [];
  const send = spyOn(globalThis, 'fetch').mockImplementation((async (input, init) => {
    calls.push(new Request(input, init));
    return Response.json({ matches: [], coverage: 'current', nextCursor: null });
  }) as typeof fetch);
  const previous = request;
  request = new Request('https://site.test/en/discussions', { method: 'POST' });
  try {
    const data = {
      viewerId: null,
      locale: 'en',
      placeId: PAGE_GLOBAL_CONTEXT,
      phrase: 'private line',
      includeOpenings: false,
      selection: { sort: 'active', query: 'Edition', replyStatus: 'unaccepted' },
    } as const;
    expect(await searchBoard({ data })).toMatchObject({ state: 'ready' });
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.method).toBe('POST');
    expect(call.url).toBe(`https://kernel.test/v1/publication-places/${data.placeId}/discussion-search`);
    expect(await call.json()).toEqual({
      phrase: data.phrase,
      includeOpenings: false,
      selection: { ...data.selection, sort: 'recent' },
    });
  } finally {
    request = previous;
    send.mockRestore();
  }
});

test('one public read retains the actual visitor through denial, account replacement and session expiry', async () => {
  const calls: Request[] = [];
  const send = spyOn(globalThis, 'fetch').mockImplementation((async (input, init) => {
    const call = new Request(input, init);
    calls.push(call);
    return call.headers.has('authorization')
      ? Response.json({ code: 'forbidden' }, { status: 403 })
      : Response.json(response);
  }) as typeof fetch);
  const read = (subject: string | null) => readPublicDiscussionLabels({ data: { ...target, subject, locale: 'en' } });
  try {
    expect((await read(null)).kind).toBe('ready');
    expect(calls[0]?.headers.has('authorization')).toBe(false);
    expect(headers.get('cache-control')).toBe('private, no-store');
    request = new Request('https://site.test', { headers: { cookie: '__Host-rezics_session=' + 'a'.repeat(43) } });
    expect((await read(accountId)).kind).toBe('denied');
    expect(calls[1]?.headers.get('authorization')).toBe('Bearer fixture');
    expect((await read(null)).kind).toBe('denied');
    expect((await read(crypto.randomUUID())).kind).toBe('denied');
    // The same Request still carries its earlier prepared credential when a session is lost.
    active = false;
    expect((await read(accountId)).kind).toBe('denied');
    expect((await readDiscussionSubjects({ data: { realmId, subject: accountId, locale: 'en' } })).kind).toBe('denied');
    expect(calls).toHaveLength(2);
  } finally {
    send.mockRestore();
  }
});

test('classified listings batch starters and types and survive unavailable display reads without changing visitors', async () => {
  const authorId = crypto.randomUUID();
  const other = crypto.randomUUID();
  const row = {
    activity: { replyStatus: 'no-replies' },
    id: threadId,
    title: null,
    choices: [],
    authorId,
    publishedAt: '2026-09-08T11:04:00.567123Z',
    question: true,
  };
  const discussions = [
    row,
    { ...row, id: crypto.randomUUID() },
    { ...row, id: crypto.randomUUID(), authorId: other, publishedByDelegate: true },
  ];
  const subjects = ['Atlas', 'ATLAS'].map((name) => ({ id: crypto.randomUUID(), type: 'schema:Book', name }));
  subjects.push({ id: crypto.randomUUID(), type: 'schema:Movie', name: 'The Globe' });
  const options = subjects.map((item) => ({ id: crypto.randomUUID(), subjectId: item.id }));
  const field = { id: crypto.randomUUID(), name: 'Reading', source: 'assignment' };
  const page = {
    realmId,
    coverage: 'current',
    subjects,
    fields: [{ ...field, canFilterEmpty: true, options }],
    supportsAnswerStatus: false,
    nextCursor: null,
    discussions,
  };
  const boardId = crypto.randomUUID();
  const calls: Request[] = [];
  const send = spyOn(globalThis, 'fetch').mockImplementation((async (input, init) => {
    const call = new Request(input, init);
    calls.push(call);
    const path = new URL(call.url).pathname;
    if (path === '/v1/accounts') return Response.json({ code: 'forbidden' }, { status: 403 });
    if (path.endsWith('/publicDiscussionClassifications')) return Response.json(page);
    return Response.json({
      ...page,
      fields: [
        { ...field, maximum: 1, required: false, options: options.map((item) => ({ ...item, managerOnly: false })) },
      ],
      thread: null,
      canManage: false,
      policyRevision: 1,
      discussions: discussions.map((item) => ({ ...item, boardId })),
    });
  }) as typeof fetch);
  try {
    active = true;
    for (const mode of ['guest', 'member', 'private']) {
      calls.length = 0;
      typeNames.mockClear();
      if (mode === 'member') typeNames.mockRejectedValueOnce(new Error('Directory unavailable'));
      request = new Request(
        'https://site.test',
        mode === 'guest' ? {} : { headers: { cookie: '__Host-rezics_session=' + 'a'.repeat(43) } },
      );
      const data = { realmId, locale: 'fr', subject: accountId };
      const result =
        mode === 'private'
          ? await readManagedClassifications({ data })
          : await readPublicDiscussionClassifications({
              data: { ...data, subject: mode === 'guest' ? null : accountId },
            });
      expect(typeNames.mock.calls).toEqual([[['schema:Book'], 'fr']]);
      expect(result).toMatchObject({ kind: 'ready', authors: null });
      expect(result.kind === 'ready' && result.page.typeLabels).toEqual(
        mode === 'member' ? {} : { 'schema:Book': 'Livre' },
      );
      expect(result.kind === 'ready' && result.page.discussions.length).toBe(3);
      expect(calls).toHaveLength(2);
      expect(new URL(calls[1]!.url).searchParams.get('ids')).toBe([authorId, other].join(','));
      for (const call of calls)
        expect(call.headers.get('authorization')).toBe(mode === 'guest' ? null : 'Bearer fixture');
    }
  } finally {
    request = new Request('https://site.test');
    send.mockRestore();
  }
});

test('an account grant alone cannot open public browsing or survive an audience change', () => {
  const client = new QueryClient();
  const readers = browserObservation(client);
  const stop = readers.subscribe(() => {});
  try {
    const exposure = { state: 'ready', admitted: ['realm_discussion_directory'] };
    client.setQueryData(['session'], { state: 'signed-in', subject: accountId, csrfToken: null });
    const reader = readers.getSnapshot();
    if (reader.state !== 'signed-in') throw new Error('Missing current reader');
    client.setQueryData(viewerExposureQuery(reader.observation).queryKey, {
      ...exposure,
      state: 'ready',
      subject: accountId,
    });
    expect(publicDiscussionOpen(client)).toBe(false);
    client.setQueryData(publicDiscussionExposureKey, exposure);
    expect(publicDiscussionOpen(client)).toBe(true);
    client.setQueryData(['session'], { state: 'signed-in', subject: crypto.randomUUID(), csrfToken: null });
    expect(publicDiscussionOpen(client)).toBe(false);
    client.setQueryData(['session'], { state: 'signed-out', csrfToken: null });
    expect(publicDiscussionOpen(client)).toBe(true);
    client.setQueryData(publicDiscussionExposureKey, { state: 'ready', admitted: [] });
    expect(publicDiscussionOpen(client)).toBe(false);
  } finally {
    stop();
    client.clear();
  }
});

test('read-only decoders reject management evidence, broken paths, orphaned Subjects and mismatched chips', () => {
  const option = { id: crypto.randomUUID(), label: 'Reading' };
  const field = {
    id: crypto.randomUUID(),
    name: 'Section',
    source: 'assignment',
    canFilterEmpty: false,
    options: [option],
  };
  const page = {
    realmId,
    fields: [field],
    subjects: [],
    discussions: [
      {
        id: threadId,
        title: null,
        choices: [option.id],
        authorId: accountId,
        publishedAt: '2026-09-08T11:04:00.567123Z',
        question: false,
        activity: { replyStatus: 'no-replies' },
      },
    ],
    nextCursor: null,
    coverage: 'current',
    supportsAnswerStatus: false,
  };
  expect(matchesPublicDirectory(page, realmId, { filters: option.id })).toBe(true);
  expect(matchesPublicDirectory(page, realmId, { fieldsOnly: 'yes' })).toBe(false);
  expect(matchesPublicDirectory({ ...page, discussions: [] }, realmId, { fieldsOnly: 'yes' })).toBe(true);
  expect(matchesPublicDirectory(page, realmId, { questionsOnly: 'yes' })).toBe(false);
  expect(matchesPublicDirectory(page, realmId, { answerStatus: 'accepted' })).toBe(false);
  const accepted = {
    ...page,
    supportsAnswerStatus: true,
    discussions: [
      {
        ...page.discussions[0]!,
        hasAcceptedAnswer: true,
        acceptedAnswer: { postId: crypto.randomUUID(), revisionId: crypto.randomUUID() },
        activity: { replyStatus: 'answered' },
      },
    ],
  };
  expect(matchesPublicDirectory(accepted, realmId, { answerStatus: 'accepted' })).toBe(true);
  expect(matchesPublicDirectory(accepted, realmId, { replyStatus: 'no-replies' })).toBe(false);
  expect(matchesPublicDirectory(page, realmId, { replyStatus: 'no-replies' })).toBe(true);
  expect(
    matchesPublicDirectory(
      { ...accepted, discussions: [{ ...accepted.discussions[0], acceptedAnswer: undefined }] },
      realmId,
      {},
    ),
  ).toBe(false);
  expect(matchesPublicDirectory(accepted, realmId, { answerStatus: 'no-accepted-answer' })).toBe(false);
  expect(matchesPublicDirectory({ ...accepted, supportsAnswerStatus: false }, realmId, {})).toBe(false);
  expect(matchesPublicDirectory({ ...page, supportsAnswerStatus: true }, realmId, { answerStatus: 'accepted' })).toBe(
    false,
  );
  expect(matchesPublicDirectory(page, realmId, { emptyFieldId: field.id })).toBe(false);
  expect(matchesPublicDirectory({ ...page, canManage: false }, realmId, {})).toBe(false);
  for (const hidden of [{ managerOnly: true }, { parentId: crypto.randomUUID() }, { parentId: option.id }])
    expect(
      matchesPublicDirectory({ ...page, fields: [{ ...field, options: [{ ...option, ...hidden }] }] }, realmId, {}),
    ).toBe(false);
  expect(
    matchesPublicDirectory(
      { ...page, subjects: [{ id: crypto.randomUUID(), name: 'Hidden', type: 'schema:Book' }] },
      realmId,
      {},
    ),
  ).toBe(false);
  expect(matchesPublicLabels(response, realmId, threadId, crypto.randomUUID())).toBe(false);
  expect(matchesPublicLabels({ ...response, approvable: [] }, realmId, threadId, openingRevisionId)).toBe(false);
  const selection = { id: crypto.randomUUID(), type: 'schema:Book', name: 'Book' };
  const query = { subjectType: selection.type, subjectId: selection.id };
  const linked = {
    realmId,
    coverage: 'current',
    selection,
    types: [],
    subjects: [],
    nextDirectoryCursor: null,
    nextThreadCursor: null,
  };
  const row = { id: threadId, title: null };
  expect(matchesPublicSubjects({ ...linked, discussions: [row] }, realmId, query)).toBe(true);
  expect(
    matchesPublicSubjects({ ...linked, discussions: [{ ...row, boardId: crypto.randomUUID() }] }, realmId, query),
  ).toBe(false);
});

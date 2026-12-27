import { expect, test } from 'bun:test';
import { createKernelClient, type DiscussionClassificationsPage } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { realmDiscussionSearch, realmDiscussionsHref } from '../src/community/realm-community/discussion-address';
import { readRealmDiscussions } from '../src/community/realm-community/discussion-reader';
import { fieldDirectory, type ManagedPage } from '../src/community/realm-community/classification-labels';
import { initialDiscussionChoices } from '../src/community/realm-community/discussion-choices';
import {
  classificationDestination,
  fieldsHref,
  managedAddress,
  managedHref,
  sharedManagedHref,
} from '../src/community/realm-community/managed-address';
import { admittedPublicationReturn } from '../src/threads/publication-return';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const realmId = id(50);
const boardId = id(60);
const signal = new AbortController().signal;

test('a field directory is shareable on either Realm path and cannot become a choice or a result predicate', () => {
  const home = '/en/realms/' + realmId;
  const field = id(34);
  const href = fieldsHref(home, field);
  for (const path of [home, '/en/realms/by-address/readers']) {
    for (const address of [fieldsHref(path), fieldsHref(path, field)]) {
      const params = new URL(address, 'https://rezics.invalid').searchParams;
      expect(classificationDestination(path, params, true)).toBe(address);
      expect(managedAddress(params)).toBeUndefined();
    }
  }
  expect(admittedPublicationReturn(href)).toBe(href);
  expect(initialDiscussionChoices(privateFields(), fieldsHref(home, id(3)), 'en')).toEqual([]);
  for (const invalid of [
    href + '&field=' + field,
    href + '&source=managed',
    href + '&view=classification',
    href + '&cursor=later',
    href + '&subject=' + id(4),
    href + '&filters=' + field,
    href + '&query=one',
    href + '&emptyFieldId=' + field,
    fieldsHref(home) + '&field=',
    fieldsHref(home) + '&field=retired',
    managedHref(home) + '&field=' + field,
  ])
    expect(admittedPublicationReturn(invalid)).toBeUndefined();
});

function privateFields(): DiscussionClassificationsPage {
  return {
    realmId,
    policyRevision: 1,
    coverage: 'current',
    supportsAnswerStatus: false,
    subjects: [],
    thread: null,
    discussions: [],
    nextCursor: null,
    canManage: true,
    fields: [
      {
        id: id(34),
        name: 'Section',
        source: 'assignment',
        maximum: 1,
        required: false,
        options: [
          { id: id(1), managerOnly: true },
          { id: id(2), parentId: id(1), label: 'Child', description: 'Hidden instructions', managerOnly: false },
          { id: id(3), label: 'Reading notes', managerOnly: false },
        ],
      },
    ],
  };
}

test('invisible ancestors retire their paths and prevent guessing absence from a visible subset', () => {
  const page = privateFields();
  const field = page.fields[0]!;
  const visible = fieldDirectory(page, field.id)?.selected;
  expect(visible?.choices.map((item) => item.value)).toEqual(['Reading notes']);
  expect(visible?.parents.size).toBe(0);
  expect(visible?.empty).toBe(false);
  expect(fieldDirectory(page, field.options[2]!.id)).toBeUndefined();
  field.options.pop();
  expect(fieldDirectory(page, field.id)).toBeUndefined();
  expect(fieldDirectory(page)?.fields).toEqual([]);
  field.options[0]!.label = 'Notes';
  const restored = fieldDirectory(page, field.id)?.selected;
  expect(restored?.empty).toBe(true);
  expect(restored?.parents.has(id(1))).toBe(true);
  expect(restored?.choices[1]?.path).toEqual(['Notes', 'Child']);
});

test('a public projection needs its own empty permission and retains distinct same-name Subject targets', () => {
  const page = {
    realmId,
    coverage: 'current',
    supportsAnswerStatus: false,
    discussions: [],
    nextCursor: null,
    fields: [
      {
        id: id(34),
        name: 'Verified model',
        source: 'approval',
        canFilterEmpty: false,
        options: [
          { id: id(11), subjectId: id(1) },
          { id: id(12), subjectId: id(2) },
        ],
      },
    ],
    subjects: [1, 2].map((key) => ({ id: id(key), type: 'rezics:AIModel', name: 'Atlas' })),
  } satisfies ManagedPage;
  const directory = fieldDirectory(page, id(34))!.selected!;
  expect(directory.empty).toBe(false);
  expect(directory.choices.map((row) => row.id)).toEqual([id(11), id(12)]);
  expect(directory.choices[0]!.value).not.toBe(directory.choices[1]!.value);
  expect(directory.choices.every((item) => item.value.startsWith('Atlas'))).toBe(true);
  expect(
    fieldDirectory({ ...page, fields: [{ ...page.fields[0]!, canFilterEmpty: true }] }, id(34))?.selected?.empty,
  ).toBe(true);
});

test('a managed search keeps every selection on a Thread return and shares only the first page', () => {
  const path = '/zh-Hans/realms/' + realmId;
  const selection = {
    query: '甲'.repeat(256),
    filters: Array.from({ length: 32 }, (_, n) => id(n + 100)).join(','),
    subjectId: id(1),
    emptyFieldId: id(2),
    match: 'any',
    descendants: 'yes',
    questionsOnly: 'yes',
    answerStatus: 'no-accepted-answer',
    sort: 'oldest',
  } as const;
  const visit = { ...selection, cursor: 'x'.repeat(4096) };
  const href = managedHref(path, visit);
  expect(admittedPublicationReturn(href)).toBe(href);
  expect(sharedManagedHref(path, visit)).toBe(managedHref(path, selection));
  const params = new URL(href, 'https://rezics.invalid').searchParams;
  expect(managedAddress(params)).toEqual(visit);
  const active = new URLSearchParams(params);
  active.set('sort', 'active');
  active.set('replyStatus', 'unaccepted');
  expect(managedAddress(active)).toBeUndefined();
  active.delete('answerStatus');
  const selected = managedAddress(active)!;
  expect(selected.replyStatus).toBe('unaccepted');
  expect(selected.sort).toBe('active');
  expect(admittedPublicationReturn(managedHref(path, selected))).toBe(managedHref(path, selected));
  expect(sharedManagedHref(path, selected)).not.toContain('cursor=');
  for (const term of ['', '  ', '\u0085', '😀'.repeat(129)]) {
    params.set('query', term);
    expect(managedAddress(params)).toBeUndefined();
  }
  params.set('query', '  model   42%_fix  ');
  expect(managedAddress(params)).toEqual({ ...visit, query: 'model 42%_fix' });
  params.append('query', 'other');
  expect(managedAddress(params)).toBeUndefined();
});

const thread = (n: number) => ({
  id: id(n),
  placeId: realmId,
  boardId,
  kind: 'discussion',
  title: `Discussion ${n}`,
  activity: { replyStatus: 'no-replies' },
  createdAt: '2026-11-01T00:00:00Z',
  authorId: id(8),
  firstPost: { boardId, threadId: id(n), availability: 'available', body: fromPlainText(`Opening ${n}`) },
});
const page = {
  placeId: realmId,
  threads: [thread(1), thread(2), thread(3), thread(4)],
  pinnedThreads: [thread(1)],
  next: 'older/+page=2',
};
function fixture(body: unknown, status = 200, identity = realmId, contextId: string | null = id(90)) {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: 'Bearer current-reader' },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      const { pathname } = new URL(request.url);
      if (pathname === '/v1/accounts') return Response.json({ accounts: [] });
      if (pathname === `/v1/realms/${realmId}`)
        return Response.json({ realm: { realmId: identity, contextId, title: 'Readers', state: 'active' } });
      if (pathname === `/v1/publication-places/${realmId}/threads`) return Response.json(body, { status });
      throw new Error(`Unexpected read ${pathname}`);
    }) as typeof fetch,
  });
  return { client, requests };
}

test('the fourth discussion follows the native pins, with one author batch and no Global or board read', async () => {
  const { client, requests } = fixture(page);
  const search = realmDiscussionSearch({ placeId: PAGE_GLOBAL_CONTEXT, kind: 'review' });
  const result = await readRealmDiscussions(client, realmId, search, signal);
  expect(result).toMatchObject({
    state: 'ready',
    realmId,
    realmTitle: 'Readers',
    hasCatalogue: true,
    pinnedThreads: [{ id: id(1) }],
    threads: [{ id: id(2) }, { id: id(3) }, { id: id(4), excerpt: 'Opening 4' }],
    next: page.next,
  });
  expect(Object.keys(result).sort()).toEqual([
    'authors',
    'hasCatalogue',
    'next',
    'now',
    'pinnedThreads',
    'realmId',
    'realmTitle',
    'state',
    'threads',
  ]);
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    `/v1/realms/${realmId}`,
    `/v1/publication-places/${realmId}/threads`,
    '/v1/accounts',
  ]);
  expect(requests.every((request) => request.headers.get('authorization') === 'Bearer current-reader')).toBe(true);
  expect(Object.fromEntries(new URL(requests[1]!.url).searchParams)).toEqual({
    sort: 'newest',
    limit: '20',
    kind: 'discussion',
  });
});

test('a social-only discussion page has no Characters destination and keeps its threads', async () => {
  const { client, requests } = fixture(page, 200, realmId, null);
  expect(await readRealmDiscussions(client, realmId, { sort: 'new' }, signal)).toMatchObject({
    state: 'ready',
    hasCatalogue: false,
    pinnedThreads: [{ id: id(1) }],
    next: page.next,
  });
  expect(requests).toHaveLength(3);
});

test('a Realm with answers off keeps the window when filtering ordinary discussions by replies', async () => {
  const filters = { query: 'Discussion 2', replyStatus: 'no-replies' } as const;
  const explicit = realmDiscussionSearch({ sort: 'new', ...filters });
  const first = realmDiscussionsHref('fr', realmId, explicit.sort, undefined, filters);
  expect(admittedPublicationReturn(first)).toContain('?sort=new&');
  const href = realmDiscussionsHref('fr', realmId, 'oldest', page.next, filters);
  expect(admittedPublicationReturn(href)).toBe(href);
  const search = realmDiscussionSearch(Object.fromEntries(new URL(href, 'https://web.test').searchParams));
  const publishedAt = '2026-12-01T00:00:00Z';
  const payload = { placeId: realmId, threads: [{ ...thread(2), publishedAt }], pinnedThreads: [], next: null };
  const { client, requests } = fixture(payload);
  const result = await readRealmDiscussions(client, realmId, search, signal);
  expect(result).toMatchObject({
    state: 'ready',
    threads: [{ id: id(2), publishedAt, activity: { replyStatus: 'no-replies' } }],
  });
  expect(result).not.toHaveProperty('questions');
  expect(Object.fromEntries(new URL(requests[1]!.url).searchParams)).toEqual({
    kind: 'discussion',
    sort: 'oldest',
    ...filters,
    cursor: page.next,
    limit: '20',
  });
  const restricted = { ...search, questionsOnly: 'yes' as const };
  expect(await readRealmDiscussions(client, realmId, restricted, signal)).toEqual({ state: 'unavailable' });
  const unknown = fixture({ ...payload, threads: [{ ...thread(2), activity: { replyStatus: 'unknown' } }] });
  expect(await readRealmDiscussions(unknown.client, realmId, search, signal)).toEqual({ state: 'unavailable' });
  expect(unknown.requests).toHaveLength(2);
});

test('an ordinary Realm discussion can have an exact accepted answer only when its activity agrees', async () => {
  const answer = { postId: id(30), revisionId: id(31) };
  const questions = [{ threadId: id(2), status: 'answered', answer }];
  const activity = { replyStatus: 'answered', latestReply: { postId: id(32), at: '2026-12-02T12:00:00Z' } };
  const payload = { placeId: realmId, threads: [{ ...thread(2), activity }], pinnedThreads: [], questions, next: null };
  const search = realmDiscussionSearch({ replyStatus: 'answered' });
  const { client } = fixture(payload);
  expect(await readRealmDiscussions(client, realmId, search, signal)).toMatchObject({
    state: 'ready',
    threads: [{ id: id(2), activity }],
    questions,
  });
  const mismatch = fixture({ ...payload, threads: [thread(2)] });
  expect(await readRealmDiscussions(mismatch.client, realmId, search, signal)).toEqual({ state: 'unavailable' });
  expect(mismatch.requests).toHaveLength(2);
});

test('a sparse Hot window continues in the same order and never probes later pages', async () => {
  const { client, requests } = fixture({ ...page, pinnedThreads: [], threads: [], next: 'continue' });
  const link = realmDiscussionsHref('zh-Hant', realmId, 'hot', page.next);
  const url = new URL(link, 'https://web.test');
  expect(url.pathname).toBe(`/zh-Hant/realms/${realmId}/discussions`);
  const selection = realmDiscussionSearch(Object.fromEntries(url.searchParams));
  expect(await readRealmDiscussions(client, realmId, selection, signal)).toMatchObject({
    state: 'ready',
    pinnedThreads: [],
    threads: [],
    next: 'continue',
  });
  expect(requests).toHaveLength(2);
  expect(Object.fromEntries(new URL(requests[1]!.url).searchParams)).toEqual({
    sort: 'hot',
    cursor: page.next,
    kind: 'discussion',
    limit: '20',
  });
  expect(realmDiscussionsHref('en', realmId, selection.sort)).toBe(`/en/realms/${realmId}/discussions?sort=hot`);
});

test('invalid and expired cursors require an explicit restart, with no first-window fallback', async () => {
  const { client, requests } = fixture({ code: 'invalid_cursor' }, 400);
  for (const cursor of ['', null, ['duplicate', 'values'], 'x'.repeat(4097)]) {
    const search = realmDiscussionSearch({ sort: 'hot', cursor });
    expect(search).toEqual({ sort: 'hot', expired: true });
    expect(await readRealmDiscussions(client, realmId, search, signal)).toEqual({ state: 'expired' });
  }
  expect(requests).toHaveLength(0);
  expect(await readRealmDiscussions(client, realmId, { sort: 'hot', cursor: 'expired' }, signal)).toEqual({
    state: 'expired',
  });
  expect(requests).toHaveLength(2);
});

test('a different place, kind or opening rejects the entire result before author enrichment', async () => {
  for (const [body, owner] of [
    [{ ...page, placeId: PAGE_GLOBAL_CONTEXT }, realmId],
    [page, id(51)],
    [{ ...page, threads: [{ ...thread(1), placeId: id(51) }] }, realmId],
    [{ ...page, pinnedThreads: [{ ...thread(1), kind: 'review' }] }, realmId],
    [{ ...page, threads: [{ ...thread(1), firstPost: thread(2).firstPost }] }, realmId],
    [{ ...page, threads: Array.from({ length: 21 }, (_, n) => thread(n)) }, realmId],
    [{ ...page, next: '' }, realmId],
  ] as const) {
    const { client, requests } = fixture(body, 200, owner);
    expect(await readRealmDiscussions(client, realmId, { sort: 'new' }, signal)).toEqual({ state: 'unavailable' });
    expect(requests).toHaveLength(2);
  }
});

test('a missing or denied Realm cannot expand to a Global list or fall back to anonymous', async () => {
  for (const status of [401, 403, 404]) {
    const { client, requests } = fixture({ code: 'not_found' }, status);
    for (const place of [PAGE_GLOBAL_CONTEXT, 'not-a-realm'])
      expect(await readRealmDiscussions(client, place, { sort: 'new' }, signal)).toEqual({ state: 'denied' });
    expect(requests).toHaveLength(0);
    expect(await readRealmDiscussions(client, realmId, { sort: 'new' }, signal)).toEqual({ state: 'denied' });
    expect(requests).toHaveLength(2);
  }
  const { client } = fixture({ code: 'platform_closed' }, 403);
  expect(await readRealmDiscussions(client, realmId, { sort: 'hot' }, signal)).toEqual({ state: 'closed' });
});

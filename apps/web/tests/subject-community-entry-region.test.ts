import { expect, test } from 'bun:test';
import { composedCommunityRegion, type CommunityRequest } from '../src/features/pages/subject-community';
import { subjectPublicationHref, subjectPublicationReturn } from '../src/features/pages/subject-community-navigation';
import { GLOBAL } from '../src/features/pages/subject-ratings';

const subject = '01a17a3b-0884-721b-91ef-d7ffd7bb58e4';
const board = '01a17a3b-0884-721b-91ef-d7ffd7bb58e5';
const otherBoard = '01a17a3b-0884-721b-91ef-d7ffd7bb58e6';
const realm = '01a17a3b-0884-721b-91ef-d7ffd7bb58e7';
const plain: CommunityRequest = {
  kind: 'subjectThreads',
  id: subject,
  place: GLOBAL,
  threadKind: 'discussion',
  limit: 5,
};
const withBoard: CommunityRequest = { ...plain, board };
const context = {
  subject: { id: subject, label: null, source: { partition: 0, epoch: 1, position: '1' } },
  place: { kind: 'global', id: GLOBAL },
  kind: 'discussion',
};
const requestOf = (selectedBoardId?: string) => ({
  subjectId: subject,
  placeId: GLOBAL,
  kind: 'discussion',
  ...(selectedBoardId === undefined ? {} : { selectedBoardId }),
});
const page = (entry?: unknown) => ({
  status: 200,
  body: { threads: [], next: null, context, reactionsAsOf: null, ...(entry === undefined ? {} : { entry }) },
});
const current = (action: string) => ({
  state: 'current',
  request: requestOf(board),
  board: { id: board, title: 'Reviews', purpose: 'discussion' },
  actions: { createThread: action },
  observations: {},
});

test('a Subject region without entry advice does not offer creation', () => {
  expect(composedCommunityRegion(page(), plain)).toMatchObject({ state: 'ready', entry: { state: 'not_selected' } });
  expect(composedCommunityRegion(page({ state: 'not_selected', request: requestOf() }), plain)).toMatchObject({
    state: 'ready',
    entry: { state: 'not_selected' },
  });
});

test('a supplied Board receives its exact current entry with allowed, denied, sign-in and unavailable advice distinct', () => {
  expect(composedCommunityRegion(page(current('allowed')), withBoard)).toMatchObject({
    state: 'ready',
    entry: { state: 'current', action: 'allowed', board: { id: board, title: 'Reviews' } },
  });
  for (const action of ['denied', 'sign-in', 'unavailable'])
    expect(composedCommunityRegion(page(current(action)), withBoard)).toMatchObject({
      state: 'ready',
      entry: { state: 'current', action },
    });
});

test('concealed and unavailable entries stay distinct from the no-Board answer', () => {
  for (const state of ['concealed', 'unavailable'])
    expect(composedCommunityRegion(page({ state, request: requestOf(board) }), withBoard)).toMatchObject({
      state: 'ready',
      entry: { state },
    });
});

test('the allowed entry opens the composer with the exact Subject, place and audience', () => {
  const returnTo = `/en/subjects/${subject}/book/discussion?realm=${realm}&board=${board}#subject-community-threads`;
  const href = subjectPublicationHref({
    locale: 'en',
    placeId: realm,
    audienceId: board,
    subjectId: subject,
    kind: 'discussion',
    returnTo,
  });
  const url = new URL(href, 'https://site.test');
  expect(url.pathname).toBe(`/en/subjects/${subject}/publish/${realm}/discussion`);
  expect(Object.fromEntries(url.searchParams)).toEqual({ audienceId: board, returnTo });
  expect(subjectPublicationReturn(returnTo, [subject], 'en', board)).toBe(returnTo);
  expect(subjectPublicationReturn(returnTo, [subject], 'en', otherBoard)).toBeUndefined();
  expect(subjectPublicationReturn(returnTo, [subject], 'en')).toBeUndefined();
});

test('a supplied Board without its explicit entry, or with another Board, fails closed', () => {
  expect(composedCommunityRegion(page(), withBoard).state).toBe('unavailable');
  expect(composedCommunityRegion(page({ state: 'concealed', request: requestOf(otherBoard) }), withBoard).state).toBe(
    'unavailable',
  );
  expect(composedCommunityRegion(page(current('allowed')), plain).state).toBe('unavailable');
});

test('an ordinary Global discussion receives the exact publication policy', () => {
  const policy = { title: 'Global discussions', community: null, revision: '3' };
  const entry = {
    state: 'current',
    request: requestOf(),
    policy,
    actions: { createThread: 'allowed' },
  };
  expect(composedCommunityRegion(page(entry), plain)).toMatchObject({
    state: 'ready',
    entry: { state: 'current', policy: { title: policy.title, revision: policy.revision }, action: 'allowed' },
  });
  for (const state of ['concealed', 'unavailable'])
    expect(composedCommunityRegion(page({ state, request: requestOf() }), plain)).toMatchObject({
      state: 'ready',
      entry: { state },
    });
});

test('an ordinary Realm discussion uses policy for its exact Subject, Realm and kind', () => {
  const realmContext = {
    ...context,
    place: { kind: 'realm', id: realm, title: 'Reading Realm', spaceId: realm, headRevisionId: otherBoard },
  };
  const expected = { ...plain, place: realm };
  const entry = {
    state: 'current',
    request: { ...requestOf(), placeId: realm },
    policy: { title: 'Discussions', revision: '5', community: null },
    actions: { createThread: 'allowed' },
  };
  const response = (entry: unknown) => {
    const read = page(entry);
    return { ...read, body: { ...read.body, context: realmContext } };
  };
  for (const action of ['allowed', 'sign-in', 'denied', 'unavailable'])
    expect(composedCommunityRegion(response({ ...entry, actions: { createThread: action } }), expected)).toMatchObject({
      state: 'ready',
      entry: { state: 'current', policy: { title: 'Discussions', revision: '5' }, action },
      request: expected,
    });
  for (const mismatch of [
    { ...entry, request: { ...entry.request, subjectId: otherBoard } },
    { ...entry, request: { ...entry.request, placeId: otherBoard } },
    { ...entry, request: { ...entry.request, kind: 'review' } },
    { ...entry, request: { ...entry.request, selectedBoardId: board } },
    { ...entry, board: { id: board } },
    { ...entry, policy: { ...entry.policy, revision: 'unknown' } },
  ])
    expect(composedCommunityRegion(response(mismatch), expected).state).toBe('unavailable');
});

import { expect, test } from 'bun:test';
import { presentRealmBoardRecent } from '../src/community/realm-community/recent';
import {
  isRealmMembershipCompletion,
  isRealmPublicationCompletion,
  type RealmCompletion,
  type RealmMembershipCompletion,
  type RealmPublicationCompletion,
} from '../src/community/realm-community/completion';

const boardId = '0192f3a0-6c1e-7b2a-9d4e-000000000050';
const threadId = '0192f3a0-6c1e-7b2a-9d4e-000000000051';

const engagement = {
  interaction: {
    target: { kind: 'thread', id: threadId },
    counts: { state: 'as-of', values: { upvote: 6, downvote: 1 }, source: { epoch: 1, position: '16' } },
    viewer: { state: 'current', reaction: 'upvote' },
  },
  actions: { react: 'allowed', reply: 'allowed', share: 'available' },
} as const;

function currentRecent(board = boardId) {
  return {
    state: 'current' as const,
    complete: true,
    threads: [
      {
        thread: {
          id: threadId,
          kind: 'discussion',
          placeId: boardId,
          boardId,
          title: 'Ordinary thread',
          firstPost: { threadId, availability: 'available' },
        },
        target: { kind: 'thread' as const, id: threadId, boardId: board },
        ...engagement,
        comments: {
          state: 'current' as const,
          cohort: 'public' as const,
          count: { kind: 'exact' as const, value: 1 },
          lastActivityAt: '2026-11-01T00:00:00Z',
          source: { epoch: 1, position: '16' },
        },
      },
    ],
  };
}

test('native recent discussion prefixes keep exact destinations and never invent an empty page', () => {
  type NativeRecent = Parameters<typeof presentRealmBoardRecent>[0];
  const recent = (board = boardId) => currentRecent(board) as NativeRecent;
  expect(presentRealmBoardRecent(recent(), boardId)).toEqual({
    state: 'current',
    complete: true,
    threads: [
      { id: threadId, title: 'Ordinary thread', comments: { state: 'current', kind: 'exact', value: 1 }, engagement },
    ],
  });
  expect(presentRealmBoardRecent(undefined, boardId)).toEqual({ state: 'unavailable' });
  expect(presentRealmBoardRecent({ state: 'unavailable' }, boardId)).toEqual({ state: 'unavailable' });
  expect(presentRealmBoardRecent(recent('0192f3a0-6c1e-7b2a-9d4e-000000000099'), boardId)).toEqual({
    state: 'unavailable',
  });
  const overflow = {
    ...currentRecent(),
    threads: [
      ...currentRecent().threads,
      ...currentRecent().threads,
      ...currentRecent().threads,
      ...currentRecent().threads,
    ],
  } as NativeRecent;
  expect(presentRealmBoardRecent(overflow, boardId)).toEqual({ state: 'unavailable' });
  const unrelated = {
    ...currentRecent(),
    threads: [
      {
        ...currentRecent().threads[0]!,
        interaction: { ...engagement.interaction, target: { kind: 'thread' as const, id: boardId } },
      },
    ],
  } as NativeRecent;
  expect(presentRealmBoardRecent(unrelated, boardId)).toEqual({
    state: 'current',
    complete: true,
    threads: [{ id: threadId, title: 'Ordinary thread', comments: { state: 'current', kind: 'exact', value: 1 } }],
  });
  const viewerCohort = {
    ...currentRecent(),
    threads: [
      {
        ...currentRecent().threads[0]!,
        comments: { ...currentRecent().threads[0]!.comments, cohort: 'viewer' as const },
      },
    ],
  } as NativeRecent;
  expect(presentRealmBoardRecent(viewerCohort, boardId)).toEqual({
    state: 'current',
    complete: true,
    threads: [{ id: threadId, title: 'Ordinary thread', comments: { state: 'unavailable' }, engagement }],
  });
});

test('Latest and the Home preview refuse unrelated places, reviews and foreign openings', () => {
  const recent = currentRecent();
  const row = recent.threads[0]!;
  for (const thread of [
    { ...row.thread, placeId: threadId },
    { ...row.thread, kind: 'review' },
    { ...row.thread, firstPost: { ...row.thread.firstPost, threadId: boardId } },
  ]) {
    const value = { ...recent, threads: [{ ...row, thread }] } as Parameters<typeof presentRealmBoardRecent>[0];
    expect(presentRealmBoardRecent(value, boardId)).toEqual({ state: 'unavailable' });
  }
  expect(
    presentRealmBoardRecent({ state: 'current', complete: false, threads: [], pinRevision: '1' }, boardId),
  ).toMatchObject({ state: 'current', complete: false, threads: [] });
});

test('membership completion stays with the header host; only publication receipts restore a shelf region', () => {
  const membership: RealmMembershipCompletion = {
    realmId: boardId,
    action: 'join',
    membership: 'member',
    current: () => true,
    focusEligible: () => true,
  };
  const publication: RealmPublicationCompletion = {
    realmId: boardId,
    subjectId: threadId,
    action: 'publish',
    head: threadId,
    current: () => true,
    focusEligible: () => true,
  };
  const other: RealmCompletion = { realmId: boardId, current: () => true, focusEligible: () => true };
  expect(isRealmMembershipCompletion(membership)).toBe(true);
  expect(isRealmPublicationCompletion(membership)).toBe(false);
  expect(isRealmPublicationCompletion(publication)).toBe(true);
  expect(isRealmMembershipCompletion(publication)).toBe(false);
  expect(isRealmPublicationCompletion(other)).toBe(false);
  expect(isRealmMembershipCompletion(other)).toBe(false);
});

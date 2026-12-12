import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { realmBoardWorld } from './realm-board-create-support.ts';
import {
  projectCommunityActivitySelection,
  projectCommunityComments,
  type CommunityActivityWitness,
} from '../../src/content/community-projection/index.ts';
import {
  BoardOpeningChangedError,
  createBoardPageReader,
  projectBoardOpeningReactionCounts,
} from '../../src/content/board-page.ts';
import { createRealmParticipationCheck } from '../../src/community/participation.ts';
import { testTokens } from '../support/test-kernel.ts';
import type { ConversationActivitySelection } from '../../src/content/conversation-activity.ts';
import type { AnchoredPosition } from '../../src/content/model.ts';
import type { Actor } from '../../src/request/access.ts';

let world: Awaited<ReturnType<typeof realmBoardWorld>>;

beforeAll(async () => {
  world = await realmBoardWorld();
}, 120_000);

afterAll(async () => {
  await world?.close();
});

test('Board comments require a current matching cohort witness and reaction zero differs from unavailable', () => {
  const threadId = 'thread-one';
  const publicZero: CommunityActivityWitness = {
    state: 'current',
    threadId,
    cohort: { kind: 'public' },
    count: { kind: 'exact', value: 0 },
    lastActivityAt: null,
    source: { epoch: 2, position: '10' },
  };
  const privateActivity: CommunityActivityWitness = {
    ...publicZero,
    cohort: { kind: 'viewer', accountId: 'account-one' },
    count: { kind: 'lower-bound', value: 2 },
    lastActivityAt: '2026-11-04T00:00:00.000Z',
  };
  const anonymous = { kind: 'anonymous' } as Actor;
  const account = { kind: 'account', accountId: 'account-one' } as Actor;

  expect(projectCommunityComments(threadId, publicZero, anonymous)).toMatchObject({
    state: 'current',
    cohort: 'public',
    count: { kind: 'exact', value: 0 },
    lastActivityAt: null,
  });
  expect(projectCommunityComments(threadId, privateActivity, anonymous)).toEqual({ state: 'unavailable' });
  expect(projectCommunityComments(threadId, privateActivity, account)).toMatchObject({
    state: 'current',
    cohort: 'viewer',
    count: { kind: 'lower-bound', value: 2 },
  });
  expect(projectCommunityComments('other-thread', publicZero, anonymous)).toEqual({ state: 'unavailable' });

  const selected = projectCommunityComments(threadId, publicZero, anonymous);
  // A producer may refresh a retained summary object while the page hydrates.
  Object.assign(publicZero.count, { value: 1 });
  Object.assign(publicZero.source, { position: '11' });
  const refreshed = projectCommunityComments(threadId, publicZero, anonymous);
  expect(selected).toMatchObject({ count: { value: 0 }, source: { position: '10' } });
  expect(refreshed).toMatchObject({ count: { value: 1 }, source: { position: '11' } });
  expect(selected).not.toEqual(refreshed);

  expect(projectBoardOpeningReactionCounts(true, {}, { epoch: 2, position: '10' })).toEqual({
    state: 'as-of',
    values: {},
    source: { epoch: 2, position: '10' },
  });
  expect(projectBoardOpeningReactionCounts(true, undefined, undefined)).toEqual({ state: 'unavailable' });

  const selectedValues = { like: 2 };
  const selectedSource = { epoch: 2, position: '12' };
  const selectedCounts = projectBoardOpeningReactionCounts(true, selectedValues, selectedSource);
  Object.assign(selectedValues, { like: 3 });
  Object.assign(selectedSource, { position: '13' });
  expect(selectedCounts).toEqual({ state: 'as-of', values: { like: 2 }, source: { epoch: 2, position: '12' } });
  expect(projectBoardOpeningReactionCounts(true, selectedValues, selectedSource)).toEqual({
    state: 'as-of',
    values: { like: 3 },
    source: { epoch: 2, position: '13' },
  });
});

test('Board projects only the producer count and source head while retaining its partition anchor', () => {
  const threadId = 'thread-one';
  const anchor = { partition: {} as AnchoredPosition['partition'], epoch: 2, position: 12n };
  const selected: ConversationActivitySelection = {
    threadId,
    status: 'current',
    cohort: 'public',
    replyCount: { kind: 'lower-bound', value: 10_000 },
    lastContributionAt: '2026-11-04T00:00:00.000Z',
    witness: {
      threadId,
      boardId: 'board-one',
      threadSecurityRevision: '1',
      boardSecurityRevision: '1',
      realmId: null,
      boardGeneration: '1',
      generation: '1',
      sourceHead: { epoch: 3, position: 17n, eventSeq: 1_000 },
      source: anchor,
    },
  };
  expect(projectCommunityActivitySelection([selected])).toEqual({
    items: [
      {
        state: 'current',
        threadId,
        cohort: { kind: 'public' },
        count: { kind: 'lower-bound', value: 10_000 },
        lastActivityAt: '2026-11-04T00:00:00.000Z',
        source: { epoch: 3, position: '17' },
      },
    ],
    anchors: [anchor],
  });
});

async function publication(placeId = world.realm.realmId) {
  const boardId = await readPublicationPolicy(world.db.pool, { placeId, kind: 'discussion' }, Date.now() + 30_000);
  if (!boardId) throw new Error('Missing discussion policy');
  const access = world.kernel.testAccess;
  const deadline = Date.now() + 60_000;
  const actor = await access.authenticate(world.owner.bearer, { pool: world.db.pool, deadline });
  const deps = {
    cursorNow: () => Date.now(),
    clock: () => new Date(),
    pool: world.db.pool,
    access,
    tokens: testTokens(),
    routeKey: world.routeKey,
    realmParticipation: createRealmParticipationCheck({
      clock: () => new Date(),
      pool: world.db.pool,
      access,
      deadlineNow: () => Date.now(),
    }),
  };
  const read = createBoardPageReader(deps);
  return {
    placeId,
    boardId,
    actor,
    deadline,
    deps,
    opening: (cursor?: string) => read(boardId, { actor, deadline }, { sort: 'new', ...(cursor ? { cursor } : {}) }),
  };
}

test.serial('the mounted publication and native opening disclose the same discussion and Realm context', async () => {
  const { placeId, boardId, opening } = await publication();
  const createdThread = await world.checked('POST', '/v1/threads', {
    placeId,
    kind: 'discussion',
    title: 'Opening page discussion',
    body: fromPlainText('A useful opening post.'),
    licence: 'MIT',
    subjectIds: [],
    visibility: 'published',
  });

  const path = `/v1/publication-places/${placeId}/threads?kind=discussion`;
  const mounted = await world.call('GET', path);
  expect(mounted.response.status, mounted.text).toBe(200);
  expect(mounted.value).toMatchObject({ placeId, threads: [{ id: createdThread.thread.id }], next: null });
  const result = await opening();
  expect(result.board).toMatchObject({
    id: boardId,
    realmId: world.realm.realmId,
    community: { realmId: world.realm.realmId, rules: { state: expect.any(String) } },
  });
  expect(result.pinnedThreads).toEqual([]);
  expect(result.pinRevision).toBe('0');
  expect(result.threads).toHaveLength(1);
  expect(result.threads[0]).toMatchObject({
    thread: {
      id: createdThread.thread.id,
      title: 'Opening page discussion',
      firstPost: { availability: 'available' },
    },
    target: { kind: 'thread', id: createdThread.thread.id, boardId },
    authors: {
      thread: { state: 'available', id: world.owner.accountId },
      openingPost: { state: 'available', id: world.owner.accountId },
    },
    interaction: {
      target: { kind: 'thread', id: createdThread.thread.id },
      counts: { state: 'unavailable' },
      viewer: { state: 'current', reaction: null },
    },
    comments: { state: 'unavailable' },
    actions: { share: 'available' },
  });
  expect(result.next).toBeNull();
  const invalid = await world.call('GET', `${path}&sort=unsupported`);
  expect(invalid.response.status).toBe(400);
  expect(invalid.value.code).toBe('invalid_request');
});

test.serial(
  'opening and continuation carry the observed generation and reject pin ABA during hydration',
  async () => {
    const { realm } = await world.checked('POST', '/v1/realms', {
      title: 'Pin generation',
      summary: 'Pin generation',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const { placeId, boardId, opening, actor, deadline, deps } = await publication(realm.realmId);
    const threads: string[] = [];
    for (let index = 0; index < 22; index++) {
      const createdThread = await world.checked('POST', '/v1/threads', {
        placeId,
        kind: 'discussion',
        title: `Generation discussion ${index}`,
        body: fromPlainText('An observed opening.'),
        licence: 'MIT',
        subjectIds: [],
        visibility: 'published',
      });
      threads.push(createdThread.thread.id);
    }
    const pinPath = `/v1/publication-places/${placeId}/pins/${threads[0]}?kind=discussion`;
    await world.checked('PUT', pinPath, { pinned: true }, 200);
    const initial = await opening();
    expect(initial.pinRevision).toBe('1');
    expect(initial.pinnedThreads.map((card) => card.thread.id)).toEqual([threads[0]!]);
    expect(initial.threads).toHaveLength(20);
    expect(initial.next).toBeString();
    const continued = await opening(initial.next!);
    expect(continued.pinRevision).toBe(initial.pinRevision);
    expect(continued.pinnedThreads).toEqual([]);
    expect(continued.threads).toHaveLength(1);
    let changed = false;
    const read = createBoardPageReader({
      ...deps,
      async readConversationActivityBatch() {
        if (!changed) {
          changed = true;
          await world.checked('PUT', pinPath, { pinned: false }, 200);
          await world.checked('PUT', pinPath, { pinned: true }, 200);
        }
        return { items: [], anchors: [] };
      },
    });
    // The only pin returns to the same position, leaving the visible page identical.
    await expect(read(boardId, { actor, deadline }, { sort: 'new' })).rejects.toBeInstanceOf(BoardOpeningChangedError);
    await expect(opening(initial.next!)).rejects.toThrow('Invalid content cursor');
    const restarted = await opening();
    expect(restarted.pinRevision).toBe('3');
    changed = false;
    await expect(read(boardId, { actor, deadline }, { sort: 'new', cursor: restarted.next! })).rejects.toThrow(
      'Invalid content cursor',
    );
  },
  120_000,
);

import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import totals from '../../src/content/reaction-count-page.sql';
import slots from '../../src/content/reaction-viewer.sql';
import { observeSql } from './support/sql-observer.ts';
import {
  createReactionRelayBase,
  snapshotReactionOperation,
  type NativePerson,
  type ReactionWorkRuntime,
} from './reaction-relay-convergence-fixture.ts';

type Choice = 'upvote' | 'downvote' | null;
type Slots = readonly [Choice, Choice, Choice];
type Counts = Readonly<Partial<Record<Exclude<Choice, null>, number>>>;
type Totals = readonly [Counts, Counts, Counts];

test('a first vote needs a confirmed slot and current action even before the last public count arrives', async () => {
  const world = await createReactionRelayBase(undefined, { includeRetainedReactionSets: false });
  const {
    other,
    author,
    mainTarget: { threadId, postId },
  } = world;
  const { pool } = world.system.database;
  let runtime: ReactionWorkRuntime | undefined;
  try {
    const threadPath = `/v1/threads/${threadId}`;
    const body = fromPlainText('First available reply');
    const { post } = await world.command('POST', threadPath + '/posts', { body, subjectIds: [], licence: 'CC0-1.0' });
    const targets = [threadId, postId, post.id as string] as const;
    const none: Slots = [null, null, null];
    const page = async (person: NativePerson | null, choices?: Slots, aggregates?: Totals) => {
      const result = await world.call('GET', threadPath + '/reading-page', person ? { bearer: person.bearer } : {});
      expect(result.response.status, result.text).toBe(200);
      expect(result.response.headers.get('cache-control')).toBe('private, no-store');
      const value = result.value!;
      expect(value.viewer).toEqual(person ? { kind: 'account', id: person.accountId } : { kind: 'anonymous' });
      expect(value.currentness).toMatchObject({ source: 'current', reactions: aggregates ? 'current' : 'unavailable' });
      if (aggregates) expect(value.reactionsAsOf).not.toBeNull();
      else expect(value.reactionsAsOf).toBeNull();
      expect(value.replies.items).toMatchObject([{ id: post.id, body, revisionId: post.revisionId }]);
      for (const [i, entry] of [value.thread, value.thread.firstPost, value.replies.items[0]].entries()) {
        expect(entry.id).toBe(targets[i]);
        if (choices) expect(entry).toHaveProperty('viewerReaction', choices[i]);
        else expect(entry).not.toHaveProperty('viewerReaction');
        if (aggregates) expect(entry.reactions).toEqual(aggregates[i]);
        else expect(entry).not.toHaveProperty('reactions');
      }
      const action = value.actions.references.find((ref: { id: string }) => ref.id === post.id);
      expect(action).toMatchObject({ state: 'current', sourceRevisionId: post.revisionId });
      expect(action.operations).toContainEqual(
        expect.objectContaining({
          operationId: 'post.set_reaction',
          state: person ? 'available' : 'sign_in_required',
        }),
      );
    };

    await page(other, none);
    await page(null);
    runtime = await world.startEffects();
    const worker = runtime;
    const apply = async (index: 0 | 1 | 2, kind: Choice, beforeDelivery?: () => Promise<void>) => {
      await worker.pause();
      const event = await worker.captureBeforeWrite(other.accountId);
      const path = (index === 0 ? threadPath : `/v1/posts/${targets[index]}`) + '/reaction';
      const key = crypto.randomUUID();
      const write = () =>
        world.command(kind ? 'PUT' : 'DELETE', path, kind ? { kind } : undefined, { bearer: other.bearer, key });
      await write();
      const committed = await snapshotReactionOperation(pool, other.accountId, targets[index], key);
      expect(committed.receipt).toHaveLength(1);
      // Discard the first response. Repeating the key must preserve the one committed mutation.
      expect(await write()).toEqual(kind ? { kind } : {});
      expect(await snapshotReactionOperation(pool, other.accountId, targets[index], key)).toEqual(committed);
      const { envelope, eventSeq, event: changed } = await event.read();
      expect(changed.data).toMatchObject({ actorId: other.accountId, targetId: targets[index], kind });
      await beforeDelivery?.();
      await worker.resume();
      await worker.waitForEffect(envelope, eventSeq);
    };
    await apply(2, 'upvote', async () => {
      await page(other, [null, null, 'upvote']);
      await page(author, none);
      await page(null);
    });
    await apply(0, 'downvote');
    const voted: Slots = ['downvote', null, 'upvote'];
    // Only the opening Post lacks a watermark. All aggregates must remain withheld.
    await page(other, voted);
    await apply(1, 'upvote');
    const all: Slots = ['downvote', 'upvote', 'upvote'];
    const visible: Totals = [{ downvote: 1 }, { upvote: 1 }, { upvote: 1 }];
    await page(other, all, visible);
    await page(author, none, visible);
    await page(null, undefined, visible);
    const trace = observeSql(pool);
    try {
      for (const statement of [totals.sql, slots.sql]) {
        trace.armFault({ match: { statement }, boundary: 'before', error: new AccessUnavailableError('overloaded') });
        await page(other, statement === totals.sql ? all : undefined);
      }
    } finally {
      await trace.close();
    }
    // A stale count is independent of the new private selection. After delivery
    // the retained native row provides exact coverage even at zero.
    const changed: Slots = ['downvote', 'upvote', 'downvote'];
    await apply(2, 'downvote', () => page(other, changed, visible));
    const afterChange: Totals = [{ downvote: 1 }, { upvote: 1 }, { downvote: 1 }];
    const cleared: Slots = ['downvote', 'upvote', null];
    await apply(2, null, () => page(other, cleared, afterChange));
    const afterClear: Totals = [{ downvote: 1 }, { upvote: 1 }, {}];
    await page(other, cleared, afterClear);
    await page(null, undefined, afterClear);
  } finally {
    try {
      await runtime?.stop();
    } finally {
      await world.system.close();
    }
  }
}, 180_000);

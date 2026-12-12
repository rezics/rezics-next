import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { composeContentFeed } from '../../src/composition/content.ts';
import { readSubjectThread, readSubjectThreads } from '../../src/content/reads.ts';
import { projectSubjectThreadReactions } from '../../src/content/subject-threads-reactions.ts';
import viewerReactions from '../../src/content/reaction-viewer.sql';
import reactionCounts from '../../src/content/reaction-count-page.sql';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

test('Subject threads retain native reaction totals, viewer isolation and final source authority', async () => {
  const world = await createReactionRelayBase(undefined, { includeRetainedReactionSets: false });
  composeContentFeed();
  let effects: Awaited<ReturnType<typeof world.startEffects>> | undefined;
  let trace: ReturnType<typeof observeSql> | undefined;
  try {
    const { subject } = await world.command<{ subject: { id: string } }>('POST', '/v1/subjects', {
      type: 'wd:Q95074',
      labels: { en: 'Discussed character' },
    });
    const placeId = world.mainTarget.realmId;
    await world.command('POST', `/v1/realms/${placeId}/publications`, { subjectId: subject.id });
    effects = await world.startEffects();
    await effects.resume();
    const created = await world.command<{ thread: { id: string; firstPost: { id: string } } }>('POST', '/v1/threads', {
      title: 'A Subject discussion',
      body: fromPlainText('Original opening'),
      licence: 'CC0-1.0',
      subjectIds: [subject.id],
      placeId,
      visibility: 'published',
    });
    const threadId = created.thread.id;
    const path = `/v1/subjects/${subject.id}/threads?place=${world.mainTarget.realmId}&kind=discussion`;
    const reactionPath = `/v1/threads/${threadId}/reaction`;
    // Reading cards require native coverage for both the thread and its opening.
    const openingCapture = await effects.captureBeforeWrite(world.author.accountId);
    await world.command('PUT', `/v1/posts/${created.thread.firstPost.id}/reaction`, { kind: 'upvote' });
    const openingReaction = await openingCapture.read();
    await effects.waitForEffect(openingReaction.envelope, openingReaction.eventSeq);
    const page = async (bearer?: string) => {
      const result = await world.call('GET', path, bearer === undefined ? {} : { bearer });
      expect(result.response.status, result.text).toBe(200);
      expect(result.value?.threads.map((entry: { id: string }) => entry.id)).toEqual([threadId]);
      return result;
    };
    for (const kind of ['upvote', 'downvote'] as const) {
      const capture = await effects.captureBeforeWrite(world.other.accountId);
      await world.command('PUT', reactionPath, { kind }, { bearer: world.other.bearer });
      const written = await capture.read();
      await effects.waitForEffect(written.envelope, written.eventSeq);
      const current = await page(world.other.bearer);
      expect(current.value?.threads[0]).toMatchObject({ reactions: { [kind]: 1 }, viewerReaction: kind });
      expect(Object.keys(current.value?.threads[0].reactions)).toEqual([kind]);
      expect(current.value?.reactionsAsOf).toMatchObject({ epoch: expect.any(Number), position: expect.any(String) });
      expect(current.response.headers.get('cache-control')).toBe('private, no-store');
    }
    expect((await page(world.author.bearer)).value?.threads[0].viewerReaction).toBeNull();
    expect((await page()).value?.threads[0]).not.toHaveProperty('viewerReaction');
    const capture = await effects.captureBeforeWrite(world.other.accountId);
    await world.command('DELETE', reactionPath, undefined, { bearer: world.other.bearer });
    const cleared = await capture.read();
    await effects.waitForEffect(cleared.envelope, cleared.eventSeq);
    expect((await page(world.other.bearer)).value?.threads[0]).toMatchObject({ reactions: {}, viewerReaction: null });

    const pool = world.system.database.pool;
    const deps = { clock: () => new Date(), pool, access: world.system.access, tokens: world.system.tokenKeys };
    const context = { actor: { kind: 'anonymous' as const }, deadline: Date.now() + 60_000 };
    const selected = await readSubjectThread(deps, threadId, subject.id, world.mainTarget.realmId, context);
    expect(selected.value).not.toBeNull();
    const batched = await readSubjectThreads(deps, [threadId], subject.id, world.mainTarget.realmId, context);
    expect(batched.map((item) => item.value)).toEqual([selected.value]);
    for (const [subjectId, placeId] of [
      [subject.id, GLOBAL_CONTEXT],
      [world.schemeId, world.mainTarget.realmId],
    ] as const) {
      const wrongScope = await readSubjectThreads(deps, [threadId], subjectId, placeId, context);
      expect(wrongScope.map((item) => item.value)).toEqual([null]);
    }
    await pool.query('UPDATE content.thread SET title=$3 WHERE route=$1 AND thread_id=$2', [
      routeOf(threadId),
      threadId,
      'Changed opening',
    ]);
    await expect(
      projectSubjectThreadReactions(deps, subject.id, world.mainTarget.realmId, [selected.value!], context),
    ).rejects.toMatchObject({ code: 'dependency_unavailable' });
    expect((await page()).value?.threads[0].title).toBe('Changed opening');

    trace = observeSql(pool);
    trace.armFault({
      match: { statement: reactionCounts.sql },
      boundary: 'before',
      error: new Error('Subject reaction source failed'),
    });
    await expect(
      projectSubjectThreadReactions(deps, subject.id, world.mainTarget.realmId, [selected.value!], context),
    ).rejects.toThrow('Subject reaction source failed');
    await effects.pause();
    const barrier = trace.hold({ statement: viewerReactions.sql }, 'after');
    const pending = world.call('GET', path, { bearer: world.other.bearer });
    try {
      await Promise.race([
        barrier.entered,
        pending.then((result) => {
          throw new Error(`Subject response returned ${result.response.status} before viewer reactions`);
        }),
      ]);
      await world.command(
        'POST',
        `/v1/threads/${threadId}:takeDown`,
        { reason: 'Withdraw while selecting viewer reactions' },
        { bearer: world.governance.bearer, expectedStatus: 200 },
      );
    } finally {
      barrier.release();
    }
    const withheld = await pending;
    expect(withheld.response.status, withheld.text).toBe(200);
    expect(withheld.value?.threads).toEqual([]);
    expect(withheld.value?.next).toBeNull();
  } finally {
    await trace?.close();
    await effects?.stop();
    await world.system.close();
  }
}, 180_000);

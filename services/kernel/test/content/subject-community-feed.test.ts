import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { Pool } from 'pg';
import { createSubjectThreadEffect } from '../../src/content/subject-thread-index.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

const openingEvent = 'com.rezics.content.thread.created.v1';

async function projectOpening(pool: Pool, postId: string) {
  const result = await pool.query<{
    id: string;
    partition_no: number;
    epoch: number;
    position: string;
    recorded_at: Date;
    data: unknown;
  }>(
    `SELECT id, partition_no, epoch, position::text, recorded_at, data
     FROM core.outbox WHERE subject=$1 AND type=$2 ORDER BY position DESC LIMIT 1`,
    [postId, openingEvent],
  );
  const event = result.rows[0];
  if (!event) throw new Error('Missing native opening event');
  await createSubjectThreadEffect(pool).run({
    specversion: '1.0',
    id: event.id,
    source: `urn:rezics:log:${event.partition_no}.${event.epoch}`,
    sequence: event.position.padStart(19, '0'),
    type: openingEvent,
    subject: postId,
    time: event.recorded_at.toISOString(),
    datacontenttype: 'application/json',
    data: event.data,
  });
}

test('Subject community combines direct and configured Realm openings once and pages only direct questions', async () => {
  const world = await realmBoardWorld();
  try {
    const subjectId = await world.subject('wd:Q95074');
    const realmId = world.realm.realmId as string;
    const feed = `/v1/subjects/${subjectId}/community`;
    const config = `${feed}-realms/config`;
    await world.checked('POST', `/v1/realms/${realmId}/publications`, { subjectId });
    const { revision } = await world.checked(
      'PUT',
      config,
      { revision: null, sourceRealmIds: [realmId], officialRealmId: realmId },
      200,
    );

    const opening = { visibility: 'published', licence: 'MIT', body: fromPlainText('A published contribution.') };
    const discussion = await world.checked('POST', '/v1/threads', {
      ...opening,
      subjectId,
      title: 'Direct discussion',
      placeId: realmId,
    });
    const review = await world.checked('POST', '/v1/threads', {
      ...opening,
      subjectId,
      title: 'Direct review',
      kind: 'review',
      placeId: GLOBAL_CONTEXT,
    });
    const question = await world.checked('POST', '/v1/threads', {
      ...opening,
      subjectId,
      title: 'Direct question',
      question: true,
      placeId: GLOBAL_CONTEXT,
    });
    const inherited = await world.checked('POST', '/v1/threads', {
      ...opening,
      title: 'General Realm discussion',
      placeId: realmId,
    });
    for (const contribution of [discussion, review, question, inherited])
      await projectOpening(world.db.pool, contribution.thread.firstPost.id);

    const expected = [inherited, question, review, discussion].map((item) => item.thread.id);
    const first = await world.checked('GET', `${feed}?limit=2`, undefined, 200);
    expect(first.entries.map((entry: { thread: { id: string } }) => entry.thread.id)).toEqual(expected.slice(0, 2));
    expect(first.entries[0]).toMatchObject({
      kind: 'discussion',
      thread: { subjectIds: [] },
      context: { subject: { id: subjectId }, place: { id: realmId, kind: 'realm' } },
    });
    expect(first.entries[1]).toMatchObject({ kind: 'question', thread: { question: true } });
    expect(first.next).toBeString();
    const cursor = encodeURIComponent(first.next);
    const second = await world.checked('GET', `${feed}?limit=2&cursor=${cursor}`, undefined, 200);
    expect(second.entries.map((entry: { thread: { id: string } }) => entry.thread.id)).toEqual(expected.slice(2));
    expect(second.next).toBeNull();
    await world.checked('GET', `${feed}?kind=question&cursor=${cursor}`, undefined, 400);
    const questions = await world.checked('GET', `${feed}?kind=question`, undefined, 200);
    expect(questions.entries.map((entry: { thread: { id: string } }) => entry.thread.id)).toEqual([question.thread.id]);

    // A discussion supplied by the community can match without an opening link. Questions still need one.
    const phrase = 'missing chapter in this printing';
    const { post } = await world.checked('POST', `/v1/threads/${inherited.thread.id}/posts`, {
      licence: 'MIT',
      body: fromPlainText(phrase),
    });
    const search = (kind: 'all' | 'question') =>
      world.checked('POST', `${feed}-search`, { selection: { kind }, phrase }, 200);
    const expectedReply = {
      threadId: inherited.thread.id,
      postId: post.id,
      revisionId: post.revisionId,
      kind: 'reply',
    };
    expect((await search('all')).matches).toMatchObject([expectedReply]);
    expect((await search('question')).matches).toEqual([]);
    const board = (query: string) =>
      world.checked(
        'POST',
        `/v1/publication-places/${realmId}/discussion-search`,
        { selection: { query }, phrase },
        200,
      );
    expect((await board('General Realm')).matches).toMatchObject([expectedReply]);
    expect((await board('Direct')).matches).toEqual([]);

    await world.checked('PUT', config, { revision, sourceRealmIds: [], officialRealmId: realmId }, 200);
    await world.checked('GET', `${feed}?limit=2&cursor=${cursor}`, undefined, 400);
    const direct = await world.checked('GET', feed, undefined, 200);
    expect(direct.entries.map((entry: { thread: { id: string } }) => entry.thread.id)).toEqual(expected.slice(1));
    expect((await search('all')).matches).toEqual([]);
    expect((await board('General Realm')).matches).toMatchObject([expectedReply]);
  } finally {
    await world.close();
  }
}, 120_000);

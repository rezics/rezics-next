import { expect, test } from 'bun:test';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import type { Pool } from 'pg';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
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

test('Subject community pages direct questions and keeps accepted revisions independent across reading clubs', async () => {
  const world = await realmBoardWorld();
  try {
    const subjectId = await world.subject('schema:Book');
    const { realm: club } = await world.checked('POST', '/v1/realms', {
      title: 'A second reading group',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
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

    await world.checked('POST', '/v1/grants', {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: world.owner.accountId },
      actions: ['gate:realm_discussion_classification'],
      valid: '(,)',
    });
    const section = {
      id: crypto.randomUUID(),
      name: 'Section',
      source: 'assignment',
      required: false,
      maximum: 1,
      options: [{ id: crypto.randomUUID(), label: 'Editions', managerOnly: false }],
    };
    await world.checked('PUT', `/v1/realms/${realmId}/discussionFields`, { policyRevision: 0, fields: [section] }, 200);
    const fields = (id: string) =>
      world.checked('GET', `/v1/realms/${id}/discussionClassifications?fieldsOnly=yes`, undefined, 200);
    const managed = await fields(realmId);
    const editions = managed.fields[0].options[0].id as string;
    expect((await fields(club.realmId)).fields).toEqual([]);

    const opening = { visibility: 'published', licence: 'MIT', body: fromPlainText('A published contribution.') };
    const discussion = await world.checked('POST', '/v1/threads', {
      ...opening,
      subjectId,
      title: 'Direct discussion',
      placeId: realmId,
      classification: { policyRevision: managed.policyRevision, choices: [editions] },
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
      placeId: club.realmId,
    });
    const inherited = await world.checked('POST', '/v1/threads', {
      ...opening,
      title: 'General Realm discussion',
      placeId: realmId,
    });
    for (const contribution of [discussion, review, question, inherited])
      await projectOpening(world.db.pool, contribution.thread.firstPost.id);

    const accept = async (
      thread: { id: string; placeId: string },
      mode: 'questions' | 'discussions',
      body: ReturnType<typeof fromPlainText>,
    ) => {
      await world.checked(
        'PUT',
        `/v1/publication-places/${thread.placeId}/answer-policy`,
        { expectedRevision: 0, mode },
        204,
      );
      const path = `/v1/threads/${thread.id}`;
      const { post } = await world.checked('POST', path + '/posts', { licence: 'MIT', body });
      const answer = { postId: post.id, revisionId: post.revisionId };
      await world.checked('PUT', path + '/accepted-answer', { expectedSelectionId: null, answer }, 204);
      return answer;
    };
    const excerpt = 'The map is printed on the foldout.';
    const selected = await accept(question.thread, 'questions', fromPlainText(excerpt));
    await world.checked(
      'POST',
      `/v1/posts/${selected.postId}/revisions`,
      { body: fromPlainText('A different edition has no map.') },
      200,
      { headers: { 'if-match': JSON.stringify(selected.revisionId) } },
    );
    const concealed = await accept(discussion.thread, 'discussions', fromMarkdown('The map >!reveals the ending!<'));
    const expected = [inherited, question, review, discussion].map((item) => item.thread.id);
    const first = await world.checked('GET', `${feed}?limit=2`, undefined, 200);
    expect(first.entries.map((entry: { thread: { id: string } }) => entry.thread.id)).toEqual(expected.slice(0, 2));
    expect(first.entries[0]).toMatchObject({
      kind: 'discussion',
      thread: { subjectIds: [] },
      context: { subject: { id: subjectId }, place: { id: realmId, kind: 'realm' } },
    });
    const answer = { ...selected, excerpt };
    expect(first.entries[1]).toMatchObject({
      kind: 'question',
      context: { place: { id: club.realmId } },
      thread: { question: true, card: { acceptedAnswer: answer } },
    });
    expect(first.next).toBeString();
    const cursor = encodeURIComponent(first.next);
    const second = await world.checked('GET', `${feed}?limit=2&cursor=${cursor}`, undefined, 200);
    expect(second.entries.map((entry: { thread: { id: string } }) => entry.thread.id)).toEqual(expected.slice(2));
    expect(second.next).toBeNull();
    expect(second.entries[1].thread.card.acceptedAnswer).toEqual({ ...concealed, excerpt: null });
    await world.checked('GET', `${feed}?kind=question&cursor=${cursor}`, undefined, 400);
    const questions = await world.checked('GET', `${feed}?kind=question`, undefined, 200);
    expect(questions.entries.map((entry: { thread: { id: string } }) => entry.thread.id)).toEqual([question.thread.id]);
    expect(questions.entries[0].thread.card.acceptedAnswer).toEqual(answer);
    const scopedCard = async (place: string) => {
      const path = `/v1/subjects/${subjectId}/threads?place=${place}&kind=discussion`;
      return (await world.checked('GET', path, undefined, 200)).threads[0].card;
    };
    expect((await scopedCard(club.realmId)).acceptedAnswer).toEqual(answer);

    const selection = `/v1/threads/${question.thread.id}/accepted-answer`;
    const current = await world.checked('GET', selection, undefined, 200);
    expect(current).toMatchObject({ selectionId: expect.any(String), answer: selected, canChange: true });
    await world.checked('PUT', selection, { expectedSelectionId: current.selectionId, answer: null }, 204);
    expect((await world.checked('GET', selection, undefined, 200)).answer).toBeNull();
    expect(await scopedCard(club.realmId)).not.toHaveProperty('acceptedAnswer');
    const filtered = `/v1/realms/${realmId}/discussionClassifications?filters=${editions}&answerStatus=accepted`;
    expect((await world.checked('GET', filtered, undefined, 200)).discussions).toEqual([
      expect.objectContaining({ id: discussion.thread.id, hasAcceptedAnswer: true }),
    ]);

    await world.checked('PUT', config, { revision, sourceRealmIds: [], officialRealmId: realmId }, 200);
    await world.checked('GET', `${feed}?limit=2&cursor=${cursor}`, undefined, 400);
    const direct = await world.checked('GET', feed, undefined, 200);
    expect(direct.entries.map((entry: { thread: { id: string } }) => entry.thread.id)).toEqual(expected.slice(1));
    expect(direct.entries[0].thread.card).not.toHaveProperty('acceptedAnswer');
    expect(direct.entries[2].thread.card.acceptedAnswer).toEqual({ ...concealed, excerpt: null });

    await world.checked('DELETE', `/v1/posts/${concealed.postId}`, undefined, 204);
    expect(await scopedCard(realmId)).not.toHaveProperty('acceptedAnswer');
  } finally {
    await world.close();
  }
}, 120_000);

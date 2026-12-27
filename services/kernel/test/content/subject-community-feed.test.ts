import { expect, test } from 'bun:test';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import type { Pool } from 'pg';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createBoardEffect } from '../../src/content/board-projection.ts';
import type { SelectionSearchPage } from '../../src/content/selection-search-schema.ts';
import type { listSubjectCommunity } from '../../src/content/subject-community-feed.ts';
import { createSubjectThreadEffect } from '../../src/content/subject-thread-index.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';

const openingEvent = 'com.rezics.content.thread.created.v1';
const replyEvent = 'com.rezics.content.post.created.v1';

async function project(pool: Pool, postId: string, type = openingEvent) {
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
    [postId, type],
  );
  const event = result.rows[0];
  if (!event) throw new Error('Missing native event for ' + postId);
  const envelope: CloudEvent = {
    specversion: '1.0',
    id: event.id,
    source: `urn:rezics:log:${event.partition_no}.${event.epoch}`,
    sequence: event.position.padStart(19, '0'),
    type,
    subject: postId,
    time: event.recorded_at.toISOString(),
    datacontenttype: 'application/json',
    data: event.data,
  };
  await createSubjectThreadEffect(pool).run(envelope);
  await createBoardEffect(pool).run(envelope);
}

test('Subject community merges direct and Realm activity and keeps each reading club’s answers separate', async () => {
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
    async function replyTo(threadId: string, body = fromPlainText('A follow-up.')) {
      const { post } = await world.checked('POST', '/v1/threads/' + threadId + '/posts', { ...opening, body });
      await project(world.db.pool, post.id, replyEvent);
      return post;
    }
    const discussion = await world.checked('POST', '/v1/threads', {
      ...opening,
      subjectId,
      title: 'Direct discussion',
      placeId: realmId,
      classification: { policyRevision: managed.policyRevision, choices: [editions] },
    });
    await project(world.db.pool, discussion.thread.firstPost.id);
    const prior = await replyTo(discussion.thread.id);
    const review = await world.checked('POST', '/v1/threads', {
      ...opening,
      subjectId,
      title: 'Direct review',
      kind: 'review',
      placeId: GLOBAL_CONTEXT,
    });
    const ask = (title: string, placeId: string) =>
      world.checked('POST', '/v1/threads', { ...opening, subjectId, title, question: true, placeId });
    const question = await ask('Direct question', club.realmId);
    const newer = await ask('Newer question', GLOBAL_CONTEXT);
    const inherited = await world.checked('POST', '/v1/threads', {
      ...opening,
      title: 'General Realm discussion',
      body: fromPlainText('A discussion of the missing pages.'),
      placeId: realmId,
    });
    for (const contribution of [review, question, newer, inherited])
      await project(world.db.pool, contribution.thread.firstPost.id);
    const excerpt = 'The map is printed on the foldout.';
    const reply = await replyTo(discussion.thread.id, fromMarkdown('The map >!reveals the ending!<'));
    const clarification = await replyTo(question.thread.id, fromPlainText(excerpt));

    // Both older contributions now have newer replies. The mixed feed still uses first publication.
    const expected = [inherited, newer, question, review, discussion].map((item) => item.thread.id);
    type Entries = Awaited<ReturnType<typeof listSubjectCommunity>>['entries'];
    const ids = (entries: Entries) => entries.map((entry) => (entry.kind === 'quotation' ? entry.id : entry.thread.id));
    const first = await world.checked('GET', `${feed}?limit=3`, undefined, 200);
    expect(ids(first.entries)).toEqual(expected.slice(0, 3));
    expect(first.entries[0]).toMatchObject({
      kind: 'discussion',
      source: 'realm',
      thread: { subjectIds: [] },
      activity: { replyStatus: 'no-replies' },
      context: { subject: { id: subjectId }, place: { id: realmId, kind: 'realm' } },
    });
    expect(first.entries[1]).toMatchObject({
      kind: 'question',
      source: 'direct',
      context: { place: { kind: 'global', id: GLOBAL_CONTEXT } },
      thread: { question: true },
    });
    expect(first.next).toBeString();
    const cursor = encodeURIComponent(first.next);
    const second = await world.checked('GET', `${feed}?limit=3&sort=newest&cursor=${cursor}`, undefined, 200);
    expect(ids(second.entries)).toEqual(expected.slice(3));
    expect(second.entries).toMatchObject([{ source: 'direct' }, { source: 'both' }]);
    expect(second.entries[0]).not.toHaveProperty('activity');
    expect(second.entries[1].activity).toMatchObject({
      replyStatus: 'unaccepted',
      latestReply: { postId: reply.id },
    });
    expect(Date.parse(second.entries[1].activity.latestReply.at)).toBe(Date.parse(reply.createdAt));
    expect(second.next).toBeNull();
    await world.checked('GET', `${feed}?limit=3&kind=question&cursor=${cursor}`, undefined, 400);
    for (const kind of ['', '&kind=all', '&kind=quotation', '&kind=review'])
      await world.checked('GET', `${feed}?sort=active${kind}`, undefined, 400);

    const active = `${feed}?kind=discussion&limit=1&sort=active`;
    async function walk(path: string, bearer = world.owner.bearer) {
      const entries: Entries = [];
      const cursors = new Set<string>();
      let suffix = '';
      for (;;) {
        const page = await world.checked('GET', path + suffix, undefined, 200, { bearer });
        entries.push(...page.entries);
        if (!page.next) return { entries, firstCursor: cursors.values().next().value };
        expect(cursors.has(page.next)).toBe(false);
        cursors.add(page.next);
        expect(cursors.size).toBeLessThan(2 * expected.length);
        suffix = '&cursor=' + encodeURIComponent(page.next);
      }
    }
    const visible = await walk(active);
    expect(ids(visible.entries)).toEqual([discussion.thread.id, inherited.thread.id]);
    expect(visible.entries[0]).toMatchObject({
      publishedAt: second.entries[1].publishedAt,
      activity: second.entries[1].activity,
    });
    const activeQuestions = await walk(active.replace('discussion', 'question'));
    expect(ids(activeQuestions.entries)).toEqual([question.thread.id, newer.thread.id]);
    expect(activeQuestions.entries[0]).toMatchObject({
      kind: 'question',
      activity: { replyStatus: 'unaccepted', latestReply: { postId: clarification.id } },
    });

    // Select the projected replies so the activity and the selected versions refer to the same posts.
    const accept = async (
      thread: { id: string; placeId: string },
      mode: 'questions' | 'discussions',
      post: { id: string; revisionId: string },
    ) => {
      await world.checked(
        'PUT',
        `/v1/publication-places/${thread.placeId}/answer-policy`,
        { expectedRevision: 0, mode },
        204,
      );
      const path = `/v1/threads/${thread.id}`;
      const answer = { postId: post.id, revisionId: post.revisionId };
      await world.checked('PUT', path + '/accepted-answer', { expectedSelectionId: null, answer }, 204);
      return answer;
    };
    const selected = await accept(question.thread, 'questions', clarification);
    await world.checked(
      'POST',
      `/v1/posts/${selected.postId}/revisions`,
      { body: fromPlainText('A different edition has no map.') },
      200,
      { headers: { 'if-match': JSON.stringify(selected.revisionId) } },
    );
    const concealed = await accept(discussion.thread, 'discussions', reply);
    const answer = { ...selected, excerpt };
    const answered = await world.checked('GET', `${feed}?limit=3`, undefined, 200);
    expect(ids(answered.entries)).toEqual(expected.slice(0, 3));
    expect(answered.entries[2]).toMatchObject({
      kind: 'question',
      context: { place: { id: club.realmId } },
      thread: { question: true, card: { acceptedAnswer: answer } },
      activity: { replyStatus: 'answered', latestReply: { postId: clarification.id } },
    });
    expect(answered.next).toBeString();
    const next = encodeURIComponent(answered.next);
    const tail = await world.checked('GET', `${feed}?limit=3&cursor=${next}`, undefined, 200);
    expect(ids(tail.entries)).toEqual(expected.slice(3));
    expect(tail.next).toBeNull();
    expect(tail.entries[1].thread.card.acceptedAnswer).toEqual({ ...concealed, excerpt: null });
    expect(tail.entries[1].activity).toEqual({ ...second.entries[1].activity, replyStatus: 'answered' });
    const questions = await world.checked('GET', `${feed}?kind=question`, undefined, 200);
    expect(ids(questions.entries)).toEqual([newer.thread.id, question.thread.id]);
    expect(questions.entries[1].thread.card.acceptedAnswer).toEqual(answer);
    const scopedCard = async (place: string, threadId: string) => {
      const path = `/v1/subjects/${subjectId}/threads?place=${place}&kind=discussion`;
      const { threads } = await world.checked('GET', path, undefined, 200);
      expect(threads.map(({ id }: { id: string }) => id)).toEqual([threadId]);
      return threads[0].card;
    };
    expect((await scopedCard(club.realmId, question.thread.id)).acceptedAnswer).toEqual(answer);
    const fieldless = `/v1/realms/${club.realmId}/discussionClassifications?answerStatus=accepted`;
    expect((await world.checked('GET', fieldless, undefined, 200)).discussions).toEqual([
      expect.objectContaining({ id: question.thread.id, hasAcceptedAnswer: true, acceptedAnswer: selected }),
    ]);

    const selection = `/v1/threads/${question.thread.id}/accepted-answer`;
    const current = await world.checked('GET', selection, undefined, 200);
    expect(current).toMatchObject({ selectionId: expect.any(String), answer: selected, canChange: true });
    await world.checked('PUT', selection, { expectedSelectionId: current.selectionId, answer: null }, 204);
    expect((await world.checked('GET', selection, undefined, 200)).answer).toBeNull();
    expect(await scopedCard(club.realmId, question.thread.id)).not.toHaveProperty('acceptedAnswer');
    const filtered = `/v1/realms/${realmId}/discussionClassifications?filters=${editions}&answerStatus=accepted`;
    expect((await world.checked('GET', filtered, undefined, 200)).discussions).toEqual([
      expect.objectContaining({ id: discussion.thread.id, hasAcceptedAnswer: true, acceptedAnswer: concealed }),
    ]);

    // With only the older reply still readable, this candidate has to wait behind the Realm opening.
    const reader = await world.person();
    await seedResourceDenial(world.db.admin, routeOf(reply.id)!, reply.id, reader.accountId, ['post:read']);
    const denied = await walk(active, reader.bearer);
    expect(ids(denied.entries)).toEqual([inherited.thread.id, discussion.thread.id]);
    expect(denied.entries[1]).toMatchObject({
      activity: { replyStatus: 'unaccepted', latestReply: { postId: prior.id } },
    });
    const disclosed = JSON.stringify(denied.entries);
    expect(disclosed).not.toContain(reply.id);
    expect(disclosed).not.toContain(second.entries[1].activity.latestReply.at);
    expect(visible.firstCursor).toBeString();
    const resume = active + '&cursor=' + encodeURIComponent(visible.firstCursor!);
    await world.checked('GET', resume, undefined, 400, { bearer: reader.bearer });
    await world.checked('GET', resume.replace('sort=active', 'sort=newest'), undefined, 400);

    // A discussion supplied by the community can match without an opening link. Questions still need one.
    const phrase = 'missing chapter in this printing';
    const post = await replyTo(inherited.thread.id, fromPlainText(phrase));
    async function searchSelection(
      path: string,
      selection: { kind: 'all' | 'question' } | { query: string },
      criteria: { phrase: string; includeOpenings?: boolean } = { phrase },
    ) {
      const matches: SelectionSearchPage['matches'] = [];
      const cursors = new Set<string>();
      let cursor: string | undefined;
      for (;;) {
        const input = { selection, ...criteria, ...(cursor ? { cursor } : {}) };
        const page = await world.checked('POST', path, input, 200);
        expect(page.coverage).toBe('current');
        matches.push(...page.matches);
        if (!page.nextCursor) return matches;
        expect(cursors.has(page.nextCursor)).toBe(false);
        cursors.add(page.nextCursor);
        expect(cursors.size).toBeLessThan(2 * expected.length);
        cursor = page.nextCursor;
      }
    }
    const search = (kind: 'all' | 'question') => searchSelection(`${feed}-search`, { kind });
    const board = (query: string) => searchSelection(`/v1/publication-places/${realmId}/discussion-search`, { query });
    const expectedReply = {
      threadId: inherited.thread.id,
      postId: post.id,
      revisionId: post.revisionId,
      kind: 'reply',
    };
    expect(await search('all')).toMatchObject([expectedReply]);
    expect(await search('question')).toEqual([]);
    expect(await board('General Realm')).toMatchObject([expectedReply]);
    expect(await board('Direct')).toEqual([]);

    // Only the opening body can preserve a match across a later title change.
    const suggestions = await searchSelection(
      `${feed}-search`,
      { kind: 'all' },
      { phrase: 'discussion', includeOpenings: true },
    );
    expect(suggestions).toEqual([
      {
        kind: 'opening',
        threadId: inherited.thread.id,
        title: inherited.thread.title,
        postId: inherited.thread.firstPost.id,
        revisionId: inherited.thread.firstPost.revisionId,
        excerpt: 'A discussion of the missing pages.',
      },
      {
        kind: 'title',
        threadId: discussion.thread.id,
        title: discussion.thread.title,
        excerpt: 'Direct discussion',
      },
    ]);

    await world.checked('PUT', config, { revision, sourceRealmIds: [], officialRealmId: realmId }, 200);
    await world.checked('GET', `${feed}?limit=3&cursor=${cursor}`, undefined, 400);
    await world.checked('GET', resume, undefined, 400);
    const direct = await world.checked('GET', feed, undefined, 200);
    expect(ids(direct.entries)).toEqual(expected.slice(1));
    expect(direct.entries.at(-1)).toMatchObject({ source: 'direct' });
    expect(ids((await walk(active)).entries)).toEqual([discussion.thread.id]);
    expect(await search('all')).toEqual([]);
    expect(await board('General Realm')).toMatchObject([expectedReply]);
    expect(direct.entries[1].thread.id).toBe(question.thread.id);
    expect(direct.entries[1].thread.card).not.toHaveProperty('acceptedAnswer');
    expect(direct.entries[3].thread.card.acceptedAnswer).toEqual({ ...concealed, excerpt: null });

    await world.checked('DELETE', `/v1/posts/${concealed.postId}`, undefined, 204);
    expect(await scopedCard(realmId, discussion.thread.id)).not.toHaveProperty('acceptedAnswer');
  } finally {
    await world.close();
  }
}, 120_000);

test('active Board and direct Subject pages keep an unseen discussion through a draft and a denied publication', async () => {
  const world = await realmBoardWorld();
  try {
    const reader = await world.person();
    const subjectId = await world.subject('schema:Book');
    const placeId = world.realm.realmId as string;
    const content = { licence: 'MIT', body: fromPlainText('Reading notes') };
    async function publish(title: string) {
      const { thread } = await world.checked('POST', '/v1/threads', {
        ...content,
        title,
        placeId,
        subjectId,
        visibility: 'published',
      });
      await project(world.db.pool, thread.firstPost.id);
      return thread.id as string;
    }
    const older = await publish('First edition');
    const replyPath = '/v1/threads/' + older + '/posts';
    const { post: prior } = await world.checked('POST', replyPath, content);
    await project(world.db.pool, prior.id, replyEvent);
    const newer = await publish('Second edition');
    const paths = [
      '/v1/publication-places/' + placeId + '/threads?kind=discussion&sort=recent&limit=1',
      '/v1/subjects/' + subjectId + '/community?kind=discussion&sort=active&limit=1',
    ];
    const get = async (path: string, bearer = reader.bearer) => {
      const page = await world.checked('GET', path, undefined, 200, { bearer });
      const rows = page.threads ?? page.entries;
      return { rows, id: rows[0]?.thread?.id ?? rows[0]?.id, next: page.next as string | null };
    };
    const continuations: string[] = [];
    for (const path of paths) {
      const first = await get(path);
      expect(first.id).toBe(newer);
      expect(first.next).toBeString();
      continuations.push(path + '&cursor=' + encodeURIComponent(first.next!));
    }

    const { post: draft } = await world.checked('POST', replyPath, { ...content, visibility: 'draft' });
    await project(world.db.pool, draft.id, replyEvent);
    async function revise(revisionId: string, visibility: 'draft' | 'published') {
      const { post } = await world.checked(
        'POST',
        '/v1/posts/' + draft.id + '/revisions',
        {
          licence: 'MIT',
          body: fromPlainText('A follow-up ' + visibility),
          visibility,
        },
        200,
        { headers: { 'if-match': JSON.stringify(revisionId) } },
      );
      await project(world.db.pool, draft.id, 'com.rezics.content.revision.created.v1');
      return post;
    }
    const edited = await revise(draft.revisionId, 'draft');
    const expected = [{ activity: { latestReply: { postId: prior.id } } }];
    for (const continuation of continuations) {
      const page = await get(continuation);
      expect(page.id).toBe(older);
      expect(page.rows).toMatchObject(expected);
      expect(page.next).toBeNull();
    }

    // Publication now moves the raw key across both saved seeks, but the
    // reader still sees the older reply. One bounded rewind crosses the gap.
    await revise(edited.revisionId, 'published');
    await seedResourceDenial(world.db.admin, routeOf(draft.id)!, draft.id, reader.accountId, ['post:read']);
    for (const [index, path] of paths.entries()) {
      const owner = await get(path, world.owner.bearer);
      expect(owner.rows).toMatchObject([{ activity: { latestReply: { postId: draft.id } } }]);
      const displaced = await get(continuations[index]!);
      expect(displaced.rows).toEqual([]);
      expect(displaced.next).toBeString();
      const last = await get(path + '&cursor=' + encodeURIComponent(displaced.next!));
      expect(last.id).toBe(older);
      expect(last.rows).toMatchObject(expected);
      expect(JSON.stringify(last.rows)).not.toContain(draft.id);
      expect(last.next).toBeNull();
    }
  } finally {
    await world.close();
  }
}, 120_000);

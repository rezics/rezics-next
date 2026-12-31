import { expect, test } from 'bun:test';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import type { Pool } from 'pg';
import type { Static } from 'typebox';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createBoardEffect } from '../../src/content/board-projection.ts';
import type { discussionSearchInputs } from '../../src/content/discussion-search-sources.ts';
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

type World = Awaited<ReturnType<typeof realmBoardWorld>>;
type Entries = Awaited<ReturnType<typeof listSubjectCommunity>>['entries'];
type SearchInputs = ReturnType<typeof discussionSearchInputs>;
type SubjectSearch = Static<SearchInputs['SubjectSearchInput']>;
const ids = (entries: Entries) => entries.map((entry) => (entry.kind === 'quotation' ? entry.id : entry.thread.id));

async function walk(world: World, path: string, bearer = world.owner.bearer, start?: string) {
  const entries: Entries = [];
  const cursors = new Set<string>();
  let cursor = start;
  for (;;) {
    const suffix = cursor ? '&cursor=' + encodeURIComponent(cursor) : '';
    const page = await world.checked('GET', path + suffix, undefined, 200, { bearer });
    entries.push(...page.entries);
    if (!page.next) return { entries, firstCursor: cursors.values().next().value };
    expect(cursors.has(page.next)).toBe(false);
    cursors.add(page.next);
    expect(cursors.size).toBeLessThan(20);
    cursor = page.next;
  }
}

async function searchReplies(
  world: World,
  path: string,
  input: SubjectSearch | Static<SearchInputs['BoardSearchInput']>,
  bearer = world.owner.bearer,
) {
  const matches: SelectionSearchPage['matches'] = [];
  const cursors = new Set<string>();
  let cursor = input.cursor;
  for (;;) {
    const page = await world.checked('POST', path, { ...input, ...(cursor ? { cursor } : {}) }, 200, { bearer });
    expect(page.coverage).toBe('current');
    matches.push(...page.matches);
    if (!page.nextCursor) return matches;
    expect(cursors.has(page.nextCursor)).toBe(false);
    cursors.add(page.nextCursor);
    expect(cursors.size).toBeLessThan(20);
    cursor = page.nextCursor;
  }
}

test('Video comments page independent Post roots in one place and keep replies off topic lists', async () => {
  const world = await realmBoardWorld();
  try {
    const subjectId = await world.subject('rezics:VideoWork');
    const reader = await world.person();
    const topics = (place: string) => `/v1/subjects/${subjectId}/threads?place=${place}&kind=discussion`;
    const comments = (place: string) => topics(place) + '&comments=1';
    const path = comments(GLOBAL_CONTEXT);
    const get = (url: string) => world.checked('GET', url, undefined, 200);
    const opening = { subjectId, placeId: GLOBAL_CONTEXT, visibility: 'published', licence: 'MIT' };
    const input = { ...opening, comment: true, title: null, body: fromPlainText('First comment') };
    const create = async (body: typeof input, key = crypto.randomUUID()) => {
      const { thread } = await world.checked('POST', '/v1/threads', body, 201, { key });
      await project(world.db.pool, thread.firstPost.id);
      return thread;
    };
    await world.checked('POST', '/v1/threads', { ...input, subjectId: world.conceptId }, 404);
    await world.checked('POST', '/v1/threads', { ...input, subjectIds: [world.conceptId] }, 400);
    const { thread: topic } = await world.checked('POST', '/v1/threads', {
      ...opening,
      title: 'Film discussion',
      body: fromPlainText('Background'),
    });
    await project(world.db.pool, topic.firstPost.id);
    expect(await get(path)).toMatchObject({ threads: [], entry: { actions: { createThread: 'allowed' } } });
    const key = crypto.randomUUID();
    const first = await create(input, key);
    expect((await create(input, key)).id).toBe(first.id);
    const second = await create({ ...input, body: fromPlainText('Second comment') });
    const { post } = await world.checked('POST', `/v1/threads/${first.id}/posts`, {
      parentId: first.firstPost.id,
      body: fromPlainText('Reply'),
      licence: 'MIT',
    });
    await project(world.db.pool, post.id, replyEvent);
    const root = '/v1/posts/' + first.firstPost.id;
    const headers = { 'if-match': JSON.stringify(first.firstPost.revisionId) };
    const edit = { body: fromPlainText('Revised first comment') };
    await world.checked('POST', root + '/revisions', { ...edit, subjectIds: [world.conceptId] }, 400, { headers });
    await world.checked('POST', root + '/revisions', edit, 200, { headers });
    await project(world.db.pool, first.firstPost.id, 'com.rezics.content.revision.created.v1');
    await world.checked('PUT', root + '/reaction', { kind: 'upvote' }, 200);
    const page = await get(path + '&limit=1');
    expect(page.threads).toMatchObject([{ id: second.id, comment: true, title: null }]);
    const after = '&limit=1&cursor=' + encodeURIComponent(page.next);
    expect((await get(path + after)).threads).toMatchObject([
      {
        id: first.id,
        firstPost: { ...edit, viewerReaction: 'upvote', subjectIds: [subjectId] },
        activity: { latestReply: { postId: post.id } },
      },
    ]);
    await world.checked('GET', path + '&sort=oldest' + after, undefined, 400);
    expect((await get(path + '&sort=oldest')).threads).toMatchObject([{ id: first.id }, { id: second.id }]);
    expect((await get(topics(GLOBAL_CONTEXT) + '&sort=newest')).threads).toMatchObject([{ id: topic.id }]);
    const { realm } = await world.checked('POST', '/v1/realms', {
      title: 'Private screening',
      visibility: 'protected',
      contextId: GLOBAL_CONTEXT,
    });
    const privateRoot = await create({ ...input, placeId: realm.realmId });
    expect((await get(comments(realm.realmId))).threads).toMatchObject([{ id: privateRoot.id }]);
    await world.checked('GET', comments(realm.realmId), undefined, 404, { bearer: reader.bearer });
    await world.checked('DELETE', root, undefined, 204);
    expect((await get(path)).threads).toMatchObject([
      { id: second.id },
      { id: first.id, firstPost: { availability: 'erased' }, activity: { latestReply: { postId: post.id } } },
    ]);
  } finally {
    await world.close();
  }
}, 180_000);

test('Subject community merges direct and Realm activity and keeps each reading club’s answers separate', async () => {
  const world = await realmBoardWorld();
  try {
    const { subject } = await world.checked('POST', '/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Night train', de: 'Nachtzug' },
    });
    const subjectId = subject.id as string;
    const { realm: club } = await world.checked('POST', '/v1/realms', {
      title: 'A second reading group',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const realmId = world.realm.realmId as string;
    const feed = `/v1/subjects/${subjectId}/community`;
    const config = `${feed}-realms/config`;
    const search = (input: SubjectSearch, bearer?: string) => searchReplies(world, `${feed}-search`, input, bearer);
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
    const first = await world.checked('GET', `${feed}?limit=3`, undefined, 200, {
      headers: { 'accept-language': 'de' },
    });
    expect(ids(first.entries)).toEqual(expected.slice(0, 3));
    expect(first.entries[0]).toMatchObject({
      kind: 'discussion',
      source: 'realm',
      thread: { subjectIds: [] },
      activity: { replyStatus: 'no-replies' },
      context: {
        subject: { id: subjectId, label: { language: 'de', value: 'Nachtzug' } },
        place: { id: realmId, kind: 'realm' },
      },
    });
    expect(first.entries[1]).toMatchObject({
      kind: 'question',
      source: 'direct',
      context: { place: { kind: 'global', id: GLOBAL_CONTEXT } },
      thread: { question: true },
    });
    expect(first.next).toBeString();
    const cursor = encodeURIComponent(first.next);
    const second = await world.checked('GET', `${feed}?limit=3&sort=newest&cursor=${cursor}`, undefined, 200, {
      headers: { 'accept-language': 'en' },
    });
    expect(ids(second.entries)).toEqual(expected.slice(3));
    expect(second.entries).toMatchObject([{ source: 'direct' }, { source: 'both' }]);
    expect(second.entries[0]).toMatchObject({
      kind: 'review',
      context: { subject: { id: subjectId, label: { language: 'en', value: 'Night train' } } },
    });
    expect(second.entries[0]).not.toHaveProperty('activity');
    expect(second.entries[1].activity).toMatchObject({
      replyStatus: 'unaccepted',
      latestReply: { postId: reply.id },
    });
    expect(Date.parse(second.entries[1].activity.latestReply.at)).toBe(Date.parse(reply.createdAt));
    expect(second.next).toBeNull();
    await world.checked('GET', `${feed}?limit=3&kind=question&cursor=${cursor}`, undefined, 400);
    for (const kind of ['', 'all', 'quotation', 'review']) {
      const filter = kind ? '&kind=' + kind : '';
      await world.checked('GET', `${feed}?sort=active${filter}`, undefined, 400);
      await world.checked('GET', `${feed}?replyStatus=answered${filter}`, undefined, 400);
      if (kind)
        await world.checked(
          'POST',
          `${feed}-search`,
          { selection: { kind, replyStatus: 'answered' }, phrase: 'map' },
          400,
        );
    }
    await world.checked('GET', `${feed}?kind=discussion&replyStatus=unknown`, undefined, 400);
    await world.checked(
      'POST',
      `${feed}-search`,
      { selection: { kind: 'discussion', replyStatus: 'unknown' }, phrase: 'map' },
      400,
    );

    const active = `${feed}?kind=discussion&limit=1&sort=active`;
    const visible = await walk(world, active);
    expect(ids(visible.entries)).toEqual([discussion.thread.id, inherited.thread.id]);
    expect(visible.entries[0]).toMatchObject({
      publishedAt: second.entries[1].publishedAt,
      activity: second.entries[1].activity,
    });
    const activeQuestions = await walk(world, active.replace('discussion', 'question'));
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
    const { post: edited } = await world.checked(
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

    // The card links the exact selected version. Reply search admits the same discussion
    // but searches only the text of the currently readable head.
    const questionFilter = { kind: 'question', sort: 'newest', replyStatus: 'answered' } as const;
    const answerPath = feed + '?' + new URLSearchParams(questionFilter) + '&limit=1';
    const answeredQuestions = await walk(world, answerPath);
    expect(ids(answeredQuestions.entries)).toEqual([question.thread.id]);
    expect(answeredQuestions.entries[0]).toMatchObject({
      activity: { replyStatus: 'answered' },
      thread: { card: { acceptedAnswer: answer } },
    });
    const currentText = { selection: questionFilter, phrase: 'different edition' };
    const currentHit = { threadId: question.thread.id, postId: selected.postId, revisionId: edited.revisionId };
    expect(await search(currentText)).toMatchObject([currentHit]);
    expect(await search({ selection: questionFilter, phrase: excerpt })).toEqual([]);

    const reader = await world.person();
    await seedResourceDenial(world.db.admin, routeOf(selected.postId)!, selected.postId, reader.accountId, [
      'post:read',
    ]);
    expect((await walk(world, answerPath, reader.bearer)).entries).toEqual([]);
    const unanswered = await walk(
      world,
      `${feed}?kind=question&sort=oldest&replyStatus=no-replies&limit=1`,
      reader.bearer,
    );
    expect(ids(unanswered.entries)).toEqual([question.thread.id, newer.thread.id]);
    expect(unanswered.entries[0]).toMatchObject({ activity: { replyStatus: 'no-replies' } });
    expect(JSON.stringify(unanswered.entries)).not.toContain(selected.postId);
    const noReplies = {
      selection: { kind: 'question', sort: 'oldest', replyStatus: 'no-replies' },
      includeOpenings: true,
      phrase: 'Direct question',
    } as const;
    expect(await search(noReplies)).toEqual([]);
    expect(await search(noReplies, reader.bearer)).toMatchObject([{ kind: 'title', threadId: question.thread.id }]);
    expect(await search(currentText, reader.bearer)).toEqual([]);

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
    expect(await search(currentText)).toEqual([]);
    const unaccepted = { ...currentText, selection: { ...questionFilter, replyStatus: 'unaccepted' } } as const;
    expect(await search(unaccepted)).toMatchObject([currentHit]);
    const filtered = `/v1/realms/${realmId}/discussionClassifications?filters=${editions}&answerStatus=accepted`;
    expect((await world.checked('GET', filtered, undefined, 200)).discussions).toEqual([
      expect.objectContaining({ id: discussion.thread.id, hasAcceptedAnswer: true, acceptedAnswer: concealed }),
    ]);

    // With only the older reply still readable, this candidate has to wait behind the Realm opening.
    await seedResourceDenial(world.db.admin, routeOf(reply.id)!, reply.id, reader.accountId, ['post:read']);
    const denied = await walk(world, active, reader.bearer);
    expect(ids(denied.entries)).toEqual([inherited.thread.id, discussion.thread.id]);
    expect(denied.entries[1]).toMatchObject({
      activity: { replyStatus: 'unaccepted', latestReply: { postId: prior.id } },
    });
    const disclosed = JSON.stringify(denied.entries);
    expect(disclosed).not.toContain(reply.id);
    expect(disclosed).not.toContain(second.entries[1].activity.latestReply.at);
    const pending = await walk(world, active + '&replyStatus=unaccepted', reader.bearer);
    expect(ids(pending.entries)).toEqual([discussion.thread.id]);
    expect(pending.entries[0]).toMatchObject({ activity: { latestReply: { postId: prior.id } } });
    const answeredDiscussions = active + '&replyStatus=answered';
    expect(ids((await walk(world, answeredDiscussions)).entries)).toEqual([discussion.thread.id]);
    expect((await walk(world, answeredDiscussions, reader.bearer)).entries).toEqual([]);
    const previousText = {
      selection: { kind: 'discussion', sort: 'active', replyStatus: 'answered' },
      phrase: 'follow-up',
    } as const;
    const priorHit = { threadId: discussion.thread.id, postId: prior.id, revisionId: prior.revisionId };
    expect(await search(previousText)).toMatchObject([priorHit]);
    expect(await search(previousText, reader.bearer)).toEqual([]);
    const pendingText = {
      ...previousText,
      selection: { ...previousText.selection, replyStatus: 'unaccepted' },
    } as const;
    expect(await search(pendingText, reader.bearer)).toMatchObject([priorHit]);
    expect(visible.firstCursor).toBeString();
    const resume = active + '&cursor=' + encodeURIComponent(visible.firstCursor!);
    await world.checked('GET', resume, undefined, 400, { bearer: reader.bearer });
    await world.checked('GET', resume.replace('sort=active', 'sort=newest'), undefined, 400);
    await world.checked('GET', resume + '&replyStatus=answered', undefined, 400);

    // A discussion supplied by the community can match without an opening link. Questions still need one.
    const phrase = 'missing chapter in this printing';
    const post = await replyTo(inherited.thread.id, fromPlainText(phrase));
    const board = (query: string) =>
      searchReplies(world, `/v1/publication-places/${realmId}/discussion-search`, { selection: { query }, phrase });
    const expectedReply = {
      threadId: inherited.thread.id,
      postId: post.id,
      revisionId: post.revisionId,
      kind: 'reply',
    };
    expect(await search({ selection: { kind: 'all' }, phrase })).toMatchObject([expectedReply]);
    expect(await search({ selection: { kind: 'question' }, phrase })).toEqual([]);
    // The Board filters opening Post text before checking the separate reply phrase.
    expect(await board('missing pages')).toMatchObject([expectedReply]);
    expect(await board('General Realm')).toEqual([]); // Only the title matches.
    expect(await board('published contribution')).toEqual([]); // Only the direct opening matches.

    // Only the opening body can preserve a match across a later title change.
    const suggestions = await search({ selection: { kind: 'all' }, phrase: 'discussion', includeOpenings: true });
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
    expect(ids((await walk(world, active)).entries)).toEqual([discussion.thread.id]);
    expect(await search({ selection: { kind: 'all' }, phrase })).toEqual([]);
    expect(await board('missing pages')).toMatchObject([expectedReply]);
    expect(direct.entries[1].thread.id).toBe(question.thread.id);
    expect(direct.entries[1].thread.card).not.toHaveProperty('acceptedAnswer');
    expect(direct.entries[3].thread.card.acceptedAnswer).toEqual({ ...concealed, excerpt: null });

    await world.checked('DELETE', `/v1/posts/${concealed.postId}`, undefined, 204);
    expect(await scopedCard(realmId, discussion.thread.id)).not.toHaveProperty('acceptedAnswer');
  } finally {
    await world.close();
  }
}, 120_000);

test('Board and Subject pages resume past denied replies in activity order and filtered search', async () => {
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
    type Reply = { id: string; revisionId: string };
    async function append(
      threadId: string,
      visibility: 'draft' | 'published' | 'protected' = 'published',
      bearer = world.owner.bearer,
    ): Promise<Reply> {
      const { post } = await world.checked(
        'POST',
        '/v1/threads/' + threadId + '/posts',
        { ...content, visibility },
        201,
        { bearer },
      );
      await project(world.db.pool, post.id, replyEvent);
      return post;
    }
    const hide = (post: Reply) =>
      seedResourceDenial(world.db.admin, routeOf(post.id)!, post.id, reader.accountId, ['post:read']);
    const older = await publish('First edition');
    const prior = await append(older);
    const newer = await publish('Second edition');
    const feed = `/v1/subjects/${subjectId}/community`;
    const paths = [
      '/v1/publication-places/' + placeId + '/threads?kind=discussion&sort=recent&limit=1',
      feed + '?kind=discussion&sort=active&limit=1',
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

    const draft = await append(older, 'draft');
    async function revise({ id, revisionId }: Reply, visibility: 'draft' | 'published'): Promise<Reply> {
      const { post } = await world.checked(
        'POST',
        '/v1/posts/' + id + '/revisions',
        {
          licence: 'MIT',
          body: fromPlainText('A follow-up ' + visibility),
          visibility,
        },
        200,
        { headers: { 'if-match': JSON.stringify(revisionId) } },
      );
      await project(world.db.pool, id, 'com.rezics.content.revision.created.v1');
      return post;
    }
    const edited = await revise(draft, 'draft');
    const expected = [{ activity: { latestReply: { postId: prior.id } } }];
    for (const continuation of continuations) {
      const page = await get(continuation);
      expect(page.id).toBe(older);
      expect(page.rows).toMatchObject(expected);
      expect(page.next).toBeNull();
    }

    // Publication now moves the raw key across both saved seeks, but the
    // reader still sees the older reply. One bounded rewind crosses the gap.
    await revise(edited, 'published');
    await hide(draft);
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

    // The list and search each see eight openings. Twelve denied replies, including the
    // former draft, fill the first probe. Neither can infer that the older reply is absent.
    const empty = [newer];
    for (let index = 3; index <= 8; index++) empty.push(await publish('Edition ' + index));
    for (let index = 1; index < 12; index++) await hide(await append(older));
    const selection = { kind: 'discussion', sort: 'oldest', replyStatus: 'unaccepted' } as const;
    const filtered = feed + '?' + new URLSearchParams(selection) + '&limit=8';
    const sparse = await get(filtered);
    expect(sparse.rows).toEqual([]);
    expect(sparse.next).toBeString();
    const remaining = await walk(world, filtered, reader.bearer, sparse.next!);
    expect(ids(remaining.entries)).toEqual([older]);
    expect(remaining.entries).toMatchObject(expected);
    const noReplies = filtered.replace('unaccepted', 'no-replies');
    expect(ids((await walk(world, noReplies, reader.bearer)).entries)).toEqual(empty);

    const viewer = { bearer: reader.bearer };
    const search = feed + '-search';
    const input = { selection, phrase: 'Reading notes' };
    const page = await world.checked('POST', search, input, 200, viewer);
    expect(page.matches).toEqual([]);
    expect(page.nextCursor).toBeString();
    const continuation = { ...input, cursor: page.nextCursor };
    expect(await searchReplies(world, search, continuation, reader.bearer)).toMatchObject([
      { threadId: older, postId: prior.id, revisionId: prior.revisionId },
    ]);

    const suffix = '&cursor=' + encodeURIComponent(sparse.next!);
    const changed = { ...continuation, selection: { ...selection, replyStatus: 'no-replies' } };
    expect((await world.checked('GET', noReplies + suffix, undefined, 400, viewer)).code).toBe('invalid_cursor');
    expect((await world.checked('POST', search, changed, 400, viewer)).code).toBe('invalid_cursor');
    // A new readable reply invalidates the proof of the previously skipped prefix.
    const fallback = await append(older);
    expect((await world.checked('GET', filtered + suffix, undefined, 400, viewer)).code).toBe('invalid_cursor');
    expect((await world.checked('POST', search, continuation, 400, viewer)).code).toBe('invalid_cursor');

    // Save a cursor after each edition. The first edition leads on the strength
    // of one reply, then loses that reply for this reader alone.
    const middle = await append(newer);
    const delayed = await append(newer, 'draft');
    const leading = await append(older);
    const active = feed + '?kind=discussion&sort=active&replyStatus=unaccepted&limit=1';
    const resume = (cursor: string) => active + '&cursor=' + encodeURIComponent(cursor);
    const row = (id: string, reply: Reply) => ({
      thread: { id },
      activity: { replyStatus: 'unaccepted', latestReply: { postId: reply.id } },
    });
    const first = await get(active);
    expect(first.rows).toMatchObject([row(older, leading)]);
    expect(first.next).toBeString();
    const second = await get(resume(first.next!));
    expect(second.rows).toMatchObject([row(newer, middle)]);
    expect(second.next).toBeString();

    // Publishing the draft moves the indexed position, but the reader still sees
    // the same reply on the second edition. The first now belongs behind it.
    await hide(leading);
    await revise(delayed, 'published');
    await hide(delayed);
    expect((await get(active, world.owner.bearer)).rows).toMatchObject([row(newer, delayed)]);
    async function expectRestart(cursor: string) {
      for (let step = 0; step < 2 * (empty.length + 1); step++) {
        const { response, value } = await world.call('GET', resume(cursor), undefined, viewer);
        if (response.status === 400) {
          expect(value.code).toBe('invalid_cursor');
          return;
        }
        expect(response.status).toBe(200);
        expect(value.entries).toEqual([]);
        expect(value.next).toBeString();
        cursor = value.next;
      }
      throw new Error('The changed discussion order never requested a fresh visit');
    }
    await expectRestart(first.next!);
    await expectRestart(second.next!);
    const fresh = await walk(world, active, reader.bearer);
    expect(ids(fresh.entries)).toEqual([newer, older]);
    expect(fresh.entries).toMatchObject([row(newer, middle), row(older, fallback)]);

    // The latest opening has thirteen protected replies. Only the newest is
    // the reader's own. The same client without post:read skips the first
    // twelve, but its paused proof cannot serve the original session.
    const newest = empty.at(-1)!;
    for (let index = 0; index < 12; index++) await append(newest, 'protected');
    const own = await append(newest, 'protected', reader.bearer);
    const newestFirst = filtered.replace('oldest', 'newest');
    expect((await get(newestFirst)).rows[0]).toMatchObject(row(newest, own));
    const reduced = { bearer: await reader.signIn(['post:read']) };
    const negativePath = newestFirst.replace('unaccepted', 'no-replies');
    const negative = await get(negativePath, reduced.bearer);
    expect(negative.rows).toEqual([]);
    expect(negative.next).toBeString();
    const noReplySearch = {
      selection: { kind: 'discussion', sort: 'newest', replyStatus: 'no-replies' },
      phrase: 'Edition 8',
      includeOpenings: true,
    } as const;
    const paused = await world.checked('POST', search, noReplySearch, 200, reduced);
    expect(paused.matches).toEqual([]);
    expect(paused.nextCursor).toBeString();
    const resumed = negativePath + '&cursor=' + encodeURIComponent(negative.next!);
    const nested = { ...noReplySearch, cursor: paused.nextCursor };
    expect((await world.checked('GET', resumed, undefined, 400, viewer)).code).toBe('invalid_cursor');
    expect((await world.checked('POST', search, nested, 400, viewer)).code).toBe('invalid_cursor');
    expect((await get(resumed, reduced.bearer)).rows[0].thread.id).toBe(newest);
    expect(await searchReplies(world, search, nested, reduced.bearer)).toMatchObject([{ threadId: newest }]);
    expect(await searchReplies(world, search, noReplySearch, reader.bearer)).toEqual([]);
  } finally {
    await world.close();
  }
}, 120_000);

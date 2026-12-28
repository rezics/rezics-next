import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { createFeedQuestionSession } from '../../src/content/feed-question.ts';
import type { FeedItem, FeedLaneCandidate, FeedPublicSummary } from '../../src/content/contract/index.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { createReviewLifecycleFixture, type ReviewLifecycleFixture } from './review-native-lifecycle-fixture.ts';

function publicSubject(id: string): FeedPublicSummary {
  return {
    id,
    type: 'schema:Book',
    types: ['schema:Book'],
    label: { value: id, language: 'en' },
    creativeWork: true,
    cover: null,
  };
}

function subjectItem(id: string): FeedItem {
  const summary = publicSubject(id);
  return {
    id: `continue:${id}`,
    source: 'continue',
    key: { owner: 'semantic', kind: summary.type, route: routeOf(id)!, id },
    occurredAt: '2026-01-01T00:00:00.000Z',
    summary,
    continue: {
      subjectId: id,
      state: 'active',
      lastActivityAt: '2026-01-01T00:00:00.000Z',
      activeProgressSession: null,
      subject: summary,
    },
    destination: { kind: 'subject', id, title: id },
  };
}

function reviewItem(threadId: string): FeedItem {
  return {
    id: `discovery:content:${threadId}`,
    source: 'discovery',
    key: { owner: 'content', kind: 'review', route: routeOf(threadId)!, id: threadId },
    occurredAt: null,
    summary: { id: threadId, kind: 'review', title: 'A review' },
    destination: { kind: 'thread', id: threadId, title: 'A review' },
  };
}

function followingReviewItem(threadId: string): FeedItem {
  return {
    id: `following:thread:${threadId}`,
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: routeOf(threadId)!, id: threadId },
    occurredAt: '2026-01-01T00:00:00.000Z',
    summary: { id: threadId, kind: 'review', title: 'A review', createdAt: '2026-01-01T00:00:00.000Z' },
    destination: { kind: 'thread', id: threadId, title: 'A review' },
  };
}

function replyItem(threadId: string, postId: string): FeedItem {
  return {
    id: `following:post:${postId}`,
    source: 'following',
    key: { owner: 'content', kind: 'post', route: routeOf(postId)!, id: postId },
    occurredAt: '2026-01-01T00:00:00.000Z',
    summary: { id: postId, threadId, createdAt: '2026-01-01T00:00:00.000Z', title: 'A review' },
    destination: { kind: 'post', id: postId, postId, threadId, title: 'A review' },
  };
}

// At twenty Subjects the first eight reviews used to exhaust this Subject's share.
// Use distinct authors and earlier route-zero keys, including ties on route.
async function earlierReviews(f: ReviewLifecycleFixture, protectedCitations: boolean) {
  const threads = Array.from(
    { length: 8 },
    (_, index) => `00000000-0000-7000-8000-00000000${protectedCitations ? '22' : '11'}0${index}`,
  );
  const authors = threads.map(() => newId(0));
  const posts = threads.map(() => newId(0));
  const revisions = threads.map(() => newId(0));
  const body = Buffer.from(JSON.stringify(fromPlainText('Earlier review')));
  const client = await f.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO content.thread(route,thread_id,author_account_id,board_id,publication_place_id,title,
          visibility,security_revision,recorded_transaction_id,first_post_id,kind,review_subject_id,published_at)
       SELECT 0,id,author,$4,$5,'Earlier review',$6,1,id,post,'review',$7,now()
       FROM unnest($1::uuid[],$2::uuid[],$3::uuid[]) AS r(id,author,post)`,
      [threads, authors, posts, f.boardId, f.placeId, protectedCitations ? 'protected' : 'published', f.subjectId],
    );
    await client.query(
      `INSERT INTO content.post(route,thread_id,post_id,author_account_id,head_revision_id,visibility,
          security_revision,recorded_transaction_id)
       SELECT 0,id,post,author,revision,'published',1,id
       FROM unnest($1::uuid[],$2::uuid[],$3::uuid[],$4::uuid[]) AS r(id,author,post,revision)`,
      [threads, authors, posts, revisions],
    );
    await client.query(
      `INSERT INTO content.revision(route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,
          subject_ids,board_id,availability,recorded_transaction_id,vote_citation)
       SELECT 0,id,post,revision,$4::bytea,sha256($4),'Earlier review','MIT',ARRAY[$5::uuid],$6,'available',id,$7
       FROM unnest($1::uuid[],$2::uuid[],$3::uuid[]) AS r(id,post,revision)`,
      [
        threads,
        posts,
        revisions,
        body,
        f.subjectId,
        f.boardId,
        protectedCitations ? JSON.stringify({ questionId: STANDARD_QUESTION_ID, units: 0, revision: 1 }) : null,
      ],
    );
    await client.query('COMMIT');
    return threads;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

test('Home admits exact Subject, historical Review and reply witnesses and refuses changed anchors', async () => {
  const f = await createReviewLifecycleFixture();
  try {
    const subjectId = f.subjectId;
    const otherSubjectId = await f.subject('No matching review');
    const vote = await f.call('PUT', `/v1/subjects/${subjectId}/ratings/${STANDARD_QUESTION_ID}/vote`, {
      bearer: f.author.bearer,
      body: { units: 3 },
    });
    expect(vote.response.status, vote.text).toBe(200);
    const citation = { questionId: STANDARD_QUESTION_ID, units: 3, revision: vote.value.revision as number };
    const created = await f.call('POST', '/v1/threads', {
      bearer: f.author.bearer,
      body: {
        kind: 'review',
        title: 'A selected review',
        body: fromPlainText('A published review.'),
        licence: 'CC-BY-4.0',
        subjectId,
        placeId: f.placeId,
        visibility: 'published',
        voteCitation: citation,
      },
    });
    expect(created.response.status, created.text).toBe(201);
    const thread = created.value.thread;
    const reply = await f.call('POST', `/v1/threads/${thread.id}/posts`, {
      bearer: f.author.bearer,
      body: { body: fromPlainText('A readable reply.'), licence: 'CC-BY-4.0' },
    });
    expect(reply.response.status, reply.text).toBe(201);
    const changedVote = await f.call('PUT', `/v1/subjects/${subjectId}/ratings/${STANDARD_QUESTION_ID}/vote`, {
      bearer: f.author.bearer,
      body: { units: 18 },
    });
    expect(changedVote.response.status, changedVote.text).toBe(200);

    const session = await createFeedQuestionSession(
      {
        pool: f.system.database.pool,
        access: f.system.access,
        tokens: f.system.tokenKeys,
        clock: () => new Date(),
      },
      { kind: 'anonymous' },
      STANDARD_QUESTION_ID,
      Date.now() + 120_000,
    );
    const review = reviewItem(thread.id);
    const followingReview = followingReviewItem(thread.id);
    const replyCard = replyItem(thread.id, reply.value.post.id);
    const candidates: FeedLaneCandidate[] = [
      { item: subjectItem(subjectId) },
      {
        item: review,
        questionWitness: {
          kind: 'thread',
          subjectId,
          threadId: thread.id,
          voteRevision: citation.revision,
        },
      },
      {
        item: followingReview,
        questionWitness: {
          kind: 'thread',
          subjectId,
          threadId: thread.id,
          voteRevision: citation.revision,
        },
      },
      {
        item: replyCard,
        questionWitness: {
          kind: 'post',
          subjectId,
          threadId: thread.id,
          postId: reply.value.post.id,
          voteRevision: citation.revision,
        },
      },
      { item: subjectItem(otherSubjectId) },
      {
        item: review,
        questionWitness: {
          kind: 'thread',
          subjectId,
          threadId: thread.id,
          voteRevision: citation.revision + 1,
        },
      },
      { item: review },
    ];

    expect(await session.qualify(candidates)).toEqual([
      'current',
      'current',
      'current',
      'current',
      'absent',
      'refused',
      'refused',
    ]);
    const subjects = [subjectId, otherSubjectId, ...Array.from({ length: 18 }, () => newId(0))].map((id) => ({
      item: subjectItem(id),
    }));
    await earlierReviews(f, false);
    expect((await session.qualify(subjects))[0]).toBe('current');

    const opening = `/v1/posts/${thread.firstPost.id}`;
    expect((await f.call('DELETE', opening, { bearer: f.author.bearer })).response.status).toBe(204);
    expect((await session.qualify(subjects))[0]).toBe('absent');
    expect((await f.call('POST', `${opening}:restore`, { bearer: f.author.bearer })).response.status).toBe(204);
    const protectedReviews = await earlierReviews(f, true);
    const after = protectedReviews.at(-1)!;
    expect((await session.qualify(subjects))[0]).toEqual({ after });
    expect((await session.qualify(subjects, { [subjectId]: after }))[0]).toBe('current');

    const edit = await f.call('POST', `${opening}/revisions`, {
      bearer: f.author.bearer,
      ifMatch: thread.firstPost.revisionId,
      body: { body: fromPlainText('Citation removed.'), voteCitations: [] },
    });
    expect(edit.response.status, edit.text).toBe(200);
    // A skipped, undisclosed prefix cannot certify a negative after the edit.
    expect((await session.qualify(subjects, { [subjectId]: after }))[0]).toBe('refused');
    expect((await session.qualify(subjects))[0]).toBe('refused');
    await session.finish();
  } finally {
    await f.close();
  }
});

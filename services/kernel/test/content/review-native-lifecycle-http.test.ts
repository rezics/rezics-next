import { installIdentityGrants } from '../support/trusted-grants.ts';
import { afterEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { nativeReceiptKeyCandidates } from '../../src/command/receipt-key.ts';
import readPolicy from '../../src/content/read-publication-policy.sql';
import type { CloudEvent } from '../../src/events/log.ts';
import {
  createReviewDiscoveryEffect,
  openReviewDiscoveryWork,
  processReviewDiscoveryPage,
  readReviewDiscoveryProgress,
} from '../../src/content/review-discovery-lifecycle.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { observeSql } from './support/sql-observer.ts';
import {
  createReviewLifecycleFixture,
  requestKey,
  type ReviewLifecycleFixture,
  type ReviewLifecyclePerson,
  type ReviewLifecycleResponse,
} from './review-native-lifecycle-fixture.ts';

type ReviewResult = Readonly<{
  threadId: string;
  postId: string;
  revisionId: string;
  body: ReturnType<typeof fromPlainText>;
}>;
type Citation = Readonly<{ questionId: string; units: number; revision: number }>;

let fixture: ReviewLifecycleFixture | undefined;

afterEach(async () => {
  await fixture?.close();
});

function expectStatus(result: ReviewLifecycleResponse, status: number): void {
  expect(result.response.status, result.text).toBe(status);
}

function createReviewBody(subjectId: string, placeId: string, title: string, citation?: Citation) {
  return {
    kind: 'review',
    title,
    body: fromPlainText(`${title} review body.`),
    licence: 'CC-BY-4.0',
    placeId,
    subjectId,
    visibility: 'published',
    ...(citation === undefined ? {} : { voteCitation: citation }),
  };
}

async function createReview(
  f: ReviewLifecycleFixture,
  person: ReviewLifecyclePerson,
  subjectId: string,
  title: string,
  citation?: Citation,
): Promise<ReviewResult> {
  const input = createReviewBody(subjectId, f.placeId, title, citation);
  const result = await f.call('POST', '/v1/threads', {
    bearer: person.bearer,
    key: requestKey('review-create'),
    body: input,
  });
  expectStatus(result, 201);
  const thread = result.value.thread;
  expect(thread).toBeDefined();
  expect(thread.kind).toBe('review');
  expect(thread.authorId).toBe(person.accountId);
  expect(thread.boardId).toBe(f.boardId);
  expect(thread.subjectIds).toEqual([subjectId]);
  expect(thread.route).toBe(routeOf(person.accountId));
  expect(thread.firstPost?.authorId).toBe(person.accountId);
  return {
    threadId: thread.id as string,
    postId: thread.firstPost.id as string,
    revisionId: thread.firstPost.revisionId as string,
    body: input.body,
  };
}

async function snapshot(f: ReviewLifecycleFixture, person: ReviewLifecyclePerson, subjectId: string) {
  const route = routeOf(person.accountId)!;
  const partition = partitionOf(route);
  const [position, receipts, outbox, heads, revisions, slots] = await Promise.all([
    f.admin.query('SELECT epoch, position::text FROM core.partition WHERE partition_no = $1', [partition]),
    f.admin.query(
      'SELECT principal_id, command_kind, idempotency_key, request_digest, epoch, position::text, transaction_id, response FROM core.receipt WHERE partition_no = $1 AND principal_id = $2 ORDER BY position, idempotency_key',
      [partition, person.accountId],
    ),
    f.admin.query(
      'SELECT position::text, event_seq, event_count, epoch, type, subject, data FROM core.outbox WHERE partition_no = $1 ORDER BY position, event_seq',
      [partition],
    ),
    f.admin.query(
      `SELECT p.thread_id, p.post_id, p.head_revision_id, p.availability
       FROM content.post p JOIN content.thread t USING (route, thread_id)
       WHERE p.route = $1 AND t.author_account_id = $2 AND t.board_id = $3 AND t.review_subject_id = $4
       ORDER BY p.thread_id`,
      [route, person.accountId, f.boardId, subjectId],
    ),
    f.admin.query(
      `SELECT r.thread_id, r.post_id, r.revision_id, r.body_sha256, r.licence, r.subject_ids, r.board_id, r.vote_citation
       FROM content.revision r JOIN content.thread t USING (route, thread_id)
       WHERE r.route = $1 AND t.author_account_id = $2 AND t.board_id = $3 AND t.review_subject_id = $4
       ORDER BY r.thread_id, r.revision_id`,
      [route, person.accountId, f.boardId, subjectId],
    ),
    f.admin.query(
      `SELECT thread_id, review_live, availability, visibility
       FROM content.thread
       WHERE route = $1 AND author_account_id = $2 AND board_id = $3 AND review_subject_id = $4
       ORDER BY thread_id`,
      [route, person.accountId, f.boardId, subjectId],
    ),
  ]);
  return {
    position: position.rows,
    receipts: receipts.rows,
    outbox: outbox.rows,
    heads: heads.rows,
    revisions: revisions.rows,
    slots: slots.rows,
  };
}

async function storedRevision(f: ReviewLifecycleFixture, revisionId: string) {
  const route = routeOf(revisionId)!;
  const result = await f.admin.query(
    `SELECT body, body_sha256, licence, subject_ids, board_id, vote_citation
     FROM content.revision WHERE route = $1 AND revision_id = $2`,
    [route, revisionId],
  );
  expect(result.rows).toHaveLength(1);
  return result.rows[0] as {
    body: Buffer;
    body_sha256: Buffer;
    licence: string;
    subject_ids: string[];
    board_id: string;
    vote_citation: Citation | null;
  };
}

async function vote(f: ReviewLifecycleFixture, person: ReviewLifecyclePerson, subjectId: string, units: number) {
  const result = await f.call('PUT', `/v1/subjects/${subjectId}/ratings/${STANDARD_QUESTION_ID}/vote`, {
    bearer: person.bearer,
    key: requestKey('vote'),
    body: { units },
  });
  expectStatus(result, 200);
  return {
    questionId: STANDARD_QUESTION_ID,
    units: result.value.units as number,
    revision: result.value.revision as number,
  };
}

test('Ratings and reviews: native vote citations remain immutable through review slot replacement and owner restoration.', async () => {
  fixture = await createReviewLifecycleFixture(
    JSON.stringify({ 'new-account': { write: { maximum: 100, seconds: 60 } } }),
  );
  const f = fixture;
  expect(f.author.accountId).not.toBe(f.other.accountId);
  expect(f.author.bearer).not.toBe(f.other.bearer);
  const originalSubject = f.subjectId;
  const authorRoute = routeOf(f.author.accountId)!;

  const originalVote = await vote(f, f.author, originalSubject, 7);
  const otherReadOfAuthorVote = await f.call(
    'GET',
    `/v1/subjects/${originalSubject}/ratings/${STANDARD_QUESTION_ID}/vote`,
    { bearer: f.other.bearer },
  );
  expectStatus(otherReadOfAuthorVote, 404);
  const unrelatedVote = await vote(f, f.other, originalSubject, 19);
  expect(unrelatedVote).toMatchObject({ questionId: STANDARD_QUESTION_ID, units: 19, revision: 1 });

  const beforeInvalidCitation = await snapshot(f, f.author, originalSubject);
  const unrelatedCitation = await f.call('POST', '/v1/threads', {
    bearer: f.author.bearer,
    key: requestKey('unrelated-vote-citation'),
    body: createReviewBody(originalSubject, f.placeId, 'Unrelated vote citation', unrelatedVote),
  });
  expectStatus(unrelatedCitation, 400);
  expect(await snapshot(f, f.author, originalSubject)).toEqual(beforeInvalidCitation);

  const original = await createReview(f, f.author, originalSubject, 'Original cited review', originalVote);
  const originalCanonical = original.body;
  const originalBytes = Buffer.from(serializeDocument(originalCanonical));
  const originalDigest = createHash('sha256').update(originalBytes).digest();
  const originalStored = await storedRevision(f, original.revisionId);
  expect(originalStored.body).toEqual(originalBytes);
  expect(originalStored.body_sha256).toEqual(originalDigest);
  expect(originalStored).toMatchObject({
    licence: 'CC-BY-4.0',
    subject_ids: [originalSubject],
    board_id: f.boardId,
    vote_citation: originalVote,
  });
  const publicOriginal = await f.call('GET', `/v1/threads/${original.threadId}`);
  expectStatus(publicOriginal, 200);
  expect(publicOriginal.value.thread).toMatchObject({
    id: original.threadId,
    route: authorRoute,
    authorId: f.author.accountId,
    kind: 'review',
    boardId: f.boardId,
    subjectIds: [originalSubject],
    firstPost: { id: original.postId, revisionId: original.revisionId, voteCitation: originalVote },
  });

  const changedVote = await vote(f, f.author, originalSubject, 12);
  expect(changedVote).toEqual({ questionId: STANDARD_QUESTION_ID, units: 12, revision: 2 });
  const oldExactBeforeRevision = await f.call('GET', `/v1/posts/${original.postId}/revisions/${original.revisionId}`, {
    bearer: f.author.bearer,
  });
  expectStatus(oldExactBeforeRevision, 200);
  expect(oldExactBeforeRevision.value.post.voteCitation).toEqual(originalVote);

  const revisedBody = fromPlainText('A later revision cites the changed vote.');
  const reviseKey = requestKey('review-revise');
  const revised = await f.call('POST', `/v1/posts/${original.postId}/revisions`, {
    bearer: f.author.bearer,
    key: reviseKey,
    ifMatch: original.revisionId,
    body: {
      body: revisedBody,
      licence: 'CC-BY-4.0',
      subjectIds: [originalSubject],
      voteCitation: changedVote,
    },
  });
  expectStatus(revised, 200);
  const revisedRevisionId = revised.value.post.revisionId as string;
  expect(revised.value.post.voteCitation).toEqual(changedVote);
  const oldExactAfterRevision = await f.call('GET', `/v1/posts/${original.postId}/revisions/${original.revisionId}`, {
    bearer: f.author.bearer,
  });
  const newExact = await f.call('GET', `/v1/posts/${original.postId}/revisions/${revisedRevisionId}`, {
    bearer: f.author.bearer,
  });
  expectStatus(oldExactAfterRevision, 200);
  expectStatus(newExact, 200);
  expect(oldExactAfterRevision.value.post.voteCitation).toEqual(originalVote);
  expect(newExact.value.post.voteCitation).toEqual(changedVote);
  expect(await storedRevision(f, original.revisionId)).toEqual(originalStored);
  const revisedBytes = Buffer.from(serializeDocument(revisedBody));
  const revisedStored = await storedRevision(f, revisedRevisionId);
  expect(revisedStored.body).toEqual(revisedBytes);
  expect(revisedStored.body_sha256).toEqual(createHash('sha256').update(revisedBytes).digest());
  expect(revisedStored).toMatchObject({
    licence: 'CC-BY-4.0',
    subject_ids: [originalSubject],
    board_id: f.boardId,
    vote_citation: changedVote,
  });

  const originalDeleteKey = requestKey('original-delete');
  expectStatus(
    await f.call('DELETE', `/v1/posts/${original.postId}`, {
      bearer: f.author.bearer,
      key: originalDeleteKey,
    }),
    204,
  );
  const deletedThread = await f.call('GET', `/v1/threads/${original.threadId}`);
  expectStatus(deletedThread, 200);
  expect(deletedThread.value.thread.title).toBeNull();
  expect(deletedThread.value.thread.firstPost).toMatchObject({
    id: original.postId,
    removed: true,
    availability: 'erased',
    body: null,
    sha256: null,
  });
  expect(JSON.stringify(deletedThread.value)).not.toContain('Original cited review review body.');
  expectStatus(await f.call('GET', `/v1/posts/${original.postId}/revisions/${original.revisionId}`), 404);
  expectStatus(await f.call('GET', `/v1/publication-places/${f.placeId}/threads?kind=review`), 200);

  const replacement = await createReview(f, f.author, originalSubject, 'Replacement cited review', changedVote);
  const beforeConflictRestore = await snapshot(f, f.author, originalSubject);
  const conflictRestore = await f.call('POST', `/v1/posts/${original.postId}:restore`, {
    bearer: f.author.bearer,
    key: requestKey('conflicting-restore'),
  });
  expectStatus(conflictRestore, 409);
  expect(conflictRestore.value.code).toBe('conflict');
  expect(await snapshot(f, f.author, originalSubject)).toEqual(beforeConflictRestore);
  expect(await storedRevision(f, original.revisionId)).toEqual(originalStored);

  const replacementDeleteKey = requestKey('replacement-delete');
  expectStatus(
    await f.call('DELETE', `/v1/posts/${replacement.postId}`, {
      bearer: f.author.bearer,
      key: replacementDeleteKey,
    }),
    204,
  );
  expectStatus(
    await f.call('POST', `/v1/posts/${original.postId}:restore`, {
      bearer: f.author.bearer,
      key: requestKey('original-restore'),
    }),
    204,
  );
  const restoredThread = await f.call('GET', `/v1/threads/${original.threadId}`);
  expectStatus(restoredThread, 200);
  expect(restoredThread.value.thread.firstPost).toMatchObject({
    id: original.postId,
    revisionId: revisedRevisionId,
    voteCitation: changedVote,
    availability: 'available',
  });
  expect(
    (await f.call('GET', `/v1/posts/${original.postId}/revisions/${original.revisionId}`, { bearer: f.author.bearer }))
      .value.post.voteCitation,
  ).toEqual(originalVote);
  expect(
    (await f.call('GET', `/v1/posts/${original.postId}/revisions/${revisedRevisionId}`, { bearer: f.author.bearer }))
      .value.post.voteCitation,
  ).toEqual(changedVote);
  expect(await storedRevision(f, original.revisionId)).toEqual(originalStored);
  expect(await storedRevision(f, revisedRevisionId)).toEqual(revisedStored);
  expect(restoredThread.value.thread.title).toBe('Original cited review');
  const liveSlot = await f.admin.query(
    `SELECT thread_id FROM content.thread
     WHERE route = $1 AND author_account_id = $2 AND board_id = $3 AND review_subject_id = $4
       AND kind = 'review' AND review_live AND availability = 'available' AND visibility <> 'taken_down'`,
    [authorRoute, f.author.accountId, f.boardId, originalSubject],
  );
  expect(liveSlot.rows).toEqual([{ thread_id: original.threadId }]);

  const controlSubject = await f.subject('Unrelated restore control subject');
  const controlReview = await createReview(f, f.other, controlSubject, 'Other author restore control');
  const controlDeleteKey = requestKey('other-control-delete');
  expectStatus(
    await f.call('DELETE', `/v1/posts/${controlReview.postId}`, {
      bearer: f.other.bearer,
      key: controlDeleteKey,
    }),
    204,
  );
  const controlAfterDelete = await snapshot(f, f.other, controlSubject);
  const controlReplay = await f.call('DELETE', `/v1/posts/${controlReview.postId}`, {
    bearer: f.other.bearer,
    key: controlDeleteKey,
  });
  expectStatus(controlReplay, 204);
  expect(await snapshot(f, f.other, controlSubject)).toEqual(controlAfterDelete);
  const controlRestoreKey = requestKey('other-control-restore');
  const beforeControlRestore = await snapshot(f, f.other, controlSubject);
  expectStatus(
    await f.call('POST', `/v1/posts/${controlReview.postId}:restore`, {
      bearer: f.other.bearer,
      key: controlRestoreKey,
    }),
    204,
  );
  const afterControlRestore = await snapshot(f, f.other, controlSubject);
  expect(Number(afterControlRestore.position[0]?.position) - Number(beforeControlRestore.position[0]?.position)).toBe(
    1,
  );
  const restoreKeys = nativeReceiptKeyCandidates(
    f.system.database.pool,
    'content.post:restore',
    f.other.accountId,
    controlRestoreKey,
  );
  expect(
    afterControlRestore.receipts.filter((row: { idempotency_key: string }) =>
      restoreKeys.includes(row.idempotency_key),
    ),
  ).toHaveLength(1);
  const controlRestoreEvents = afterControlRestore.outbox.filter(
    (row: { position: string }) => Number(row.position) > Number(beforeControlRestore.position[0]?.position),
  );
  expect(controlRestoreEvents).toHaveLength(1);
  expect(controlRestoreEvents[0]).toMatchObject({
    type: 'com.rezics.content.post.restored.v1',
    subject: controlReview.postId,
  });
  expect(afterControlRestore.slots).toEqual([
    {
      thread_id: controlReview.threadId,
      review_live: true,
      availability: 'available',
      visibility: 'published',
    },
  ]);
  expect(afterControlRestore.heads).toHaveLength(1);
  expect(afterControlRestore.heads[0]).toMatchObject({
    thread_id: controlReview.threadId,
    availability: 'available',
  });
  expect(afterControlRestore.revisions).toHaveLength(1);
  expectStatus(
    await f.call('POST', `/v1/posts/${controlReview.postId}:restore`, {
      bearer: f.other.bearer,
      key: controlRestoreKey,
    }),
    204,
  );
  expect(await snapshot(f, f.other, controlSubject)).toEqual(afterControlRestore);

  const raceSubject = await f.subject('Native review race subject');
  const decoy = await createReview(f, f.other, raceSubject, 'Other author race decoy');
  const raceOtherBefore = await snapshot(f, f.other, raceSubject);
  await vote(f, f.author, raceSubject, 9);
  // The governance author needs explicit authority for the concurrent attempts to reach
  // the unique review slot. Otherwise the ordinary in-flight posting permit serializes them.
  await installIdentityGrants(f.system.database.pool, f.placeId, f.author.accountId, ['moderation:takedown']);
  const raceKeys = [requestKey('race-review-left'), requestKey('race-review-right')] as const;
  const observer = observeSql(f.system.database.pool);
  const firstGate = observer.hold({ statement: readPolicy['~standard'].query.text, occurrence: 1 }, 'before');
  const secondGate = observer.hold({ statement: readPolicy['~standard'].query.text, occurrence: 2 }, 'before');
  const raceInputs = raceKeys.map((key, index) => ({
    bearer: f.author.bearer,
    key,
    body: createReviewBody(raceSubject, f.placeId, `Concurrent review ${index + 1}`, {
      questionId: STANDARD_QUESTION_ID,
      units: 9,
      revision: 1,
    }),
  }));
  const raceBefore = await snapshot(f, f.author, raceSubject);
  let raced: ReviewLifecycleResponse[];
  try {
    const pending = raceInputs.map((input) => f.call('POST', '/v1/threads', input));
    await Promise.race([
      Promise.all([firstGate.entered, secondGate.entered]),
      ...pending.map(async (response) => {
        const result = await response;
        throw new Error(`Review creation returned ${result.response.status} before policy resolution`);
      }),
    ]);
    firstGate.release();
    secondGate.release();
    raced = await Promise.all(pending);
  } finally {
    firstGate.release();
    secondGate.release();
    await observer.close();
  }
  expect(
    raced.map(({ response }) => response.status).sort(),
    raced
      .filter(({ response }) => response.status !== 201)
      .map((r) => r.text)
      .join(', '),
  ).toEqual([201, 409]);
  const winnerIndex = raced.findIndex(({ response }) => response.status === 201);
  const loserIndex = 1 - winnerIndex;
  const winnerThread = raced[winnerIndex]!.value.thread;
  expect(winnerThread.authorId).toBe(f.author.accountId);
  expect(winnerThread.boardId).toBe(f.boardId);
  expect(winnerThread.subjectIds).toEqual([raceSubject]);
  expect(winnerThread.route).toBe(authorRoute);
  const loser = raced[loserIndex]!;
  expect(loser.value.code).toBe('conflict');
  expect(loser.value.existingThreadId).toBe(winnerThread.id);
  expect(JSON.stringify(loser.value)).not.toContain(decoy.threadId);
  expect(JSON.stringify(loser.value)).not.toContain('Other author race decoy');
  const raceAfter = await snapshot(f, f.author, raceSubject);
  const raceOtherAfter = await snapshot(f, f.other, raceSubject);
  expect(Number(raceAfter.position[0]?.position) - Number(raceBefore.position[0]?.position)).toBe(1);
  expect(raceAfter.slots).toEqual([
    { thread_id: winnerThread.id, review_live: true, availability: 'available', visibility: 'published' },
  ]);
  expect(raceAfter.heads).toHaveLength(1);
  expect(raceAfter.heads[0]).toMatchObject({ thread_id: winnerThread.id, availability: 'available' });
  expect(raceAfter.revisions).toHaveLength(1);
  expect(raceAfter.revisions[0]).toMatchObject({
    thread_id: winnerThread.id,
    revision_id: winnerThread.firstPost.revisionId,
  });
  const storedRaceKeys = raceKeys.map((key) =>
    nativeReceiptKeyCandidates(f.system.database.pool, 'content.thread.create', f.author.accountId, key),
  );
  const raceReceipts = raceAfter.receipts.filter((row: { idempotency_key: string }) =>
    storedRaceKeys.some((keys) => keys.includes(row.idempotency_key)),
  );
  expect(raceReceipts).toHaveLength(1);
  expect(storedRaceKeys[winnerIndex]!).toContain(raceReceipts[0]?.idempotency_key);
  const raceEvents = raceAfter.outbox.filter(
    (row: { position: string }) => Number(row.position) > Number(raceBefore.position[0]?.position),
  );
  const publications = raceEvents.filter((event: { type: string }) =>
    ['com.rezics.content.thread.created.v1', 'com.rezics.content.post.published.v1'].includes(event.type),
  );
  expect(publications).toHaveLength(2);
  expect(publications).toMatchObject([
    {
      type: 'com.rezics.content.thread.created.v1',
      subject: winnerThread.firstPost.id,
      data: { threadId: winnerThread.id },
    },
    {
      type: 'com.rezics.content.post.published.v1',
      subject: winnerThread.firstPost.id,
      data: { threadId: winnerThread.id },
    },
  ]);
  expect(raceOtherAfter.receipts).toEqual(raceOtherBefore.receipts);
  expect(raceOtherAfter.heads).toEqual(raceOtherBefore.heads);
  expect(raceOtherAfter.revisions).toEqual(raceOtherBefore.revisions);
  expect(raceOtherAfter.slots).toEqual(raceOtherBefore.slots);
  expect(raceOtherAfter.outbox.filter((row: { subject: string }) => row.subject === decoy.threadId)).toEqual(
    raceOtherBefore.outbox.filter((row: { subject: string }) => row.subject === decoy.threadId),
  );

  // Use an ordinary author here. A platform governor retains independent authority
  // to erase content after an ownership role is revoked.
  const ordinary = f.other;
  const outsider = f.system.actors.author;
  const revokedSubject = await f.subject('Review owner revocation subject');
  const revokedReview = await createReview(f, ordinary, revokedSubject, 'Review with revoked owner grant');
  const revokedDeleteKey = requestKey('revoked-owner-delete');
  expectStatus(
    await f.call('DELETE', `/v1/posts/${revokedReview.postId}`, {
      bearer: ordinary.bearer,
      key: revokedDeleteKey,
    }),
    204,
  );
  const ownerGrant = await f.admin.query<{ valid: string }>(
    `SELECT valid::text FROM access.resource_role_grant
     WHERE route = $1 AND resource_id = $2 AND subject_id = $3 AND grant_role = 'content.post.owner'`,
    [routeOf(revokedReview.postId), revokedReview.postId, ordinary.accountId],
  );
  expect(ownerGrant.rows).toHaveLength(1);
  await installIdentityGrants(f.system.database.pool, revokedReview.postId, f.governance.accountId, [
    'access:grant',
    'post:read',
    'post:revise',
    'post:sell',
    'post:delete',
    'media:create',
  ]);
  const revoke = await f.call('POST', '/v1/roleGrants:revoke', {
    bearer: f.governance.bearer,
    key: requestKey('revoke-review-owner'),
    body: {
      resource: { route: routeOf(revokedReview.postId), id: revokedReview.postId },
      subject: { kind: 'account', id: ordinary.accountId },
      role: 'content.post.owner',
      valid: ownerGrant.rows[0]!.valid,
    },
  });
  expectStatus(revoke, 200);
  const afterRevoke = await snapshot(f, ordinary, revokedSubject);
  // The self-account permission allows only the already committed soft deletion receipt.
  const replay = await f.call('DELETE', `/v1/posts/${revokedReview.postId}`, {
    bearer: ordinary.bearer,
    key: revokedDeleteKey,
  });
  expectStatus(replay, 204);
  expect(await snapshot(f, ordinary, revokedSubject)).toEqual(afterRevoke);
  const denied = await Promise.all([
    f.call('DELETE', `/v1/posts/${revokedReview.postId}`, {
      bearer: ordinary.bearer,
      key: requestKey('new-revoked-owner-delete'),
    }),
    f.call('POST', `/v1/posts/${revokedReview.postId}:restore`, {
      bearer: ordinary.bearer,
      key: requestKey('revoked-author-restore'),
    }),
    f.call('POST', `/v1/posts/${revokedReview.postId}:restore`, {
      bearer: outsider.bearer,
      key: requestKey('other-author-restore'),
    }),
    f.call('POST', `/v1/posts/${revokedReview.postId}:restore`, {
      key: requestKey('anonymous-restore'),
    }),
    f.call('DELETE', `/v1/posts/${revokedReview.postId}`, {
      bearer: outsider.bearer,
      key: requestKey('other-author-delete'),
    }),
    f.call('DELETE', `/v1/posts/${revokedReview.postId}`, {
      key: requestKey('anonymous-delete'),
    }),
    f.call('POST', `/v1/posts/${revokedReview.postId}/revisions`, {
      bearer: ordinary.bearer,
      key: requestKey('revoked-author-revise'),
      ifMatch: revokedReview.revisionId,
      body: { body: fromPlainText('This unauthorized revision must not be written.') },
    }),
    f.call('POST', `/v1/posts/${revokedReview.postId}/revisions`, {
      bearer: outsider.bearer,
      key: requestKey('other-author-revise'),
      ifMatch: revokedReview.revisionId,
      body: { body: fromPlainText('This other-author revision must not be written.') },
    }),
    f.call('POST', `/v1/posts/${revokedReview.postId}/revisions`, {
      key: requestKey('anonymous-revise'),
      ifMatch: revokedReview.revisionId,
      body: { body: fromPlainText('This anonymous revision must not be written.') },
    }),
  ]);
  expect(denied.map(({ response }) => response.status)).toEqual([403, 404, 404, 404, 403, 401, 403, 404, 401]);
  expect(denied.slice(0, 3).map(({ value }) => value.code)).toEqual(['forbidden', 'not_found', 'not_found']);
  const unknownDelete = await f.call('DELETE', `/v1/posts/${Bun.randomUUIDv7()}`, {
    bearer: outsider.bearer,
    key: requestKey('unknown-equivalent-delete'),
  });
  expect(unknownDelete.response.status).toBe(denied[4]!.response.status);
  expect({ ...unknownDelete.value, request_id: null }).toEqual({ ...denied[4]!.value, request_id: null });
  const unknownRestore = await f.call('POST', `/v1/posts/${Bun.randomUUIDv7()}:restore`, {
    bearer: outsider.bearer,
    key: requestKey('unknown-equivalent-restore'),
  });
  expect(unknownRestore.response.status).toBe(404);
  expect({ ...unknownRestore.value, request_id: null }).toEqual({ ...denied[2]!.value, request_id: null });
  expect(await snapshot(f, ordinary, revokedSubject)).toEqual(afterRevoke);
}, 120_000);

test('review gate admission records empty source progress and delivers existing and concurrently arriving reviews', async () => {
  const f = await createReviewLifecycleFixture();
  const pool = f.system.database.pool;
  const observer = observeSql(pool);
  try {
    async function original(id: string, type: string): Promise<CloudEvent> {
      const home = partitionOf(routeOf(id)!);
      const result = await f.admin.query(
        `SELECT id,subject,data,epoch,position::text,recorded_at FROM core.outbox
         WHERE partition_no=$1 AND type=$2 AND (data->>'id'=$3 OR data->>'threadId'=$3)`,
        [home, type, id],
      );
      expect(result.rowCount).toBe(1);
      const row = result.rows[0]!;
      return {
        specversion: '1.0',
        datacontenttype: 'application/json',
        id: row.id,
        type,
        ...(row.subject === null ? {} : { subject: row.subject }),
        time: row.recorded_at.toISOString(),
        source: `urn:rezics:log:${home}.${row.epoch}`,
        sequence: row.position.padStart(19, '0'),
        data: row.data,
      };
    }
    const birth = (id: string) => original(id, 'com.rezics.subject.created.v1');
    const source = await birth(await f.subject('Review admission without an existing dependency'));
    const confirmEmpty = async (event: CloudEvent) => {
      const [, home, epoch] = /:(\d+)\.(\d+)$/.exec(event.source)!;
      const envelope = {
        partition: Number(home),
        epoch: Number(epoch),
        position: BigInt(event.sequence),
        events: [event],
      };
      const client = await pool.connect();
      try {
        return await createReviewDiscoveryEffect(pool).emptyOriginals!.confirm(client, [
          { envelope, eventSeq: 0, workflowId: 'empty-gate' },
        ]);
      } finally {
        client.release();
      }
    };
    expect(await confirmEmpty(source)).toEqual(['empty-gate']);
    expect(await confirmEmpty({ ...source, id: crypto.randomUUID() })).toEqual([]);
    expect(await confirmEmpty({ ...source, data: { id: source.subject, extra: true } })).toEqual([]);
    const empty = (await openReviewDiscoveryWork(pool, source))!;
    expect(await confirmEmpty(source)).toEqual([]);
    expect(await readReviewDiscoveryProgress(pool, empty)).toMatchObject({
      complete: true,
      version: '2',
      continuation: null,
      origin: { id: source.id, type: source.type },
    });
    expect(await openReviewDiscoveryWork(pool, source)).toEqual(empty);
    expect(await processReviewDiscoveryPage(pool, empty)).toEqual({
      complete: true,
      version: '2',
      examined: 0,
      delivered: 0,
    });
    const messages = await f.admin.query(
      'SELECT type,data FROM core.outbox WHERE partition_no=$1 AND subject=$2 ORDER BY position,event_seq',
      [partitionOf(empty.route), empty.id],
    );
    expect(messages.rows).toEqual([
      {
        type: 'com.rezics.content.review-discovery.progress.v1',
        data: { ...empty, complete: true, version: '2' },
      },
    ]);

    const existing = await f.subject('Review admitted before its Subject event was processed');
    const published = await createReview(f, f.author, existing, 'Present at admission');
    expect(await confirmEmpty(await birth(existing))).toEqual([]);
    const pending = (await openReviewDiscoveryWork(pool, await birth(existing)))!;
    expect(await readReviewDiscoveryProgress(pool, pending)).toMatchObject({ complete: false, version: '1' });
    expect(await processReviewDiscoveryPage(pool, pending)).toMatchObject({
      complete: true,
      examined: 1,
      delivered: 1,
    });
    expect(
      (
        await f.admin.query(
          'SELECT thread_id FROM content.review_discovery_change WHERE route=$1 AND thread_id=$2 AND origin_id=$3',
          [routeOf(published.threadId), published.threadId, pending.id],
        )
      ).rowCount,
    ).toBe(1);

    let later = await f.subject('Review racing a Subject gate');
    const authorHome = partitionOf(routeOf(f.author.accountId)!);
    if (partitionOf(routeOf(later)!) === authorHome) later = await f.subject('Review racing a cross-home Subject gate');
    expect(partitionOf(routeOf(later)!)).not.toBe(authorHome);
    const admission = observer.records.find(({ statement }) =>
      statement.includes('INSERT INTO content.review_discovery_work'),
    );
    if (!admission) throw new Error('Review admission statement was not observed');
    const barrier = observer.hold({ statement: admission.statement }, 'after');
    const laterEvent = await birth(later);
    expect(await confirmEmpty(laterEvent)).toEqual(['empty-gate']);
    const delayed = openReviewDiscoveryWork(pool, laterEvent);
    const arriving = await (async () => {
      try {
        await barrier.entered;
        return await createReview(f, f.author, later, 'Committed while the Subject admission was open');
      } finally {
        barrier.release();
        await delayed;
      }
    })();
    const raced = (await delayed)!;
    expect(await confirmEmpty(laterEvent)).toEqual([]);
    expect(await readReviewDiscoveryProgress(pool, raced)).toMatchObject({ complete: true, version: '2' });
    const post = await original(arriving.threadId, 'com.rezics.content.thread.created.v1');
    const direct = (await openReviewDiscoveryWork(pool, post))!;
    expect(await processReviewDiscoveryPage(pool, direct)).toMatchObject({ complete: true, examined: 1, delivered: 1 });
    expect(await processReviewDiscoveryPage(pool, direct)).toMatchObject({ complete: true, examined: 0, delivered: 0 });
    expect(
      (
        await f.admin.query(
          'SELECT thread_id FROM content.review_discovery_change WHERE route=$1 AND thread_id=$2 AND origin_id=$3',
          [routeOf(arriving.threadId), arriving.threadId, post.id],
        )
      ).rowCount,
    ).toBe(1);
  } finally {
    await observer.close();
    await f.close();
  }
}, 120_000);

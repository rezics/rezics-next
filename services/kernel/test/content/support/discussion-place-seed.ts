import type { Pool, PoolClient } from 'pg';
import type { InteractivePresentation } from '@rezics/operations/interactive-post';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { createBoardEffect } from '../../../src/content/board-projection.ts';
import { readBatch, type CloudEvent } from '../../../src/events/log.ts';
import { runCommand } from '../../../src/command/command.ts';
import { newId, partitionOf, routeOf } from '../../../src/route/route.ts';
import type { NativeDiscussionPlace } from './native-board-host.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';

/** Each policy belongs to a distinct Realm on the same route. */
export async function seedDiscussionPlaces(
  client: Pick<PoolClient, 'query'>,
  creator: string,
  policyIds: readonly string[],
  visibility: 'public' | 'protected' = 'public',
) {
  const routes = policyIds.map((id) => routeOf(id)!);
  const realmIds = routes.map(newId);
  const heads = routes.map(newId);
  await client.query(
    `WITH places AS (
       SELECT * FROM unnest($1::integer[], $2::uuid[], $3::uuid[], $4::uuid[]) AS p(route, realm_id, head_id, policy_id)
     ), realms AS (
       INSERT INTO community.realm(route,realm_id,state,visibility,context_id,head_revision_id,created_at,creator)
       SELECT route,realm_id,'active',$5,$6,head_id,transaction_timestamp(),$7 FROM places
       RETURNING route,realm_id,head_revision_id,visibility,context_id,created_at,creator
     ), revisions AS (
       INSERT INTO community.realm_revision(route,realm_id,revision_id,title,summary,visibility,context_id,created_at,author)
       SELECT route,realm_id,head_revision_id,'Discussion Realm','',visibility,context_id,created_at,creator FROM realms
     )
     INSERT INTO content.publication_policy(route,board_id,realm_id,title,visibility,security_revision,recorded_transaction_id)
     SELECT r.route,p.policy_id,r.realm_id,'Discussion','published',1,p.policy_id
     FROM realms r JOIN places p USING (realm_id)`,
    [routes, realmIds, heads, policyIds, visibility, GLOBAL_CONTEXT, creator],
  );
  return realmIds;
}

/** Set-based distractors, including the opening Post and Revision that disclosure reads. */
export async function seedDiscussionThreads(
  client: PoolClient,
  creator: string,
  threadIds: readonly string[],
  policyIds: readonly string[],
) {
  const realmIds = await seedDiscussionPlaces(client, creator, policyIds);
  const routes = threadIds.map((id) => routeOf(id)!);
  const postIds = routes.map(newId);
  const revisionIds = routes.map(newId);
  const body = Buffer.from(JSON.stringify(fromPlainText('unrelated bytes')));
  await client.query(
    `INSERT INTO content.thread(route,thread_id,author_account_id,board_id,title,visibility,security_revision,recorded_transaction_id,first_post_id,created_at,publication_place_id,published_at)
     SELECT route, thread_id, $2::uuid, board_id, 'Current title', 'published', 1, thread_id, post_id, '2026-10-24T00:00:00Z', realm_id, '2026-10-24T00:00:00Z'
     FROM unnest($1::integer[], $3::uuid[], $4::uuid[], $5::uuid[], $6::uuid[]) AS row(route, board_id, thread_id, post_id, realm_id)`,
    [routes, creator, policyIds, threadIds, postIds, realmIds],
  );
  await client.query(
    `INSERT INTO content.post(route,thread_id,post_id,author_account_id,head_revision_id,visibility,security_revision,recorded_transaction_id)
     SELECT route, thread_id, post_id, $2::uuid, revision_id, 'published', 1, post_id
     FROM unnest($1::integer[], $3::uuid[], $4::uuid[], $5::uuid[]) AS row(route, thread_id, post_id, revision_id)`,
    [routes, creator, threadIds, postIds, revisionIds],
  );
  await client.query(
    `INSERT INTO content.revision(route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,availability,recorded_transaction_id)
     SELECT route, thread_id, post_id, revision_id, $2::bytea, sha256($2::bytea), 'unrelated bytes', 'MIT', '{}'::uuid[], board_id, 'available', revision_id
     FROM unnest($1::integer[], $3::uuid[], $4::uuid[], $5::uuid[], $6::uuid[]) AS row(route, board_id, thread_id, post_id, revision_id)`,
    [routes, body, policyIds, threadIds, postIds, revisionIds],
  );
}

export async function seedDiscussionPlace(
  client: Pick<PoolClient, 'query'>,
  route: number,
  creator: string,
  visibility: 'public' | 'protected' = 'public',
): Promise<NativeDiscussionPlace> {
  const policyId = newId(route);
  const [realmId] = await seedDiscussionPlaces(client, creator, [policyId], visibility);
  return { policyId, realmId: realmId! };
}

export function discussionThreadsPath(
  { realmId }: Pick<NativeDiscussionPlace, 'realmId'>,
  values: Record<string, string> = {},
) {
  return `/v1/publication-places/${realmId}/threads?${new URLSearchParams({ kind: 'discussion', ...values })}`;
}

/** Commit rows and an outbox event together. Each suite controls projection and replay timing. */
export async function recordDiscussionPost(
  pool: Pool,
  place: NativeDiscussionPlace,
  {
    route,
    author,
    text,
    at,
    replyTo,
    presentation,
  }: {
    route: number;
    author: string;
    text: string;
    at: string;
    replyTo?: { id: string; post: string };
    presentation?: InteractivePresentation;
  },
) {
  const id = replyTo?.id ?? newId(route);
  const post = newId(route);
  const revision = newId(route);
  const body = Buffer.from(serializeDocument(fromPlainText(text)));
  await runCommand(pool, { maintenance: true, partition: partitionOf(route) }, async (tx, { transactionId }) => {
    if (!replyTo) {
      await tx.query(
        `INSERT INTO content.thread
          (route,thread_id,author_account_id,board_id,title,visibility,security_revision,
           recorded_transaction_id,first_post_id,created_at,published_at,publication_place_id,interactive_pilot)
         VALUES ($1,$2,$3,$4,'Current title','published',1,$5,$6,$7,$7,$8,$9)`,
        [route, id, author, place.policyId, transactionId, post, at, place.realmId, !!presentation],
      );
    }
    await tx.query(
      `INSERT INTO content.post
        (route,thread_id,post_id,reply_to_post_id,author_account_id,head_revision_id,visibility,
         security_revision,recorded_transaction_id,created_at)
       VALUES ($1,$2,$3,$4,$5,$6,'published',1,$7,$8)`,
      [route, id, post, replyTo?.post ?? null, author, revision, transactionId, at],
    );
    await tx.query(
      `INSERT INTO content.revision
        (route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,
         subject_ids,board_id,availability,recorded_transaction_id,recorded_at,interactive_presentation)
       VALUES ($1,$2,$3,$4,$5,sha256($5),$6,'MIT','{}',$7,'available',$8,$9,$10::jsonb)`,
      [route, id, post, revision, body, text, place.policyId, transactionId, at, presentation ?? null],
    );
    return {
      value: null,
      events: [
        {
          type: replyTo ? 'com.rezics.content.post.created.v1' : 'com.rezics.content.thread.created.v1',
          subject: replyTo ? post : id,
          data: {
            threadId: id,
            itemId: post,
            revisionId: revision,
            actorId: author,
            placeId: place.realmId,
            kind: 'discussion',
            subjectIds: [],
            activityAt: at,
            ...(!replyTo ? { threadPublishedAt: at } : {}),
          },
        },
      ],
    };
  });
  return { id, post, revision };
}

/** Apply only after readBatch releases its connection, including with a one-slot pool. */
export async function replayDiscussionEvents(pool: Pool, route: number, openingThreadId?: string) {
  const effect = createBoardEffect(pool);
  const consumer = `discussion_http_${crypto.randomUUID().replaceAll('-', '')}`;
  for (let batch = 0; batch < 20; batch++) {
    const events: CloudEvent[] = [];
    const result = await readBatch(pool, {
      partition: partitionOf(route),
      consumer,
      apply: async (envelopes) => {
        events.push(...envelopes.flatMap((envelope) => envelope.events));
      },
    });
    if (result.status !== 'read') throw new Error(`Discussion source stream is ${result.status}`);
    if (result.envelopes === 0) {
      if (openingThreadId) throw new Error(`Missing opening event for ${openingThreadId}`);
      return;
    }
    for (const event of events) {
      if (openingThreadId) {
        // Native creation uses the opening Post as subject. The projection takes its Thread from data.
        if (
          event.type === 'com.rezics.content.thread.created.v1' &&
          typeof event.data === 'object' &&
          event.data &&
          'threadId' in event.data &&
          event.data.threadId === openingThreadId
        )
          return effect.run(event);
      } else if (effect.types.includes(event.type)) {
        await effect.run(event);
      }
    }
  }
  throw new Error('Discussion source stream did not drain');
}

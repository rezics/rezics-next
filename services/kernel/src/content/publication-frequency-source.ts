import { createHmac } from 'node:crypto';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { CommandUnavailableError } from '../access/unavailable.ts';
import type { CloudEvent } from '../events/log.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { admitWorkEventEnvelope } from './core/index.ts';
import { CONTENT_EVENTS } from './events.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import readPublicationEvent from './read-opening-publication-event.sql';

export const PUBLICATION_EVENT = 'com.rezics.content.post.published.v1';

export type PublicationSourceLocator = Readonly<{
  boardId: string;
  boardRoute: number;
  postId: string;
  threadId: string;
  revisionId: string;
  occurredAt: string;
  eventId: string;
  sourceEpoch: number;
  sourcePosition: string;
}>;

export type PublicationSource = PublicationSourceLocator & Readonly<{ actorId: string }>;

export function publicationFrequencyActorKey(routeKey: Uint8Array, boardId: string, actorId: string): Buffer {
  return createHmac('sha256', routeKey)
    .update('content.publication-frequency.actor.v1\0')
    .update(boardId)
    .update(actorId)
    .digest();
}

async function currentBoard(
  client: AccessClient,
  route: number,
  source: { threadId: string; postId: string; revisionId: string; actorId: string },
  transactionId: string,
  checkRestriction: boolean,
): Promise<string | null> {
  const {
    rows: [post],
  } = await client.query<{ board_id: string }>(
    `SELECT t.board_id::text FROM content.thread t
     JOIN content.post p ON p.route=t.route AND p.thread_id=t.thread_id AND p.post_id=$3
     JOIN content.revision r ON r.route=p.route AND r.thread_id=p.thread_id
       AND r.post_id=p.post_id AND r.revision_id=$4
     WHERE t.route=$1 AND t.thread_id=$2 AND t.visibility IN ('published','protected')
       AND t.availability='available' AND p.visibility='published' AND p.availability='available'
       AND p.author_account_id=$5 AND NOT p.author_erased AND r.availability='available'
       AND r.recorded_transaction_id=$6
       AND (NOT $7::boolean OR NOT EXISTS (
         SELECT 1 FROM content.post_revision_restriction rr
         WHERE rr.route=r.route AND rr.revision_id=r.revision_id AND rr.lifted_at IS NULL AND rr.mode='hard'
       ))`,
    [route, source.threadId, source.postId, source.revisionId, source.actorId, transactionId, checkRestriction],
  );
  return post?.board_id ?? null;
}

/** Admit an exact native publication and preserve the outbox timestamp at database precision. */
export async function readPublicationSource(
  pool: Pool,
  event: CloudEvent,
  deadline: number,
): Promise<PublicationSource | null> {
  if (event.type !== PUBLICATION_EVENT || !Value.Check(CONTENT_EVENTS()[PUBLICATION_EVENT], event.data))
    throw new TypeError('Invalid publication frequency event');
  const { threadId, itemId: postId, revisionId, actorId } = event.data;
  const route = routeOf(threadId);
  const source = admitWorkEventEnvelope(event);
  if (
    route === null ||
    routeOf(postId) !== route ||
    routeOf(revisionId) !== route ||
    routeOf(actorId) === null ||
    routeOf(event.id) === null ||
    event.subject !== postId ||
    !source ||
    source.partition !== partitionOf(route)
  )
    throw new TypeError('Invalid publication frequency source position');
  const result = await moderationReadSnapshot(pool, route, deadline, async (client, partition) => {
    if (source.epoch > partition.epoch || (source.epoch === partition.epoch && source.position > partition.position))
      throw new Error('Publication frequency source partition is behind the event');
    const [original, duplicate] = await readPublicationEvent.run(client, {
      partition_no: source.partition,
      epoch: source.epoch,
      position: source.position,
      event_id: event.id,
    });
    if (!original) return null; // The source may have been erased before the delivery ran.
    if (duplicate || original.subject !== postId || !Value.Equal(original.data, event.data))
      throw new TypeError('Invalid native publication frequency source');
    if (typeof original.occurred_at !== 'string') return null;
    const boardId = await currentBoard(
      client,
      route,
      { threadId, postId, revisionId, actorId },
      original.transaction_id,
      false,
    );
    const boardRoute = boardId === null ? null : routeOf(boardId);
    if (boardId === null || boardRoute === null || !Number.isFinite(Date.parse(original.occurred_at))) return null;
    return {
      boardId,
      boardRoute,
      postId,
      threadId,
      revisionId,
      actorId,
      occurredAt: original.occurred_at,
      eventId: event.id,
      sourceEpoch: source.epoch,
      sourcePosition: source.position.toString(),
    };
  });
  return result.value;
}

/** Recheck a retained locator against the native receipt and current Board placement. */
export async function readCurrentPublicationSource(
  client: AccessClient,
  locator: PublicationSourceLocator,
): Promise<{ actorId: string } | null> {
  const route = routeOf(locator.threadId);
  if (
    route === null ||
    routeOf(locator.postId) !== route ||
    routeOf(locator.revisionId) !== route ||
    routeOf(locator.boardId) !== locator.boardRoute
  )
    return null;
  const partitionNo = partitionOf(route);
  const partition = await readPartition(client, partitionNo);
  const position = BigInt(locator.sourcePosition);
  if (
    !partition ||
    locator.sourceEpoch > partition.epoch ||
    (locator.sourceEpoch === partition.epoch && position > partition.position)
  )
    throw new CommandUnavailableError('deadline', partitionNo);
  if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
  if (partition.writeState === 'fenced') throw new CommandUnavailableError('fenced', partitionNo);
  const [original, duplicate] = await readPublicationEvent.run(client, {
    partition_no: partitionNo,
    epoch: locator.sourceEpoch,
    position,
    event_id: locator.eventId,
  });
  if (!original) return null;
  if (
    duplicate ||
    original.subject !== locator.postId ||
    original.occurred_at !== locator.occurredAt ||
    !Value.Check(CONTENT_EVENTS()[PUBLICATION_EVENT], original.data)
  )
    return null;
  const { actorId, threadId, itemId, revisionId } = original.data;
  if (
    routeOf(actorId) === null ||
    threadId !== locator.threadId ||
    itemId !== locator.postId ||
    revisionId !== locator.revisionId
  )
    return null;
  const board = await currentBoard(client, route, { ...locator, actorId }, original.transaction_id, true);
  return board === locator.boardId ? { actorId } : null;
}

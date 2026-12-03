import { createHmac } from 'node:crypto';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { admitWorkEventEnvelope } from './core/index.ts';
import { CONTENT_EVENTS } from './events.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import { withWritableNoticeRoute } from './notices.ts';
import type { PublicationAssessment } from './publication-assessment.ts';
import readPublicationEvent from './read-opening-publication-event.sql';

const PUBLISHED = 'com.rezics.content.post.published.v1';
export const PUBLICATION_FREQUENCY_WINDOW_SECONDS = 60;
export const PUBLICATION_FREQUENCY_THRESHOLD = 6;
const WINDOW_MS = PUBLICATION_FREQUENCY_WINDOW_SECONDS * 1000;
const WINDOW_RETENTION_MS = 24 * 60 * 60 * 1000;
const SIGNAL_RETENTION_MS = 7 * WINDOW_RETENTION_MS;
const DATABASE_DEADLINE_MS = 30_000;

export type PublicationFrequencySignal = Readonly<{
  id: string;
  boardId: string;
  postId: string;
  threadId: string;
  revisionId: string;
  detectedAt: string;
  reviewedAt: string | null;
  kind: 'rapid_publication';
  windowSeconds: number;
  threshold: number;
  assessment?: PublicationAssessment;
}>;

export type PublicationFrequencyHook = (
  signal: Pick<PublicationFrequencySignal, 'id' | 'boardId' | 'postId' | 'threadId' | 'revisionId'>,
) => Promise<void>;

export type PublicationFrequencyRow = {
  signal_id: string;
  post_id: string;
  thread_id: string;
  revision_id: string;
  detected_at: string;
  reviewed_at: string | null;
  assessment: PublicationAssessment | null;
};

export function publicationFrequencySignal(boardId: string, row: PublicationFrequencyRow): PublicationFrequencySignal {
  return {
    id: row.signal_id,
    boardId,
    postId: row.post_id,
    threadId: row.thread_id,
    revisionId: row.revision_id,
    detectedAt: row.detected_at,
    reviewedAt: row.reviewed_at,
    kind: 'rapid_publication',
    windowSeconds: PUBLICATION_FREQUENCY_WINDOW_SECONDS,
    threshold: PUBLICATION_FREQUENCY_THRESHOLD,
    ...(row.assessment === null ? {} : { assessment: row.assessment }),
  };
}

async function readSource(pool: Pool, event: CloudEvent, deadline: number) {
  if (event.type !== PUBLISHED || !Value.Check(CONTENT_EVENTS()[PUBLISHED], event.data))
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
         AND r.recorded_transaction_id=$6`,
      [route, threadId, postId, revisionId, actorId, original.transaction_id],
    );
    const boardRoute = post ? routeOf(post.board_id) : null;
    const occurredAt = Date.parse(original.occurred_at);
    if (boardRoute === null || !post || !Number.isFinite(occurredAt)) return null;
    return { boardId: post.board_id, boardRoute, postId, threadId, revisionId, actorId, occurredAt };
  });
  return result.value;
}

/** The capped post set and the associated signal commit in the same board-local transaction. */
export function createPublicationFrequencyEffect(
  pool: Pool,
  routeKey: Uint8Array,
  onSignal?: PublicationFrequencyHook,
): Effect {
  return {
    name: 'content_publication_frequency',
    types: [PUBLISHED],
    async run(event) {
      const deadline = Date.now() + DATABASE_DEADLINE_MS;
      const source = await readSource(pool, event, deadline);
      if (!source) return;
      const { boardId, boardRoute, postId, threadId, revisionId, actorId, occurredAt } = source;
      const startsAt = Math.floor(occurredAt / WINDOW_MS) * WINDOW_MS;
      const expiresAt = new Date(startsAt + WINDOW_MS + WINDOW_RETENTION_MS);
      const actorKey = createHmac('sha256', routeKey)
        .update('content.publication-frequency.actor.v1\0')
        .update(boardId)
        .update(actorId)
        .digest();
      const signal = await withWritableNoticeRoute(
        pool,
        boardRoute,
        async (client) => {
          const count = await client.query<{ count: number }>(
            `INSERT INTO content.publication_frequency_window
             AS w (route,board_id,actor_key,starts_at,expires_at,post_ids)
           SELECT $1,$2,$3,$4,$5,ARRAY[$6::uuid] WHERE $5::timestamptz>transaction_timestamp()
           ON CONFLICT (route,board_id,actor_key,starts_at) DO UPDATE
             SET post_ids=array_append(w.post_ids,$6::uuid)
             WHERE cardinality(w.post_ids)<$7 AND NOT ($6::uuid=ANY(w.post_ids))
           RETURNING cardinality(post_ids) AS count`,
            [boardRoute, boardId, actorKey, new Date(startsAt), expiresAt, postId, PUBLICATION_FREQUENCY_THRESHOLD],
          );
          if (count.rows[0]?.count === PUBLICATION_FREQUENCY_THRESHOLD) {
            await client.query(
              `INSERT INTO content.publication_frequency_signal
               (route,board_id,signal_id,post_id,thread_id,revision_id,detected_at,expires_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
              [
                boardRoute,
                boardId,
                event.id,
                postId,
                threadId,
                revisionId,
                new Date(occurredAt),
                new Date(occurredAt + SIGNAL_RETENTION_MS),
              ],
            );
          }
          if (!onSignal) return null;
          const { rows } = await client.query<{
            signal_id: string;
            post_id: string;
            thread_id: string;
            revision_id: string;
          }>(
            `SELECT signal_id,post_id,thread_id,revision_id FROM content.publication_frequency_signal
           WHERE route=$1 AND board_id=$2 AND signal_id=$3 AND expires_at>transaction_timestamp()`,
            [boardRoute, boardId, event.id],
          );
          return rows[0] ?? null;
        },
        deadline,
      );
      // Retry durable enqueue independently; an exact delivery reopens the same stable signal.
      if (signal && onSignal)
        await onSignal({
          id: signal.signal_id,
          boardId,
          postId: signal.post_id,
          threadId: signal.thread_id,
          revisionId: signal.revision_id,
        });
    },
  };
}

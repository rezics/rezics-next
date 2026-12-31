import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import type { Effect } from '../events/effects.ts';
import { withWritableNoticeRoute } from './notices.ts';
import type { PublicationAssessment } from './publication-assessment.ts';
import insertSignal from './publication-frequency-signal-insert.sql';
import {
  PUBLICATION_EVENT,
  publicationFrequencyActorKey,
  readPublicationSource,
} from './publication-frequency-source.ts';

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

/** The capped post set and the associated signal commit in the same board-local transaction. */
export function createPublicationFrequencyEffect(pool: Pool, routeKey: Uint8Array, assess = false): Effect {
  return {
    name: 'content_publication_frequency',
    types: [PUBLICATION_EVENT],
    async run(event) {
      const deadline = Date.now() + DATABASE_DEADLINE_MS;
      const source = await readPublicationSource(pool, event, deadline);
      if (!source) return;
      const { boardId, boardRoute, postId, threadId, revisionId, actorId } = source;
      const occurredAt = Date.parse(source.occurredAt);
      const startsAt = Math.floor(occurredAt / WINDOW_MS) * WINDOW_MS;
      const expiresAt = new Date(startsAt + WINDOW_MS + WINDOW_RETENTION_MS);
      const actorKey = publicationFrequencyActorKey(routeKey, boardId, actorId);
      await withWritableNoticeRoute(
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
            await nativeSourceQuery(client, insertSignal, {
              route: boardRoute,
              board_id: boardId,
              signal_id: event.id,
              post_id: postId,
              thread_id: threadId,
              revision_id: revisionId,
              detected_at: new Date(occurredAt).toISOString(),
              expires_at: new Date(occurredAt + SIGNAL_RETENTION_MS).toISOString(),
              enabled: assess,
            });
          }
        },
        deadline,
      );
    },
  };
}

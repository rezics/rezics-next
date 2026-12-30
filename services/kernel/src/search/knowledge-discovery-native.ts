import type { Pool, PoolClient } from 'pg';
import type { Effect } from '../events/effects.ts';
import type { KnowledgeDiscoverySelection, KnowledgeDiscoverySource } from '../content/index.ts';
import { withBoundedReadLifetime } from '../database/bounded-read-lifetime.ts';
import { discardConnection, withBoundedReadConnection, withConnection } from '../database/pool.ts';
import { deadlineFor } from '../request/deadline.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import type { KnowledgeAssociation, KnowledgeDiscoveryStore } from './knowledge-discovery.ts';
import ensureSubjects from './knowledge-discovery-subjects.sql';
import receivePublication from './knowledge-discovery-receive.sql';

const NATIVE_TURN_MS = 30_000;
const nativeLifetime = {
  deadlineError: () => new SearchOperationError('index_not_ready'),
  // The primitive distinguishes settled server errors; other query failures retire the connection.
  isUncertainSettledQueryError: () => true,
};

/** The bounded client also owns late checkout and uncertain native-query disposal. */
function withKnowledgeConnection<T>(
  pool: Pool,
  deadline: number,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withBoundedReadConnection(pool, deadline, work, nativeLifetime);
}

/** Only Search SQL runs here. Content reads finish before taking a transaction or sequence lock. */
function withKnowledgeTransaction<T>(
  pool: Pool,
  deadline: number,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  let open = false;
  let failure: { error: unknown } | undefined;
  return withBoundedReadLifetime(
    (run) =>
      withConnection(pool, async (raw) => {
        try {
          return await run(raw);
        } finally {
          // The bounded primitive manages read-only transactions. This write transaction must
          // also be discarded if its callback is still unwinding when the lifetime ends.
          if (open)
            discardConnection(
              raw,
              failure?.error instanceof Error
                ? failure.error
                : new Error('Knowledge discovery transaction did not close'),
            );
        }
      }),
    discardConnection,
    deadline,
    async (client) => {
      await client.query('BEGIN');
      open = true;
      try {
        const remaining = Math.max(1, Math.floor(deadline - Date.now()));
        await client.query(`SET LOCAL statement_timeout = '${remaining}ms'`);
        const result = await work(client);
        await client.query('COMMIT');
        open = false;
        return result;
      } catch (error) {
        failure = { error };
        try {
          // Rollback shares the original deadline. An uncertain query prevents further dispatch.
          await client.query('ROLLBACK');
          open = false;
        } catch {
          // Preserve the first failure; physical release discards an unclosed transaction.
        }
        throw error;
      }
    },
    { ...nativeLifetime, mapError: (error) => (failure ? failure.error : error) },
  );
}

/** No index payload carries private metadata or disclosure authority. */
export function createKnowledgeDiscoveryStore(pool: Pool): KnowledgeDiscoveryStore {
  return {
    async cut(subjectId, deadline = deadlineFor(NATIVE_TURN_MS)) {
      return withKnowledgeConnection(pool, deadline, async (client) => {
        const installed = await client.query(
          'SELECT version FROM search.knowledge_discovery_installation WHERE version=1',
        );
        if (!installed.rowCount) return null;
        const result = await client.query<{ sequence: string }>(
          'SELECT sequence::text FROM search.knowledge_discovery_subject WHERE subject_id=$1',
          [subjectId],
        );
        return result.rows[0]?.sequence ?? '0';
      });
    },
    async page(subjectId, after, limit, deadline = deadlineFor(NATIVE_TURN_MS)) {
      type Row = {
        subject_id: string;
        document_id: string;
        publication_id: string;
        revision_id: string;
        published_at: string;
        sequence: string;
      };
      return withKnowledgeConnection(pool, deadline, async (client) => {
        const select = `SELECT a.subject_id,a.document_id,a.publication_id,a.revision_id,a.sequence::text,
          to_char(a.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
          FROM search.knowledge_discovery_association a`;
        const order = 'ORDER BY a.published_at DESC,a.document_id,a.publication_id';
        // Two disjoint anchored seeks keep descending time and ascending UUID ties indexed.
        // An OR predicate or ordering by the formatted output alias would lose this bound.
        const rows: Row[] = [];
        if (after) {
          rows.push(
            ...(
              await client.query<Row>(
                `${select}
          WHERE a.subject_id=$1 AND a.published_at=$2::timestamptz
            AND (a.document_id,a.publication_id)>($3::uuid,$4::uuid)
          ${order} LIMIT $5`,
                [subjectId, after.publishedAt, after.documentId, after.publicationId, limit],
              )
            ).rows,
          );
        }
        if (rows.length < limit) {
          const older = after ? 'AND a.published_at<$3::timestamptz' : '';
          rows.push(
            ...(
              await client.query<Row>(
                `${select} WHERE a.subject_id=$1 ${older}
          ${order} LIMIT $2`,
                after ? [subjectId, limit - rows.length, after.publishedAt] : [subjectId, limit],
              )
            ).rows,
          );
        }
        return rows.map((row): KnowledgeAssociation => ({
          subjectId: row.subject_id,
          documentId: row.document_id,
          publicationId: row.publication_id,
          revisionId: row.revision_id,
          publishedAt: row.published_at,
          sequence: row.sequence,
        }));
      });
    },
  };
}

/** Lock the selected Subjects in UUID order through commit. A replay advances only missing associations. */
async function indexKnowledgePublication(
  pool: Pool,
  selection: KnowledgeDiscoverySelection,
  deadline: number,
): Promise<void> {
  await withKnowledgeTransaction(pool, deadline, async (client) => {
    const subjectIds = [...selection.subjectIds];
    await ensureSubjects.run(client, { subject_ids: subjectIds });
    await receivePublication.run(client, {
      subject_ids: subjectIds,
      document_id: selection.documentId,
      publication_id: selection.publicationId,
      revision_id: selection.revisionId,
      published_at: selection.publishedAt,
    });
  });
}

export function knowledgeDiscoveryEffect(options: {
  pool: Pool;
  source: () => KnowledgeDiscoverySource;
  deadlineNow: () => number;
}): Effect {
  return {
    name: 'search_knowledge_publication',
    types: ['com.rezics.content.knowledge.publication.changed.v1'],
    async run(event) {
      // The native event catalogue validates these identities before effect dispatch.
      const data = event.data as { action: 'selected' | 'withdrawn'; documentId: string; publicationId: string };
      if (data.action === 'withdrawn') return;
      const deadline = deadlineFor(NATIVE_TURN_MS, options.deadlineNow);
      const selection = await options.source().selected(data.documentId, data.publicationId, { deadline });
      // Delayed adds cannot select an old publication. Any remaining older rows are nominations only.
      if (selection) await indexKnowledgePublication(options.pool, selection, deadline);
    },
  };
}

import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { readDiscoveryCandidateCoverage } from './discovery-candidate-coverage.ts';
import { checkDiscoveryShardCheckpoint, observeDiscoveryShardCheckpoint } from './discovery-shard-custody.ts';
import { publishBookViewAtCheckpoint } from './discovery-replacement.ts';
import { discoveryPhysicalTargetMatches } from './indices.ts';
import { OpenSearchError, SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import type { PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';

type PublishedBook = DiscoveryTarget & {
  releaseHead: number;
  releaseDigest: string;
  registration: string;
  definition: string;
  bootstrap: string;
  receiverReceipt: string;
  consumer: string;
};

async function readPublishedBook(db: Pick<PoolClient, 'query'>, prefix: string) {
  const {
    rows: [selected],
  } = await db.query<PublishedBook>(
    `SELECT b.prefix,b.generation::float8 AS generation,b.index_uuid AS uuid,b.incarnation::text,
       b.release_head AS "releaseHead",b.release_digest AS "releaseDigest",
       b.registration,b.definition::text,b.bootstrap::text,b.receiver_receipt AS "receiverReceipt",r.consumer
     FROM search.discovery_book_view b
     JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
       (b.partition_no,b.prefix,b.generation,b.index_uuid,b.incarnation)
     JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)
       meaning ON (meaning.head,meaning.digest)=(b.release_head,b.release_digest)
     JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(b.partition_no,b.registration)
       AND r.state='active' AND r.physical_target=b.prefix||'discovery-g'||b.generation::text
     JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.definition)
       AND d.release_digest=b.release_digest AND semantic.discovery_book_view_capture(d.capture)
     WHERE b.partition_no=0 AND b.prefix=$1 AND g.state IN ('ready','active','retiring')`,
    [prefix],
  );
  return selected;
}

/** Observe the already published cold/restore cut before admitting Book traffic. */
export async function readBookReadiness(pool: Pool, search: OpenSearch, prefix: string, deadline: number) {
  const selected = await withBoundedReadConnection(pool, deadline, (db) => readPublishedBook(db, prefix));
  if (!selected) return { status: 'waiting', reason: 'missing-view' } as const;

  try {
    if (!(await discoveryPhysicalTargetMatches(search, selected)))
      return { status: 'waiting', reason: 'physical-view' } as const;
  } catch (error) {
    if (error instanceof SearchUnavailableError || error instanceof OpenSearchError)
      return { status: 'waiting', reason: 'physical-view' } as const;
    throw error;
  }
  const checkpoint = await observeDiscoveryShardCheckpoint(search, selected);
  if (!checkpoint) return { status: 'waiting', reason: 'physical-checkpoint' } as const;

  return withBoundedReadOnlyTransaction(pool, deadline, async (db) => {
    const current = await readPublishedBook(db, prefix);
    if (!isDeepStrictEqual(current, selected)) return { status: 'waiting', reason: 'view-changed' } as const;
    const proof = await readDiscoveryCandidateCoverage(db, selected, selected, 'book-view');
    if (
      !proof ||
      proof.bootstrap !== selected.bootstrap ||
      proof.release_head !== selected.releaseHead ||
      proof.release_digest !== selected.releaseDigest ||
      proof.receiver_receipt !== selected.receiverReceipt ||
      !checkDiscoveryShardCheckpoint(selected, proof, selected, checkpoint).current
    )
      return { status: 'waiting', reason: 'current-proof' } as const;

    return {
      status: 'ready',
      generation: selected.generation,
      releaseHead: selected.releaseHead,
      releaseDigest: selected.releaseDigest,
    } as const;
  });
}

/** Re-attest the selected original on explicit restore admission. */
export async function recoverBookReadiness(
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  deadline: number,
  enqueueRepair: (job: PublicFilterConsumerJob) => Promise<void>,
) {
  const selected = await withBoundedReadConnection(pool, deadline, (db) => readPublishedBook(db, prefix));
  if (!selected) return { status: 'waiting', reason: 'missing-view' } as const;

  // A live publisher may own the generation when the selected original
  // first becomes visible. Never hold a connection across backoff, requeue
  // an admitted repair or transfer the restore to a different original.
  for (const waitMs of [0, 250, 500, 1000]) {
    if (Date.now() + waitMs >= deadline) break;
    if (waitMs) {
      await delay(waitMs);
      if (Date.now() >= deadline) break;
      const current = await withBoundedReadConnection(pool, deadline, (db) => readPublishedBook(db, prefix));
      if (!isDeepStrictEqual(current, selected)) return { status: 'waiting', reason: 'view-changed' } as const;
    }
    let result: Awaited<ReturnType<typeof publishBookViewAtCheckpoint>>;
    try {
      result = await publishBookViewAtCheckpoint(pool, search, selected, selected, deadline, {
        ...selected,
        restoreReceiverReceipt: selected.receiverReceipt,
      });
    } catch (error) {
      if (error instanceof SearchUnavailableError || error instanceof OpenSearchError) continue;
      if (error instanceof ProblemError && error.code === 'deadline_exceeded') break;
      throw error;
    }
    if (result.repair) {
      await enqueueRepair(result.repair);
      return { status: 'waiting', reason: 'repair-queued' } as const;
    }
    if (result.published) return readBookReadiness(pool, search, prefix, deadline);
    if (result.superseded) return { status: 'waiting', reason: 'view-changed' } as const;
  }
  return { status: 'waiting', reason: 'current-proof' } as const;
}

import { createHash } from 'node:crypto';
import { assertCompleteSearch, exactSearchWindow } from './complete-search.ts';
import type { PoolClient } from 'pg';
import { type OpenSearch, SearchUnavailableError } from './opensearch.ts';
import { readRepairWinnerCheckpoint } from './public-filter-repair-checkpoint.ts';
import type { SearchWriterPublicationFence } from './writer-guard.ts';

type Candidate = { id: string; home: number; epoch: number; position: string };
export type SparseSubjectCut = { keys: Candidate[]; digest: Buffer };

/** The installed receiver topology covers empty homes. Every occupied native home
 * contributes its actual command clock, and the writer and physical shard clocks
 * bind the proof to this drained fence. The ordinary Source still decides eligibility.
 */
export async function readSparseSubjectCut(
  client: PoolClient,
  search: OpenSearch,
  owner: SearchWriterPublicationFence,
  keyLimit: number,
  examined: (keys: number) => void,
): Promise<SparseSubjectCut | 'dense' | null> {
  const { consumer, job, fence } = owner;
  const result = await client.query<{ keys: Candidate[]; authority: string | null; gate_revision: string }>(
    `WITH inventory AS MATERIALIZED (
       SELECT route,subject_id FROM semantic.subject ORDER BY route,subject_id LIMIT $5
     )
     SELECT (SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.subject_id,'home',i.route/16,
         'epoch',p.epoch,'position',p.position::text) ORDER BY i.route,i.subject_id),'[]')
       FROM inventory i LEFT JOIN core.partition p ON p.partition_no=i.route/16 AND p.write_state='active') AS keys,
       encode(search.public_filter_ack_range_witness(m.bootstrap,0,4096,
         search.public_filter_ack_witness(ARRAY['','@source','@accounts','@ack-retention',g.physical_target])),
         'hex') AS authority,g.publication_revision::text AS gate_revision
     FROM search.identity_writer_gate g
     JOIN core.partition h ON h.partition_no=0 AND h.write_state='active' AND h.epoch=g.owner_epoch
     JOIN core.subject_subscription_v1 m ON (m.job,m.physical_target,m.incarnation,m.consumer)=
         (g.publication_job,g.physical_target,g.incarnation,g.publication_consumer)
     JOIN core.subject_retention_domain d ON d.singleton AND NOT d.fenced
       AND (d.registration_generation,d.restore_generation)=(m.registration_generation,m.restore_generation)
     JOIN search.public_filter_ack_manifest a ON (a.job,a.bootstrap,a.incarnation)=(m.job,m.bootstrap,m.incarnation)
     WHERE (g.partition_no,g.publication_job,g.publication_fence,g.physical_target,g.incarnation,g.publication_home)=
       (0,$1,$2,$3,$4,4096) AND g.publication_after IS NULL AND g.publication_consumer=$6::jsonb
       AND core.subject_membership_revision_v1()>=m.birth`,
    [job, fence, consumer.physicalTarget, consumer.incarnation, keyLimit + 1, consumer],
  );
  const cut = result.rows[0];
  // Charge the raw lookahead even when it rejects the fast path.
  examined(cut?.keys.length ?? 0);
  if (cut && cut.keys.length > keyLimit) return 'dense';
  if (!cut?.authority || cut.keys.some((row) => row.position === null)) return null;
  const physical = await readRepairWinnerCheckpoint(search, consumer.physicalTarget, consumer.incarnation);
  const digest = createHash('sha256')
    .update(JSON.stringify([owner.job, fence, consumer.incarnation, cut, physical]))
    .digest();
  return { keys: cut.keys, digest };
}

/** Call only after every expected live ID passed its own exact winner check.
 * Under the same all-copy checkpoint, equal cardinality then excludes every
 * other physical document, including duplicate IDs and missing ID fields.
 * One extra hit is enough to reject; require an exact total below that bound.
 */
export async function matchVerifiedSubjectTotal(search: OpenSearch, target: string, expected: number) {
  const { status, body } = await search.request<{ hits?: { total?: unknown; hits?: unknown[] } }>(
    'POST',
    `/${target}/_search`,
    { size: 0, track_total_hits: expected + 1 },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(body);
  if (status !== 200 || !Array.isArray(body.hits?.hits) || body.hits.hits.length !== 0)
    throw new SearchUnavailableError('Physical Subject total is unavailable');
  return exactSearchWindow(body.hits.total, expected);
}

import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../database/pool.ts';
import { freshnessAt, type Freshness } from './freshness.ts';
import freshness from './freshness.sql';
import { recordRecoveryCut, type RecoveryPair } from './recovery-cut.ts';
import { discoveryConsumer, subjectConsumer } from './consumer-name.ts';
import type { OpenSearch } from './opensearch.ts';
import { discoveryIndexName, readSubjectIndexUuid, subjectGenerations, subjectIndexName } from './indices.ts';

// Keep the public observation and its evidence on the same committed SQL snapshot.
// Each stream has at most 64 groups. Pending heads replace folded heads in the native reader.
function recoveryStatements() {
  return memoizedValue(recoveryStatements, () => {
    const native = freshness['~standard'].query;
    // Each participant proves zero lag on its own stream. A matching pair digest
    // binds *both* checkpoint vectors and the same pending and folded heads.
    const frontier = (paired: boolean) => `
  SELECT f.now, f.behind, f.oldest, CASE WHEN f.behind = 0 THEN (
    SELECT encode(sha256(convert_to(jsonb_build_array(
      ${
        paired
          ? `$3::text, $4::text, x.prefix, x.generation, x.index_uuid, x.incarnation, x.capability, x.kinds,
        p.consumer, p.pass, p.revision,
        b.registration, b.definition, b.bootstrap, b.receiver_receipt,`
          : '$1::text,'
      } p.physical_target, p.job, p.native_incarnation, p.binding, a.head, a.digest, r.revision,
      (SELECT jsonb_agg(jsonb_build_array(g.consumer, g.shard, g.positions) ORDER BY g.consumer, g.shard)
       FROM search.freshness_groups g WHERE g.consumer IN ('', ${paired ? '$3::text, $4::text' : '$1::text'})),
      (SELECT jsonb_agg(jsonb_build_array(h.shard, h.positions) ORDER BY h.shard)
       FROM search.freshness_positions h WHERE h.consumer = '' AND h.pending)
    )::text, 'UTF8')), 'hex')
    FROM search.generation_publication p CROSS JOIN search.freshness_observation_reset r
    JOIN semantic.public_filter_read_definition d ON d.partition_no=p.partition_no
      AND d.read_definition=(p.binding->>'readDefinition')::uuid
    JOIN LATERAL (SELECT head, digest FROM semantic.definition_activation
                  WHERE route=0 ORDER BY head DESC LIMIT 1) a ON a.digest=d.release_digest
    ${
      paired
        ? `JOIN search.discovery_generation x
      ON (x.partition_no,x.prefix,x.generation)=(0,$5::text,$8::bigint)
        AND (x.index_uuid,x.incarnation,x.state)=($9::text,$10::uuid,'active')
    LEFT JOIN search.discovery_book_view b
      ON $13::boolean AND (b.partition_no,b.prefix,b.generation,b.index_uuid,b.incarnation,b.release_head,b.release_digest)=
        (x.partition_no,x.prefix,x.generation,x.index_uuid,x.incarnation,a.head,a.digest)`
        : ''
    }
    WHERE NOT EXISTS (SELECT FROM search.identity_writer_gate g WHERE g.partition_no=p.partition_no
      AND g.physical_target=p.physical_target AND g.publication_fence IS NOT NULL)
      AND p.partition_no=0 AND p.physical_target=$2 AND p.family='subjects'
      AND p.phase='active' AND p.fence IS NULL AND r.singleton
      ${
        paired
          ? `AND (p.prefix,p.generation,p.native_incarnation)=($5::text,$6::bigint,$7::text)
        AND p.consumer->>'physicalTarget'=p.physical_target AND p.consumer->>'incarnation'=p.native_incarnation
        AND (a.head,a.digest)=($11::integer,$12::text)
        AND (NOT $13::boolean OR b.bootstrap IS NOT NULL)
        AND NOT EXISTS (SELECT FROM search.identity_writer_gate g WHERE g.partition_no=0
          AND g.physical_target=$14::text AND g.publication_fence IS NOT NULL)`
          : ''
      }
  ) END AS digest
  FROM (${native.text.trimEnd().replace(/;$/, '')}) f`;

    const statement = frontier(false);
    const pairedStatement = frontier(true);
    return { native, statement, pairedStatement };
  });
}

export async function readDiscoveryRecoveryFreshness(
  pool: Pool,
  search: OpenSearch,
  deadline: number,
  binding: Omit<RecoveryPair, 'subjectGeneration' | 'subjectUuid'>,
) {
  const { prefix, generation } = binding.discovery;
  const { active } = await subjectGenerations(search, prefix);
  if (active === null) return;
  const subjectUuid = await readSubjectIndexUuid(search, prefix, active);
  return readRecoveryFreshness(
    pool,
    discoveryConsumer(prefix, generation),
    subjectIndexName(prefix, active),
    deadline,
    {
      ...binding,
      subjectGeneration: active,
      subjectUuid,
    },
  );
}

export async function readRecoveryFreshness(
  pool: Pool,
  consumer: string,
  target: string,
  deadline: number,
  pair?: RecoveryPair,
): Promise<Freshness> {
  return withBoundedReadConnection(pool, deadline, async (client) => {
    const { native, statement, pairedStatement } = recoveryStatements();
    const {
      rows: [row],
    } = await client.query<{ now: Date; behind: number; oldest: Date | null; digest: string | null }>({
      name: pair ? 'search_paired_recovery_frontier_v1' : 'search_empty_recovery_frontier_v1',
      text: pair ? pairedStatement : statement,
      values: [
        ...native.encode({ consumer }),
        target,
        ...(pair
          ? [
              subjectConsumer(pair.discovery.prefix, pair.subjectGeneration),
              discoveryConsumer(pair.discovery.prefix, pair.discovery.generation),
              pair.discovery.prefix,
              pair.subjectGeneration,
              pair.subjectUuid,
              pair.discovery.generation,
              pair.discovery.uuid,
              pair.discovery.incarnation,
              pair.head,
              pair.release,
              pair.book,
              discoveryIndexName(pair.discovery.prefix, pair.discovery.generation),
            ]
          : []),
      ],
    });
    if (!row) throw new Error('Incomplete Search recovery freshness');
    const current = freshnessAt(row.now, row.behind, row.oldest);
    if (row.digest && !row.behind)
      recordRecoveryCut(current, {
        owner: pool,
        asOf: current.asOf.toISOString(),
        digest: row.digest,
        ...(pair && { pair }),
      });
    return current;
  });
}

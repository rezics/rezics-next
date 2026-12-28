import { memoizedValue } from '../memoized.ts';
import type { PoolClient } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { sqlParameter } from '../database/pg-parameters.ts';
import { ProblemError } from '../http/problem-error.ts';
import homes from './realm-rank-local-homes.sql';
import type { SelectionEvidence } from './realm-rank-observation.ts';

export function inventoryValues(scope: SelectionEvidence) {
  return nativeQueryValues(homes, {
    question_id: scope.question.id,
    population_id: scope.populationId,
    identity: scope.questionIdentity,
    active: scope.priorActive,
    prior_generation: scope.priorGeneration,
    prior_epoch: scope.priorEpoch ?? 0,
  });
}

type Cut = {
  placement: string;
  available: boolean;
  valid: boolean;
  size: number;
  generation: string;
  occupied: Buffer;
  published: Buffer;
};

// Keep the standalone inventory's sentinel, overflow row and complete home checks.
// A missing singleton yields no group. The hash includes positions and coverage on
// homes that produced no hit. Pack eight consecutive partition numbers per byte.
function compact() {
  return memoizedValue(
    compact,
    () => `WITH frontier AS MATERIALIZED (
  ${homes.sql.trim().replace(/;$/, '')}
), checked AS (
  SELECT placement, count(partition)::integer AS size,
    bool_and(partition IS NULL OR (state IS NOT DISTINCT FROM 'active' AND epoch IS NOT NULL AND position IS NOT NULL)) AS available,
    bool_and((NOT orphan AND NOT pending AND CASE WHEN partition IS NULL THEN generation IS NULL AND publication IS NULL
      ELSE partition BETWEEN 0 AND 4095 AND epoch > 0 AND position::bigint >= 0
        AND (generation IS NOT NULL OR publication IS NOT NULL)
        AND COALESCE(generation::bigint,1)>0 AND COALESCE(publication::bigint,1)>0
        AND COALESCE(covered::bigint,1)>0 AND COALESCE(revision::bigint,1)>0
        AND (NOT ${sqlParameter(homes, 'active')}::boolean OR generation IS NULL OR
          (covered = generation AND revision IS NOT NULL AND NOT building)) END) IS TRUE)
      AND count(partition) = count(DISTINCT partition) AND (count(*) = count(partition) OR count(*) = 1) AS valid,
    encode(sha256(convert_to(string_agg(f::text,chr(10) ORDER BY partition),'UTF8')),'hex') AS generation
  FROM frontier f GROUP BY placement
), masks AS (
  SELECT partition / 8 AS bucket,
    bit_or(1 << (partition % 8)) FILTER (WHERE generation IS NOT NULL) AS occupied,
    bit_or(1 << (partition % 8)) FILTER (WHERE publication IS NOT NULL) AS published
  FROM frontier WHERE partition BETWEEN 0 AND 4095 GROUP BY partition / 8
)
SELECT checked.*, packed.* FROM checked CROSS JOIN (
  SELECT decode(string_agg(lpad(to_hex(COALESCE(occupied,0)),2,'0'),'' ORDER BY bucket),'hex') AS occupied,
         decode(string_agg(lpad(to_hex(COALESCE(published,0)),2,'0'),'' ORDER BY bucket),'hex') AS published
  FROM generate_series(0,511) AS bytes(bucket) LEFT JOIN masks USING (bucket)
) packed`,
  );
}

export type RankCut = Pick<Cut, 'placement' | 'generation' | 'occupied' | 'published'> & { count: number };
export function contains(mask: Buffer, partition: number) {
  return ((mask[partition >> 3] ?? 0) & (1 << (partition & 7))) !== 0;
}

export async function readRankCut(client: PoolClient, scope: SelectionEvidence): Promise<RankCut | null> {
  const { rows } = await client.query<Cut>(compact(), inventoryValues(scope));
  if (!rows.length) return null;
  const { placement, available, valid, size, generation, occupied, published } = rows[0]!;
  if (available === false) throw new ProblemError('partition_unavailable');
  if (
    rows.length !== 1 ||
    !placement ||
    available !== true ||
    valid !== true ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    size > 4096 ||
    !/^[0-9a-f]{64}$/.test(generation) ||
    !Buffer.isBuffer(occupied) ||
    !Buffer.isBuffer(published) ||
    occupied.length !== 512 ||
    published.length !== 512
  )
    throw new ProblemError('index_not_ready');
  let union = 0,
    count = 0;
  for (let i = 0; i < 4096; i++) {
    const present = contains(occupied, i);
    if (present) count++;
    if (present || contains(published, i)) union++;
  }
  if (union !== size) throw new ProblemError('index_not_ready');
  return { placement, generation, count, occupied, published };
}

import type { Pool } from 'pg';
import { identityStructuralHistorySql } from './identity-adapters/search-basis-sql.ts';
import { isDeepStrictEqual } from 'node:util';
import { withBoundedReadConnection } from '../database/pool.ts';
import { PUBLIC_FILTER_CATALOGUE_TEXT_KEYS, publicFilterCoverageKeys } from './public-filter-coverage-pending.ts';
import type { PublicFilterDependencyKey } from './public-filter-source-contract.ts';

/** The publication proves all homes. Each terminal request still observes the enrolled native reduction
 * ranges and its actual original and canonical keys, even when the engine returned no keys. */
const populationSql = `/* semantic.terminal-population */
WITH input AS (SELECT $1::text AS target,$2::text AS incarnation,$3::text AS digest,$4::text AS route_digest,
  $5::text[] AS required,$6::text[] AS catalogue_text,$7::uuid[] AS ids,$8::bigint AS since),
publication AS MATERIALIZED (
  SELECT j.job,d.read_definition,d.source_id,d.configuration,d.release_digest
  FROM input i JOIN search.generation_publication j ON j.partition_no=0 AND j.physical_target=i.target
    AND j.native_incarnation=i.incarnation AND j.family='subjects' AND j.phase='active' AND j.fence IS NULL
  JOIN semantic.public_filter_read_definition d ON d.partition_no=0
    AND d.read_definition=(j.binding->>'readDefinition')::uuid AND d.release_digest=i.digest
), source AS MATERIALIZED (
  SELECT j.*,s.owner_epoch,active.head AS release_head
  FROM publication j JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,j.source_id,j.configuration)
    AND s.route_digest=(SELECT route_digest FROM input) AND s.family='global-subject-v1'
  JOIN LATERAL (SELECT digest,head FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) active
    ON active.digest=j.release_digest
  WHERE (EXISTS (SELECT 1 FROM semantic.definition_release WHERE route=0 AND digest=j.release_digest)
    OR EXISTS (SELECT 1 FROM semantic.release_composite WHERE digest=j.release_digest))
), population AS MATERIALIZED (
  SELECT p.job,p.bootstrap,p.registration,p.generation,p.covered_generation,p.coverage_root,j.source_id,
    j.configuration,j.owner_epoch,j.release_head,p.coverage_keys || i.catalogue_text AS pending_keys
  FROM source j CROSS JOIN input i
  CROSS JOIN LATERAL semantic.public_filter_published_coverage(i.target,i.incarnation,j.read_definition,j.job,i.catalogue_text) p
  WHERE p.definition=j.read_definition AND i.required <@ (p.coverage_keys || i.catalogue_text)
    AND (i.since IS NULL OR i.since=p.generation)
  LIMIT 2
), keys AS MATERIALIZED (
  SELECT id,(('x'||substr(id::text,25,4))::bit(16)::integer >> 4) AS home FROM input i,unnest(i.ids) id
), original AS MATERIALIZED (
  SELECT h.source_home,h.source_epoch,h.source_position FROM population p
  CROSS JOIN LATERAL search.public_filter_original_homes(0,p.registration,p.bootstrap,ARRAY(SELECT DISTINCT home FROM keys)) h
)
SELECT p.job,p.bootstrap,p.registration,p.generation::text,p.covered_generation::text,p.coverage_root,p.source_id,
  p.configuration,p.owner_epoch,p.release_head,identity.structural AS identity_history
FROM population p CROSS JOIN input i CROSS JOIN (${identityStructuralHistorySql}) identity
WHERE (SELECT count(*) FROM population)=1
  AND NOT EXISTS (SELECT 1 FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(p.pending_keys))
  AND NOT EXISTS (SELECT 1 FROM semantic.public_filter_privacy_head WHERE population_fenced)
  AND NOT EXISTS (SELECT 1 FROM semantic.public_filter_effective_homes(p.registration,p.bootstrap,NULL,1))
  AND NOT EXISTS (SELECT 1 FROM search.public_filter_first_change_v1(p.registration,coalesce(i.since,p.generation)))
  AND NOT EXISTS (SELECT 1 FROM keys k LEFT JOIN original b ON b.source_home=k.home
    LEFT JOIN LATERAL (SELECT owner_epoch,population_fenced FROM semantic.public_filter_privacy_head
      WHERE partition_no=k.home LIMIT 1) h ON true
    LEFT JOIN LATERAL (SELECT owner_epoch,position FROM semantic.public_filter_privacy_subject
      WHERE (partition_no,subject_id)=(k.home,k.id) LIMIT 1) s ON true
    WHERE b.source_epoch IS NULL OR b.source_position IS NULL OR h.owner_epoch IS DISTINCT FROM b.source_epoch OR h.population_fenced IS DISTINCT FROM false
      OR s.owner_epoch IS DISTINCT FROM b.source_epoch OR s.position IS NULL OR s.position>b.source_position)`;

export async function beginTerminalSubjectPopulation(
  pool: Pool,
  scope: Readonly<{
    target: string;
    incarnation: string;
    digest: string;
    routeDigest: string;
    dependencies: readonly PublicFilterDependencyKey[];
    purpose: 'search' | 'suggest';
    deadline: number;
  }>,
) {
  const parameters = [
    scope.target,
    scope.incarnation,
    scope.digest,
    scope.routeDigest,
    publicFilterCoverageKeys(scope.dependencies),
    PUBLIC_FILTER_CATALOGUE_TEXT_KEYS,
  ];
  async function read(ids: readonly string[], since: string | null) {
    if (Date.now() >= scope.deadline) return;
    const found = await withBoundedReadConnection(
      pool,
      scope.deadline,
      (client) =>
        client.query<{ generation: string }>({
          name:
            scope.purpose === 'suggest'
              ? 'semantic_terminal_suggestion_population_v1'
              : 'semantic_terminal_population_v1',
          text: populationSql,
          values: [...parameters, ids, since],
        }),
      { discardOnExpiry: true },
    );
    if (Date.now() < scope.deadline && found.rowCount === 1) return found.rows[0];
  }
  const original = await read([], null);
  if (!original) return;
  return async (ids: readonly string[]) =>
    ids.length <= 200 && isDeepStrictEqual(original, await read([...new Set(ids)], original.generation));
}

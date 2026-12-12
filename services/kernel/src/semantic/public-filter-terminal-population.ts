import type { Pool } from 'pg';
import { identityStructuralHistorySql } from './identity-adapters/search-basis-sql.ts';
import { isDeepStrictEqual } from 'node:util';
import { withBoundedReadConnection } from '../database/pool.ts';
import { PUBLIC_FILTER_CATALOGUE_TEXT_KEYS, publicFilterCoverageKeys } from './public-filter-coverage-pending.ts';
import type { PublicFilterDependencyKey } from './public-filter-source-contract.ts';

// The complete NAME window has no retained PIT. Admit at most one change,
// proving its entire privacy interval, command and physical writer on both reads.
// The same key must be absent from the exhausted rank and hence the raw NAME hits.
// This read never advances or discharges the publication's catalogue ACK.
const bookWithdrawal = `, dirty AS MATERIALIZED (
  SELECT h.* FROM population p
  CROSS JOIN LATERAL semantic.public_filter_effective_homes(p.registration,p.bootstrap,NULL,2) h
), withdrawal AS MATERIALIZED (
  SELECT NULL::jsonb AS proof WHERE NOT EXISTS (SELECT FROM dirty)
  UNION ALL
  SELECT jsonb_build_array(h.source_home,h.source_epoch,l.position,s.route,s.subject_id,
    s.visibility,s.security_revision,b.position,w.source_position,w.settled_transaction_id,w.settled_position)
  FROM (SELECT * FROM dirty WHERE (SELECT count(*) FROM dirty)=1 LIMIT 1) h
  CROSS JOIN population p CROSS JOIN input i
  JOIN LATERAL search.public_filter_original_home(0,p.registration,p.bootstrap,h.source_home) base ON true
  JOIN core.partition owner ON owner.partition_no=h.source_home AND owner.write_state='active'
    AND owner.epoch=h.source_epoch AND base.source_epoch=owner.epoch
  JOIN semantic.public_filter_privacy_head n ON n.partition_no=owner.partition_no
    AND n.owner_epoch=owner.epoch AND NOT n.population_fenced AND n.position=h.relevant_position
  JOIN semantic.public_filter_privacy_log l ON (l.partition_no,l.position,l.owner_epoch)=
    (h.source_home,h.relevant_position,h.source_epoch)
  JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id,b.epoch)=(l.partition_no,l.transaction_id,l.owner_epoch)
  JOIN core.outbox e ON (e.partition_no,e.position,e.event_seq)=(b.partition_no,b.position,0)
    AND e.epoch=b.epoch AND e.type='com.rezics.subject.visibility_changed.v1' AND e.data->>'id'=e.subject
  JOIN semantic.subject s ON (s.route,s.subject_id)=((l.affected->0->>'route')::integer,(l.affected->0->>'subject')::uuid)
    AND s.route/16=h.source_home AND s.subject_id::text=e.subject AND s.type='schema:Book'
    AND s.visibility IN ('hidden','taken_down') AND s.visibility=e.data->>'visibility'
    AND s.security_revision::text=e.data->>'security_revision'
  JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(h.source_home,i.target,s.subject_id)
    AND w.incarnation=i.incarnation AND w.owner_epoch=h.source_epoch AND w.writer_token IS NULL
    AND w.closed_job IS NULL AND w.dispatch_state='settled' AND w.source_position>=b.position
    AND w.visible_transaction_id=w.settled_transaction_id AND w.visible_position=w.settled_position
  WHERE h.acknowledged_position=base.source_position
    AND h.relevant_position=base.source_position+1 AND s.subject_id<>ALL(i.ids)
    AND semantic.public_filter_book_withdrawal_covers(h::search.public_filter_coverage_home,p.bootstrap,
      jsonb_build_array(jsonb_build_object('home',l.partition_no,'epoch',l.owner_epoch,'position',l.position::text)))
    AND l.cause='subject' AND l.impacts=l.affected AND l.affected=jsonb_build_array(jsonb_build_object(
      'kind','subject','route',s.route,'subject',s.subject_id))
)`;

/** The publication proves all homes. Each terminal request still observes the enrolled native reduction
 * ranges and its actual original and canonical keys, even when the engine returned no keys. */
const populationSql = (books: boolean) => `/* semantic.terminal-population */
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
)${books ? bookWithdrawal : ''}
SELECT p.job,p.bootstrap,p.registration,p.generation::text,p.covered_generation::text,p.coverage_root,p.source_id,
  p.configuration,p.owner_epoch,p.release_head,identity.structural AS identity_history
  ${books ? ', withdrawal.proof::text' : ''}
FROM population p CROSS JOIN input i CROSS JOIN (${identityStructuralHistorySql}) identity
  ${books ? 'CROSS JOIN withdrawal' : ''}
WHERE (SELECT count(*) FROM population)=1
  AND NOT EXISTS (SELECT 1 FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(p.pending_keys))
  AND NOT EXISTS (SELECT 1 FROM semantic.public_filter_privacy_head WHERE population_fenced)
  ${books ? '' : 'AND NOT EXISTS (SELECT 1 FROM semantic.public_filter_effective_homes(p.registration,p.bootstrap,NULL,1))'}
  AND NOT EXISTS (SELECT 1 FROM search.public_filter_first_change_v1(p.registration,coalesce(i.since,p.generation)))
  AND NOT EXISTS (SELECT 1 FROM keys k LEFT JOIN original b ON b.source_home=k.home
    LEFT JOIN LATERAL (SELECT owner_epoch,population_fenced FROM semantic.public_filter_privacy_head
      WHERE partition_no=k.home LIMIT 1) h ON true
    LEFT JOIN LATERAL (SELECT owner_epoch,position FROM semantic.public_filter_privacy_subject
      WHERE (partition_no,subject_id)=(k.home,k.id) LIMIT 1) s ON true
    WHERE b.source_epoch IS NULL OR b.source_position IS NULL OR h.owner_epoch IS DISTINCT FROM b.source_epoch OR h.population_fenced IS DISTINCT FROM false
      OR s.owner_epoch IS DISTINCT FROM b.source_epoch OR s.position IS NULL OR s.position>b.source_position)`;

type Population = Readonly<{
  target: string;
  incarnation: string;
  digest: string;
  routeDigest: string;
  dependencies: readonly PublicFilterDependencyKey[];
  purpose: 'search' | 'suggest';
  deadline: number;
}>;

const terminal = populationSql(false);
const books = populationSql(true);

export function beginTerminalSubjectPopulation(pool: Pool, scope: Population) {
  return beginPopulation(pool, scope);
}

// An exhaustive Edition window pays for all of its keys in both phases.
export function beginTerminalEditionPopulation(pool: Pool, scope: Population, originals: readonly string[]) {
  if (originals.length > 32 || scope.purpose !== 'search') return;
  return beginPopulation(pool, scope, originals);
}

/** Only Search's complete, independently anchored Book NAME window may prove a settled withdrawal. */
export function beginTerminalBookPopulation(pool: Pool, scope: Population, originals: readonly string[]) {
  if (originals.length > 32 || scope.purpose !== 'search') return;
  return beginPopulation(pool, scope, originals, true);
}

async function beginPopulation(
  pool: Pool,
  scope: Population,
  originals?: readonly string[],
  allowBookWithdrawal = false,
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
          name: allowBookWithdrawal
            ? 'semantic_terminal_book_population_v1'
            : scope.purpose === 'suggest'
              ? 'semantic_terminal_suggestion_population_v1'
              : 'semantic_terminal_population_v1',
          text: allowBookWithdrawal ? books : terminal,
          values: [...parameters, ids, since],
        }),
      { discardOnExpiry: true },
    );
    if (Date.now() < scope.deadline && found.rowCount === 1) return found.rows[0];
  }
  const original = await read(originals ?? [], null);
  if (!original) return;
  return async (ids: readonly string[]) =>
    ids.length <= 200 &&
    (!originals || isDeepStrictEqual(ids, originals)) &&
    isDeepStrictEqual(original, await read([...new Set(ids)], original.generation));
}

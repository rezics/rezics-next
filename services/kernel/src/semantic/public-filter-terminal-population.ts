import type { Pool, PoolClient } from 'pg';
import type { Release } from '@rezics/definitions';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { readIdentitySubjectScope } from './identity-subject-scope.ts';
import { currentReadSnapshot, withReadTransaction } from './read.ts';
import { hasOnlyDirectKeywordDependency } from './public-filter-projection.ts';
import { identityStructuralHistorySql } from './identity-adapters/search-basis-sql.ts';
import { isDeepStrictEqual } from 'node:util';
import { withBoundedReadConnection } from '../database/pool.ts';
import { PUBLIC_FILTER_CATALOGUE_TEXT_KEYS, publicFilterCoverageKeys } from './public-filter-coverage-pending.ts';
import type { PublicFilterDependencyKey } from './public-filter-source-contract.ts';

// An exhaustive intrinsic window has no retained PIT. Admit at most one change,
// proving its entire privacy interval, command and physical writer on both reads.
// The withdrawn key must be absent from all raw hits, including those rejected by a live predicate.
// This read never advances or discharges the publication's catalogue ACK.
// A keyword FINAL can straddle the worker's ACK. Reopen just the original home
// when the dirty set has become empty. The receipt must describe the same
// moderation event and visible delete that START observed, including its token.
const acknowledgedHome = `
    UNION ALL
    SELECT h.* FROM input i CROSS JOIN population p
    JOIN search.generation_publication j ON (j.partition_no,j.job)=(0,p.job)
      AND j.subscription_protocol=0 AND j.ack_protocol=0
    JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=
      (0,p.registration,i.opening_home) AND NOT h.behind AND h.acknowledged_position=h.relevant_position
      AND (h.acknowledged_observation,h.acknowledged_execution)=(j.observation,j.execution)
    WHERE i.opening_home IS NOT NULL AND NOT EXISTS (SELECT FROM dirty)`;

const acknowledgedDelete = ` OR (NOT h.behind AND h.source_home=i.opening_home AND EXISTS (
    SELECT FROM semantic.catalogue_withdrawal a
    JOIN semantic.catalogue_target t ON t.fingerprint=a.target_hash AND t.claimed_by=a.bootstrap AND NOT t.referenced
    WHERE (a.bootstrap,a.home,a.epoch,a.through_position,a.change_generation,a.reduction)=
      (p.bootstrap,h.source_home,h.source_epoch,h.acknowledged_position,h.last_change_generation,l.transaction_id)
      AND a.target_hash=sha256(uuid_send(s.subject_id))
      AND (a.delete_token,a.source_position,a.visible_transaction,a.visible_position)=
        (w.catalogue_delete_token,w.source_position,w.visible_transaction_id,w.visible_position)
  ))`;

const bookWithdrawal = (keyword: boolean) => `, dirty AS MATERIALIZED (
  SELECT h.* FROM population p
  CROSS JOIN LATERAL semantic.public_filter_effective_homes(p.registration,p.bootstrap,NULL,2) h
), withdrawal AS MATERIALIZED (
  SELECT NULL::jsonb AS proof, true AS settled WHERE NOT EXISTS (SELECT FROM dirty)
    ${keyword ? 'AND (SELECT opening_home FROM input) IS NULL' : ''}
  UNION ALL
  SELECT jsonb_build_array(h.source_home,h.source_epoch,l.position,s.route,s.subject_id,
    s.visibility,s.security_revision,b.position,w.source_position,w.settled_transaction_id,w.settled_position
    ${keyword ? ',l.transaction_id,h.last_change_generation,h.acknowledged_settlement,w.catalogue_delete_token' : ''}),
    w.source_position IS NOT NULL
  FROM (SELECT * FROM dirty WHERE (SELECT count(*) FROM dirty)=1
    ${keyword ? acknowledgedHome : ''}) h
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
  LEFT JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(h.source_home,i.target,s.subject_id)
    AND w.incarnation=i.incarnation AND w.owner_epoch=h.source_epoch AND w.writer_token IS NULL
    AND w.closed_job IS NULL AND w.dispatch_state='settled' AND w.source_position>=b.position
    AND w.visible_transaction_id=w.settled_transaction_id AND w.visible_position=w.settled_position
  WHERE (h.acknowledged_position=base.source_position${keyword ? acknowledgedDelete : ''})
    AND h.relevant_position=base.source_position+1 AND s.subject_id<>ALL(i.ids)
    AND semantic.public_filter_book_withdrawal_covers(h::search.public_filter_coverage_home,p.bootstrap,
      jsonb_build_array(jsonb_build_object('home',l.partition_no,'epoch',l.owner_epoch,'position',l.position::text)))
    AND l.cause='subject' AND l.impacts=l.affected AND l.affected=jsonb_build_array(jsonb_build_object(
      'kind','subject','route',s.route,'subject',s.subject_id))
)`;

// A fresh relevance search has no retained reader. The original keys are known only after
// the search. A newer own row needs a full, refresh-visible replacement of that same raw
// original before START. The last own position includes every key, even outside the query.
// Its home serializes the reduction with the command, so one positioned writer covers the
// earlier commands too. A birth seeded at someone else's position cannot use this proof.
const replacedOriginal = `AND NOT EXISTS (
        SELECT FROM semantic.public_filter_privacy_log l
        JOIN editorial.write_basis c ON (c.partition_no,c.epoch,c.transaction_id)=(l.partition_no,l.owner_epoch,l.transaction_id)
        JOIN core.partition n ON n.partition_no=l.partition_no AND n.epoch=l.owner_epoch
          AND n.write_state='active' AND n.moved_to IS NULL AND pg_visible_in_snapshot(n.relay_head_xid,i.opened)
        JOIN semantic.subject t ON (t.route,t.subject_id)=(s.route,k.id)
          AND t.visibility='visible' AND t.current_release=i.digest AND NOT t.projection_pending
          AND NOT EXISTS (SELECT FROM semantic.redirect WHERE (route,subject_id)=(t.route,t.subject_id))
        JOIN search.identity_writer_gate g ON (g.partition_no,g.physical_target)=(k.home,i.target)
          AND g.incarnation=i.incarnation AND g.owner_epoch=n.epoch AND g.closed_token IS NULL AND g.publication_fence IS NULL
        JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(k.home,i.target,k.id)
          AND w.incarnation=i.incarnation AND w.owner_epoch=n.epoch AND w.writer_token IS NULL AND w.closed_job IS NULL
          AND w.dispatch_state='settled' AND NOT w.visible_as_observation AND w.catalogue_delete_token IS NULL
          AND w.visible_transaction_id=w.settled_transaction_id AND w.visible_position=w.settled_position
          AND w.writer_position<w.settled_position AND w.source_position>=c.position
          AND w.settled_position>w.source_position AND w.settled_position<=n.position
        WHERE withdrawal.proof IS NULL AND k.id=ANY(i.raw_ids) AND h.position>=s.position
          AND (l.partition_no,l.owner_epoch,l.position)=(k.home,s.owner_epoch,s.position)
          AND l.cause='selection' AND jsonb_array_length(l.affected)=1
          AND l.affected->0 @> jsonb_build_object('kind','selection','route',s.route,'subject',k.id)
          AND l.impacts=jsonb_build_array(jsonb_build_object('kind','keys','route',s.route,'subject',k.id,
            'keys',jsonb_build_array(jsonb_build_object('kind','property','property',l.impacts#>>'{0,keys,0,property}'))))
          AND l.impacts#>>'{0,keys,0,property}' IS NOT NULL
      )`;

/** The publication proves all homes. Each terminal request still observes the enrolled native reduction
 * ranges and its actual original and canonical keys, even when the engine returned no keys. */
const populationSql = (books: boolean, keyword = false, intrinsic = false) => `/* semantic.terminal-population */
WITH input AS (SELECT $1::text AS target,$2::text AS incarnation,$3::text AS digest,$4::text AS route_digest,
  $5::text[] AS required,$6::text[] AS catalogue_text,$7::uuid[] AS ids,$8::bigint AS since
  ${keyword ? ',$9::integer AS opening_home' : ''}
  ${intrinsic ? ',$9::pg_snapshot AS opened,$10::uuid[] AS raw_ids' : ''}),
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
)${books ? bookWithdrawal(keyword) : ''}
SELECT p.job,p.bootstrap,p.registration,p.generation::text,p.covered_generation::text,p.coverage_root,p.source_id,
  p.configuration,p.owner_epoch,p.release_head,identity.structural AS identity_history
  ${books ? ', withdrawal.proof::text' : ''}
  ${
    intrinsic
      ? `, CASE WHEN i.since IS NOT NULL THEN i.opened::text
      WHEN octet_length(pg_current_snapshot()::text)<=8192 THEN pg_current_snapshot()::text END AS opened,
    (SELECT core.subject_retention_store_v1()||'/'||restore_generation::text
      FROM dbos.workflow_writer_fence_domain WHERE singleton) AS store`
      : ''
  }
  ${
    keyword
      ? `, (withdrawal.proof->>0)::integer AS withdrawal_home,
    (NOT withdrawal.settled OR EXISTS (SELECT 1 FROM semantic.public_filter_privacy_pending
      WHERE live AND input_key=ANY(p.pending_keys))) AS pending,
    (withdrawal.proof IS NULL AND EXISTS (
      SELECT FROM semantic.catalogue_withdrawal d WHERE d.bootstrap=p.bootstrap)) AS repaired`
      : ''
  }
FROM population p CROSS JOIN input i CROSS JOIN (${identityStructuralHistorySql}) identity
  ${books ? 'CROSS JOIN withdrawal' : ''}
WHERE (SELECT count(*) FROM population)=1
  ${keyword ? '' : 'AND NOT EXISTS (SELECT 1 FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(p.pending_keys))'}
  ${books && !keyword ? 'AND withdrawal.settled' : ''}
  AND NOT EXISTS (SELECT 1 FROM semantic.public_filter_privacy_head WHERE population_fenced)
  ${books ? '' : 'AND NOT EXISTS (SELECT 1 FROM semantic.public_filter_effective_homes(p.registration,p.bootstrap,NULL,1))'}
  AND NOT EXISTS (SELECT 1 FROM search.public_filter_first_change_v1(p.registration,coalesce(i.since,p.generation)))
  AND NOT EXISTS (SELECT 1 FROM keys k LEFT JOIN original b ON b.source_home=k.home
    LEFT JOIN LATERAL (SELECT owner_epoch,position,population_fenced FROM semantic.public_filter_privacy_head
      WHERE partition_no=k.home LIMIT 1) h ON true
    LEFT JOIN LATERAL (SELECT owner_epoch,route,position FROM semantic.public_filter_privacy_subject
      WHERE (partition_no,subject_id)=(k.home,k.id) LIMIT 1) s ON true
    WHERE b.source_epoch IS NULL OR b.source_position IS NULL OR h.owner_epoch IS DISTINCT FROM b.source_epoch OR h.population_fenced IS DISTINCT FROM false
      OR s.owner_epoch IS DISTINCT FROM b.source_epoch OR s.position IS NULL OR (s.position>b.source_position ${intrinsic ? replacedOriginal : ''}))`;

type Population = Readonly<{
  target: string;
  incarnation: string;
  digest: string;
  routeDigest: string;
  dependencies: readonly PublicFilterDependencyKey[];
  purpose: 'search' | 'suggest';
  keyword?: Readonly<{ id: string; release: Release }>;
  intrinsicText?: true;
  deadline: number;
}>;

const terminal = populationSql(false);
const books = populationSql(true);
const intrinsicPopulation = populationSql(true, false, true);
const keywordPopulation = populationSql(true, true);

// No indexed tag can exclude a candidate. Recheck the target and all raw originals,
// including rejected candidates. An imported assertion or extra dependency cannot qualify.
async function keywordBasis(
  client: PoolClient,
  keyword: NonNullable<Population['keyword']>,
  digest: string,
  ids: readonly string[],
) {
  const scope = await readIdentitySubjectScope(client, keyword.id);
  if (scope.state !== 'ready' || scope.terminal !== keyword.id || scope.count !== 1) return;
  const { rows } = await client.query<{ id: string; release: string | null; body: unknown; native: boolean }>(
    `WITH input AS (SELECT * FROM unnest($1::integer[], $2::uuid[]) AS i(route,id))
     SELECT i.id,t.release,CASE WHEN octet_length(t.body::text)<=8192 THEN t.body END AS body,
            (t.source IS NULL OR t.source='null'::jsonb) AS native
     FROM input i
     JOIN semantic.search_subject s ON (s.route,s.subject_id)=(i.route,i.id) AND s.visibility='visible'
       AND s.type=CASE WHEN i.id=$3 THEN 'skos:Concept' ELSE 'schema:Book' END
     JOIN semantic.search_selection_state h ON (h.route,h.subject_id)=(i.route,i.id) AND h.ready
     LEFT JOIN LATERAL (
       SELECT x.body,x.source,x.release FROM semantic.search_selected x
       WHERE i.id<>$3 AND (x.route,x.subject_id,x.property)=(i.route,i.id,'schema:keywords') AND x.active
       ORDER BY x.slot_id,x.candidate_id LIMIT 2
     ) t ON true`,
    [ids.map((id) => routeOf(id)), ids, keyword.id],
  );
  if (
    rows.length !== ids.length ||
    new Set(rows.map((row) => row.id)).size !== ids.length ||
    rows.some(
      (row) =>
        row.release !== null &&
        (!row.native ||
          row.release !== digest ||
          !hasOnlyDirectKeywordDependency(row.body, keyword.release, keyword.id)),
    )
  )
    return;
  return scope.basis;
}

export function beginTerminalSubjectPopulation(pool: Pool, scope: Population) {
  return beginPopulation(pool, scope, undefined, !!scope.keyword || scope.intrinsicText === true);
}

// An exhaustive Edition window pays for all of its keys in both phases.
export function beginTerminalEditionPopulation(pool: Pool, scope: Population, originals: readonly string[]) {
  if (originals.length > 32 || scope.purpose !== 'search') return;
  return beginPopulation(pool, scope, originals);
}

/** Search supplies every independently anchored Book NAME key on both observations. */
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
  const intrinsic = scope.intrinsicText && !scope.keyword && !originals && scope.purpose === 'search';
  async function read(
    ids: readonly string[],
    since: string | null,
    openingHome: number | null = null,
    opened: string | null = null,
    raw: readonly string[] = [],
  ) {
    if (Date.now() >= scope.deadline) return;
    const keyword = scope.keyword;
    if (keyword && currentReadSnapshot(pool)) return;
    const keys = keyword ? [...new Set([...ids, keyword.id])] : ids;
    const query = (client: PoolClient) =>
      client.query<{
        generation: string;
        proof?: string | null;
        withdrawal_home?: number | null;
        opened?: string | null;
        store?: string | null;
        pending?: boolean;
        repaired?: boolean;
      }>({
        name: keyword
          ? 'semantic_terminal_keyword_population_v3'
          : intrinsic
            ? 'semantic_terminal_intrinsic_population_v1'
            : allowBookWithdrawal
              ? 'semantic_terminal_book_population_v3'
              : scope.purpose === 'suggest'
                ? 'semantic_terminal_suggestion_population_v2'
                : 'semantic_terminal_population_v2',
        text: keyword ? keywordPopulation : intrinsic ? intrinsicPopulation : allowBookWithdrawal ? books : terminal,
        values: [...parameters, keys, since, ...(keyword ? [openingHome] : intrinsic ? [opened, raw] : [])],
      });
    if (keyword)
      return withReadTransaction(
        pool,
        async (client) => {
          const found = await query(client);
          const row = found.rows[0];
          if (!row || found.rowCount !== 1) return;
          if (row.pending) throw new ProblemError('semantic_not_ready', { headers: { 'retry-after': '1' } });
          if (!row.proof && !row.repaired) return;
          const identity = await keywordBasis(client, keyword, scope.digest, keys);
          if (identity && Date.now() < scope.deadline) return { ...row, identity };
        },
        scope.deadline,
      );
    const found = await withBoundedReadConnection(pool, scope.deadline, query, { discardOnExpiry: true });
    if (Date.now() < scope.deadline && found.rowCount === 1) return found.rows[0];
  }
  const original = await read(originals ?? [], null);
  if (!original) return;
  return async (ids: readonly string[], raw?: readonly string[]) =>
    ids.length <= 200 &&
    (!originals || isDeepStrictEqual(ids, originals)) &&
    isDeepStrictEqual(
      original,
      await read(
        [...new Set(ids)],
        original.generation,
        original.withdrawal_home,
        original.opened,
        original.store && original.opened ? raw : [],
      ),
    );
}

import { memoizedValue } from '../memoized.ts';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../database/pool.ts';
import { identityStructuralHistorySql } from './identity-adapters/search-basis-sql.ts';
import { terminalRegistrationSql } from './public-filter-terminal-registration.ts';
import type { PublicFilterDependencyKey } from './public-filter-source-contract.ts';

/** The request owns its actual MVCC snapshot; only the durable mixed parent identifies the directory
 * scope. Both roles re-open the certified physical settlement and every reduction fence. */
const lookup = (knownRegistration: boolean, extend = false) => `/* semantic.terminal-discovery-population */
WITH i AS MATERIALIZED (SELECT $1::text AS target,$2::text AS uuid,$3::text AS digest,$4::text AS route_digest,
  $5::jsonb AS dependencies,$6::text[] AS required,CASE WHEN $10::pg_snapshot IS NULL
    THEN semantic.discovery_read_domain($7::text) ELSE $7::jsonb END AS domain,
  $8::uuid AS pinned,$9::uuid[] AS ids,$10::pg_snapshot AS started,$11::uuid AS allocation),
active AS MATERIALIZED (SELECT digest,head FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1),
location AS MATERIALIZED (
  SELECT i.*,s.source_id,s.configuration,s.owner_epoch,active.head AS release_head,
    g.generation AS physical_generation,g.incarnation AS allocation_id
  FROM i JOIN active ON active.digest=i.digest
  JOIN search.discovery_generation g ON g.partition_no=0 AND g.state='active'
    AND g.prefix||'discovery-g'||g.generation::text=i.target AND g.index_uuid=i.uuid AND g.incarnation=i.allocation
  JOIN semantic.public_filter_source s ON s.partition_no=0 AND s.route_digest=i.route_digest AND s.family='global-subject-v1'
  WHERE (EXISTS (SELECT FROM semantic.definition_release WHERE route=0 AND digest=i.digest)
     OR EXISTS (SELECT FROM semantic.release_composite WHERE digest=i.digest))
), preparations AS MATERIALIZED (
  SELECT l.*,r.id,r.consumer,c.bootstrap,c.definition
  FROM location l
  -- A visitor can open arbitrarily many distinct cursor registrations.
  -- Only a complete population can supply this independent terminal proof.
  JOIN search.public_filter_coverage_preparation c ON c.partition_no=0
    AND c.population_protocol=1 AND c.ack_protocol=0 AND c.after_home=4096
    AND (l.pinned IS NULL OR c.bootstrap=l.pinned)
    ${knownRegistration ? 'AND c.registration=$12::text' : ''}
  CROSS JOIN LATERAL (
    SELECT r.id,r.consumer FROM search.public_filter_registration r
    WHERE (r.partition_no,r.id)=(c.partition_no,c.registration)
      AND r.physical_target=l.target AND r.state='active' LIMIT 1
  ) r
), original AS MATERIALIZED (
  SELECT p.source_id,p.configuration,p.owner_epoch,p.release_head,p.physical_generation,p.allocation_id AS allocation,
    p.bootstrap,p.definition AS read_definition,p.id,p.consumer
  FROM preparations p
  CROSS JOIN LATERAL (
    SELECT 1 FROM semantic.public_filter_bootstrap b
    WHERE (b.partition_no,b.bootstrap,b.read_definition)=(0,p.bootstrap,p.definition)
      AND b.coverage_sealed AND b.coverage_publication IS NULL AND b.publication_job IS NULL
      AND b.state='adopted' AND b.account_after=4096 AND b.coverage_after=4096 LIMIT 1
  ) adopted
  CROSS JOIN LATERAL (
    SELECT d.coverage_keys,d.dependency_keys,semantic.discovery_read_domain(d.capture) AS mixed_repair_domain FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.read_definition)=(0,p.definition)
      AND (d.release_digest,d.source_id,d.configuration)=(p.digest,p.source_id,p.configuration) LIMIT 1
  ) d
  WHERE d.mixed_repair_domain->'kinds'=p.domain->'kinds'
    AND (d.mixed_repair_domain->'complete'='true'::jsonb OR p.domain->'complete'='false'::jsonb)
    AND p.required <@ d.coverage_keys AND d.dependency_keys @> p.dependencies AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(p.dependencies) k WHERE NOT EXISTS (
        SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE k=enrolled))
), population AS MATERIALIZED (
  SELECT p.*,o.source_id,o.configuration,o.owner_epoch,o.release_head,o.physical_generation,o.allocation
    ${extend ? ', additions.proof AS fresh_accounts' : ''}
  FROM i CROSS JOIN original o CROSS JOIN LATERAL
    semantic.public_filter_mixed_coverage(i.target,i.uuid,o.read_definition,o.bootstrap,o.consumer) p
  ${extend ? `CROSS JOIN LATERAL (${terminalRegistrationSql}) additions` : ''}
  WHERE p.definition=o.read_definition AND p.registration=o.id
    AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(p.coverage_keys))
    ${extend ? '' : 'AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(p.registration,p.bootstrap,NULL,1))'}
    AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(p.registration,p.generation))
  ORDER BY o.bootstrap LIMIT 1
), keys AS MATERIALIZED (SELECT id,(('x'||substr(id::text,25,4))::bit(16)::integer >> 4) AS home FROM i,unnest(i.ids) id)
SELECT p.bootstrap,p.definition,p.registration,p.generation::text,p.covered_generation::text,p.coverage_root,p.source_id,
  p.configuration,p.owner_epoch,p.release_head,p.physical_generation,p.allocation,identity.structural AS identity_history,
  ${extend ? 'p.fresh_accounts,' : ''}
  i.domain::text AS request_domain, coalesce(i.started,pg_current_snapshot())::text AS started
FROM i CROSS JOIN population p CROSS JOIN (${identityStructuralHistorySql}) identity
WHERE access.discovery_population_current(coalesce(i.started,pg_current_snapshot()))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_head WHERE population_fenced)
  AND NOT EXISTS (SELECT FROM keys k LEFT JOIN LATERAL (SELECT source_epoch,source_position
    FROM search.public_filter_coverage_baseline
    WHERE (partition_no,registration,bootstrap,source_home)=(0,p.registration,p.bootstrap,k.home) LIMIT 1) b ON true
    LEFT JOIN LATERAL (SELECT owner_epoch,population_fenced FROM semantic.public_filter_privacy_head
      WHERE partition_no=k.home LIMIT 1) h ON true
    LEFT JOIN LATERAL (SELECT owner_epoch,position FROM semantic.public_filter_privacy_subject
      WHERE (partition_no,subject_id)=(k.home,k.id) LIMIT 1) s ON true
    WHERE b.source_epoch IS NULL OR b.source_position IS NULL OR h.owner_epoch IS DISTINCT FROM b.source_epoch
      OR h.population_fenced IS DISTINCT FROM false OR s.owner_epoch IS DISTINCT FROM b.source_epoch
      OR s.position IS NULL OR s.position>b.source_position)`;

function discoveryStatements() {
  return memoizedValue(discoveryStatements, () => ({
    findCertificate: { name: 'semantic_terminal_discovery_find_v2', text: lookup(false) },
    readCertificate: { name: 'semantic_terminal_discovery_point_v2', text: lookup(true) },
    findExtension: { name: 'semantic_terminal_discovery_new_accounts_v1', text: lookup(false, true) },
    readExtension: { name: 'semantic_terminal_discovery_new_accounts_point_v1', text: lookup(true, true) },
  }));
}

// A locator can only reduce the candidate seek. Every request still validates the complete
// current certificate against its own physical generation, compiled capture and snapshot.
const lastCertified = new WeakMap<
  Pool,
  { target: string; allocation: string; bootstrap: string; registration: string }
>();

/** Only the repair-domain classifier reads this transient parameter. Preserve member presence
 * and scalar tags, and send nested values in the JSON form the classifier consumes. */
export function encodeTerminalDiscoveryCapture(capture: Readonly<Record<string, unknown>>): string {
  function native(value: unknown): unknown {
    if (value === undefined) return null;
    if (typeof value === 'bigint') return String(value);
    if (Array.isArray(value)) {
      const items = [];
      for (let i = 0; i < value.length; i++) {
        if (!Object.hasOwn(value, i)) throw new TypeError('Dense array required');
        items.push(native(value[i]));
      }
      return items;
    }
    if (value !== null && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, native(child)]));
    if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('Finite input required');
    if (typeof value === 'function' || typeof value === 'symbol') throw new TypeError('Data input required');
    return value;
  }
  return JSON.stringify([
    'object',
    Object.entries(capture).map(([key, value]) => {
      if (value === undefined) return [key, ['undefined']];
      if (typeof value === 'bigint') return [key, ['bigint', String(value)]];
      return [key, ['value', native(value)]];
    }),
  ]);
}

export async function beginTerminalDiscoveryPopulation(
  pool: Pool,
  scope: {
    target: string;
    incarnation: string;
    allocation: string;
    digest: string;
    routeDigest: string;
    pinnedBootstrap?: string;
    capture: Readonly<Record<string, unknown>>;
    dependencies: readonly PublicFilterDependencyKey[];
    required: readonly string[];
    deadline: number;
  },
) {
  const { findCertificate, readCertificate, findExtension, readExtension } = discoveryStatements();
  const dependencies = JSON.stringify(scope.dependencies);
  const capture = encodeTerminalDiscoveryCapture(scope.capture);
  async function read(
    ids: readonly string[],
    pinned: string | null,
    registration?: string,
    opening?: { started: string; request_domain: string },
    extend = false,
  ) {
    if (Date.now() >= scope.deadline) return;
    const found = await withBoundedReadConnection(
      pool,
      scope.deadline,
      (client) =>
        client.query<{
          bootstrap: string;
          registration: string;
          started: string;
          request_domain: string;
          physical_generation: number;
          identity_history: unknown;
          fresh_accounts?: unknown;
        }>({
          ...(extend
            ? registration === undefined
              ? findExtension
              : readExtension
            : registration === undefined
              ? findCertificate
              : readCertificate),
          values: [
            scope.target,
            scope.incarnation,
            scope.digest,
            scope.routeDigest,
            dependencies,
            scope.required,
            opening?.request_domain ?? capture,
            pinned,
            ids,
            opening?.started ?? null,
            scope.allocation,
            ...(registration === undefined ? [] : [registration]),
          ],
        }),
      { discardOnExpiry: true },
    );
    if (Date.now() < scope.deadline && found.rowCount === 1) return found.rows[0];
  }
  const last = lastCertified.get(pool);
  const hint =
    last?.target === scope.target &&
    last.allocation === scope.allocation &&
    (scope.pinnedBootstrap === undefined || scope.pinnedBootstrap === last.bootstrap)
      ? last
      : undefined;
  let original = hint ? await read([], hint.bootstrap, hint.registration) : undefined;
  if (!original) original = await read([], scope.pinnedBootstrap ?? null);
  if (!original) original = await read([], scope.pinnedBootstrap ?? null, undefined, undefined, true);
  if (!original) return;
  lastCertified.set(pool, {
    target: scope.target,
    allocation: scope.allocation,
    bootstrap: original.bootstrap,
    registration: original.registration,
  });
  // The directory identifies durable population evidence. The pure domain belongs to this request's compiled capture.
  const { started, request_domain, ...durable } = original;
  const directory = createHash('sha256').update(JSON.stringify(durable)).digest('base64url');
  return {
    directory: original.bootstrap + '.' + directory,
    async validate(ids: readonly string[]) {
      return (
        ids.length <= 200 &&
        isDeepStrictEqual(
          original,
          await read(
            [...new Set(ids)],
            original.bootstrap,
            original.registration,
            { started, request_domain },
            original.fresh_accounts !== undefined,
          ),
        )
      );
    },
  };
}

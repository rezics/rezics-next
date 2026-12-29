import { memoizedValue } from '../memoized.ts';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';
import { MAX_PAGE_COST, MAX_PAGE_READS } from '@rezics/composition';
import { BoundedReadDeadlineError, withBoundedReadConnection } from '../database/pool.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import facetFinal from './public-filter-facet-final.sql';
import { originalOpeningSql, positionedOriginalCopy } from './public-filter-original-copy.ts';
import { routeOf } from '../route/route.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import {
  CATALOGUE_PROPERTY_PROOF_POINTS,
  cataloguePropertyProofPoints,
  PUBLIC_FILTER_ACCOUNT_DOMAIN,
  PUBLIC_FILTER_CATALOGUE_TEXT_KEYS,
  publicFilterCoverageKeys,
} from './public-filter-coverage-keys.ts';
import { hasPublicFilterMeaningShape } from './public-filter-source-contract.ts';
import type { PublicCanonicalCaptureInput } from '../search/index.ts';
import type {
  PrivacyReductionObservation,
  PrivacyReductionObservationRequest,
  PublicFilterCost,
  PublicFilterDependencyKey,
  PrivacyReductionStart,
} from './public-filter-source-contract.ts';
import type {
  PublicFilterAccessBindingPort,
  PublicFilterConsumerContext,
  PublicFilterSearchBindingPort,
  SourceBindingCustodyExecution as CustodyExecution,
  SourceBindingRetainedDefinition as CustodyRetainedDefinition,
} from './source-binding-port.ts';
import { DISCOVERY_BOOK_RANK_CUT_KEYS, type BookRankStableSeal } from './contract/book-rank.ts';
import { readBookRole } from './public-filter-book-role.ts';
import {
  currentDiscoveryBookWithdrawalCoverage,
  discoveryBookWithdrawalCurrentKeys,
  DISCOVERY_BOOK_TAG_CHANGE_LIMIT,
  DISCOVERY_BOOK_WITHDRAWAL_CURRENT_FIXED_KEYS,
  DISCOVERY_BOOK_WITHDRAWAL_CURRENT_KEYS,
} from './public-filter-discovery-book-withdrawals.ts';

const subjectPopulation = readFileSync(new URL('./public-filter-coverage-population.sql', import.meta.url), 'utf8');
// Only a separately reopened Subject page can diagnose a change since its own FINAL.
const population = subjectPopulation.replace(
  /\/\* semantic\.subject-status \*\/[\s\S]*?\/\* semantic\.end-subject-status \*\/\s*/,
  '',
);
// Only an original page gets the extra writer joins. Keep recovery, historical,
// retained and prepared readers on their own unextended population plan.
const withoutOriginal = (sql: string) =>
  sql.replace(/\/\* semantic\.fresh-original \*\/[\s\S]*?\/\* semantic\.end-fresh-original \*\//g, '');
const statement = withoutOriginal(population);
function originalSubjectFinal() {
  return memoizedValue(originalSubjectFinal, () =>
    population
      .replace('/* semantic.store-lineage */ SELECT NULL::text', () => originalOpeningSql())
      .replace(
        '/* semantic.positioned-original */ SELECT FROM semantic.subject t WHERE false',
        () => positionedOriginalCopy,
      ),
  );
}
// The native registration must match the bound physical target. Plan only its
// proof family, while keeping the family predicate inside each native statement.
const attachedCoverage = /\/\* semantic\.attached-coverage \*\/[\s\S]*?\/\* semantic\.end-attached-coverage \*\//;
const coveragePreparation =
  /\/\* semantic\.coverage-preparation \*\/([\s\S]*?)\/\* semantic\.end-coverage-preparation \*\//;
const verifiedWithdrawal = '(b.book_withdrawals IS NOT NULL AND attached.job=b.coverage_publication) IS TRUE';
const reusedWithdrawalPoints = 2;
const mixedAttachment = `FROM semantic.public_filter_mixed_coverage(
        r.physical_target,t.incarnation,b.read_definition,b.coverage_publication,r.consumer
      ) proof WHERE b.coverage_publication IS NOT NULL`;
const discoveryTarget = "AND r.physical_target ~ 'discovery-g[1-9][0-9]*$'";
function discoveryPopulationStatement(attachment: string, base = statement) {
  return (
    base
      .replace(attachedCoverage, () => attachment)
      // The exact withdrawal attachment already joined this completed preparation
      // in the current statement. The matching root and tail checks below still run.
      .replace(
        coveragePreparation,
        (_, ordinary: string) => `SELECT o.partition_no,attached.registration,attached.bootstrap,
      attached.coverage_root AS root,attached.covered_generation AS generation,attached.definition,attached.consumer,
      4096 AS after_home,1 AS population_protocol,0 AS ack_protocol,attached.legacy_population_clock
      WHERE ${verifiedWithdrawal}
      UNION ALL
      (${ordinary.replace('/* semantic.preparation-fallback */', `AND NOT (${verifiedWithdrawal})`)})`,
      )
      // The withdrawal branch alone proves the original home, pending parent keys
      // and global fence. Extra compiler scope still needs its own pending check.
      .replace(
        'false AS withdrawal_verified,false AS pending_verified,NULL::integer AS tag_change_keys,',
        `${verifiedWithdrawal} AS withdrawal_verified,
      (${verifiedWithdrawal} AND attached.coverage_keys @> pending_scope.keys) IS TRUE AS pending_verified,
      attached.tag_change_keys,`,
      )
      .replace(
        '/* semantic.discovery-withdrawal-cost */',
        `-CASE WHEN withdrawal_verified THEN ${reusedWithdrawalPoints} ELSE 0 END
      +CASE WHEN book_withdrawals IS NULL THEN 0 ELSE ${DISCOVERY_BOOK_WITHDRAWAL_CURRENT_FIXED_KEYS}
      +coalesce(tag_change_keys,${DISCOVERY_BOOK_TAG_CHANGE_LIMIT}) END`,
      )
  );
}
// A START has no execution or retained children. Its current population checks and
// original durable enrollment still run together in the same statement.
function populationRoles(statement: string) {
  const start = statement.replace(
    /\/\* semantic\.own-window \*\/[\s\S]*?\/\* semantic\.end-own-window \*\//,
    `, checked AS MATERIALIZED (
       SELECT b.*,NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
         AND NOT EXISTS(SELECT 1 FROM heads) AS admitted,'[]'::jsonb AS page_children,
         0 AS own_homes,false AS own_book_baseline_lookup,false AS own_book_baseline_used,
    false AS own_book_head_lookup,0 AS own_book_heads_reused,0 AS own_subjects,0 AS own_births
       FROM binding b WHERE b.execution_id IS NULL AND EXISTS(SELECT 1 FROM population)
     )`,
  );
  return { start, final: statement };
}
const subjectRoles = populationRoles(withoutOriginal(subjectPopulation));
function discoveryRankFinal(operands: string, rankProof: string, final: string) {
  return final
    .replace('terminal_step uuid,terminal_root text)', `terminal_step uuid,terminal_root text,${operands})`)
    .replace(
      'pending_scope.keys AS pending_keys,',
      `pending_scope.keys AS pending_keys,
    ${rankProof}`,
    )
    .replace(
      "AND b.admitted AND b.execution_id IS NOT NULL AND pg.state='sealed'",
      "AND b.admitted AND b.book_rank_verified AND b.execution_id IS NOT NULL AND pg.state='sealed'",
    );
}
const stableBookRankOperands = 'rank_original jsonb,rank_seal_page uuid,rank_seal_transaction text';
const stableBookRankProof = `false AS book_rank_checked,
    (current_setting('transaction_isolation')='repeatable read'
      AND pg_current_xact_id_if_assigned()::text=i.rank_seal_transaction
      AND (pg.id,pg.tail,pg.state)=(i.rank_seal_page,i.execution_id,'sealed')
      AND pg.id=i.start_id AND b.snapshot_kind='pit'
      AND o.book_rank_copy_cut=i.rank_original
      AND (b.book_rank_predicate IS NOT NULL OR semantic.discovery_book_view_capture(coalesce(b.book_request_capture,d.capture)))) IS TRUE AS book_rank_verified,`;
function discoveryPopulationStatements() {
  return memoizedValue(discoveryPopulationStatements, () => {
    const discoveryWithdrawalProof = currentDiscoveryBookWithdrawalCoverage(
      'r.physical_target',
      't.incarnation',
      'b.read_definition',
      'b.coverage_publication',
      'r.consumer',
      'b.book_withdrawals',
      'b.coverage_generation',
      'p.epoch',
    );
    const discoveryAttachment = `SELECT proof.*,NULL::integer AS tag_change_keys,NULL::boolean AS legacy_population_clock
      ${mixedAttachment} AND b.book_withdrawals IS NULL
        ${discoveryTarget}
      UNION ALL
      SELECT proof.job,proof.bootstrap,proof.registration,proof.definition,proof.consumer,
        proof.generation,proof.covered_generation,proof.coverage_root,proof.coverage_keys,
        proof.tag_change_keys,proof.legacy_population_clock
      FROM (${discoveryWithdrawalProof}) proof WHERE b.coverage_publication IS NOT NULL AND b.book_withdrawals IS NOT NULL
        AND r.physical_target ~ 'discovery-g[1-9][0-9]*$'`;
    const discoveryRoles = populationRoles(discoveryPopulationStatement(discoveryAttachment));
    // A bracketed PIT's Book cut must hold in the snapshot authorizing disclosure.
    const discoveryPopulationFinal = discoveryRankFinal(
      'rank_original jsonb,rank_current jsonb',
      `(o.book_rank_copy_cut IS NOT NULL AND i.execution_id IS NOT NULL) AS book_rank_checked,
    CASE WHEN i.rank_original IS NOT NULL OR i.rank_current IS NOT NULL
      THEN (o.book_rank_copy_cut=i.rank_original
        AND (b.book_rank_predicate IS NOT NULL OR semantic.discovery_book_view_capture(coalesce(b.book_request_capture,d.capture)))
        AND (CASE WHEN i.rank_current->'scope'='true'::jsonb
          THEN search.discovery_book_rank_registered_cut(r.physical_target,t.incarnation,r.consumer,b.book_request_capture,o.book_rank_copy_cut->'demand',b.bootstrap)
          ELSE search.discovery_book_rank_copy_cut(r.physical_target,t.incarnation) END)=i.rank_current) IS TRUE
      WHEN o.book_rank_copy_cut IS NOT NULL AND i.execution_id IS NOT NULL
      THEN ((b.book_rank_predicate IS NOT NULL OR semantic.discovery_book_view_capture(coalesce(b.book_request_capture,d.capture)))
        AND (CASE WHEN o.book_rank_copy_cut->'scope'='true'::jsonb
          THEN search.discovery_book_rank_registered_cut(r.physical_target,t.incarnation,r.consumer,b.book_request_capture,o.book_rank_copy_cut->'demand',b.bootstrap)
          ELSE search.discovery_book_rank_copy_cut(r.physical_target,t.incarnation) END)=o.book_rank_copy_cut) IS TRUE
      ELSE true END AS book_rank_verified,`,
      discoveryRoles.final,
    );
    const originalDiscoveryFinal = discoveryPopulationStatement(discoveryAttachment, originalSubjectFinal());
    const stableBookPopulationFinal = discoveryRankFinal(
      stableBookRankOperands,
      stableBookRankProof,
      discoveryRoles.final,
    );
    return { discoveryRoles, discoveryPopulationFinal, originalDiscoveryFinal, stableBookPopulationFinal };
  });
}

const cleanDiscoveryPopulation = statement
  .replace(attachedCoverage, () => `SELECT proof.* ${mixedAttachment} ${discoveryTarget}`)
  .replace(
    "AND b.state='adopted'",
    "AND b.coverage_publication IS NOT NULL AND b.book_withdrawals IS NULL AND b.state='adopted'",
  );
const populationOriginal = /\/\* semantic\.population-original \*\/[\s\S]*?\/\* semantic\.end-population-original \*\//;
const populationPreparationBinding =
  /\/\* semantic\.population-preparation-binding \*\/[\s\S]*?\/\* semantic\.end-population-preparation-binding \*\//;
// The named settlement already checks the current view, preparation and
// physical tail. A Subject subscription can change the tail's live owner.
const namedDiscoveryPopulation = cleanDiscoveryPopulation
  .replace(
    mixedAttachment,
    `FROM semantic.discovery_book_original_binding(
        r.physical_target,t.incarnation,r.id,b.read_definition,b.coverage_publication
      ) proof WHERE b.book_request_capture IS NOT NULL`,
  )
  .replace(
    populationPreparationBinding,
    `AND b.book_request_capture IS NOT NULL AND o.observation='0:'||b.bootstrap::text
    AND attached.job=b.coverage_publication AND attached.generation>=b.coverage_generation
    AND b.coverage_generation>=attached.covered_generation
    AND CASE WHEN EXISTS (SELECT FROM core.subject_subscription_v1 WHERE bootstrap=attached.bootstrap)
      THEN EXISTS (SELECT FROM search.public_filter_original_home(o.partition_no,attached.registration,attached.bootstrap,4095)
        WHERE root=attached.coverage_root)
      ELSE true END`,
  );
const cleanDiscoveryStart = (population: string) =>
  populationRoles(
    population.replace(
      "AND b.state='adopted'",
      "AND b.bootstrap=$7::uuid AND b.snapshot_kind='pit' AND b.state='adopted'",
    ),
  ).start;
const cleanDiscoveryResumeStart = cleanDiscoveryStart(cleanDiscoveryPopulation);
const namedDiscoveryPageStart = `/* semantic.privacy-start */
  SELECT proof FROM semantic.start_named_discovery_book_page($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`;
const cleanStableBookPopulationFinal = discoveryRankFinal(
  stableBookRankOperands,
  stableBookRankProof,
  cleanDiscoveryPopulation,
);
const populationOwnerBinding =
  /\/\* semantic\.population-owner-binding \*\/[\s\S]*?\/\* semantic\.end-population-owner-binding \*\//;
// The settled original binds these owners on FINAL's snapshot. The named
// visitor still supplies its own bootstrap, observation, start and tail.
const namedBookOwnerBinding = `JOIN LATERAL semantic.discovery_book_original_binding(
    i.physical_target,i.incarnation,o.registration,b.read_definition,b.coverage_publication
  ) attached ON b.book_request_capture IS NOT NULL
  CROSS JOIN LATERAL (
    SELECT attached.registration AS id,attached.consumer,attached.registered_definition AS definition,
      i.physical_target,attached.generation AS coverage_generation
  ) r
  CROSS JOIN LATERAL (SELECT i.incarnation) t
  CROSS JOIN LATERAL (
    SELECT attached.release_digest,attached.capture,attached.dependency_keys,attached.coverage_keys
  ) d
  CROSS JOIN LATERAL (SELECT attached.source_id,attached.configuration,attached.owner_epoch,attached.route_digest) s
  CROSS JOIN LATERAL (SELECT attached.owner_epoch AS epoch) p`;
const namedStableBookPopulationFinal = discoveryRankFinal(
  stableBookRankOperands,
  stableBookRankProof,
  // Use the clock of the same preparation that proved the original tail.
  namedDiscoveryPopulation
    .replace('c.legacy_population_clock,', 'attached.legacy_population_clock,')
    .replace(populationOriginal, '')
    .replace(populationOwnerBinding, namedBookOwnerBinding)
    // The named binding already exposes attached.coverage_keys as d.coverage_keys.
    .replace("d.coverage_keys || coalesce(attached.coverage_keys,'{}'::text[])", 'd.coverage_keys')
    .replace(
      "AND r.state='active' AND r.consumer=i.consumer AND r.physical_target=i.physical_target AND t.incarnation=i.incarnation",
      'AND r.consumer=i.consumer',
    ),
);
export type NamedBookPagePlan = Readonly<{ reference: string; ceiling: number; work: string }>;
type CleanDiscoveryResume = Readonly<{
  pool: Pool;
  queried: string;
  bootstrap: string;
  namedOpening?: true;
  plan?: NamedBookPagePlan;
}>;
type OriginalOpening = Readonly<{ pool: Pool; bootstrap: string; observation: string; cut: string }>;
const originalOpenings = new WeakMap<PublicFilterConsumerContext, OriginalOpening>();

/** Search owns this private page context from capture through the first FINAL.
 * Neither a copied deadline nor an observed PIT is a receipt for its opening. */
export function retainOriginalOpening(context: PublicFilterConsumerContext, opening: OriginalOpening) {
  originalOpenings.set(context, opening);
}

const cleanDiscoveryResumes = new WeakMap<PublicFilterConsumerContext, CleanDiscoveryResume>();

/** The immutable Source cut selects a plan. START still reads current coverage on its own snapshot. */
export function retainCleanDiscoveryResume(context: PublicFilterConsumerContext, cut: CleanDiscoveryResume): void {
  cleanDiscoveryResumes.set(context, cut);
}

// START and FINAL share this request-local object. PostgreSQL still proves the exact
// immutable attachment and absence of withdrawal operands on FINAL's snapshot.
const cleanDiscoveryStarts = new WeakMap<
  PrivacyReductionStart,
  Readonly<{ pool: Pool; queried: string; named: boolean }>
>();
export const bookPopulationGenericPlans = "SET LOCAL plan_cache_mode = 'force_generic_plan'";

export function cleanBookPopulationStart(pool: Pool, queried: string, start: PrivacyReductionStart | null) {
  const opening = start && cleanDiscoveryStarts.get(start);
  return opening?.pool === pool && opening.queried === queried ? opening : undefined;
}
const handedOffAttachment = `SELECT proof.job,proof.bootstrap,proof.registration,proof.definition,proof.consumer,
       proof.generation,proof.covered_generation,proof.coverage_root,proof.coverage_keys,
       proof.tag_change_keys,proof.legacy_population_clock
     FROM jsonb_to_record($7::jsonb) proof(
       job uuid,bootstrap uuid,registration text,definition uuid,consumer text,generation bigint,
       covered_generation bigint,coverage_root text,coverage_keys text[],tag_change_keys integer,
       legacy_population_clock boolean,physical_target text,incarnation text,child_definition uuid,
       child_bootstrap uuid,observation text,child_generation bigint,child_consumer text,owner_epoch integer,
       book_withdrawals jsonb)
     WHERE (proof.physical_target,proof.incarnation,proof.child_definition,proof.child_bootstrap,
            proof.observation,proof.child_generation,proof.child_consumer,proof.owner_epoch,proof.job)=
           (r.physical_target,t.incarnation,b.read_definition,b.bootstrap,o.observation,
            b.coverage_generation,r.consumer,p.epoch,b.coverage_publication)
        AND proof.book_withdrawals IS NOT DISTINCT FROM b.book_withdrawals
        AND r.physical_target ~ 'discovery-g[1-9][0-9]*$'`;
function handedOffDiscoveryStart() {
  return memoizedValue(handedOffDiscoveryStart, () =>
    populationRoles(discoveryPopulationStatement(handedOffAttachment)).start.replace(
      'AND c.after_home=4096 AND c.population_protocol=1',
      'AND attached.job IS NOT NULL AND c.after_home=4096 AND c.population_protocol=1',
    ),
  );
}
type HandedOffStart = Readonly<{ client: PoolClient; pageId: string; proof: string }>;
type PopulationAccess = Pick<PublicFilterAccessBindingPort, 'requireDeadline' | 'classifyUnavailability'>;
// A sealed publication owns its coverage. The bootstrap constraint excludes a
// serving attachment when publication_job is set, and prepared cuts have no
// PIT withdrawals or own window. Keep the common binding and current probes.
const publicationStatement =
  statement
    .split('/* semantic.own-window */')[0]!
    .replace(
      attachedCoverage,
      `SELECT NULL::uuid AS job,NULL::uuid AS bootstrap,NULL::text AS registration,
        NULL::uuid AS definition,NULL::text AS consumer,NULL::bigint AS generation,
        NULL::bigint AS covered_generation,NULL::text AS coverage_root,NULL::text[] AS coverage_keys
      WHERE false`,
    )
    .replace(
      /\/\* semantic\.book-withdrawals \*\/[\s\S]*?\/\* semantic\.end-book-withdrawals \*\//,
      'AND scope.book_withdrawals IS NULL',
    ) +
  `\nSELECT b.*,EXISTS(SELECT 1 FROM pending) AS pending,EXISTS(SELECT 1 FROM fenced) AS fenced,
    coalesce((SELECT jsonb_agg(to_jsonb(h)) FROM heads h),'[]'::jsonb) AS heads,
    NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
      AND NOT EXISTS(SELECT 1 FROM heads) AS admitted,
    0 AS own_homes,false AS own_book_baseline_lookup,false AS own_book_baseline_used,
    false AS own_book_head_lookup,0 AS own_book_heads_reused,0 AS own_subjects,0 AS own_births,
    NULL::text AS inserted_start,NULL::text AS started_page,NULL::text AS finished_page,
    '[]'::jsonb AS page_children
  FROM binding b WHERE EXISTS (SELECT 1 FROM population)`;
// A historical publication may name a real, finished serving page. Its original
// lease has been released. Bind the complete seal AND this exact population start,
// then run the normal child, window, owner and current privacy checks.
const publishedPageStatement = statement
  .replace(
    "AND b.snapshot_kind='prepared' AND e.page_id IS NULL AND e.consumer_window IS NULL",
    `AND b.snapshot_kind='prepared' AND e.page_id=pg.id AND e.consumer_window IS NOT NULL
      AND (st.id,st.registration,st.observation,st.bootstrap,st.read_definition,st.consumer,st.covered_generation,st.owner_epoch)=
          (pg.id,o.registration,o.observation,b.bootstrap,b.read_definition,r.consumer,b.coverage_generation,p.epoch)`,
  )
  .replace('AND f.token IS NOT NULL', "AND i.publication_job IS NOT NULL AND pg.state='finished'")
  // A changed head is reported separately. The historical reader still needs
  // every original child to verify the finished page before it can report it.
  .replace(/children AS MATERIALIZED \([\s\S]*?\), decoded AS MATERIALIZED/, (children) =>
    children.replaceAll(' AND NOT EXISTS(SELECT 1 FROM heads)', ''),
  );
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function nativePopulationStartId(locator: string): string {
  if (!locator.startsWith('population:') || !uuid.test(locator.slice(11)))
    throw new TypeError('Invalid native population start');
  return locator.slice(11);
}
type Cost = { -readonly [K in keyof PublicFilterCost]: PublicFilterCost[K] } & {
  statements: number;
  rows: number;
  bytes: number;
};
type Head = {
  scope?: 'returned_subject';
  phase: 'pending' | 'changed';
  source_home: number;
  source_epoch: number;
  current_epoch: number | null;
  position: string | null;
  population_fenced: boolean | null;
};
export type PopulationRequest = Extract<PrivacyReductionObservationRequest, { kind: 'population' }>;
export type PopulationBinding = {
  slot: number;
  observation: string;
  registration: string;
  queried: string;
  covered: string;
  consumer: string;
  definition: string;
  bootstrap: string;
  read_definition: string;
  bootstrap_consumer: string;
  snapshot_kind: string;
  book_withdrawals: unknown;
  covered_generation: string;
  source_id: string;
  configuration: string;
  owner_epoch: number;
  release_digest: string;
  capture: string;
  book_request_capture?: string | null;
  dependency_keys: PublicFilterDependencyKey[];
  coverage_keys: string[];
  start_generation: string | null;
  page_id: string | null;
  page_state: string | null;
  page_rounds: number | null;
  page_charged: number | null;
  page_ceiling: number | null;
  page_tail: string | null;
  tail_consumed: number | null;
  boundary: string | null;
  boundary_consumed: number | null;
  boundary_window: string | null;
  page_children: {
    id: string;
    execution: string;
    consumer_window: string | null;
    page_ordinal: number | null;
    page_parent: string | null;
    page_consumed: number | null;
    page_size: number | null;
    page_raw: number | null;
    page_status: string | null;
  }[];
};
type Row = PopulationBinding & {
  coverage_bootstrap?: string;
  coverage_registration?: string;
  coverage_generation: string;
  incarnation: string;
  coverage_root: string;
  route_digest: string;
  execution: string | null;
  consumer_window: string | null;
  start_id: string | null;
  start_deadline: string | null;
  pending: boolean;
  fenced: boolean;
  withdrawal_verified: boolean;
  pending_verified: boolean;
  pending_keys: string[];
  book_rank_checked?: boolean;
  book_rank_verified?: boolean;
  tag_change_keys: number | null;
  admitted: boolean;
  inserted_start: string | null;
  started_page: string | null;
  finished_page: string | null;
  stock_retained?: boolean;
  heads: Head[];
  moved_subject?: Head | null;
  own_homes: number;
  own_book_baseline_lookup: boolean;
  own_book_baseline_used: boolean;
  own_book_head_lookup: boolean;
  own_book_heads_reused: number;
  own_subjects: number;
  own_births: number;
  own_copies?: number;
};
export type PopulationProof = Pick<Row, 'pending' | 'fenced' | 'heads'>;
export type PopulationCost = Cost;
type PublicationPopulation = Readonly<{
  job: string;
  bootstrap: string;
  terminal: Readonly<{ step: string; root: string }>;
}>;

function validBindings(
  row: PopulationBinding,
  request: Extract<PrivacyReductionObservationRequest, { kind: 'population' }>,
  search: PublicFilterSearchBindingPort,
  completed?: Row,
  publication?: PublicationPopulation,
) {
  const q = request.queried;
  const retained = search.decodeState<{ digest: string; data: CustodyRetainedDefinition }>(row.definition);
  const definition = retained.data;
  const capture = search.decodeState<PublicCanonicalCaptureInput>(row.capture);
  const requestCapture =
    row.book_request_capture == null
      ? capture
      : search.decodeState<PublicCanonicalCaptureInput>(row.book_request_capture);
  const discovery = 'representation' in capture;
  search.catalogue(q.consumer, discovery);
  const covered = search.decodeState<{ observation: string }>(row.covered);
  const expectedKeys = [
    ...publicFilterCoverageKeys(
      row.dependency_keys,
      'catalogueCoverage' in capture && capture.catalogueCoverage === true,
    ),
    ...('representation' in capture ? [PUBLIC_FILTER_ACCOUNT_DOMAIN] : []),
  ].sort();
  if (
    !hasPublicFilterMeaningShape(definition.meaning) ||
    (!('authority' in definition.meaning.release) && Object.keys(definition.meaning.release.types).length === 0) ||
    retained.digest !== createHash('sha256').update(search.encodeState(definition)).digest('hex') ||
    definition.readDefinition !== row.read_definition ||
    !isDeepStrictEqual(definition.source, {
      id: row.source_id,
      partition: 0,
      epoch: row.owner_epoch,
      configuration: row.configuration,
    }) ||
    definition.meaning.digest !== row.release_digest ||
    !isDeepStrictEqual(definition.capture, capture) ||
    (row.book_request_capture != null && (!discovery || !('representation' in requestCapture))) ||
    !isDeepStrictEqual(definition.dependencyKeys, row.dependency_keys) ||
    !isDeepStrictEqual(expectedKeys, row.coverage_keys) ||
    !isDeepStrictEqual(search.decodeState(row.bootstrap_consumer), q.consumer) ||
    covered.observation !== `0:${row.bootstrap}` ||
    (row.book_withdrawals !== null &&
      (q.snapshot.kind !== 'pit' ||
        (discovery
          ? !Array.isArray(row.book_withdrawals) ||
            row.book_withdrawals.length !== 1 ||
            row.book_withdrawals[0]?.family !== 'discovery-book'
          : !('bookTypeList' in capture) || capture.bookTypeList !== true))) ||
    row.snapshot_kind !== q.snapshot.kind ||
    row.queried !== search.encodeState(q) ||
    row.consumer !== search.encodeConsumer(q.consumer) ||
    q.consumer.meaningDigest !== row.release_digest ||
    q.consumer.readDefinition !== row.read_definition
  )
    return false;
  if ('facetPopulation' in capture) {
    // Count-free statement facets have no hit window. Their own rows are the
    // checked contributors and item targets, including the extra value.
    if (
      publication ||
      discovery ||
      q.snapshot.kind !== 'prepared' ||
      row.page_id !== null ||
      !capture.facetPopulation ||
      !row.dependency_keys.some((key) => key.kind === 'property' && key.property === capture.facetPopulation)
    )
      return false;
    if (request.start === null) return true;
    if (!completed || completed.execution === null || completed.consumer_window !== null) return false;
    const execution = search.decodeState<CustodyExecution>(completed.execution);
    return (
      execution.id === request.execution &&
      execution.facetPopulation === capture.facetPopulation &&
      isDeepStrictEqual(execution.start, request.start) &&
      Array.isArray(execution.ownRows) &&
      (capture.sort === 'name'
        ? execution.ownRows.length <= 42 && execution.ownRows.length % 2 === 0
        : execution.ownRows.length <= 21) &&
      execution.ownRows.every(
        (row, index) =>
          !row.metadataKind &&
          uuid.test(row.original) &&
          uuid.test(row.terminal) &&
          ((capture.sort === 'name' && index % 2 === 1) || row.terminal === row.original),
      )
    );
  }
  if (publication && request.start?.observation === `0:${publication.bootstrap}`) {
    if (!completed || completed.execution === null || completed.consumer_window !== null || row.page_id !== null)
      return false;
    const execution = search.decodeState<CustodyExecution>(completed.execution);
    return (
      execution.id === request.execution &&
      isDeepStrictEqual(execution.start, request.start) &&
      Array.isArray(execution.ownRows) &&
      execution.ownRows.length === 0
    );
  }
  if (request.start !== null) {
    // Known relevant change is already sufficient to block; no own/child scan
    // is dispatched after this indexed fail-fast result.
    if (!publication && completed?.heads.length) return true;
    if (row.page_id !== null) {
      if (
        row.page_children.length !== row.page_rounds ||
        row.page_children.length < 1 ||
        row.page_children.length > 3 ||
        row.page_id !== nativePopulationStartId(request.start.observation) ||
        row.page_tail !== request.execution ||
        (row.page_state === 'sealed'
          ? completed !== undefined && completed.finished_page !== row.page_id
          : row.page_state !== 'finished')
      )
        return false;
      let parent = row.boundary;
      let previous = row.boundary_window === null ? null : search.decodeState<NativeWindow>(row.boundary_window);
      let charged = 0;
      for (const [index, child] of row.page_children.entries()) {
        if (
          !child.consumer_window ||
          child.page_ordinal !== index + 1 ||
          child.page_status !== 'complete' ||
          child.page_parent !== parent ||
          child.page_consumed === null ||
          child.page_size === null
        )
          return false;
        const execution = search.decodeState<CustodyExecution>(child.execution);
        const window = search.decodeState<NativeWindow>(child.consumer_window);
        const consumed = child.page_consumed;
        if (
          !validWindow(execution, window, request.start, 'representation' in capture) ||
          execution.id !== child.id ||
          window.parent !== parent ||
          consumed < 0 ||
          consumed > (previous?.raw.length ?? 0) ||
          window.rounds !== index + 1 ||
          window.raw.length > child.page_size ||
          window.raw.length !== child.page_raw ||
          window.consumed !== (previous?.consumed ?? 0) + consumed ||
          (index === 0 && consumed !== row.boundary_consumed) ||
          !isDeepStrictEqual(
            window.before,
            previous === null
              ? requestCapture.after
              : consumed === 0
                ? previous.before
                : previous.raw[consumed - 1]!.sort,
          )
        )
          return false;
        charged += window.raw.length;
        if (window.charged !== charged) return false;
        parent = child.id;
        previous = window;
      }
      return (
        parent === request.execution &&
        charged === row.page_charged &&
        charged <= row.page_ceiling! &&
        row.tail_consumed !== null &&
        row.tail_consumed >= 0 &&
        row.tail_consumed <= previous!.raw.length
      );
    }
    if (!completed || completed.execution === null || completed.consumer_window === null) return false;
    const execution = search.decodeState<CustodyExecution>(completed.execution);
    const window = search.decodeState<NativeWindow>(completed.consumer_window);
    if (
      execution.id !== request.execution ||
      !validWindow(execution, window, request.start, 'representation' in capture) ||
      !Number.isInteger(window.rounds) ||
      window.rounds < 1 ||
      window.rounds > 3
    )
      return false;
  }
  return true;
}

type NativeWindow = {
  raw: (
    | { id: string; sort: unknown }
    | { key: { id: string; owner: string; kind: string; route: number }; sort: unknown }
  )[];
  parent: string | null;
  consumed: number;
  before: unknown;
  rounds: number;
  charged: number;
};
function validWindow(execution: CustodyExecution, window: NativeWindow, start: PrivacyReductionStart, mixed: boolean) {
  return (
    isDeepStrictEqual(execution.start, start) &&
    Array.isArray(window.raw) &&
    window.raw.length <= 200 &&
    Array.isArray(execution.ownRows) &&
    execution.ownRows.length === window.raw.length &&
    execution.ownRows.every((own, index) => {
      const raw = window.raw[index]!;
      if (!uuid.test(own.original) || !uuid.test(own.terminal)) return false;
      if (!('key' in raw)) return !mixed && !own.metadataKind && raw.id === own.original;
      const key = raw.key;
      if (!mixed || key.id !== own.original) return false;
      if (key.owner === 'semantic') return own.metadataKind === undefined;
      if (own.terminal !== own.original) return false;
      if (key.owner === 'accounts') return key.kind === 'account' && own.metadataKind === undefined;
      return (
        own.metadataKind === key.kind &&
        routeOf(key.id) === key.route &&
        ((key.owner === 'commerce' && key.kind === 'collection') ||
          (key.owner === 'content' && (key.kind === 'review' || key.kind === 'realm' || key.kind === 'template')))
      );
    })
  );
}

// The statement path independently probes the eleven custody, Source, coverage,
// execution and START rows, two release authorities, the subscription exclusion,
// pending, fenced and behind controls and both ordered change indexes. Its own
// homes use direct baselines. The generic role also admits receiver publications.
const STATEMENT_FINAL_POINTS = 11 + 2 + 1 + 3 + 2;
function reservePopulationRole(final: boolean, statement = false): Cost {
  return {
    inputKeys: 64,
    candidates: 0,
    accessPoints: 0,
    dependencyPoints: statement ? STATEMENT_FINAL_POINTS : 32,
    engineSearches: 0,
    engineIteratorSteps: 0,
    outputSlots: 0,
    resultWrites: final ? 0 : 1,
    frontierWrites: 0,
    statements: 0,
    rows: 32,
    bytes: 0,
  };
}

function populationResult(
  row: Row,
  request: PopulationRequest,
  cost: Cost,
  start: string | null,
  pageId: string | null,
  search: PublicFilterSearchBindingPort,
  publication?: PublicationPopulation,
  handedOff = false,
  independentStatement = false,
): PrivacyReductionObservation {
  const withdrawals = row.slot === 0 && Array.isArray(row.book_withdrawals) ? row.book_withdrawals.length : 0;
  const genericWithdrawals = row.withdrawal_verified ? 0 : withdrawals;
  // A moved facet support comes from the charged own-home and subject
  // lookups below. It needs no further filter-key or change-index seek.
  const headsRead = row.slot === 0 ? row.heads.filter((h) => h.scope !== 'returned_subject').length : 0;
  if (row.book_rank_checked) {
    cost.inputKeys += DISCOVERY_BOOK_RANK_CUT_KEYS;
    cost.dependencyPoints += DISCOVERY_BOOK_RANK_CUT_KEYS;
    cost.rows += DISCOVERY_BOOK_RANK_CUT_KEYS;
  }
  if (row.withdrawal_verified) {
    // Reuse the attached preparation and the same active partition-zero owner.
    cost.inputKeys -= reusedWithdrawalPoints;
    cost.dependencyPoints -= reusedWithdrawalPoints;
    cost.rows -= reusedWithdrawalPoints;
  }
  cost.inputKeys += 4 * genericWithdrawals + 4 * row.own_births;
  cost.dependencyPoints += 3 * genericWithdrawals + 2 * row.own_births;
  cost.rows += 3 * genericWithdrawals + 2 * row.own_births;
  if (row.own_copies) {
    // Store, restore generation, bootstrap and activation. Each distinct newer
    // key also costs the log, command, home, Subject, redirect, gate and writer.
    cost.inputKeys += 5 + 14 * row.own_copies;
    cost.dependencyPoints += 4 + 7 * row.own_copies;
    cost.rows += 4 + 7 * row.own_copies;
  }
  const receiverHomes =
    !independentStatement &&
    row.own_homes > 0 &&
    !/discovery-g[1-9][0-9]*$/.test(request.queried.consumer.physicalTarget);
  const sharedBaseline = row.own_book_baseline_used ? row.own_homes : 0;
  // The live comparison addresses four Source lanes, the restore row and the database identity.
  const bookProofPoints = (row.own_book_baseline_lookup ? 2 : 0) + (row.own_book_head_lookup ? 6 : 0);
  const homePoints = independentStatement
    ? 2 * row.own_homes
    : 2 * row.own_homes - sharedBaseline - row.own_book_heads_reused + bookProofPoints;
  const homeKeys = receiverHomes ? 12 + 3 * row.own_homes : row.own_homes ? 3 + homePoints : bookProofPoints;
  // Only a verified withdrawal can cover the complete pending probe. The
  // child's immutable coverage_keys still bind its own compiled definition.
  cost.inputKeys += (row.pending_verified ? 0 : row.pending_keys.length) + homeKeys + 2 * row.own_subjects;
  // The baseline stores 4,096 pairs of int4 epoch and int8 position.
  if (row.own_book_baseline_used) cost.bytes += 4096 * 12;
  if (row.own_book_head_lookup) cost.bytes += 2 * 2048;
  const ownerPoints = homePoints + (receiverHomes ? 6 : 0) + row.own_subjects;
  cost.dependencyPoints += 2 * headsRead + ownerPoints;
  cost.rows += 2 * headsRead + ownerPoints;
  const final = request.start !== null;
  // A moved row still needs the full child and window checks in validBindings.
  // Keep it out of the indexed change path that deliberately skips those reads.
  const changes = row.moved_subject && !row.heads.length ? [row.moved_subject] : row.heads;
  const valid =
    cost.bytes <= 4 * 1024 * 1024 &&
    validBindings(row, request, search, row, publication) &&
    (!handedOff || row.book_withdrawals === null || row.withdrawal_verified) &&
    row.book_rank_verified !== false &&
    !row.pending &&
    !row.fenced &&
    !changes.some(
      (head) =>
        head.current_epoch === null ||
        head.position === null ||
        head.population_fenced ||
        head.current_epoch !== head.source_epoch,
    );
  // A START cannot be created over an invalidated cut. Tell the owning
  // statement builder when this particular observation must be retired.
  // A receiver behind on its first enrollment has no new generation. After
  // a relevant edit, the indexed behind check can hide the changed head
  // until ACK. The original cannot acknowledge that edit from an old page.
  if (
    valid &&
    !final &&
    !publication &&
    request.queried.snapshot.kind === 'prepared' &&
    cost.inputKeys <= 1000 &&
    (row.heads.some((head) => head.phase === 'changed') ||
      (row.heads.some((head) => head.phase === 'pending') &&
        row.coverage_registration === row.registration &&
        row.coverage_bootstrap === row.bootstrap &&
        BigInt(row.coverage_generation) > BigInt(row.covered_generation)))
  ) {
    const capture = search.decodeState<PublicCanonicalCaptureInput>(row.capture);
    if ('facetPopulation' in capture && capture.facetPopulation)
      return {
        status: 'unready',
        reason: 'dependency_pending',
        cost,
        changedFacet: { observation: request.queried.snapshot.observation, property: capture.facetPopulation },
      };
  }
  const admissible =
    valid &&
    (changes.length > 0
      ? final
      : row.admitted && (final || (row.inserted_start === start && (pageId === null || row.started_page === pageId))));
  if (!handedOff && withdrawals > 0 && /discovery-g[1-9][0-9]*$/.test(request.queried.consumer.physicalTarget)) {
    // Conflicts can return a head for recovery even after the tag proof ran.
    // Only an admitted role with its exact current proof settles the suffix.
    const actual = discoveryBookWithdrawalCurrentKeys(
      admissible && row.withdrawal_verified && row.admitted && row.heads.length === 0 ? row.tag_change_keys : null,
    );
    chargeDiscoveryBookWithdrawalRead(cost, cost.inputKeys + actual <= 1000 ? actual : undefined);
  }
  if (cost.inputKeys > 1000 || !admissible) return { status: 'unready', reason: 'metadata_missing', cost };
  const heads = changes.map((head) => ({
    phase: head.phase,
    scope: head.scope ?? ('filter_or_order' as const),
    head: { partition: head.source_home, epoch: head.current_epoch!, position: BigInt(head.position!) },
  }));
  return {
    status: 'observed',
    coverage: 'all_native_homes',
    start: publication ? request.start! : { observation: `population:${start}` },
    routingComplete: true,
    unacknowledged: heads.filter((head) => head.phase === 'pending').map((head) => head.head),
    changed: heads.filter((head) => head.phase === 'changed').map((head) => head.head),
    blocking: heads,
    cost,
  };
}

function chargeDiscoveryBookWithdrawalRead(cost: Cost, points = DISCOVERY_BOOK_WITHDRAWAL_CURRENT_KEYS) {
  cost.inputKeys += points;
  cost.dependencyPoints += points;
  cost.rows += points;
}

type StatementBinding = Readonly<{
  bootstrap: string;
  definition: string;
  capture: string;
}>;
const statementSupport = new WeakMap<
  PopulationRequest['queried'],
  {
    pool: Pool;
    routeDigest: string;
    context: PublicFilterConsumerContext;
    start: string;
    execution: string;
    declaration: CustodyRetainedDefinition;
    binding: StatementBinding;
    search: PublicFilterSearchBindingPort;
    access: PopulationAccess;
  }
>();

/** A successful observation of the original empty execution identifies the
 * independent plan. The support FINAL re-reads every binding and control. No
 * provisional observation or earlier permission can certify a value page. */
export async function readStatementSupportFinal(pool: Pool, routeKey: Uint8Array, request: PopulationRequest) {
  const original = statementSupport.get(request.queried);
  if (
    !original ||
    original.pool !== pool ||
    original.context !== request.context ||
    original.start !== request.start?.observation ||
    request.execution === original.execution ||
    createHash('sha256').update(routeKey).digest('hex') !== original.routeDigest
  )
    return;
  statementSupport.delete(request.queried);
  const [observed] = await readPopulations(
    pool,
    routeKey,
    [request],
    original.search,
    original.access,
    undefined,
    false,
    undefined,
    original.binding,
  );
  return { definition: original.declaration, observed: observed! };
}

/** Each role reads its own current snapshot. Grouped Book pages bind every
 * original plan before sharing publication and keyed owner probes.
 */
async function readPopulations(
  pool: Pool,
  routeKey: Uint8Array,
  requests: readonly PopulationRequest[],
  search: PublicFilterSearchBindingPort,
  access: PopulationAccess,
  publication?: PublicationPopulation,
  bookPage = true,
  handedOff?: HandedOffStart,
  facet?: StatementBinding,
): Promise<PrivacyReductionObservation[]> {
  if (!requests.length || requests.length > MAX_PAGE_READS) throw new RangeError('Invalid population page width');
  const final = requests[0]!.start !== null;
  const maintenanceStart =
    publication !== undefined && requests[0]!.start?.observation === `0:${publication.bootstrap}`;
  const costs = requests.map((request) => reservePopulationRole(request.start !== null, !!facet));
  const unready = () =>
    costs.map((cost) => ({ status: 'unready' as const, reason: 'metadata_missing' as const, cost }));
  let dispatched = false;
  let accounted = false;
  let deadlineSelected = false;
  const deadline = Math.min(...requests.map((request) => request.context.deadline));
  const requireDeadline = () => {
    try {
      access.requireDeadline(deadline);
    } catch (error) {
      deadlineSelected = true;
      throw error;
    }
  };
  try {
    requireDeadline();
    if (publication && bookPage) return unready();
    const admitted = requests.map((request) => structuredClone(request));
    const joined =
      handedOff?.client ?? (publication ? undefined : search.coverageRoleClient?.(requests[0]!.context, pool));
    let rankRetention: BookRankStableSeal['retention'];
    const members = admitted.map((request, slot) => {
      const q = request.queried;
      if (
        !Number.isSafeInteger(request.context.deadline) ||
        (request.start !== null) !== final ||
        (final ? typeof request.execution !== 'string' || !request.execution : request.execution !== undefined) ||
        !q ||
        !/^0:/.test(q.snapshot.observation)
      )
        throw new TypeError('Invalid native population role');
      if (
        publication &&
        (request.start === null ||
          q.snapshot.kind !== 'prepared' ||
          q.snapshot.build !== `0:${publication.bootstrap}` ||
          !uuid.test(publication.job) ||
          !uuid.test(publication.bootstrap) ||
          !uuid.test(publication.terminal.step) ||
          !/^[0-9a-f]{64}$/.test(publication.terminal.root))
      )
        throw new TypeError('Invalid publication population');
      const pageId = final ? null : (handedOff?.pageId ?? search.coverageStart(requests[slot]!.context));
      if (bookPage && (q.snapshot.kind !== 'pit' || (!final && pageId === null)))
        throw new TypeError('A composed population requires native pages');
      const start = maintenanceStart
        ? null
        : final
          ? nativePopulationStartId(request.start!.observation)
          : (pageId ?? randomUUID());
      if (pageId !== null || final) costs[slot]!.resultWrites++;
      const rank =
        final && !publication && !bookPage && request.execution !== undefined
          ? search.bookRankFinalCuts?.(requests[slot]!.context, q, request.execution)
          : undefined;
      const seal =
        !rank &&
        !bookPage &&
        final &&
        joined &&
        !publication &&
        q.snapshot.kind === 'pit' &&
        request.execution !== undefined
          ? search.bookRankStableSeal?.(requests[slot]!.context, pool, joined, q, request.execution)
          : undefined;
      const stable = seal?.page === start ? seal : undefined;
      if (stable) rankRetention = stable.retention;
      return {
        slot,
        observation: q.snapshot.observation,
        queried: search.encodeState(q),
        consumer: search.encodeConsumer(q.consumer),
        physical_target: q.consumer.physicalTarget,
        incarnation: q.consumer.incarnation,
        execution_id: request.execution ?? null,
        start_id: start,
        deadline: request.context.deadline,
        page_id: pageId,
        publication_job: publication?.job,
        publication_bootstrap: publication?.bootstrap,
        terminal_step: publication?.terminal.step,
        terminal_root: publication?.terminal.root,
        rank_original: rank?.original ?? stable?.cut,
        rank_current: rank?.current,
        rank_seal_page: stable?.page,
        rank_seal_transaction: stable?.transaction,
      };
    });
    if (
      new Set(members.map((m) => m.observation)).size !== members.length ||
      new Set(members.map((m) => m.start_id)).size !== members.length
    )
      return unready();
    const member = members[0]!;
    const discovery = /discovery-g[1-9][0-9]*$/.test(member.physical_target);
    // A direct Book list uses the page envelope even for a single FINAL.
    // A composed group always keeps its own shared binding and cost controls.
    const candidate =
      final &&
      members.length === 1 &&
      !publication &&
      !facet &&
      member.rank_original === undefined &&
      member.rank_seal_transaction === undefined &&
      (discovery ? joined && !bookPage : bookPage)
        ? originalOpenings.get(requests[0]!.context)
        : undefined;
    const receipt = candidate?.pool === pool && candidate.observation === member.observation ? candidate : undefined;
    if (receipt) originalOpenings.delete(requests[0]!.context);
    if (bookPage && !receipt) {
      for (const cost of costs) {
        cost.inputKeys = cost.dependencyPoints = cost.rows = cost.resultWrites = 0;
      }
      dispatched = true;
      const observations = await withRequestDeadline(deadline, () =>
        withBoundedReadConnection(
          pool,
          deadline,
          (client) =>
            readBookRole(
              client,
              admitted,
              members,
              costs,
              createHash('sha256').update(routeKey).digest('hex'),
              deadline,
              search,
              (row, request) => validBindings(row, request, search),
            ),
          { isUncertainSettledQueryError: () => true },
        ),
      );
      accounted = true;
      requireDeadline();
      return observations;
    }
    // The publication seal binds one prepared execution with no page or window.
    // validBindings still decodes it and demands the exact start and empty own rows.
    const resume =
      discovery && !final && !handedOff && !publication && joined && member.page_id !== null
        ? cleanDiscoveryResumes.get(requests[0]!.context)
        : undefined;
    const cleanResume = resume?.pool === pool && resume.queried === member.queried ? resume : undefined;
    if (cleanResume) cleanDiscoveryResumes.delete(requests[0]!.context);
    const namedStart = cleanResume?.namedOpening === true;
    const stableBook = discovery && member.rank_seal_transaction !== undefined;
    const start = requests[0]!.start;
    const opening = stableBook ? cleanBookPopulationStart(pool, member.queried, start) : undefined;
    const cleanStableBook = opening !== undefined;
    const namedStableBook = opening?.named === true;
    const role = final ? 'final' : 'start';
    const sql = (
      cleanResume
        ? namedStart
          ? namedDiscoveryPageStart
          : cleanDiscoveryResumeStart
        : handedOff
          ? handedOffDiscoveryStart()
          : publication
            ? maintenanceStart
              ? publicationStatement
              : publishedPageStatement
            : discovery
              ? final
                ? stableBook
                  ? cleanStableBook
                    ? namedStableBook
                      ? namedStableBookPopulationFinal
                      : cleanStableBookPopulationFinal
                    : discoveryPopulationStatements().stableBookPopulationFinal
                  : receipt
                    ? discoveryPopulationStatements().originalDiscoveryFinal
                    : discoveryPopulationStatements().discoveryPopulationFinal
                : discoveryPopulationStatements().discoveryRoles.start
              : receipt
                ? originalSubjectFinal()
                : subjectRoles[role]
    ).replace('semantic.privacy-role', `semantic.privacy-${role}`);
    const values = [
      JSON.stringify(members),
      Date.now(),
      createHash('sha256').update(routeKey).digest('hex'),
      [...PUBLIC_FILTER_CATALOGUE_TEXT_KEYS],
      members.length,
      MAX_PAGE_COST,
      ...(receipt ? [receipt.cut, receipt.bootstrap] : []),
      ...(handedOff ? [handedOff.proof] : cleanResume ? [cleanResume.bootstrap] : []),
      ...(namedStart
        ? [cleanResume.plan?.reference ?? null, cleanResume.plan?.ceiling ?? null, cleanResume.plan?.work ?? null]
        : []),
    ];
    const retention = namedStableBook ? rankRetention : undefined;
    if (
      facet &&
      (discovery ||
        joined ||
        publication ||
        !final ||
        !member.execution_id ||
        !member.start_id ||
        member.page_id !== null ||
        admitted[0]!.queried.snapshot.kind !== 'prepared')
    )
      return unready();
    const composed = facet
      ? {
          text: facetFinal.sql,
          values: nativeQueryValues(facetFinal, {
            ...facet,
            text_keys: [...PUBLIC_FILTER_CATALOGUE_TEXT_KEYS],
            execution: member.execution_id!,
            start_id: member.start_id!,
            observation: member.observation,
            queried: member.queried,
            now_ms: BigInt(Date.now()),
            consumer: member.consumer,
            physical_target: member.physical_target,
            incarnation: member.incarnation,
            route_digest: createHash('sha256').update(routeKey).digest('hex'),
          }),
        }
      : retention?.statement(sql, values);
    const shared = costs[0]!;
    // A miss can follow all eight property checks. Keep the reservation on
    // refusal and settle only against the immutable definition we observed.
    const reserveProperties = !discovery && !publication && !facet && !receipt;
    if (reserveProperties) {
      shared.inputKeys += CATALOGUE_PROPERTY_PROOF_POINTS;
      shared.dependencyPoints += CATALOGUE_PROPERTY_PROOF_POINTS;
      shared.rows += CATALOGUE_PROPERTY_PROOF_POINTS;
    }
    shared.statements++;
    if (composed && !facet) shared.resultWrites++;
    shared.bytes = Buffer.byteLength(composed?.text ?? sql) + search.encodedStateByteLength(composed?.values ?? values);
    dispatched = true;
    const query = {
      name: facet
        ? 'semantic_privacy_facet_final_v2'
        : cleanResume
          ? namedStart
            ? 'semantic_privacy_discovery_named_opening_start_v3'
            : 'semantic_privacy_discovery_clean_resume_start_v1'
          : handedOff
            ? 'semantic_privacy_discovery_handed_off_start_v2'
            : publication
              ? maintenanceStart
                ? 'semantic_privacy_publication_final_v3'
                : 'semantic_privacy_published_page_final_v2'
              : discovery
                ? stableBook
                  ? cleanStableBook
                    ? namedStableBook
                      ? composed
                        ? 'semantic_privacy_discovery_named_book_retained_final_v1'
                        : 'semantic_privacy_discovery_named_book_final_v4'
                      : 'semantic_privacy_discovery_clean_book_final_v1'
                    : 'semantic_privacy_discovery_stable_book_final_v2'
                  : receipt
                    ? 'semantic_privacy_discovery_original_final_v1'
                    : `semantic_privacy_discovery_${role}_v${final ? 16 : 11}`
                : receipt
                  ? 'semantic_privacy_subject_original_final_v1'
                  : `semantic_privacy_subjects_${role}_v${final ? 6 : 4}`,
      text: composed?.text ?? sql,
      values: composed?.values ?? values,
      query_timeout: Math.max(1, deadline - Date.now()),
    };
    // A linked role stays on its native transaction. Other roles read current owner state.
    const rows = await withRequestDeadline(deadline, async () => {
      if (!joined)
        return withBoundedReadConnection(pool, deadline, async (client) => (await client.query<Row>(query)).rows, {
          isUncertainSettledQueryError: () => true,
        });
      if (cleanStableBook && !search.coverageRoleGenericPlans?.(requests[0]!.context, pool, joined)) {
        // A clean Book role has the same keyed proof for each retained window.
        // Reuse the named statement's generic plan within the closing transaction.
        const settings = {
          text: bookPopulationGenericPlans,
          query_timeout: Math.max(1, deadline - Date.now()),
        };
        shared.statements++;
        shared.bytes += Buffer.byteLength(settings.text);
        await joined.query(settings);
        query.query_timeout = Math.max(1, deadline - Date.now());
      }
      if (namedStart) {
        const result = await joined.query<{ proof: Row }>(query);
        return result.rows.map(({ proof }) => proof);
      }
      return (await joined.query<Row>(query)).rows;
    });
    shared.bytes += search.encodedStateByteLength(rows);
    if (!rows.length) {
      if (!handedOff && !publication && discovery && !cleanResume) chargeDiscoveryBookWithdrawalRead(shared);
      accounted = true;
      requireDeadline();
      return unready();
    }
    if (rows.length !== 1 || rows[0]!.slot !== 0) throw new TypeError('Incomplete native population binding');
    if (reserveProperties) {
      const row = rows[0]!;
      const points = row.coverage_bootstrap !== row.bootstrap ? cataloguePropertyProofPoints(row.dependency_keys) : 0;
      const unused = CATALOGUE_PROPERTY_PROOF_POINTS - points;
      shared.inputKeys -= unused;
      shared.dependencyPoints -= unused;
      shared.rows -= unused;
    }
    const observations = rows.map((row, slot) => {
      const member = members[slot]!;
      const observed = populationResult(
        row,
        admitted[slot]!,
        costs[slot]!,
        member.start_id,
        member.page_id,
        search,
        publication,
        !!handedOff,
        !!facet,
      );
      const request = requests[slot]!;
      if (
        !facet &&
        !publication &&
        !discovery &&
        request.start !== null &&
        observed.status === 'observed' &&
        !observed.blocking.length &&
        request.queried.snapshot.kind === 'prepared' &&
        row.page_id === null &&
        row.coverage_bootstrap === row.bootstrap &&
        row.execution !== null
      ) {
        const execution = search.decodeState<CustodyExecution>(row.execution);
        if (execution.facetPopulation && !execution.ownRows.length)
          statementSupport.set(request.queried, {
            pool,
            search,
            access,
            context: request.context,
            routeDigest: row.route_digest,
            start: request.start.observation,
            execution: request.execution,
            declaration: search.decodeState<{ data: CustodyRetainedDefinition }>(row.definition).data,
            binding: { bootstrap: row.bootstrap, definition: row.definition, capture: row.capture },
          });
      }
      if (retention) {
        if (observed.status !== 'observed' || row.stock_retained !== true || row.finished_page !== member.start_id)
          return { status: 'unready' as const, reason: 'metadata_missing' as const, cost: costs[slot]! };
        retention.confirm();
      }
      if (
        observed.status === 'observed' &&
        !final &&
        discovery &&
        member.page_id !== null &&
        row.book_withdrawals === null &&
        typeof row.coverage_bootstrap === 'string' &&
        row.coverage_bootstrap !== row.bootstrap
      )
        cleanDiscoveryStarts.set(observed.start, {
          pool,
          queried: member.queried,
          named: typeof row.book_request_capture === 'string',
        });
      return observed;
    });
    requireDeadline();
    accounted = true;
    return observations;
  } catch (error) {
    if (dispatched && !accounted) {
      // Unknown work on any submitted member keeps the full original reservation.
      for (const cost of costs) {
        if (bookPage) cost.resultWrites = Math.max(cost.resultWrites, final ? 1 : 2);
        cost.inputKeys = Math.max(cost.inputKeys, 1000);
        cost.dependencyPoints = Math.max(cost.dependencyPoints, 32 + 468 + 4);
        cost.rows = Math.max(cost.rows, 32 + 468 + 4);
      }
    }
    if (error instanceof TypeError || error instanceof RangeError || error instanceof SyntaxError) return unready();
    if (
      error instanceof BoundedReadDeadlineError ||
      access.classifyUnavailability(error) !== undefined ||
      (error && typeof error === 'object' && 'code' in error)
    )
      return costs.map((cost) => ({
        status: 'unavailable',
        reason: deadlineSelected || error instanceof BoundedReadDeadlineError ? 'deadline' : 'dependency_unavailable',
        cost,
      }));
    throw error;
  }
}

export function readPublicFilterPagePopulations(
  pool: Pool,
  routeKey: Uint8Array,
  requests: readonly PopulationRequest[],
  search: PublicFilterSearchBindingPort,
  access: PublicFilterAccessBindingPort,
) {
  return readPopulations(pool, routeKey, requests, search, access);
}

export async function readPublicFilterPopulation(
  pool: Pool,
  routeKey: Uint8Array,
  request: PopulationRequest,
  search: PublicFilterSearchBindingPort,
  access: PopulationAccess,
  publication?: PublicationPopulation,
): Promise<PrivacyReductionObservation> {
  const [result] = await readPopulations(pool, routeKey, [request], search, access, publication, false);
  return result!;
}

/** Internal START for the first page, while the exact native handoff transaction is open. */
export async function readHandedOffDiscoveryStart(
  pool: Pool,
  routeKey: Uint8Array,
  request: PopulationRequest & { start: null },
  search: PublicFilterSearchBindingPort,
  access: PopulationAccess,
  handoff: HandedOffStart,
): Promise<PrivacyReductionObservation> {
  const [result] = await readPopulations(pool, routeKey, [request], search, access, undefined, false, handoff);
  return result!;
}

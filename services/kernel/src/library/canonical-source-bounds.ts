import { memoizedValue } from '../memoized.ts';
import { statementBytes } from '../database/statement-bytes.ts';
/** Closed Library-owned plan for canonical Collection generation repair, publication and completed-pointer readback.
 * Declarations constrain dispatch; they never fund a ledger or mint native authority.
 */
import { BOUND_AXES, declareBound, repeatBound, sumBounds, withinCeiling, type Bound } from '@rezics/bounds';
import {
  SELECTED_CLEANUP_DECLARATION,
  SELECTED_COST,
  WORK_EXECUTION_ATTEMPT_BOUND,
} from '../work/selected-runtime-cost.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import { librarySemanticObservations } from './semantic-observation.ts';
import type { LibrarySemanticObservationCapability } from './contract/semantic-observation.ts';
import publishedIdentityJob from '../semantic/identity-library-serving-published-job.sql';
import { libraryIdentityLabelReferenceEncoding } from './identity-native-planner-types.ts';
import nativeIdentitySeal from './identity-scope-effects-seal.sql';
import ownerFactsSql from './collection-source-native-facts.sql';
import labelOriginalsSql from './owner-index-native-label-originals.sql';
import { CANONICAL_SOURCE_RAW_KEY_LIMIT } from './contract/collection-page-limits.ts';
import { OPERATIONAL_WORK_COST } from '../history/core/operational-work-budget.ts';
export { CANONICAL_SOURCE_RAW_KEY_LIMIT } from './contract/collection-page-limits.ts';

export function CANONICAL_SOURCE_AXES() {
  return memoizedValue(CANONICAL_SOURCE_AXES, () => BOUND_AXES);
}
export const CANONICAL_SOURCE_ZONE_AGGREGATE = 256;
export const CANONICAL_SOURCE_GENERATION_CAPACITY = 2;
export const CANONICAL_SOURCE_SCOPE_CAPACITY = 2;
export function CANONICAL_SOURCE_ATTEMPTS() {
  return memoizedValue(CANONICAL_SOURCE_ATTEMPTS, () => WORK_EXECUTION_ATTEMPT_BOUND);
}
export const CANONICAL_SOURCE_IDENTITY_SWEEP_HOMES = 4096;
export const CANONICAL_SOURCE_IDENTITY_SWEEPS = 2;

const maxUuid = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const maxRoutedUuid = 'ffffffff-ffff-8fff-bfff-ffffffffffff';
const maxRoute = 65535;
const maxInt = 2147483647;
const maxBigintText = '9223372036854775807';
const identityJsonCeiling = 4096;

export type CanonicalSourceSqlBound = Bound & Readonly<{ engineRequests: 0 }>;
export type CanonicalSourceStatement = Readonly<{
  name: string;
  sql: string;
  requestBytes: number;
  resultBytes: number;
  rows: number;
  raw: boolean;
  bound: CanonicalSourceSqlBound;
}>;
export type CanonicalSourceRawSplit = Readonly<{
  candidateKeys: number;
  aliasKeys: number;
  duplicateKeys: number;
  lookaheadKeys: number;
  internalDriverKeys: number;
}>;
export type CanonicalSourceRawKey = Readonly<{
  driver: string;
  storedSubjectId: string;
  factId: string;
}>;

const sqlBound = (value: Omit<Bound, 'engineRequests'>): CanonicalSourceSqlBound => {
  const declared = declareBound({ ...value, engineRequests: 0 });
  return Object.freeze({ ...declared, engineRequests: 0 });
};

const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const bytesOf = (sql: string, values: unknown, resultBytes: number) =>
  statementBytes(sql) + jsonBytes(values) + resultBytes;

const maxIdentityObject = JSON.parse(`{"k":"${'a'.repeat(identityJsonCeiling - 8)}"}`);
const maxScopeRow = jsonBytes([
  {
    identity: maxIdentityObject,
    frontier: {
      captureId: maxUuid,
      driver: 'entry_deleted',
      after: '\u0001'.repeat(512),
      tie: '\u0001'.repeat(64),
      sessionId: maxUuid,
      scanned: '9'.repeat(20),
      version: maxInt,
    },
    capture: maxUuid,
    revision: maxBigintText,
  },
]);
const maxGeneration = {
  generation: maxUuid,
  query_capture_id: maxUuid,
  query_capture_revision: '9'.repeat(19),
  basis: {
    digest: 'f'.repeat(64),
    incarnation: `${maxUuid}:${'9'.repeat(20)}`,
    authority: { kind: 'private_builtin', curatorAccountId: maxUuid },
    sourceFence: 'f'.repeat(64),
    identity: { digest: 'f'.repeat(64) },
    meaning: 'f'.repeat(64),
    originalCoverage: 'owner-facts-v2',
  },
  driver: 'member',
  after_subject: maxUuid,
  after_fact: maxUuid,
  source_exhausted: true,
  state: 'abandoned',
  version: maxBigintText,
};
const maxGenerationRow = jsonBytes([maxGeneration]);
const maxLockedGenerationRow = jsonBytes([{ ...maxGeneration, identity_held: false }]);
const maxHeadRow = jsonBytes([{ generation: maxUuid }]);
const maxSeekRow = jsonBytes([{ subject: maxUuid }]);
const maxReferenceRow = jsonBytes([{ original: maxUuid, driver: 5, fact: maxUuid }]);
const maxLockRow = jsonBytes([{ generation: maxUuid }]);
const maxRetainedRow = jsonBytes([{ generation: maxUuid }]);
const maxScopeFenceRow = jsonBytes([{ source_fence: 'f'.repeat(64) }]);
const maxOwnerFactRow = jsonBytes({ storedSubjectId: maxUuid, factId: maxUuid });
const maxInsertValues = [maxRoute, maxUuid, maxUuid, maxUuid, maxUuid, 5, maxUuid];
const maxGroupValues = [maxRoute, maxUuid, maxUuid, maxUuid, maxUuid, 5, maxUuid, CANONICAL_SOURCE_RAW_KEY_LIMIT];
const maxScopeValues = [maxRoute, maxUuid, 'f'.repeat(64)];
const maxGenerationValues = [maxRoute, maxUuid, maxUuid];
const maxPointValues = [maxRoute, maxUuid];
const maxWorkingValues = [maxRoute, maxUuid];
const maxSourceLockValues = [maxRoute, maxUuid, maxUuid, `${maxUuid}:${'9'.repeat(20)}`];
const maxFactLockValues = [maxRoute, maxUuid];
const maxOwnerFactValues = {
  route: maxRoute,
  account_id: maxUuid,
  driver: 'session',
  after_subject: maxUuid,
  after_fact: maxUuid,
  limit: CANONICAL_SOURCE_RAW_KEY_LIMIT,
};

const point = (
  sql: string,
  values: unknown,
  resultBytes: number,
  rows = 1,
  nativeRows = 4,
  nativePoints = 1,
): CanonicalSourceSqlBound =>
  sqlBound({
    candidateKeys: 0,
    nativeRows,
    identityMetadataRows: 0,
    emptySeeks: nativePoints,
    nativePoints,
    witnessKeys: 0,
    statements: 1,
    bytes: bytesOf(sql, values, resultBytes),
  });

const statement = (
  name: string,
  sql: string,
  values: unknown,
  resultBytes: number,
  rows: number,
  bound: CanonicalSourceSqlBound,
  raw = false,
): CanonicalSourceStatement => {
  const requestBytes = statementBytes(sql) + jsonBytes(values);
  if (requestBytes + resultBytes !== bound.bytes) {
    const proved = sqlBound({ ...bound, bytes: requestBytes + resultBytes });
    return Object.freeze({ name, sql, requestBytes, resultBytes, rows, raw, bound: proved });
  }
  return Object.freeze({ name, sql, requestBytes, resultBytes, rows, raw, bound });
};

export const foreignIdentityGenerationHoldSQL = `EXISTS (
    SELECT 1 FROM library.identity_scope_plan p
    JOIN semantic.identity_scope_summary s
      ON (s.partition_no,s.source_key,s.scope_id)=
         ((p.route >> 4),p.job_writer_fence->>'sourceKey',p.scope)
      AND s.registration::text=p.job_writer_fence->>'registration'
      AND s.source=jsonb_build_object('kind','library','identity',p.source_identity)
      AND s.capture_id=p.capture_id AND s.state IN ('repair','ready') AND s.scan_complete
    JOIN semantic.identity_scope_attempt a
      ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)=
         (s.partition_no,s.source_key,s.scope_id,s.registration,p.job_id,p.job_epoch)
    JOIN semantic.identity_scope_completion c
      ON (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)=
         (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
      AND c.capture_id=p.capture_id AND c.attempt=a.attempt
      AND c.library_pending_claim_digest=p.job_writer_fence->>'claim'
    JOIN semantic.identity_epoch_native_commit n
      ON (n.partition_no,n.transaction_id)=(c.partition_no,c.library_pending_claim_transaction_id)
      AND n.xmin=COALESCE(c.library_pending_claim_xid,c.xmin) AND n.purpose='identity-scope-registration'
    JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch
      AND own.position>=n.position AND own.write_state='active' AND own.moved_to IS NULL
    WHERE (p.route,p.collection_id,p.plan_key)=(g.route,g.collection_id,g.basis->>'identityPlan')
      AND p.generation=g.generation AND p.state IN ('building','sealed')
      AND ((a.state='active' AND s.state='repair' AND s.active>0 AND NOT c.complete)
        OR (a.state='finished' AND c.complete AND p.state='sealed'
          AND c.seal->'key'->'sourceIdentity'=p.source_identity
          AND c.seal->'key'->'job'=jsonb_build_object('jobId',p.job_id::text,'epoch',p.job_epoch::text)
          AND c.seal->'key'->>'scope'=p.scope AND c.seal->>'generation'=p.generation::text
          AND c.seal->>'version'=p.version::text AND c.seal->'frontier'=p.frontier
          AND c.seal->'receipt'->>'transactionId'=p.seal_transaction_id::text
          AND EXISTS (SELECT 1 FROM semantic.identity_epoch_native_commit finished
            WHERE (finished.partition_no,finished.transaction_id)=(a.partition_no,a.transaction_id)
              AND finished.purpose='identity-scope-finish' AND finished.xmin=a.xmin AND finished.xmin=c.xmin
              AND finished.epoch=own.epoch AND finished.position<=own.position
          )))
  )`;
const identityGenerationHold = `CASE WHEN g.basis ? 'identityPlan' THEN ${foreignIdentityGenerationHoldSQL} ELSE EXISTS (
    SELECT 1 FROM library.identity_scope_plan p
    JOIN semantic.identity_epoch_job j
      ON (j.partition_no,j.job_id,j.epoch)=((p.route >> 4),p.job_id,p.job_epoch)
    WHERE (p.route,p.collection_id,p.generation)=(g.route,g.collection_id,g.generation)
      AND p.state IN ('building','sealed') AND j.state IN ('pending','cancelling')
  ) END AS identity_held`;

export const CANONICAL_SOURCE_SQL = Object.freeze({
  scope: `SELECT identity,frontier,capture_id::text AS capture,committed_revision::text AS revision
  FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND NOT detached AND source_fence=$3`,
  headGeneration: `SELECT g.generation::text,COALESCE(g.serving_basis,g.basis) AS basis,g.source_exhausted,g.state,
        g.query_capture_id::text,g.query_capture_revision::text
      FROM library.canonical_source_head h JOIN library.canonical_source_generation g USING (route,collection_id,generation)
      WHERE h.route=$1 AND h.collection_id=$2`,
  predecessorScope: `SELECT identity,frontier,capture_id::text AS capture,committed_revision::text AS revision
  FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND NOT detached AND source_fence<>$3 ORDER BY source_fence LIMIT 1`,
  head: 'SELECT generation::text FROM library.canonical_source_head WHERE route=$1 AND collection_id=$2',
  generation: `SELECT query_capture_id::text,query_capture_revision::text,generation::text,COALESCE(serving_basis,basis) AS basis,driver,after_subject::text,after_fact::text,source_exhausted,state,version::text
  FROM library.canonical_source_generation WHERE route=$1 AND collection_id=$2 AND generation=$3`,
  workingGeneration: `SELECT g.generation::text,g.basis,g.driver,g.after_subject::text,g.after_fact::text,g.source_exhausted,g.state,g.version::text,
    ${identityGenerationHold}
  FROM library.canonical_source_generation g WHERE g.route=$1 AND g.collection_id=$2 AND g.state='working' FOR UPDATE OF g`,
  generationLock: `SELECT g.generation::text,g.basis,g.driver,g.after_subject::text,g.after_fact::text,g.source_exhausted,g.state,g.version::text,
    ${identityGenerationHold}
  FROM library.canonical_source_generation g WHERE g.route=$1 AND g.collection_id=$2 AND g.generation=$3 FOR UPDATE OF g`,
  sourceLock: `WITH stored AS MATERIALIZED (SELECT source_generation::text AS generation FROM library.collection
      WHERE route=$1 AND collection_id=$2 AND state='active' AND curator_account_id=$3
        AND collection_id::text || ':' || extract(epoch FROM created_at)::text=$4 FOR UPDATE),
    logical AS MATERIALIZED (SELECT generation::text FROM library.logical_everything_source
      WHERE route=$1 AND collection_id=$2 AND account_id=$3 AND incarnation=$4 FOR UPDATE)
    SELECT * FROM stored UNION ALL SELECT * FROM logical`,
  factLock: 'SELECT generation::text FROM library.fact_source_head WHERE route=$1 AND account_id=$2 FOR SHARE',
  abandon: `UPDATE library.canonical_source_generation SET state='abandoned' WHERE route=$1 AND collection_id=$2 AND generation=$3`,
  retainedGenerations: `SELECT generation FROM library.canonical_source_generation WHERE route=$1 AND collection_id=$2 ORDER BY generation LIMIT 2`,
  insertGeneration: `INSERT INTO library.canonical_source_generation(route,collection_id,generation,basis,driver,logical_owner_id) VALUES($1,$2,$3,$4::jsonb,$5,$6)`,
  seek: `SELECT canonical_subject_id::text AS subject FROM library.canonical_source_reference
     WHERE route=$1 AND collection_id=$2 AND generation=$3 AND canonical_subject_id>COALESCE($4::uuid,'00000000-0000-0000-0000-000000000000')
     ORDER BY canonical_subject_id,stored_subject_id,driver,fact_id LIMIT 1`,
  seekBoundary: `WITH first AS MATERIALIZED (
    SELECT canonical_subject_id FROM library.canonical_source_reference
    WHERE route=$1 AND collection_id=$2 AND generation=$3
      AND canonical_subject_id>COALESCE($4::uuid,'00000000-0000-0000-0000-000000000000')
    ORDER BY canonical_subject_id LIMIT 1
  )
  SELECT canonical_subject_id::text AS subject FROM first
  UNION ALL
  SELECT next.canonical_subject_id::text FROM first
  CROSS JOIN LATERAL (
    SELECT canonical_subject_id FROM library.canonical_source_reference
    WHERE route=$1 AND collection_id=$2 AND generation=$3 AND canonical_subject_id>first.canonical_subject_id
    ORDER BY canonical_subject_id LIMIT 1
  ) next
  ORDER BY subject`,
  group: `SELECT stored_subject_id::text AS original,driver,fact_id::text AS fact FROM library.canonical_source_reference
     WHERE route=$1 AND collection_id=$2 AND generation=$3 AND canonical_subject_id=$4
       AND (stored_subject_id,driver,fact_id)>(COALESCE($5::uuid,'00000000-0000-0000-0000-000000000000'),COALESCE($6::smallint,-1),COALESCE($7::uuid,'00000000-0000-0000-0000-000000000000'))
     ORDER BY stored_subject_id,driver,fact_id LIMIT $8`,
  insertReference: `INSERT INTO library.canonical_source_reference(route,collection_id,generation,canonical_subject_id,stored_subject_id,driver,fact_id)
        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
  updateFrontier: `UPDATE library.canonical_source_generation SET driver=$4,after_subject=$5,after_fact=$6,source_exhausted=$7,version=version+1
      WHERE route=$1 AND collection_id=$2 AND generation=$3`,
  completeGeneration: `UPDATE library.canonical_source_generation SET state='complete',query_capture_id=$4,query_capture_revision=$5 WHERE route=$1 AND collection_id=$2 AND generation=$3`,
  foreignServingCut: `SELECT g.generation::text,p.plan_key,p.job_id::text,p.job_epoch::text,
      p.job_transaction_id::text,p.scope_digest,p.seal_transaction_id::text
    FROM library.canonical_source_generation g
    JOIN library.identity_scope_plan p ON (p.route,p.collection_id,p.plan_key)=
      (g.route,g.collection_id,g.basis->>'identityPlan') AND p.generation=g.generation
    JOIN semantic.identity_scope_summary s ON (s.partition_no,s.source_key,s.scope_id)=
      ((p.route >> 4),p.job_writer_fence->>'sourceKey',p.scope)
    JOIN semantic.identity_scope_attempt a ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)=
      (s.partition_no,s.source_key,s.scope_id,s.registration,p.job_id,p.job_epoch)
    WHERE (g.route,g.collection_id,g.logical_owner_id)=($1,$2,$3) AND g.state='working'
      AND g.source_exhausted AND g.driver='done' AND g.version=p.version
      AND g.basis->>'labelReferenceEncoding'='${libraryIdentityLabelReferenceEncoding}'
      AND p.account_id=g.logical_owner_id AND p.scope='collection-source' AND p.state='sealed'
      AND p.source_identity=$4::jsonb AND p.capture_id=$5
      AND s.state='ready' AND s.active=0 AND s.revision=$6
      AND (a.revision=s.revision OR a.revision+1=s.revision)
      AND ${foreignIdentityGenerationHoldSQL}`,
  get foreignServingPublishedJob() {
    return publishedIdentityJob.sql;
  },
  get foreignServingNativeSeal() {
    return nativeIdentitySeal.sql;
  },
  completeForeignServingCut: `UPDATE library.canonical_source_generation
    SET state='complete',query_capture_id=$4,query_capture_revision=$5,serving_basis=$6::jsonb
    WHERE (route,collection_id,generation)=($1,$2,$3) AND state='working' AND serving_basis IS NULL
      AND source_exhausted AND driver='done' AND basis->>'identityPlan'=$7 RETURNING generation`,
  publishHead: `INSERT INTO library.canonical_source_head(route,collection_id,generation) VALUES($1,$2,$3)
      ON CONFLICT(route,collection_id) DO UPDATE SET generation=EXCLUDED.generation`,
  retainedScopes: `SELECT source_fence FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND NOT detached ORDER BY source_fence LIMIT 2`,
  retireEmptyLogicalScope: `WITH older AS MATERIALIZED (
    SELECT s.source_fence,
      CASE WHEN s.identity->>'generation' ~ '^(0|[1-9][0-9]{0,18})$'
        THEN (s.identity->>'generation')::numeric END AS generation
    FROM library.canonical_source_scope s
    WHERE s.route=$1 AND s.collection_id=$2 AND s.source_fence=ANY($3::text[]) AND s.source_fence<>$4
      AND s.logical_owner_id=$5 AND s.frontier IS NULL AND s.capture_id IS NULL AND s.committed_revision IS NULL
      AND s.identity->>'incarnation'=s.collection_id::text || ':everything'
      AND s.identity->>'ownerEpoch'=$7::integer::text AND s.identity->>'receivingEpoch'=$7::integer::text
      AND s.identity->>'effectKey'='collection-source:' || s.source_fence
    FOR UPDATE OF s
  ), unused AS (
    SELECT p.source_fence FROM older p
    WHERE p.generation<$6::bigint
      AND NOT EXISTS (SELECT 1 FROM library.native_source_capture c
        WHERE c.route=$1 AND c.collection_id=$2 AND c.account_id=$5 AND c.incarnation=$2::uuid::text || ':everything'
          AND c.generation=CASE WHEN p.generation<$6::bigint THEN p.generation::bigint END
          AND c.scope='private_builtin' AND c.owner_epoch=$7 AND c.receiving_epoch=$7::integer::bigint
          AND c.effect_key='collection-source:' || p.source_fence)
    ORDER BY p.source_fence LIMIT 1
  )
  DELETE FROM library.canonical_source_scope s USING unused u
  WHERE s.route=$1 AND s.collection_id=$2 AND s.source_fence=u.source_fence
  RETURNING s.source_fence`,
  insertScope: `INSERT INTO library.canonical_source_scope(route,collection_id,source_fence,identity,logical_owner_id) VALUES($1,$2,$3,$4::jsonb,$5) ON CONFLICT DO NOTHING`,
  updateScopeFrontier: `UPDATE library.canonical_source_scope SET frontier=$4::jsonb
        WHERE route=$1 AND collection_id=$2 AND source_fence=$3 AND NOT detached AND frontier IS NOT DISTINCT FROM $5::jsonb RETURNING collection_id`,
  restartScopeCapture: `WITH selected AS MATERIALIZED (
    SELECT s.route,s.collection_id,s.source_fence,n.capture_id,
      COALESCE(c.visibility='public' OR c.listing_ever_public,false) OR EXISTS (
        SELECT 1 FROM library.collection_listing_history h
        WHERE (h.route,h.collection_id)=(s.route,s.collection_id)
      ) OR EXISTS (
        SELECT 1 FROM library.collection_source_output o
        WHERE (o.route,o.collection_id)=(s.route,s.collection_id)
      ) AS preserve
    FROM library.canonical_source_scope s
    JOIN library.native_source_capture n
      ON (n.route,n.collection_id,n.capture_id)=(s.route,s.collection_id,$5)
    JOIN core.partition p ON p.partition_no=(n.route >> 4) AND p.epoch=n.owner_epoch
    JOIN library.native_source_fence cf ON (cf.route,cf.kind,cf.owner_id)=(n.route,'collection',n.collection_id)
    JOIN library.native_source_fence af ON (af.route,af.kind,af.owner_id)=($6,'account',n.account_id)
    LEFT JOIN library.collection c ON (c.route,c.collection_id)=(s.route,s.collection_id)
    WHERE s.route=$1 AND s.collection_id=$2 AND s.source_fence=$3 AND NOT s.detached
      AND s.frontier=$4::jsonb AND s.frontier->>'captureId'=n.capture_id::text
      AND s.capture_id IS NULL AND s.committed_revision IS NULL AND NOT n.complete
      AND (s.logical_owner_id IS NOT NULL OR c.collection_id IS NOT NULL)
      AND n.effect_key='collection-source:' || s.source_fence AND n.scope=s.identity->>'scope'
      AND n.account_id::text=s.identity->>'accountId' AND n.incarnation=s.identity->>'incarnation'
      AND n.generation::text=s.identity->>'generation' AND n.owner_epoch::text=s.identity->>'ownerEpoch'
      AND n.receiving_epoch::text=s.identity->>'receivingEpoch'
      AND p.write_state='active' AND p.moved_to IS NULL
      AND cf.identity_writer_guard IS NULL AND af.identity_writer_guard IS NULL
      AND (cf.generation<>n.collection_fence OR af.generation<>n.account_fence)
      AND NOT EXISTS (SELECT 1 FROM library.native_source_receipt r
        WHERE r.route=n.route AND r.capture_id=n.capture_id)
      AND NOT EXISTS (SELECT 1 FROM library.native_source_hold h
        WHERE h.route=n.route AND h.capture_id=n.capture_id AND NOT h.released)
      AND NOT EXISTS (SELECT 1 FROM library.identity_scope_plan plan
        WHERE plan.route=n.route AND plan.collection_id=n.collection_id
          AND (plan.capture_id=n.capture_id OR plan.source_identity=s.identity))
    FOR SHARE OF cf,af FOR UPDATE OF s,n
  ), discarded AS (
    DELETE FROM library.native_source_capture n USING selected d
    WHERE (n.route,n.capture_id)=(d.route,d.capture_id) AND NOT d.preserve
    RETURNING n.capture_id
  )
  UPDATE library.canonical_source_scope s SET frontier=NULL FROM selected d
  WHERE (s.route,s.collection_id,s.source_fence)=(d.route,d.collection_id,d.source_fence)
    AND (d.preserve OR EXISTS (SELECT 1 FROM discarded WHERE capture_id=d.capture_id))
  RETURNING s.collection_id`,
});

const seekValues = [maxRoute, maxUuid, maxUuid, maxUuid];
const maxBasisJson = JSON.stringify({
  digest: 'f'.repeat(64),
  incarnation: `${maxUuid}:${'9'.repeat(20)}`,
  authority: { kind: 'private_builtin', curatorAccountId: maxUuid },
  sourceFence: 'f'.repeat(64),
  identity: { digest: 'f'.repeat(64) },
  meaning: 'f'.repeat(64),
  originalCoverage: 'owner-facts-v2',
});
const maxFrontierString = JSON.stringify({
  captureId: maxUuid,
  driver: 'entry_deleted',
  after: '\u0001'.repeat(512),
  tie: '\u0001'.repeat(64),
  sessionId: maxUuid,
  scanned: '9'.repeat(20),
  version: maxInt,
});
const completeGenerationValues = [...maxGenerationValues, maxUuid, maxBigintText];
const servingPlanKey = 'f'.repeat(64);
const foreignServingCutValues = [maxRoute, maxUuid, maxUuid, 'a'.repeat(identityJsonCeiling), maxUuid, maxBigintText];
const foreignServingCutResult = jsonBytes([
  {
    generation: maxUuid,
    plan_key: servingPlanKey,
    job_id: maxUuid,
    job_epoch: maxBigintText,
    job_transaction_id: maxUuid,
    scope_digest: servingPlanKey,
    seal_transaction_id: maxUuid,
  },
]);
const foreignServingJobValues = [maxInt, maxUuid, maxBigintText, servingPlanKey, maxUuid];
const foreignServingSealValues = [...maxPointValues, servingPlanKey];
const foreignServingSealResult = jsonBytes([
  {
    partition: maxInt,
    epoch: maxInt,
    position: maxBigintText,
    transactionId: maxUuid,
  },
]);
const completeForeignServingCutValues = [...completeGenerationValues, maxBasisJson, servingPlanKey];
const insertGenerationValues = [maxRoute, maxUuid, maxUuid, maxBasisJson, 'member', maxUuid];
const updateFrontierValues = [maxRoute, maxUuid, maxUuid, 'session', maxUuid, maxUuid, true];
const updateScopeFrontierValues = [maxRoute, maxUuid, 'f'.repeat(64), maxFrontierString, maxFrontierString];
const restartScopeCaptureValues = [maxRoute, maxUuid, 'f'.repeat(64), maxFrontierString, maxUuid, maxRoute];
const retireEmptyLogicalScopeValues = [
  maxRoute,
  maxUuid,
  ['f'.repeat(64), 'f'.repeat(64)],
  'f'.repeat(64),
  maxUuid,
  maxBigintText,
  maxInt,
];
const insertScopeValues = [maxRoute, maxUuid, 'f'.repeat(64), 'a'.repeat(identityJsonCeiling), maxUuid];

export function CANONICAL_SOURCE_STATEMENTS() {
  return memoizedValue(CANONICAL_SOURCE_STATEMENTS, () =>
    Object.freeze({
      scope: statement(
        'canonical-source-scope',
        CANONICAL_SOURCE_SQL.scope,
        maxScopeValues,
        maxScopeRow,
        1,
        point(CANONICAL_SOURCE_SQL.scope, maxScopeValues, maxScopeRow, 1, 4),
      ),
      headGeneration: statement(
        'canonical-source-published-generation',
        CANONICAL_SOURCE_SQL.headGeneration,
        maxPointValues,
        maxGenerationRow,
        1,
        point(CANONICAL_SOURCE_SQL.headGeneration, maxPointValues, maxGenerationRow, 1, 8, 2),
      ),
      predecessorScope: statement(
        'canonical-source-predecessor-scope',
        CANONICAL_SOURCE_SQL.predecessorScope,
        maxScopeValues,
        maxScopeRow,
        1,
        point(CANONICAL_SOURCE_SQL.predecessorScope, maxScopeValues, maxScopeRow, 1, 8),
      ),
      head: statement(
        'canonical-source-head',
        CANONICAL_SOURCE_SQL.head,
        maxPointValues,
        maxHeadRow,
        1,
        point(CANONICAL_SOURCE_SQL.head, maxPointValues, maxHeadRow),
      ),
      generation: statement(
        'canonical-source-generation',
        CANONICAL_SOURCE_SQL.generation,
        maxGenerationValues,
        maxGenerationRow,
        1,
        point(CANONICAL_SOURCE_SQL.generation, maxGenerationValues, maxGenerationRow, 1, 8),
      ),
      workingGeneration: statement(
        'canonical-source-working-generation',
        CANONICAL_SOURCE_SQL.workingGeneration,
        maxWorkingValues,
        maxLockedGenerationRow,
        1,
        point(CANONICAL_SOURCE_SQL.workingGeneration, maxWorkingValues, maxLockedGenerationRow, 1, 10, 8),
      ),
      generationLock: statement(
        'canonical-source-generation-lock',
        CANONICAL_SOURCE_SQL.generationLock,
        maxGenerationValues,
        maxLockedGenerationRow,
        1,
        point(CANONICAL_SOURCE_SQL.generationLock, maxGenerationValues, maxLockedGenerationRow, 1, 10, 8),
      ),
      sourceLock: statement(
        'canonical-source-collection-lock',
        CANONICAL_SOURCE_SQL.sourceLock,
        maxSourceLockValues,
        maxLockRow,
        1,
        point(CANONICAL_SOURCE_SQL.sourceLock, maxSourceLockValues, maxLockRow, 1, 48, 6),
      ),
      factLock: statement(
        'canonical-source-fact-lock',
        CANONICAL_SOURCE_SQL.factLock,
        maxFactLockValues,
        maxLockRow,
        1,
        point(CANONICAL_SOURCE_SQL.factLock, maxFactLockValues, maxLockRow),
      ),
      abandon: statement(
        'canonical-source-abandon',
        CANONICAL_SOURCE_SQL.abandon,
        maxGenerationValues,
        0,
        0,
        point(CANONICAL_SOURCE_SQL.abandon, maxGenerationValues, 0),
      ),
      retainedGenerations: statement(
        'canonical-source-retained-generations',
        CANONICAL_SOURCE_SQL.retainedGenerations,
        maxPointValues,
        maxRetainedRow * CANONICAL_SOURCE_GENERATION_CAPACITY,
        CANONICAL_SOURCE_GENERATION_CAPACITY,
        point(
          CANONICAL_SOURCE_SQL.retainedGenerations,
          maxPointValues,
          maxRetainedRow * CANONICAL_SOURCE_GENERATION_CAPACITY,
          CANONICAL_SOURCE_GENERATION_CAPACITY,
          8,
        ),
      ),
      insertGeneration: statement(
        'canonical-source-insert-generation',
        CANONICAL_SOURCE_SQL.insertGeneration,
        insertGenerationValues,
        0,
        0,
        point(CANONICAL_SOURCE_SQL.insertGeneration, insertGenerationValues, 0, 0, 6),
      ),
      seek: statement(
        'canonical-group-seek',
        CANONICAL_SOURCE_SQL.seek,
        seekValues,
        maxSeekRow,
        1,
        sqlBound({
          candidateKeys: 1,
          nativeRows: 8,
          identityMetadataRows: 0,
          emptySeeks: 1,
          nativePoints: 1,
          witnessKeys: 0,
          statements: 1,
          bytes: bytesOf(CANONICAL_SOURCE_SQL.seek, seekValues, maxSeekRow),
        }),
        true,
      ),
      seekBoundary: statement(
        'canonical-group-seek-boundary',
        CANONICAL_SOURCE_SQL.seekBoundary,
        seekValues,
        maxSeekRow * 2,
        2,
        sqlBound({
          ...point(CANONICAL_SOURCE_SQL.seekBoundary, seekValues, maxSeekRow * 2, 2, 20, 2),
          candidateKeys: 2,
        }),
        true,
      ),
      insertReference: statement(
        'canonical-source-insert-reference',
        CANONICAL_SOURCE_SQL.insertReference,
        maxInsertValues,
        0,
        0,
        // An alias may also read its generation and both originals' activity and update two sparse indexes.
        point(CANONICAL_SOURCE_SQL.insertReference, maxInsertValues, 0, 0, 64, 14),
      ),
      updateFrontier: statement(
        'canonical-source-update-frontier',
        CANONICAL_SOURCE_SQL.updateFrontier,
        updateFrontierValues,
        0,
        0,
        point(CANONICAL_SOURCE_SQL.updateFrontier, updateFrontierValues, 0, 0, 6),
      ),
      completeGeneration: statement(
        'canonical-source-complete-generation',
        CANONICAL_SOURCE_SQL.completeGeneration,
        completeGenerationValues,
        0,
        0,
        point(CANONICAL_SOURCE_SQL.completeGeneration, completeGenerationValues, 0),
      ),
      foreignServingCut: statement(
        'canonical-source-foreign-serving-cut',
        CANONICAL_SOURCE_SQL.foreignServingCut,
        foreignServingCutValues,
        foreignServingCutResult,
        1,
        point(CANONICAL_SOURCE_SQL.foreignServingCut, foreignServingCutValues, foreignServingCutResult, 1, 24, 24),
      ),
      foreignServingPublishedJob: statement(
        'canonical-source-foreign-published-job',
        CANONICAL_SOURCE_SQL.foreignServingPublishedJob,
        foreignServingJobValues,
        64,
        1,
        point(CANONICAL_SOURCE_SQL.foreignServingPublishedJob, foreignServingJobValues, 64, 1, 8, 8),
      ),
      foreignServingNativeSeal: statement(
        'canonical-source-foreign-native-seal',
        CANONICAL_SOURCE_SQL.foreignServingNativeSeal,
        foreignServingSealValues,
        foreignServingSealResult,
        1,
        point(
          CANONICAL_SOURCE_SQL.foreignServingNativeSeal,
          foreignServingSealValues,
          foreignServingSealResult,
          1,
          8,
          8,
        ),
      ),
      completeForeignServingCut: statement(
        'canonical-source-complete-foreign-serving-cut',
        CANONICAL_SOURCE_SQL.completeForeignServingCut,
        completeForeignServingCutValues,
        maxHeadRow,
        1,
        point(CANONICAL_SOURCE_SQL.completeForeignServingCut, completeForeignServingCutValues, maxHeadRow, 1, 8, 8),
      ),
      publishHead: statement(
        'canonical-source-publish-head',
        CANONICAL_SOURCE_SQL.publishHead,
        [maxRoute, maxUuid, maxUuid],
        0,
        0,
        point(CANONICAL_SOURCE_SQL.publishHead, [maxRoute, maxUuid, maxUuid], 0, 0, 6),
      ),
      retainedScopes: statement(
        'canonical-source-retained-scopes',
        CANONICAL_SOURCE_SQL.retainedScopes,
        maxPointValues,
        maxScopeFenceRow * CANONICAL_SOURCE_SCOPE_CAPACITY,
        CANONICAL_SOURCE_SCOPE_CAPACITY,
        point(
          CANONICAL_SOURCE_SQL.retainedScopes,
          maxPointValues,
          maxScopeFenceRow * CANONICAL_SOURCE_SCOPE_CAPACITY,
          CANONICAL_SOURCE_SCOPE_CAPACITY,
          8,
        ),
      ),
      retireEmptyLogicalScope: statement(
        'canonical-source-retire-empty-logical-scope',
        CANONICAL_SOURCE_SQL.retireEmptyLogicalScope,
        retireEmptyLogicalScopeValues,
        maxScopeFenceRow,
        1,
        point(CANONICAL_SOURCE_SQL.retireEmptyLogicalScope, retireEmptyLogicalScopeValues, maxScopeFenceRow, 1, 12, 6),
      ),
      insertScope: statement(
        'canonical-source-insert-scope',
        CANONICAL_SOURCE_SQL.insertScope,
        insertScopeValues,
        0,
        0,
        point(CANONICAL_SOURCE_SQL.insertScope, insertScopeValues, 0, 0, 6),
      ),
      updateScopeFrontier: statement(
        'canonical-source-update-scope-frontier',
        CANONICAL_SOURCE_SQL.updateScopeFrontier,
        updateScopeFrontierValues,
        jsonBytes([{ collection_id: maxUuid }]),
        1,
        point(
          CANONICAL_SOURCE_SQL.updateScopeFrontier,
          updateScopeFrontierValues,
          jsonBytes([{ collection_id: maxUuid }]),
        ),
      ),
      restartScopeCapture: statement(
        'canonical-source-restart-unpublished-capture',
        CANONICAL_SOURCE_SQL.restartScopeCapture,
        restartScopeCaptureValues,
        jsonBytes([{ collection_id: maxUuid }]),
        1,
        point(
          CANONICAL_SOURCE_SQL.restartScopeCapture,
          restartScopeCaptureValues,
          jsonBytes([{ collection_id: maxUuid }]),
          1,
          56,
          14,
        ),
      ),
    }),
  );
}

// Continue needs every original once, regardless of how many previous sessions or copies it owns.
// Jump over the entire preceding original in the generation's primary key. A representative fact
// only locates the original. The native membership probe still selects its own current witness.
const continueOriginals = `WITH RECURSIVE originals AS (
  (SELECT stored_subject_id,driver,fact_id,1 AS n FROM library.canonical_source_reference
   WHERE route=$1 AND collection_id=$2 AND generation=$3 AND canonical_subject_id=$4
   ORDER BY stored_subject_id,driver,fact_id LIMIT 1)
  UNION ALL
  SELECT next.*,prev.n+1 FROM originals prev CROSS JOIN LATERAL (
    SELECT stored_subject_id,driver,fact_id FROM library.canonical_source_reference
    WHERE route=$1 AND collection_id=$2 AND generation=$3 AND canonical_subject_id=$4
      AND stored_subject_id>prev.stored_subject_id
    ORDER BY stored_subject_id,driver,fact_id LIMIT 1
  ) next WHERE prev.n<$5
)
SELECT stored_subject_id::text AS original,driver,fact_id::text AS fact,
  CASE WHEN n=$5 THEN EXISTS (
    SELECT 1 FROM library.canonical_source_reference
    WHERE route=$1 AND collection_id=$2 AND generation=$3 AND canonical_subject_id=$4
      AND stored_subject_id>originals.stored_subject_id
  ) ELSE false END AS more
FROM originals ORDER BY n`;

export function canonicalSourceGroupStatement(limit: number, forContinue = false): CanonicalSourceStatement {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > CANONICAL_SOURCE_RAW_KEY_LIMIT)
    throw new RangeError('Canonical Source group limit must be 1..100');
  const resultBytes = (maxReferenceRow + (forContinue ? 16 : 0)) * limit;
  const sql = forContinue ? continueOriginals : CANONICAL_SOURCE_SQL.group;
  const bound = sqlBound({
    candidateKeys: limit,
    nativeRows: 8 * limit + 8,
    identityMetadataRows: 0,
    emptySeeks: 1,
    nativePoints: forContinue ? limit + 1 : 1,
    witnessKeys: 0,
    statements: 1,
    bytes: bytesOf(sql, maxGroupValues, resultBytes),
  });
  const name = forContinue ? 'canonical-continue-originals' : 'canonical-group-page';
  return statement(name, sql, maxGroupValues, resultBytes, limit, bound, true);
}

function metadataBound() {
  return memoizedValue(metadataBound, () =>
    sqlBound({
      candidateKeys: 0,
      nativeRows: 24,
      identityMetadataRows: 0,
      emptySeeks: 5,
      nativePoints: 5,
      witnessKeys: 0,
      statements: 5,
      bytes: 2_097_152,
    }),
  );
}
function identitySweepBound() {
  return memoizedValue(identitySweepBound, () =>
    sqlBound({
      candidateKeys: 0,
      nativeRows: CANONICAL_SOURCE_IDENTITY_SWEEP_HOMES * CANONICAL_SOURCE_IDENTITY_SWEEPS,
      identityMetadataRows: CANONICAL_SOURCE_IDENTITY_SWEEP_HOMES * CANONICAL_SOURCE_IDENTITY_SWEEPS,
      emptySeeks: CANONICAL_SOURCE_IDENTITY_SWEEPS,
      nativePoints: CANONICAL_SOURCE_IDENTITY_SWEEPS,
      witnessKeys: 0,
      statements: CANONICAL_SOURCE_IDENTITY_SWEEPS,
      bytes: identityJsonCeiling * CANONICAL_SOURCE_IDENTITY_SWEEPS,
    }),
  );
}

const mappingUnitBounds = new WeakMap<LibrarySemanticObservationCapability, CanonicalSourceSqlBound>();
export function canonicalSourceMappingBound(
  originalCount: number,
  observations?: LibrarySemanticObservationCapability,
): CanonicalSourceSqlBound {
  if (!Number.isSafeInteger(originalCount) || originalCount < 0 || originalCount > CANONICAL_SOURCE_RAW_KEY_LIMIT)
    throw new RangeError('Canonical Source mapping page must contain at most 100 originals');
  if (originalCount === 0)
    return sqlBound({
      candidateKeys: 0,
      nativeRows: 0,
      identityMetadataRows: 0,
      emptySeeks: 0,
      nativePoints: 0,
      witnessKeys: 0,
      statements: 0,
      bytes: 0,
    });
  const owner = observations ?? librarySemanticObservations();
  let unit = mappingUnitBounds.get(owner);
  if (!unit) {
    unit = sqlBound(owner.canonical.mappingWork([maxRoutedUuid]));
    mappingUnitBounds.set(owner, unit);
  }
  const total = repeatBound(unit, originalCount);
  if (total.engineRequests !== 0) throw new TypeError('Canonical Source mapping cannot issue engine requests');
  return Object.freeze({ ...total, engineRequests: 0 });
}

function ownerFactsCeiling() {
  return memoizedValue(ownerFactsCeiling, () =>
    Math.max(
      bytesOf(ownerFactsSql.sql, maxOwnerFactValues, maxOwnerFactRow * CANONICAL_SOURCE_RAW_KEY_LIMIT),
      bytesOf(labelOriginalsSql.sql, maxOwnerFactValues, maxOwnerFactRow * CANONICAL_SOURCE_RAW_KEY_LIMIT),
    ),
  );
}

export function canonicalSourceOwnerFactBound(limit: number): CanonicalSourceSqlBound {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > CANONICAL_SOURCE_RAW_KEY_LIMIT)
    throw new RangeError('Owner fact limit must be 1..100');
  const sqlBytes = Math.max(statementBytes(ownerFactsSql), statementBytes(labelOriginalsSql));
  const requestBytes = sqlBytes + jsonBytes(maxOwnerFactValues);
  const resultBytes = maxOwnerFactRow * limit;
  return sqlBound({
    candidateKeys: limit,
    nativeRows: 32 * limit + 48,
    identityMetadataRows: 0,
    emptySeeks: 2 * limit + 8,
    nativePoints: 2 * limit + 8,
    witnessKeys: 0,
    statements: 1,
    bytes: requestBytes + resultBytes,
  });
}

export function canonicalSourceRawWindowBound(limit: number): CanonicalSourceSqlBound {
  const owner = canonicalSourceOwnerFactBound(limit);
  const collection = sqlBound({
    candidateKeys: limit,
    nativeRows: 32 * limit + 48,
    identityMetadataRows: 0,
    emptySeeks: 2 * limit + 8,
    nativePoints: 2 * limit + 8,
    witnessKeys: 0,
    statements: 1,
    bytes: Math.max(owner.bytes, ownerFactsCeiling()),
  });
  return owner.bytes >= collection.bytes ? owner : collection;
}

export function CANONICAL_SOURCE_RECEIVING_COST() {
  return memoizedValue(CANONICAL_SOURCE_RECEIVING_COST, () =>
    Object.freeze({
      metadata: metadataBound(),
      sourceScope: CANONICAL_SOURCE_STATEMENTS().scope.bound,
      sourceHead: CANONICAL_SOURCE_STATEMENTS().head.bound,
      sourceGeneration: CANONICAL_SOURCE_STATEMENTS().generation.bound,
      seek: CANONICAL_SOURCE_STATEMENTS().seek.bound,
      group(limit: number): CanonicalSourceSqlBound {
        return canonicalSourceGroupStatement(limit).bound;
      },
      state: sumBounds(
        metadataBound(),
        CANONICAL_SOURCE_STATEMENTS().scope.bound,
        CANONICAL_SOURCE_STATEMENTS().head.bound,
        CANONICAL_SOURCE_STATEMENTS().generation.bound,
      ),
    }),
  );
}

function observation() {
  return memoizedValue(observation, () =>
    sumBounds(
      metadataBound(),
      sqlBound({
        candidateKeys: 0,
        nativeRows: 40,
        nativePoints: 8,
        emptySeeks: 8,
        statements: 3,
        identityMetadataRows: 0,
        witnessKeys: 0,
        bytes: 8192,
      }),
      CANONICAL_SOURCE_STATEMENTS().scope.bound,
      identitySweepBound(),
    ),
  );
}
function begin() {
  return memoizedValue(begin, () =>
    sumBounds(
      CANONICAL_SOURCE_STATEMENTS().sourceLock.bound,
      CANONICAL_SOURCE_STATEMENTS().factLock.bound,
      CANONICAL_SOURCE_STATEMENTS().workingGeneration.bound,
      CANONICAL_SOURCE_STATEMENTS().abandon.bound,
      CANONICAL_SOURCE_STATEMENTS().retainedGenerations.bound,
      CANONICAL_SOURCE_STATEMENTS().insertGeneration.bound,
      SELECTED_COST().enqueue,
    ),
  );
}
const repairWrite = (limit: number) =>
  sumBounds(
    CANONICAL_SOURCE_STATEMENTS().sourceLock.bound,
    CANONICAL_SOURCE_STATEMENTS().factLock.bound,
    CANONICAL_SOURCE_STATEMENTS().generationLock.bound,
    repeatBound(CANONICAL_SOURCE_STATEMENTS().insertReference.bound, limit),
    CANONICAL_SOURCE_STATEMENTS().updateFrontier.bound,
    SELECTED_COST().enqueue,
  );
function publish() {
  return memoizedValue(publish, () =>
    sumBounds(
      CANONICAL_SOURCE_STATEMENTS().sourceLock.bound,
      CANONICAL_SOURCE_STATEMENTS().factLock.bound,
      CANONICAL_SOURCE_STATEMENTS().generationLock.bound,
      // One same-client locked Semantic scope commit (exact summary and scope keys).
      sqlBound({
        candidateKeys: 0,
        nativeRows: 16,
        identityMetadataRows: 0,
        emptySeeks: 2,
        nativePoints: 2,
        witnessKeys: 0,
        statements: 1,
        bytes: 8192,
      }),
      CANONICAL_SOURCE_STATEMENTS().completeGeneration.bound,
      CANONICAL_SOURCE_STATEMENTS().publishHead.bound,
    ),
  );
}
function readback() {
  return memoizedValue(readback, () => sumBounds(observation(), CANONICAL_SOURCE_STATEMENTS().headGeneration.bound));
}
function executionAttempt() {
  return memoizedValue(executionAttempt, () =>
    sumBounds(OPERATIONAL_WORK_COST().attempt, SELECTED_COST().enqueue, SELECTED_COST().rollback),
  );
}
function executionEnvelope() {
  return memoizedValue(executionEnvelope, () =>
    sumBounds(
      SELECTED_COST().consume,
      repeatBound(executionAttempt(), CANONICAL_SOURCE_ATTEMPTS()),
      SELECTED_CLEANUP_DECLARATION(),
    ),
  );
}

const termsByObservation = new WeakMap<
  LibrarySemanticObservationCapability,
  ReturnType<typeof buildCanonicalSourceTerms>
>();
function buildCanonicalSourceTerms(observations: LibrarySemanticObservationCapability) {
  return Object.freeze({
    observation: observation(),
    begin: begin(),
    rawWindow: canonicalSourceRawWindowBound(CANONICAL_SOURCE_RAW_KEY_LIMIT),
    mapping: canonicalSourceMappingBound(CANONICAL_SOURCE_RAW_KEY_LIMIT, observations),
    repairWrite: repairWrite(CANONICAL_SOURCE_RAW_KEY_LIMIT),
    publish: publish(),
    readback: readback(),
    seek: CANONICAL_SOURCE_STATEMENTS().seek.bound,
    group: canonicalSourceGroupStatement(CANONICAL_SOURCE_RAW_KEY_LIMIT).bound,
    executionEnvelope: executionEnvelope(),
  });
}
export function CANONICAL_SOURCE_TERMS(
  observations: LibrarySemanticObservationCapability = librarySemanticObservations(),
) {
  let terms = termsByObservation.get(observations);
  if (!terms) {
    terms = buildCanonicalSourceTerms(observations);
    termsByObservation.set(observations, terms);
  }
  return terms;
}

const repairByObservation = new WeakMap<LibrarySemanticObservationCapability, Bound>();
export function CANONICAL_SOURCE_REPAIR_STEP(
  observations: LibrarySemanticObservationCapability = librarySemanticObservations(),
) {
  let repair = repairByObservation.get(observations);
  if (!repair) {
    repair = sumBounds(
      observation(),
      observation(),
      CANONICAL_SOURCE_STATEMENTS().predecessorScope.bound,
      CANONICAL_SOURCE_STATEMENTS().restartScopeCapture.bound,
      CANONICAL_SOURCE_STATEMENTS().retireEmptyLogicalScope.bound,
      CANONICAL_SOURCE_TERMS(observations).rawWindow,
      CANONICAL_SOURCE_TERMS(observations).mapping,
      CANONICAL_SOURCE_TERMS(observations).repairWrite,
      executionEnvelope(),
    );
    repairByObservation.set(observations, repair);
  }
  return repair;
}
export function CANONICAL_SOURCE_PUBLICATION_STEP() {
  return memoizedValue(CANONICAL_SOURCE_PUBLICATION_STEP, () =>
    sumBounds(observation(), publish(), executionEnvelope()),
  );
}
export function CANONICAL_SOURCE_IDENTITY_PUBLICATION_STEP() {
  return memoizedValue(CANONICAL_SOURCE_IDENTITY_PUBLICATION_STEP, () => {
    const sql = CANONICAL_SOURCE_STATEMENTS();
    return sumBounds(
      observation(),
      publish(),
      executionEnvelope(),
      repeatBound(sql.foreignServingCut.bound, 2),
      sql.foreignServingPublishedJob.bound,
      sql.foreignServingNativeSeal.bound,
      sql.completeForeignServingCut.bound,
    );
  });
}
export function CANONICAL_SOURCE_COMPLETED_READBACK() {
  return memoizedValue(CANONICAL_SOURCE_COMPLETED_READBACK, () => readback());
}

const declarationByObservation = new WeakMap<
  LibrarySemanticObservationCapability,
  ReturnType<typeof buildCanonicalSourceDeclaration>
>();
function buildCanonicalSourceDeclaration(observations: LibrarySemanticObservationCapability) {
  return Object.freeze({
    status: 'complete' as const,
    axes: CANONICAL_SOURCE_AXES(),
    limits: Object.freeze({
      rawKeys: CANONICAL_SOURCE_RAW_KEY_LIMIT,
      zoneAggregate: CANONICAL_SOURCE_ZONE_AGGREGATE,
      generations: CANONICAL_SOURCE_GENERATION_CAPACITY,
      scopes: CANONICAL_SOURCE_SCOPE_CAPACITY,
      attempts: CANONICAL_SOURCE_ATTEMPTS(),
      identitySweepHomes: CANONICAL_SOURCE_IDENTITY_SWEEP_HOMES,
      identitySweeps: CANONICAL_SOURCE_IDENTITY_SWEEPS,
    }),
    statements: CANONICAL_SOURCE_STATEMENTS(),
    terms: CANONICAL_SOURCE_TERMS(observations),
    repair: CANONICAL_SOURCE_REPAIR_STEP(observations),
    publication: CANONICAL_SOURCE_PUBLICATION_STEP(),
    identityPublication: CANONICAL_SOURCE_IDENTITY_PUBLICATION_STEP(),
    readback: CANONICAL_SOURCE_COMPLETED_READBACK(),
    receiving: CANONICAL_SOURCE_RECEIVING_COST(),
  });
}
export function CANONICAL_SOURCE_DECLARATION(
  observations: LibrarySemanticObservationCapability = librarySemanticObservations(),
) {
  let declaration = declarationByObservation.get(observations);
  if (!declaration) {
    declaration = buildCanonicalSourceDeclaration(observations);
    declarationByObservation.set(observations, declaration);
  }
  return declaration;
}

/** Adapter edge for the existing eight-axis native observer. Canonical SQL declares zero engine requests. */
export function canonicalSourceWorkDimensions(bound: Bound): WorkDimensions {
  const declared = declareBound(bound);
  if (declared.engineRequests !== 0)
    throw new TypeError('Canonical Source cannot map engine requests to the native SQL observer');
  return Object.freeze({
    candidateKeys: declared.candidateKeys,
    nativeRows: declared.nativeRows,
    identityMetadataRows: declared.identityMetadataRows,
    emptySeeks: declared.emptySeeks,
    nativePoints: declared.nativePoints,
    witnessKeys: declared.witnessKeys,
    statements: declared.statements,
    bytes: declared.bytes,
  });
}

export function canonicalSourceCallAllowance(bound: Bound = CANONICAL_SOURCE_REPAIR_STEP()): Readonly<{
  rawKeys: number;
  nativeRows: number;
  nativePoints: number;
  emptySeeks: number;
  statements: number;
  bytes: number;
  identityMetadataRows: number;
}> {
  const declared = canonicalSourceWorkDimensions(bound);
  if (declared.candidateKeys > CANONICAL_SOURCE_RAW_KEY_LIMIT)
    throw new TypeError('Canonical Source step exceeds the native 100 raw ceiling');
  return Object.freeze({
    rawKeys: CANONICAL_SOURCE_RAW_KEY_LIMIT,
    nativeRows: declared.nativeRows,
    nativePoints: declared.nativePoints,
    emptySeeks: declared.emptySeeks,
    statements: declared.statements,
    bytes: declared.bytes,
    identityMetadataRows: declared.identityMetadataRows,
  });
}

export function assertCanonicalSourceStatement(
  statement: CanonicalSourceStatement,
  values: readonly unknown[],
): CanonicalSourceSqlBound {
  const requestBytes = statementBytes(statement) + jsonBytes(values);
  if (requestBytes > statement.requestBytes)
    throw new TypeError('Canonical Source statement exceeds its request bound');
  if (statement.bound.engineRequests !== 0)
    throw new TypeError('Canonical Source statement cannot issue engine requests');
  if (!withinCeiling(statement.bound, statement.bound)) throw new TypeError('Canonical Source statement is unbounded');
  return statement.bound;
}

export function canonicalSourceRawSplit(
  keys: readonly CanonicalSourceRawKey[],
  canonicalSubjectId?: string | null,
): CanonicalSourceRawSplit {
  const seen = new Set<string>();
  let candidateKeys = 0,
    duplicateKeys = 0,
    aliasKeys = 0;
  for (const key of keys) {
    if (seen.has(key.storedSubjectId)) {
      duplicateKeys += 1;
      continue;
    }
    seen.add(key.storedSubjectId);
    if (canonicalSubjectId && key.storedSubjectId !== canonicalSubjectId) aliasKeys += 1;
    else candidateKeys += 1;
  }
  return Object.freeze({
    candidateKeys,
    aliasKeys,
    duplicateKeys,
    lookaheadKeys: 0,
    internalDriverKeys: 0,
  });
}

export function canonicalSourceRawTotal(split: CanonicalSourceRawSplit): number {
  const total =
    split.candidateKeys + split.aliasKeys + split.duplicateKeys + split.lookaheadKeys + split.internalDriverKeys;
  if (!Number.isSafeInteger(total) || total < 0) throw new TypeError('Canonical Source raw split overflow');
  if (total > CANONICAL_SOURCE_RAW_KEY_LIMIT)
    throw new TypeError('Canonical Source raw split exceeds the native 100 ceiling');
  return total;
}

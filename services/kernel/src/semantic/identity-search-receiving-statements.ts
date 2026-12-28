import type { Pool } from 'pg';
import { identitySearchSourcePageCosts } from './identity-search-source-page-work.ts';
import { identityErasureRolePairSql, identityErasureRolesSql } from './erasure-producer.ts';
import { readCreatorTermBudgetSql } from './credit-search-creators.ts';
import structuralHomeGate from './identity-epoch-store-select-home-gate.sql';
import { memoizedValue } from '../memoized.ts';
import {
  receivingSqlKey,
  retainOriginalSearchResponse,
  withOriginalSearchResponseCapacity,
} from './identity-search-receiving-work.ts';
import receivingJob from './identity-epoch-store-receiving-job.sql';
import receivingPlan from './identity-epoch-store-receiving-plan.sql';
import receivingLookup from './identity-epoch-store-receiving-lookup.sql';
import receivingSelection from './identity-receiving-selection-read.sql';
import searchProgressRead from './identity-search-receiving-progress-read.sql';
import searchProgressObserve from './identity-search-receiving-progress-observe.sql';
import searchProgressInsert from './identity-search-receiving-progress-insert.sql';
import searchProgressAdvance from './identity-search-receiving-progress-advance.sql';
import searchProgressRelease from './identity-search-receiving-progress-release.sql';
import searchUnreleased from './identity-search-receiving-unreleased.sql';
import searchPredecessor from './identity-search-receiving-predecessor.sql';
import nativeCommit from './identity-epoch-store-insert-native-commit.sql';
import partitionRead from '../partition/read.sql';
import commandTime from '../command/time.sql';
import commandFence from '../command/fence.sql';
import commandNoEffect from '../command/no-effect-fence.sql';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import type { SearchReceivingWorkDeclaration } from './identity-search-receiving-work.ts';
import { searchNativeReceivingStatements } from '../search/identity-receiving-native-store.ts';
import { searchNativeReceivingSqlCost } from '../search/identity-receiving-native-work.ts';
import participantStep from '../search/identity-epoch-participant-step.sql';
import participantReplay from '../search/identity-epoch-participant-replay.sql';
import participantJob from './identity-epoch-store-select-job.sql';
import participantAck from './identity-epoch-store-select-ack.sql';
import nativeDefinition from '../search/identity-receiving-native-definition.sql';
import {
  searchReceivingCaptureStatements,
  searchReceivingCaptureStatementCosts,
} from './identity-search-receiving-capture.ts';
import sourceSupportControl from './identity-epoch-store-select-control.sql';
import sourceMappingStep from './identity-epoch-store-select-step.sql';
import sourceSupportInputs from './identity-source-support-inputs.sql';
import sourceSupportOriginals from './identity-source-support-originals.sql';
import sourceSupportGroups from './identity-source-support-groups.sql';
import sourceBindingLookup from './public-filter-source-binding-lookup.sql';
import sourceBindingRegister from './public-filter-source-binding-register.sql';
import sourceBindingDefine from './public-filter-source-binding-define.sql';
import readStatementTimeout from './read-statement-timeout.sql';
import restoreStatementTimeout from './restore-statement-timeout.sql';
import sourceDefinitionRead from './public-filter-source-binding-definition.sql';
import releaseExists from './definitions-exists.sql';
import releaseRead from './definitions-read.sql';
import activeReleaseRead from './definitions-active.sql';
import readListingCounts from '../library/listing-counts.sql';
import readPublicFigures from '../rating/public-figures-read.sql';
import {
  readCanonicalStatementCountSql,
  readCanonicalStatementPresenceSql,
  readWideCanonicalStatementCountSql,
} from './identity-search-index-statements.ts';
import { SEARCH_INDEX_SMALL_WINDOW, SEARCH_INDEX_STATEMENT_KEYS } from './contract/identity-values.ts';
import { readSearchCanonicalGenerationSql } from './search-snapshot.ts';
import composedReleaseRead from './composite-read.sql';
import contextOwnerRead from './context-read-creator.sql';
import contextCommunityRead from './context-read-community.sql';
import extensionHeadRead from './extension-active.sql';
import extensionRead from './extension-read.sql';
import eligibilityRead from './scope-leaf-evidence-eligibility.sql';
import sourceVisibilityRead from './read-visibility.sql';
import { readIdentitySearchIndexTermSlotShapeSql } from './identity-search-index-terms.ts';
import projectionReleasesRead from './definitions-read-bodies.sql';
import projectionPrivacyRead from './public-filter-projection-head-read.sql';
import projectionBuildRead from './public-filter-projection-build-read.sql';
import {
  invalidateProjectionBuildSql,
  lockProjectionBuildForHeadsSql,
  lockProjectionBuildForRetirementSql,
  retireProjectionHeadSql,
  verifyCompletedPublicFilterProjectionSql,
} from './public-filter-projection-build-control.ts';
import projectionBuildStart from './public-filter-projection-build-start.sql';
import projectionPageRead from './public-filter-projection-page.sql';
import projectionCurrentHead from './public-filter-projection-head-current.sql';
import { permissionCheckStatements } from '../access/permission.ts';

type Cost = readonly [rows: number, points: number, statements: number, bytes: number, emptySeeks: number];

function commandStatementCosts(): readonly (readonly [string, Cost])[] {
  // The Core compiled controls preserve Reylo's current source tag in the dispatched text.
  return [
    [commandTime['~standard'].query.text, [1, 1, 1, 128, 0]],
    [commandFence['~standard'].query.text, [2, 2, 1, 2048, 0]],
    [commandNoEffect['~standard'].query.text, [1, 1, 1, 256, 0]],
  ];
}

/** A receipt updates only Search writer custody, the native commit and the event fence.
 * None enqueues a receiving capture, so the required pre-COMMIT scan is one empty seek.
 */
export function originalSearchResponseWork(pool: Pool, partition: number, receipt: string) {
  const statements = [
    'BEGIN ISOLATION LEVEL SERIALIZABLE',
    searchReceivingCaptureStatements.enable,
    "SET LOCAL lock_timeout = '200ms'",
    "SET LOCAL statement_timeout = '<remaining>ms'",
    commandTime['~standard'].query.text,
    receipt,
    nativeCommit.sql,
    "SET LOCAL statement_timeout = '<remaining>ms'",
    commandFence['~standard'].query.text,
    searchReceivingCaptureStatements.next,
    'COMMIT',
    'ROLLBACK',
  ];
  return {
    dispatch<T>(send: () => Promise<T>) {
      return withOriginalSearchResponseCapacity(pool, statements, send);
    },
    retain<T>(write: () => Promise<T>) {
      return retainOriginalSearchResponse(pool, partition, write);
    },
  };
}

/** Exact Semantic Source SQL reached while a fixed Search participant proves original custody. */
function sourceStatementCosts(): readonly (readonly [string, Cost])[] {
  return memoizedValue(
    sourceStatementCosts,
    () =>
      [
        [sourceSupportControl.sql, [1, 1, 1, 512, 1]],
        [sourceMappingStep.sql, [1, 1, 1, 4096, 1]],
        [sourceSupportInputs.sql, [2, 2, 1, 1024, 1]],
        [sourceSupportOriginals.sql, [1, 1, 1, 512, 1]],
        [sourceSupportGroups.sql, [1, 1, 1, 512, 1]],
        [sourceBindingLookup.sql, [4, 12, 1, 32768, 4]],
        [sourceBindingRegister.sql, [1, 1, 1, 1024, 1]],
        [sourceBindingDefine.sql, [1, 1, 1, 32768, 1]],
        [sourceDefinitionRead.sql, [4, 10, 1, 32768, 4]],
        [readStatementTimeout.sql, [1, 1, 1, 1024, 0]],
        [restoreStatementTimeout.sql, [1, 1, 1, 512, 0]],
        [releaseExists.sql, [1, 1, 1, 512, 1]],
        [releaseRead.sql, [1, 1, 1, 65536, 1]],
        [activeReleaseRead.sql, [1, 1, 1, 1024, 1]],
        [readListingCounts.sql, [1, 1, 1, 1024, 1]],
        [readPublicFigures['~standard'].query.text, [1, 1, 1, 2048, 1]],
        [readCanonicalStatementCountSql, [SEARCH_INDEX_SMALL_WINDOW + 1, SEARCH_INDEX_SMALL_WINDOW + 1, 1, 1024, 1]],
        [readCanonicalStatementPresenceSql, [1, 1, 1, 512, 1]],
        [readCreatorTermBudgetSql, [1, 1, 1, 512, 1]],
        [
          readWideCanonicalStatementCountSql,
          [SEARCH_INDEX_STATEMENT_KEYS + 1, SEARCH_INDEX_STATEMENT_KEYS + 1, 1, 1024, 1],
        ],
        [readSearchCanonicalGenerationSql, [1, 1, 1, 512, 1]],
        [composedReleaseRead.sql, [1, 1, 1, 1024, 1]],
        [contextOwnerRead.sql, [1, 1, 1, 512, 1]],
        [contextCommunityRead.sql, [1, 1, 1, 512, 1]],
        [extensionHeadRead.sql, [1, 1, 1, 512, 1]],
        [extensionRead.sql, [1, 1, 1, 65536, 1]],
        [eligibilityRead.sql, [1, 1, 1, 1024, 1]],
        [sourceVisibilityRead.sql, [1, 1, 1, 512, 1]],
        [readIdentitySearchIndexTermSlotShapeSql, [4, 4, 1, 1024, 4]],
        [projectionReleasesRead.sql, [1, 1, 1, 65536, 1]],
        [projectionPrivacyRead.sql, [1, 1, 1, 512, 1]],
        [projectionBuildRead.sql, [1, 1, 1, 2048, 1]],
        [lockProjectionBuildForRetirementSql, [1, 1, 1, 1024, 1]],
        [retireProjectionHeadSql, [2, 2, 1, 1024, 1]],
        [invalidateProjectionBuildSql, [1, 1, 1, 1024, 1]],
        [lockProjectionBuildForHeadsSql, [1, 1, 1, 512, 1]],
        [verifyCompletedPublicFilterProjectionSql, [7, 7, 1, 2048, 1]],
        [projectionBuildStart.sql, [1, 1, 1, 2048, 0]],
        [projectionPageRead.sql, [1, 1, 1, 131072, 1]],
        [projectionCurrentHead.sql, [2, 2, 1, 1024, 1]],
        [permissionCheckStatements.time, [1, 1, 1, 512, 1]],
        [
          "SELECT 1 FROM semantic.context_extension e WHERE e.route=$1 AND e.context_id=$2 AND e.digest=$3 AND (\n        EXISTS (SELECT 1 FROM semantic.context_extension_head(e.route,e.context_id) h WHERE h.digest=e.digest)\n        OR EXISTS (SELECT 1 FROM editorial.write_basis b JOIN access.account a\n          ON a.route=((get_byte(uuid_send(b.principal_id),10)*256)+get_byte(uuid_send(b.principal_id),11))\n          AND a.account_id=b.principal_id AND a.state='active' AND NOT a.authn_fenced\n          WHERE b.partition_no=e.route/16 AND b.transaction_id=e.recorded_transaction_id AND b.principal_kind='account'))",
          [1, 1, 1, 2048, 1],
        ],
      ] satisfies readonly (readonly [string, Cost])[],
  );
}

/** Literal inventory used by production calls, including the private pre-COMMIT capture planner. */
export const receivingStatements = Object.freeze({
  pendingJobScope: `SELECT j.scope_digest FROM semantic.identity_epoch_job j
    JOIN semantic.identity_epoch_native_commit c
      ON (c.partition_no,c.transaction_id)=(j.partition_no,j.recorded_transaction_id)
    JOIN core.partition p ON p.partition_no=j.partition_no AND p.write_state='active' AND p.epoch=c.epoch
    WHERE (j.partition_no,j.job_id,j.epoch)=($1,$2,$3) AND j.state='pending'
      AND c.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid`,
  inputBasis:
    'SELECT control_partition,terminal,generation,owner_epoch FROM semantic.identity_epoch_input WHERE partition_no=$1 AND job_id=$2 ORDER BY terminal LIMIT 2',
  originalMembership:
    'SELECT 1 FROM semantic.identity_epoch_original WHERE partition_no=$1 AND generation=$2 AND original=$3 AND terminal=$4 AND present',
  libraryReplay: `SELECT c.transaction_id,c.epoch,c.position FROM semantic.identity_epoch_receiving_record r
       JOIN semantic.identity_epoch_native_commit c
         ON (c.partition_no,c.transaction_id)=(r.partition_no,r.transaction_id)
       WHERE r.partition_no=$1 AND r.job_id=$2 AND r.job_epoch=$3 AND r.effect_key=$4 AND r.original=$5`,
  existingPlan:
    'SELECT binding_digest FROM semantic.identity_epoch_receiving_plan WHERE partition_no=$1 AND job_id=$2 AND effect_key=$3',
  completedStep: `SELECT 1 FROM semantic.identity_epoch_ack WHERE partition_no=$1 AND job_id=$2 AND step=$3
      AND progress->>'state'='complete'`,
  expectEffect: `INSERT INTO semantic.identity_epoch_effect_receipt(partition_no,job_id,step,effect_key,kind)
      VALUES($1,$2,$3,$4,$5)`,
  insertPlan: `INSERT INTO semantic.identity_epoch_receiving_plan(partition_no,job_id,job_epoch,effect_key,binding,binding_digest,transaction_id)
        VALUES($1,$2,$3,$4,$5,$6,$7)`,
  acceptedReplay: `SELECT r.transaction_id,r.binding_digest,c.epoch,c.position FROM semantic.identity_epoch_receiving_record r
      JOIN semantic.identity_epoch_native_commit c ON (c.partition_no,c.transaction_id)=(r.partition_no,r.transaction_id)
      WHERE r.partition_no=$1 AND r.job_id=$2 AND r.effect_key=$3
      AND c.purpose='identity-receiving-record' AND c.xmin=r.xmin
      AND c.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid`,
  acceptedGate: `SELECT pending_job,pending_epoch FROM semantic.identity_epoch_receiving_gate
        WHERE partition_no=$1 AND owner_id=$2 AND original=$3 AND owner_epoch=$4 FOR UPDATE`,
  retainGate: `INSERT INTO semantic.identity_epoch_receiving_gate(partition_no,owner_id,original,owner_epoch,pending_job,pending_epoch)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(partition_no,owner_id,original) DO UPDATE
      SET pending_job=EXCLUDED.pending_job,pending_epoch=EXCLUDED.pending_epoch
      WHERE semantic.identity_epoch_receiving_gate.owner_epoch=EXCLUDED.owner_epoch AND
       (semantic.identity_epoch_receiving_gate.pending_job IS NULL OR
        (semantic.identity_epoch_receiving_gate.pending_job,semantic.identity_epoch_receiving_gate.pending_epoch)=(EXCLUDED.pending_job,EXCLUDED.pending_epoch))
      RETURNING owner_id`,
  insertAccepted: `INSERT INTO semantic.identity_epoch_receiving_record
        (partition_no,job_id,job_epoch,effect_key,owner_id,original,owner_epoch,binding,binding_digest,plan,source_hold,transaction_id,native_hold)
        SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
          jsonb_build_object('partition',c.partition_no,'transactionId',c.transaction_id,
            'epoch',c.epoch,'position',c.position::text),$11,$12
        FROM semantic.identity_epoch_native_commit c
        WHERE c.partition_no=$1 AND c.transaction_id=$11 AND c.purpose='identity-receiving-record'`,
  lookupGate: `SELECT pending_job,pending_epoch FROM semantic.identity_epoch_receiving_gate
    WHERE partition_no=$1 AND owner_id=$2 AND original=$3 AND owner_epoch=$4 FOR UPDATE`,
  sameCommandApplied: `SELECT 1 FROM semantic.identity_epoch_receiving_effect e
        JOIN semantic.identity_epoch_native_commit c ON (c.partition_no,c.transaction_id)=(e.partition_no,e.transaction_id)
        JOIN semantic.identity_epoch_step s ON (s.partition_no,s.transaction_id)=(e.partition_no,e.transaction_id)
        WHERE e.partition_no=$1 AND e.job_id=$2 AND e.effect_key=$3 AND e.transaction_id=$4
        AND c.purpose=$5 AND c.xmin=e.xmin AND s.xmin=c.xmin
        AND s.job_id=e.job_id AND s.job_epoch=$6 AND s.step=$5 AND s.version=1
        AND s.scope_digest=$7 AND s.frontier=e.frontier AND s.native_epoch=c.epoch AND s.native_position=c.position`,
  insertApplied: `INSERT INTO semantic.identity_epoch_receiving_effect(partition_no,job_id,effect_key,transaction_id,frontier)
      VALUES($1,$2,$3,$4,$5)`,
  expectedApplied: `SELECT native_partition,native_epoch,native_position,native_transaction_id
      FROM semantic.identity_epoch_effect_receipt WHERE partition_no=$1 AND job_id=$2 AND step=$3 AND effect_key=$4 FOR UPDATE`,
  controlCustody: `SELECT c.transaction_id,c.epoch,c.position FROM semantic.identity_epoch_native_commit c
        JOIN semantic.identity_epoch_receiving_custody a ON (a.partition_no,a.transaction_id)=(c.partition_no,c.transaction_id)
        WHERE a.partition_no=$1 AND a.job_id=$2 AND a.effect_key=$3 AND c.purpose='identity-receiving-custody' AND c.xmin=a.xmin
        AND c.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid`,
  acknowledgeApplied: `UPDATE semantic.identity_epoch_effect_receipt SET native_partition=$5,native_epoch=$6,native_position=$7,native_transaction_id=$8
      WHERE partition_no=$1 AND job_id=$2 AND step=$3 AND effect_key=$4 AND native_transaction_id IS NULL`,
  insertCustody: `INSERT INTO semantic.identity_epoch_receiving_custody(partition_no,job_id,effect_key,transaction_id) VALUES($1,$2,$3,$4)`,
  publishedCustody: `SELECT 1 FROM semantic.identity_epoch_effect_receipt e
       JOIN semantic.identity_epoch_receiving_custody a ON
        (a.partition_no,a.job_id,a.effect_key)=(e.partition_no,e.job_id,e.effect_key)
       JOIN semantic.identity_epoch_native_commit c ON
        (c.partition_no,c.transaction_id)=(a.partition_no,a.transaction_id)
       WHERE e.partition_no=$1 AND e.job_id=$2 AND e.step=$3 AND e.effect_key=$4
        AND (e.native_partition,e.native_epoch,e.native_position,e.native_transaction_id)=($5,$6,$7,$8)
        AND c.purpose='identity-receiving-custody' AND c.xmin=a.xmin
        AND c.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid`,
  releaseGate: `UPDATE semantic.identity_epoch_receiving_gate SET pending_job=NULL,pending_epoch=NULL
      WHERE partition_no=$1 AND owner_id=$2 AND original=$3 AND owner_epoch=$4 AND pending_job=$5 AND pending_epoch=$6`,
});
/** Additional exact literals dispatched by the canonical command/read and role executors.
 * statement_timeout is the sole numeric template; all other statements compare exact normalized text.
 */
export function commonSearchReceivingStatements(): readonly string[] {
  return memoizedValue(commonSearchReceivingStatements, () =>
    Object.freeze([
      ...new Map(
        [
          ...Object.entries(receivingStatements)
            .filter(([name]) => name !== 'libraryReplay')
            .map(([, sql]) => sql),
          ...Object.values(searchReceivingCaptureStatements),
          receivingJob.sql,
          receivingPlan.sql,
          receivingLookup.sql,
          receivingSelection.sql,
          searchProgressRead.sql,
          searchProgressObserve.sql,
          searchProgressInsert.sql,
          searchProgressAdvance.sql,
          searchProgressRelease.sql,
          searchUnreleased.sql,
          searchPredecessor.sql,
          nativeCommit.sql,
          partitionRead.sql,
          ...commandStatementCosts().map(([sql]) => sql),
          participantStep.sql,
          participantReplay.sql,
          participantJob.sql,
          participantAck.sql,
          ...identitySearchSourcePageCosts().map(({ sql }) => sql),
          nativeDefinition.sql,
          ...sourceStatementCosts().map(([sql]) => sql),
          'BEGIN ISOLATION LEVEL SERIALIZABLE',
          'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
          'BEGIN ISOLATION LEVEL REPEATABLE READ',
          'BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY',
          'BEGIN',
          'ROLLBACK',
          'COMMIT',
          "SET LOCAL lock_timeout = '200ms'",
          "SET LOCAL statement_timeout = '<remaining>ms'",
          "SELECT set_config('semantic.erasure_native_transaction',$1,true)",
          `INSERT INTO semantic.erasure_source_role(partition_no,transaction_id,account_id,role)
      SELECT $1,$2,account_id,role FROM unnest($3::uuid[],$4::text[]) AS input(account_id,role) ON CONFLICT DO NOTHING`,
          identityErasureRolesSql,
          identityErasureRolePairSql,
        ].map((sql) => [receivingSqlKey(sql), sql] as const),
      ).values(),
    ]),
  );
}

/** Both statements have an explicit bounded raw size, independent of observed result rows. */
export function searchReceivingOwnedPageStatements() {
  return memoizedValue(searchReceivingOwnedPageStatements, () =>
    Object.freeze([
      Object.freeze({ sql: searchNativeReceivingStatements().copies.sql, kind: 'copies' as const }),
      Object.freeze({ sql: searchNativeReceivingStatements().insertCopies.sql, kind: 'insertCopies' as const }),
    ]),
  );
}
const work = ([nativeRows, nativePoints, statements, bytes, emptySeeks]: Cost): WorkDimensions =>
  Object.freeze({
    candidateKeys: 0,
    identityMetadataRows: 0,
    nativeRows,
    nativePoints,
    witnessKeys: 0,
    statements,
    bytes,
    emptySeeks,
  });
/** Immediate costs below include FKs, sequence work and both operational queues. Their complete
 * original-role deferred capture is additionally traversed and reserved on the same client before
 * COMMIT by identity-search-receiving-capture.ts. It cannot be replaced by the maintenance roles.
 */
export function searchReceivingDeferredCaptureStatements() {
  return memoizedValue(searchReceivingDeferredCaptureStatements, () =>
    Object.freeze([
      receivingStatements.expectEffect,
      receivingStatements.insertPlan,
      receivingStatements.insertAccepted,
      receivingStatements.insertApplied,
      receivingStatements.acknowledgeApplied,
      receivingStatements.insertCustody,
      participantStep.sql,
    ]),
  );
}
const receivingCost: Partial<Record<keyof typeof receivingStatements, Cost>> = {
  pendingJobScope: [3, 3, 1, 512, 1],
  inputBasis: [2, 1, 1, 512, 1],
  originalMembership: [1, 1, 1, 256, 1],
  libraryReplay: [2, 2, 1, 512, 1],
  existingPlan: [1, 1, 1, 256, 1],
  completedStep: [1, 1, 1, 256, 1],
  expectEffect: [5, 5, 5, 1280, 0],
  insertPlan: [8, 8, 8, 8192, 0],
  insertAccepted: [7, 7, 7, 16384, 0],
  insertApplied: [6, 6, 6, 4096, 0],
  acknowledgeApplied: [3, 3, 3, 1024, 0],
  insertCustody: [6, 6, 6, 1536, 0],
  acceptedReplay: [2, 2, 1, 512, 1],
  acceptedGate: [1, 1, 1, 256, 1],
  retainGate: [1, 2, 1, 512, 0],
  lookupGate: [1, 1, 1, 256, 1],
  sameCommandApplied: [3, 3, 1, 4096, 1],
  expectedApplied: [1, 1, 1, 512, 1],
  controlCustody: [2, 2, 1, 512, 1],
  publishedCustody: [3, 3, 1, 512, 1],
  releaseGate: [1, 1, 1, 256, 0],
};

/** Capture-enabled inventory plus the transitive Semantic Source closure read by the installed receiver.
 * Every supplied cost is an operation bound, never an observed rowCount refund.
 */
export function searchReceivingCapturedStatementCosts(): SearchReceivingWorkDeclaration['statements'] {
  const costs = new Map<string, Readonly<{ sql: string; work: WorkDimensions }>>();
  const add = (sql: string, cost: Cost) => costs.set(receivingSqlKey(sql), Object.freeze({ sql, work: work(cost) }));
  for (const { sql, work } of identitySearchSourcePageCosts())
    costs.set(receivingSqlKey(sql), Object.freeze({ sql, work }));
  for (const entry of searchReceivingCaptureStatementCosts) costs.set(receivingSqlKey(entry.sql), entry);
  for (const [name, sql] of Object.entries(receivingStatements)) {
    const cost = receivingCost[name as keyof typeof receivingStatements];
    if (name !== 'libraryReplay' && cost) add(sql, cost);
  }
  for (const [sql, cost] of [
    [receivingJob.sql, [3, 3, 1, 2048, 1]],
    [receivingPlan.sql, [3, 3, 1, 8192, 1]],
    [receivingLookup.sql, [8, 8, 1, 16384, 1]],
    [receivingSelection.sql, [3, 3, 1, 512, 1]],
    [searchProgressRead.sql, [2, 2, 1, 2560, 1]],
    [searchProgressObserve.sql, [2, 2, 1, 2560, 1]],
    [searchProgressInsert.sql, [2, 2, 1, 512, 0]],
    [searchProgressAdvance.sql, [1, 1, 1, 2560, 0]],
    [searchProgressRelease.sql, [1, 1, 1, 512, 0]],
    [searchUnreleased.sql, [1, 1, 1, 256, 1]],
    [searchPredecessor.sql, [14, 14, 1, 1024, 1]],
    [nativeCommit.sql, [2, 2, 1, 128, 0]],
    [partitionRead.sql, [1, 1, 1, 512, 1]],
    [structuralHomeGate.sql, [1, 1, 1, 1024, 1]],
    ["SELECT set_config('semantic.identity_prearm_effect_job',$1,true)", [1, 0, 1, 512, 0]],
    ...commandStatementCosts(),
    [participantStep.sql, [6, 6, 6, 4096, 0]],
    [participantReplay.sql, [5, 5, 1, 4096, 1]],
    [participantJob.sql, [1, 1, 1, 4096, 1]],
    [participantAck.sql, [3, 1, 1, 8192, 1]],
    [nativeDefinition.sql, [3, 3, 1, 2048, 1]],
  ] satisfies readonly (readonly [string, Cost])[])
    add(sql, cost);
  for (const [sql, cost] of sourceStatementCosts()) add(sql, cost);
  for (const sql of [
    'BEGIN ISOLATION LEVEL SERIALIZABLE',
    'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
    'BEGIN ISOLATION LEVEL REPEATABLE READ',
    'BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY',
    'BEGIN',
    'ROLLBACK',
    'COMMIT',
    "SET LOCAL lock_timeout = '200ms'",
    "SET LOCAL statement_timeout = '<remaining>ms'",
  ])
    add(sql, [0, 0, 1, 0, 0]);
  add("SELECT set_config('semantic.erasure_native_transaction',$1,true)", [1, 0, 1, 128, 0]);
  add(identityErasureRolesSql, [10, 2, 1, 2048, 1]);
  add(identityErasureRolePairSql, [3, 2, 1, 1024, 1]);
  for (const [name, statement] of Object.entries(searchNativeReceivingStatements())) {
    const [rows, points, bytes] = searchNativeReceivingSqlCost[name as keyof typeof searchNativeReceivingSqlCost];
    add(statement.sql, [rows, points, 1, bytes, 0]);
  }
  return Object.freeze([...costs.values()]);
}

/** The original local subtotal deliberately cannot admit the capture graph. Only the installed
 * composer uses the capture-enabled inventory together with its same-client pre-COMMIT planner.
 * Keeping this distinction prevents a legacy subtotal from silently treating deferred work as zero.
 */
export function searchReceivingOwnedStatementCosts(): SearchReceivingWorkDeclaration['statements'] {
  const deferred = new Set(searchReceivingDeferredCaptureStatements().map(receivingSqlKey));
  return Object.freeze(
    searchReceivingCapturedStatementCosts().filter(({ sql }) => !deferred.has(receivingSqlKey(sql))),
  );
}

const zeroOutside = Object.freeze({
  candidateKeys: 0,
  identityMetadataRows: 0,
  nativeRows: 0,
  nativePoints: 0,
  witnessKeys: 0,
  statements: 0,
  bytes: 0,
  emptySeeks: 0,
});
const productionNative = Object.freeze({
  resolvePlanned: Object.freeze({
    allowance: Object.freeze({ rows: 80, points: 80, statements: 24, bytes: 65536, engineRequests: 0 }),
    outsideSql: zeroOutside,
  }),
  readAndHold: Object.freeze({
    allowance: Object.freeze({ rows: 40, points: 40, statements: 16, bytes: 32768, engineRequests: 0 }),
    outsideSql: zeroOutside,
  }),
  revalidateHold: Object.freeze({
    allowance: Object.freeze({ rows: 40, points: 40, statements: 16, bytes: 32768, engineRequests: 0 }),
    outsideSql: zeroOutside,
  }),
  recordApplied: Object.freeze({
    allowance: Object.freeze({ rows: 48, points: 48, statements: 16, bytes: 32768, engineRequests: 0 }),
    outsideSql: zeroOutside,
  }),
  reconcileOriginal: Object.freeze({
    allowance: Object.freeze({ rows: 320, points: 320, statements: 72, bytes: 393216, engineRequests: 0 }),
    outsideSql: zeroOutside,
  }),
  releaseHold: Object.freeze({
    allowance: Object.freeze({ rows: 32, points: 32, statements: 12, bytes: 16384, engineRequests: 0 }),
    outsideSql: zeroOutside,
  }),
}) satisfies SearchReceivingWorkDeclaration['native'];

const productionOperations = [
  'resolvePlanned',
  'readAndHold',
  'revalidateHold',
  'recordApplied',
  'reconcileOriginal',
  'releaseHold',
] as const satisfies readonly (keyof typeof productionNative)[];

/** Trusted production composition: captured SQL inventory plus all six native operations. */
export function searchReceivingProductionDeclaration(): SearchReceivingWorkDeclaration {
  return memoizedValue(searchReceivingProductionDeclaration, () =>
    Object.freeze({
      statements: searchReceivingCapturedStatementCosts(),
      native: Object.freeze(
        Object.fromEntries(productionOperations.map((operation) => [operation, productionNative[operation]])),
      ) as SearchReceivingWorkDeclaration['native'],
    }),
  );
}

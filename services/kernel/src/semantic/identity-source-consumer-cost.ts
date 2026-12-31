import { memoizedValue } from '../memoized.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { COMMAND_DISPATCH_ALLOWANCE } from '../command/dispatch-lifetime.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { bindSemanticProducerRolesSql, exposeSemanticOriginSql } from './erasure-producer.ts';
import {
  composeIdentitySourceReachedCosts,
  IDENTITY_SOURCE_ORIGINAL_SCHEDULE,
  sumIdentitySourceWork,
  type IdentitySourceReachedDeclaration,
} from './identity-source-maintenance-config.ts';
import insert from './identity-source-consumer-custody-insert.sql';
import select from './identity-source-consumer-custody-select.sql';
import progressSQL from './identity-source-consumer-custody-progress.sql';
import appendSQL from './identity-source-consumer-custody-append.sql';
import historySQL from './identity-source-consumer-custody-history.sql';

// The selected path does not return arbitrarily large saved intent/sources.
// Receipt equality is performed on the native row. Its digest, accepted job and
// generation still resolve the very same immutable accepted input.
export const selectedClaimSQL = `SELECT c.generation::text,c.scope_digest,c.job_home,
  k.transaction_id AS binding_transaction_id
FROM semantic.identity_epoch_receipt_binding b
JOIN semantic.identity_epoch_receipt_claim c USING(partition_no,receipt_key,generation)
JOIN semantic.identity_epoch_receipt_claim_commit k USING(partition_no,receipt_key,generation)
JOIN semantic.identity_epoch_native_commit n ON n.partition_no=k.partition_no
  AND n.transaction_id=k.transaction_id AND n.purpose='admission' AND n.xmin=k.xmin
JOIN core.partition p ON p.partition_no=b.partition_no AND p.write_state='active'
  AND p.epoch=n.epoch AND p.position>=n.position
WHERE b.partition_no=$1 AND b.receipt_key=$2 AND b.state='accepted'
  AND b.intent_digest=$3 AND c.intent_digest=$3 AND c.job_id=$4 AND c.job_epoch=$5
  AND b.accepted_job=c.job_id AND b.accepted_epoch=c.job_epoch AND c.receipt=$6::jsonb
  AND octet_length(c.scope_digest)<=128 AND c.job_home BETWEEN 0 AND 4095
FOR UPDATE OF b FOR SHARE OF c,k,n,p`;
// The ordinary imported job query projects unbounded text. This selected literal
// proves the width before projecting it; it does not truncate or alter job intent.
export const selectedPublishedSQL = `SELECT j.scope_digest
FROM semantic.identity_epoch_job j
JOIN semantic.identity_epoch_native_commit n ON n.partition_no=j.partition_no
  AND n.transaction_id=j.recorded_transaction_id AND n.purpose='admission'
JOIN core.partition p ON p.partition_no=j.partition_no AND p.write_state='active'
  AND p.epoch=n.epoch AND p.position>=n.position
JOIN semantic.identity_epoch_control c ON c.partition_no=j.partition_no
WHERE j.partition_no=$1 AND j.job_id=$2 AND j.epoch=$3 AND j.state='published'
  AND octet_length(j.scope_digest)<=128
  AND c.published_epoch>=j.epoch AND c.pending_job IS DISTINCT FROM j.job_id
FOR SHARE OF j,n,p,c`;
export function IDENTITY_SOURCE_LOCAL_SQL() {
  return memoizedValue(IDENTITY_SOURCE_LOCAL_SQL, () =>
    Object.freeze({
      retained: select.sql,
      progress: progressSQL.sql,
      accepted: selectedClaimSQL,
      published: selectedPublishedSQL,
    }),
  );
}
export const sourcePrice = (rows: number, points: number, statements: number, bytes: number, seeks: number) =>
  Object.freeze({
    engineRequests: 0 as const,
    work: Object.freeze({
      candidateKeys: 0,
      nativeRows: rows,
      identityMetadataRows: 0,
      nativePoints: points,
      witnessKeys: 0,
      statements,
      bytes,
      emptySeeks: seeks,
    }),
  });
// Native indexed rows only: no candidate enumeration, Semantic identity mapping
// metadata or listing witness expansion. SELECTs fire no write/FK/row triggers.
// Scalar result sizes are schema-width JSON projections, including property names.
const scalarJSONBytes = (row: object) => Buffer.byteLength(JSON.stringify([row]));
const n19 = '9'.repeat(19),
  uuid36 = 'f'.repeat(36);
export function sourceLiterals() {
  return memoizedValue(sourceLiterals, () =>
    Object.freeze({
      retained: Object.freeze({
        sql: select.sql,
        rows: 6,
        points: 6,
        output: scalarJSONBytes({
          erasure_key: n19,
          binding_generation: n19,
          transaction_id: uuid36,
          owner_epoch: 2147483647,
          position: n19,
        }),
        // 13 operands: receipt_key<=160, digest64, three UUIDs, position/job
        // bigint strings, timestamp<=128, closed role<=9, four bounded integers.
        binds: 2 + 12 + 2 * 9 + 6 * (160 + 64 + 36 * 3 + 19 * 2 + 128 + 9) + 4 * 10,
      }),
      progress: Object.freeze({
        sql: progressSQL.sql,
        rows: 3,
        points: 3,
        // Combined directory/effect JSON is schema-bounded to 2048 bytes. The
        // literal scalar projection is separately bounded; NULLs are not a bound
        // on the eventual cursor. LIMIT 1 and the leading custody index bound reads.
        output:
          2048 +
          scalarJSONBytes({
            sequence: n19,
            state: 'transferred',
            directory_after: null,
            ticket_key: 'f'.repeat(64),
            effect_after: null,
            seal_digest: 'f'.repeat(64),
            replay_generation: n19,
            undo_generation: n19,
            restore_generation: n19,
            transaction_id: uuid36,
            owner_epoch: 2147483647,
            position: n19,
            native_current: false,
            receiving_partition: 4095,
            receiving_epoch: 2147483647,
            receiving_position: n19,
            receiving_transaction_id: uuid36,
          }),
        binds: 2 + 1 + 4 + 2 + 19,
      }),
      accepted: Object.freeze({
        sql: selectedClaimSQL,
        rows: 5,
        points: 5,
        output:
          5 * 128 +
          scalarJSONBytes({
            generation: n19,
            scope_digest: 'f'.repeat(128),
            job_home: 4095,
            binding_transaction_id: uuid36,
          }),
        binds: 2 + 5 + 10 + 2 * 5 + 6 * (160 + 64 + 36 + 19 + 256),
      }),
      published: Object.freeze({
        sql: selectedPublishedSQL,
        rows: 4,
        points: 4,
        output: 5 * 128 + scalarJSONBytes({ scope_digest: 'f'.repeat(128) }),
        binds: 2 + 2 + 4 + 2 * 2 + 36 + 19,
      }),
    }),
  );
}

/** Complete fixed local READ declarations, independent of all foreign children.
 * Bytes include the actual SQL text, bounded serialized binds and full schema
 * projection. A hit/absence reserves the same leading-key probes and one EOF.
 */
export function IDENTITY_SOURCE_LOCAL_READ_DECLARATIONS() {
  return memoizedValue(IDENTITY_SOURCE_LOCAL_READ_DECLARATIONS, () =>
    Object.freeze(
      Object.fromEntries(
        Object.entries(sourceLiterals()).map(([name, literal]) => [
          name,
          sourcePrice(literal.rows, literal.points, 1, statementBytes(literal) + literal.binds + literal.output, 1),
        ]),
      ) as Readonly<Record<keyof ReturnType<typeof sourceLiterals>, ReturnType<typeof sourcePrice>>>,
    ),
  );
}

/** Disjoint local INSERT bodies. These are not successful whole commands: default
 * sequence allocation, FK checks, erasure capture and terminal binding triggers
 * must be composed as named children before dispatch. In particular their native
 * work cannot inherit Core's single-no-effect envelope.
 * Parameter maxima include JSON escaping (six bytes per bounded text byte).
 */
export function IDENTITY_SOURCE_LOCAL_MUTATION_COMPONENTS() {
  return memoizedValue(IDENTITY_SOURCE_LOCAL_MUTATION_COMPONENTS, () =>
    Object.freeze({
      custodyInsert: Object.freeze({
        body: sourcePrice(
          1,
          1,
          1,
          statementBytes(insert) + 2 + 17 + 18 * 2 + 6 * (160 + 64 + 19 * 3 + 36 * 5 + 128 + 9 + 128) + 5 * 10,
          1,
        ),
        foreignKeys: Object.freeze([
          'identity_epoch_receipt_claim(partition_no,receipt_key,generation)',
          'erasure_source_commit(partition_no,transaction_id)',
        ]),
        children: Object.freeze([
          'semantic.erasure_record_key default',
          'semantic.capture_identity_source_consumer_custody_erasure / capture_erasure_roles',
        ]),
      }),
      terminalAppend: Object.freeze({
        body: sourcePrice(
          1,
          1,
          1,
          statementBytes(appendSQL) + 2 + 21 + 22 * 2 + 6 * (19 * 8 + 11 + 2048 * 2 + 64 * 2 + 36 * 3) + 6 * 10,
          1,
        ),
        foreignKeys: Object.freeze([
          'identity_epoch_source_consumer_custody(partition_no,erasure_key)',
          'identity_epoch_source_consumer_terminal(partition_no,custody_key,sequence)',
          'erasure_source_commit(partition_no,transaction_id)',
        ]),
        children: Object.freeze([
          'semantic.erasure_record_key default',
          'semantic.capture_identity_source_consumer_custody_erasure / capture_erasure_roles',
          'semantic.bind_identity_source_consumer_terminal / keep_identity_epoch_accepted_binding',
        ]),
      }),
    }),
  );
}

/** Closed body composition, independently useful to the declaration owners. The
 * same SQL component can appear at multiple reached sites; no receipt cache or
 * alternative branch makes repeated work free. Each list names its exact child
 * rather than accepting a caller-supplied total.
 */
export function IDENTITY_SOURCE_LOCAL_CALLS() {
  return memoizedValue(IDENTITY_SOURCE_LOCAL_CALLS, () =>
    Object.freeze({
      retainedDiscovery: Object.freeze({
        controls: COMMAND_DISPATCH_ALLOWANCE,
        reads: Object.freeze({ retained: 1, progress: 1 }),
        foreign: Object.freeze([]),
      }),
      acceptedBinding: Object.freeze({
        controls: COMMAND_DISPATCH_ALLOWANCE,
        reads: Object.freeze({ accepted: 1 }),
        foreign: Object.freeze([]),
      }),
      published: Object.freeze({
        controls: COMMAND_DISPATCH_ALLOWANCE,
        reads: Object.freeze({ published: 1 }),
        foreign: Object.freeze(['identityEpochStore.readJob; fixed mapping/Search/Library reconcileStepReceipt']),
      }),
      terminalVerify: Object.freeze({
        controls: COMMAND_DISPATCH_ALLOWANCE,
        reads: Object.freeze({ retained: 1, accepted: 1, progress: 1 }),
        foreign: Object.freeze(['binding.verifyIdentitySourceConsumerCut; Account technical/reversal verifier']),
      }),
      progress: Object.freeze({
        controls: COMMAND_DISPATCH_ALLOWANCE,
        reads: Object.freeze({ progress: 1 }),
        foreign: Object.freeze([]),
      }),
      prepare: Object.freeze({
        profile: 'event-callback-source-association',
        reads: Object.freeze({ accepted: 1, retained: 1 }),
        mutation: 'custodyInsert',
        foreign: Object.freeze([
          'readAccountIdentitySource; readPartition; semanticProducerRoleBinding; native custody and Source receipts',
        ]),
      }),
      checkpoint: Object.freeze({
        profile: 'event-callback-source-association',
        reads: Object.freeze({ accepted: 1, progress: 1 }),
        mutation: 'terminalAppend',
        foreign: Object.freeze([
          'readAccountIdentitySource; readPartition; semanticProducerRoleBinding; native custody and Source receipts',
        ]),
      }),
      finish: Object.freeze({
        profile: 'event-callback-source-association',
        reads: Object.freeze({ accepted: 1, progress: 1 }),
        mutation: 'terminalAppend',
        foreign: Object.freeze([
          'verifyIdentityPrearmCustodyCut; binding cut; Account receiving/reversal; erasure roles; native custody and Source receipts',
        ]),
      }),
    }),
  );
}

/** Directory planning envelope, classified on all eight axes. Native five-field
 * remaining balances never become this declaration. */
export function IDENTITY_SOURCE_DIRECTORY_PLAN_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_DIRECTORY_PLAN_DECLARATION, () => sourcePrice(100, 200, 36, 229376, 1));
}

// Both receipts come from one active-home fence. The dependent Source
// insert shares its transaction and is registered only on an emitting path.
export const sourceCommitSQL = `WITH native AS (
  INSERT INTO semantic.identity_epoch_native_commit(partition_no,transaction_id,epoch,position,purpose)
  SELECT partition_no,$2::uuid,epoch,position+1,'identity-receiving-custody'
  FROM core.partition WHERE partition_no=$1 AND epoch=$3 AND write_state='active' AND moved_to IS NULL
  FOR UPDATE RETURNING partition_no,transaction_id,epoch,position
)
INSERT INTO semantic.erasure_source_commit(partition_no,transaction_id,epoch,position)
SELECT partition_no,transaction_id,epoch,position FROM native`;

/** One active owner and two unique receipts. No projection leaves the statement. */
export function IDENTITY_SOURCE_COMMIT_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_COMMIT_DECLARATION, () =>
    sourcePrice(
      3,
      3,
      1,
      Buffer.byteLength(sourceCommitSQL) + Buffer.byteLength(JSON.stringify([4095, uuid36, 2147483647])),
      0,
    ),
  );
}

// One row per distinct role key. The consumer admits the native and
// technical Accounts inventories only, regardless of the generic producer cap.
export const sourceRoles = ['subject', 'actor', 'editor'] as const;
export function IDENTITY_SOURCE_PRODUCER_ROLE_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_PRODUCER_ROLE_DECLARATION, () => {
    const bytes =
      Buffer.byteLength(exposeSemanticOriginSql) +
      Buffer.byteLength(JSON.stringify([uuid36])) +
      Buffer.byteLength(JSON.stringify([{ set_config: uuid36 }])) +
      Buffer.byteLength(bindSemanticProducerRolesSql) +
      Buffer.byteLength(JSON.stringify([4095, uuid36, sourceRoles.map(() => uuid36), sourceRoles]));
    return sourcePrice(1 + sourceRoles.length, sourceRoles.length, 2, bytes, 0);
  });
}

/** Receiving locator at the Source home. Native hold revalidation stays Library-owned. */
export function IDENTITY_SOURCE_RECEIVING_SELECTION_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_RECEIVING_SELECTION_DECLARATION, () => sourcePrice(3, 3, 1, 512, 1));
}

export function IDENTITY_SOURCE_RECEIVING_RECONCILE_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_RECEIVING_RECONCILE_DECLARATION, () => sourcePrice(8, 8, 1, 16384, 1));
}

export function IDENTITY_SOURCE_RECEIVING_COMMAND_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_RECEIVING_COMMAND_DECLARATION, () => sourcePrice(10, 10, 9, 8320, 0));
}

/** Current owner, retained source, claim and native commit: nine exact points. */
export function IDENTITY_SOURCE_SCOPE_ADMISSION_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_SCOPE_ADMISSION_DECLARATION, () => sourcePrice(9, 9, 5, 8192, 9));
}

/** Accepted-account technical receiver: binding, claim, commit, native T and owner. */
export function IDENTITY_SOURCE_ACCOUNT_RECEIVER_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_ACCOUNT_RECEIVER_DECLARATION, () => sourcePrice(5, 5, 1, 8192, 1));
}

/** Original job/inputs and retained directory fences, not brand equality. */
export function IDENTITY_SOURCE_BINDING_CUT_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_BINDING_CUT_DECLARATION, () => sourcePrice(16, 16, 8, 32768, 8));
}

function sourceCallWork(name: keyof ReturnType<typeof IDENTITY_SOURCE_LOCAL_CALLS>) {
  const call = IDENTITY_SOURCE_LOCAL_CALLS()[name];
  const reads = IDENTITY_SOURCE_LOCAL_READ_DECLARATIONS();
  const mutations = IDENTITY_SOURCE_LOCAL_MUTATION_COMPONENTS();
  const parts: Readonly<{ work: WorkDimensions; engineRequests: 0 }>[] = [];
  if ('controls' in call && call.controls === COMMAND_DISPATCH_ALLOWANCE) parts.push(COMMAND_DISPATCH_ALLOWANCE.total);
  if (call.reads)
    for (const [read, count] of Object.entries(call.reads) as readonly [keyof typeof reads, number][])
      for (let n = 0; n < count; n++) parts.push(reads[read]);
  if ('mutation' in call && call.mutation) parts.push(mutations[call.mutation].body);
  return sumIdentitySourceWork(parts);
}

/** Source-owned reached bodies on the original schedule. Access original-source,
 * Mapping/Search/Library reconcile and Core event-callback profiles stay foreign. */
export function IDENTITY_SOURCE_OWNED_REACHED_DECLARATIONS(): readonly IdentitySourceReachedDeclaration[] {
  return memoizedValue(IDENTITY_SOURCE_OWNED_REACHED_DECLARATIONS, () => {
    const schedule = IDENTITY_SOURCE_ORIGINAL_SCHEDULE.source;
    return Object.freeze([
      {
        name: 'Source.retainedDiscovery',
        calls: schedule.retainedDiscovery,
        declaration: sourceCallWork('retainedDiscovery'),
      },
      {
        name: 'Source.acceptedBinding',
        calls: schedule.acceptedBinding,
        declaration: sourceCallWork('acceptedBinding'),
      },
      { name: 'Source.published', calls: schedule.published, declaration: sourceCallWork('published') },
      { name: 'Source.terminalVerify', calls: schedule.terminalVerify, declaration: sourceCallWork('terminalVerify') },
      { name: 'Source.progress', calls: schedule.progress, declaration: sourceCallWork('progress') },
      { name: 'Source.prepare', calls: schedule.prepare, declaration: sourceCallWork('prepare') },
      { name: 'Source.checkpoint', calls: schedule.checkpoint, declaration: sourceCallWork('checkpoint') },
      { name: 'Source.finish', calls: schedule.finish, declaration: sourceCallWork('finish') },
      {
        name: 'Source.retainedFallback',
        calls: schedule.retainedFallback,
        declaration: sourceCallWork('retainedDiscovery'),
      },
      {
        name: 'Source.historyAuthority',
        calls: schedule.historyAuthority,
        declaration: IDENTITY_SOURCE_HISTORY_GUARD_DECLARATION(),
      },
      {
        name: 'Source.historyHandoffNativeGuard',
        calls: schedule.historyHandoff,
        declaration: IDENTITY_SOURCE_HISTORY_GUARD_DECLARATION(),
      },
      {
        name: 'Source.directory',
        calls: schedule.directory,
        declaration: IDENTITY_SOURCE_DIRECTORY_PLAN_DECLARATION(),
      },
      {
        name: 'Source.directoryRecheck',
        calls: schedule.directoryRecheck,
        declaration: IDENTITY_SOURCE_DIRECTORY_PLAN_DECLARATION(),
      },
      {
        name: 'Source.receivingSelection',
        calls: schedule.receivingSelection,
        declaration: IDENTITY_SOURCE_RECEIVING_SELECTION_DECLARATION(),
      },
      {
        name: 'Source.receivingReconcile',
        calls: schedule.receivingReconcile,
        declaration: IDENTITY_SOURCE_RECEIVING_RECONCILE_DECLARATION(),
      },
      {
        name: 'Source.receivingCommand',
        calls: schedule.receivingCommand,
        declaration: IDENTITY_SOURCE_RECEIVING_COMMAND_DECLARATION(),
      },
      {
        name: 'Source.scopeAdmission',
        calls: schedule.scopeAdmission,
        declaration: IDENTITY_SOURCE_SCOPE_ADMISSION_DECLARATION(),
      },
      { name: 'Source.prepareCommit', calls: schedule.prepare, declaration: IDENTITY_SOURCE_COMMIT_DECLARATION() },
      {
        name: 'Source.checkpointCommit',
        calls: schedule.checkpoint,
        declaration: IDENTITY_SOURCE_COMMIT_DECLARATION(),
      },
      {
        name: 'Source.finishCommit',
        calls: schedule.finish,
        declaration: IDENTITY_SOURCE_COMMIT_DECLARATION(),
      },
      {
        name: 'Source.prepareRoles',
        calls: schedule.prepare,
        declaration: IDENTITY_SOURCE_PRODUCER_ROLE_DECLARATION(),
      },
      {
        name: 'Source.checkpointRoles',
        calls: schedule.checkpoint,
        declaration: IDENTITY_SOURCE_PRODUCER_ROLE_DECLARATION(),
      },
      {
        name: 'Source.finishRoles',
        calls: schedule.finish,
        declaration: IDENTITY_SOURCE_PRODUCER_ROLE_DECLARATION(),
      },
      {
        name: 'Source.finishBindingCut',
        calls: schedule.finish,
        declaration: IDENTITY_SOURCE_BINDING_CUT_DECLARATION(),
      },
      {
        name: 'Source.finishAccountReceiver',
        calls: schedule.finish,
        declaration: IDENTITY_SOURCE_ACCOUNT_RECEIVER_DECLARATION(),
      },
    ]);
  });
}

/** Installed Source child only. Whole-parent admission composes Access original-source,
 * participant-reconcile, Library hold, binding consumer and Core's event-callback profile
 * from those owners' declarations. History's typed getter already supplies eight-axis
 * children and reached multiplicities. */
export function IDENTITY_HISTORY_ORIGINAL_SOURCE_DECLARATION() {
  return memoizedValue(IDENTITY_HISTORY_ORIGINAL_SOURCE_DECLARATION, () => {
    const composed = composeIdentitySourceReachedCosts(IDENTITY_SOURCE_OWNED_REACHED_DECLARATIONS());
    if (composed.state !== 'complete') throw new TypeError('Installed Source declaration is incomplete');
    return Object.freeze({ work: composed.work, engineRequests: 0 as const });
  });
}

/** Installed Core profiles for event-bearing Source commands. Association admits
 * SEMANTIC_ERASURE_CHECKPOINT and at most two callbacks, including any Account finalizer. */
export const IDENTITY_SOURCE_WIDER_COMMAND_REQUIREMENTS = Object.freeze({
  prepare: 'custody insert + native custody and Source receipts + producer roles + SEMANTIC_ERASURE_CHECKPOINT',
  checkpoint: 'terminal append + native custody and Source receipts + producer roles + SEMANTIC_ERASURE_CHECKPOINT',
  exhaustedReceiving:
    'single-source-fence: retainIdentityScopeConsumerFence + native commit SQL + SEMANTIC_ERASURE_CHECKPOINT',
  finish:
    'terminal append + binding cut + Account technical receiver + native custody and Source receipts + producer roles + SEMANTIC_ERASURE_CHECKPOINT',
  profile: 'event-callback-source-association',
});

// Closed JSON constructed by lock_identity_source_history_handoff. Its receipt
// equals the validated closed input, and every other field comes from fixed-width
// native scalars. Include the longest closed kind/disposition, all three receipts,
// bigint projections and the bounded timestamp; no saved intent is returned.
export const historyAuthorityOutputBytes =
  scalarJSONBytes({
    authority: {
      kind: 'identity-source-history-guard/v1',
      custody: n19,
      sequence: n19,
      reference: {
        receipt: { kind: 'account-agent.unverify', account: uuid36, receipt: uuid36 },
        sourceDigest: 'f'.repeat(64),
        erasedRole: 'requester',
        source: { partition: 4095, epoch: 2147483647, position: n19, transactionId: uuid36 },
        job: { jobId: uuid36, epoch: n19 },
        barrier: { accountId: uuid36, accountRoute: 65535, version: 2147483647, at: '9'.repeat(128) },
      },
      generation: { replayGeneration: n19, undoGeneration: n19, restoreGeneration: n19 },
      disposition: 'transferred',
      terminal: { partition: 4095, epoch: 2147483647, position: n19, transactionId: uuid36 },
      receiving: { partition: 4095, epoch: 2147483647, position: n19, transactionId: uuid36 },
    },
  }) +
  5 * 128;

/** Exact local Source function declaration. The body has fifteen fixed native
 * inputs (including the installed trigger catalogue point), one outer result and
 * one JSON result. No candidate enumeration, basis-metadata sweep, witness expansion
 * or engine request occurs. Failed exact-key lookup reserves one empty seek.
 * SQL/parameter bytes include the 2048/4096 inputs and the closed native output
 * projection above. The independent legacy allowance is not the prepaid price. */
export function IDENTITY_SOURCE_HISTORY_GUARD_DECLARATION() {
  return memoizedValue(IDENTITY_SOURCE_HISTORY_GUARD_DECLARATION, () =>
    Object.freeze({
      engineRequests: 0 as const,
      work: Object.freeze({
        candidateKeys: 0,
        nativeRows: 17,
        identityMetadataRows: 0,
        nativePoints: 15,
        witnessKeys: 0,
        statements: 2,
        bytes: statementBytes(historySQL) + 6 * (2048 + 4096) + 7 + historyAuthorityOutputBytes,
        emptySeeks: 1,
      }),
    }),
  );
}

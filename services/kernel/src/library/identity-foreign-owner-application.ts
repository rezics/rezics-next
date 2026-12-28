import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import { currentCommand, noEffect, registerCommandCallback } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  identityJobPartition,
  IdentityEpochStoreError,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import receivingLookup from '../semantic/identity-epoch-store-receiving-lookup.sql';
import { receivingStatements } from '../semantic/identity-search-receiving-statements.ts';
import {
  foreignLibraryReceivingSealDigest,
  lookupIdentityReceivingEffect,
  recordIdentityReceivingEffect,
  type IdentityReceivingEffect,
} from '../semantic/identity-receiving-effects.ts';
import type { IdentityReceivingRecord } from '../semantic/identity-receiving-effects-types.ts';
import { holdPendingLibraryMapping, readPendingLibraryMapping } from '../semantic/identity-pending-library-mapping.ts';
import { recheckPendingLibrarySourceClaim } from '../semantic/identity-pending-library-source.ts';
import { isPrepaidIdentitySourceConsumerMaintenance } from '../semantic/identity-source-consumer-maintenance.ts';
import { builtinCollectionId } from './builtin-identity.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import type { LiveLibrarySource } from './identity-epoch-participant.ts';
import logicalBasis from './identity-epoch-participant-logical-basis.sql';
import {
  equalLibraryIdentityValue,
  libraryIdentityCommand,
  libraryIdentityPlanKey,
  readLibraryIdentityEffectOperationWithWork,
  readLibraryIdentityPlan,
} from './identity-native-planner.ts';
import type { ForeignLibraryReceivingSource } from './identity-native-planner-types.ts';
import { bindLibraryIdentityDeadline, bounded } from './identity-native-planner-work.ts';
import { verifyLibraryScopeEffectsSeal } from './identity-scope-effects.ts';
import { nativeSourceCustodyFootprint } from './native-source-custody-bounds.ts';
import {
  accountPlacedIdentityCandidateWork,
  applyAccountPlacedIdentityCandidate,
  libraryIdentityRoles,
  registerLibraryOwnerIdentityScope,
} from './owner-identity.ts';

type Source = Pick<LiveLibrarySource, 'work' | 'run'> & Readonly<{ context: { deadline: number } }>;
type Result = 'applied' | 'pending';

const unavailable = () =>
  new IdentityEpochStoreError('identity_epoch_unavailable', 'Exact foreign Library owner application is pending');

const nativeStepSQL = `WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid transaction_id,$3::uuid job,$4::bigint epoch,$5::text effect_key,
         $6::text scope_digest,$7::text source_seal_digest,$8::jsonb work
)
INSERT INTO semantic.identity_epoch_step
  (partition_no,transaction_id,native_epoch,native_position,job_id,job_epoch,step,version,scope_digest,frontier,state,work)
SELECT n.partition_no,n.transaction_id,n.epoch,n.position,r.job_id,r.job_epoch,
       'library-private-follow-counts',1,i.scope_digest,e.frontier,'more',i.work
FROM input i
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(i.home,i.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.xmin=pg_current_xact_id()::xid
JOIN semantic.identity_epoch_receiving_effect e
  ON (e.partition_no,e.job_id,e.effect_key,e.transaction_id)=(i.home,i.job,i.effect_key,i.transaction_id)
  AND e.xmin=n.xmin
JOIN semantic.identity_epoch_receiving_record r
  ON (r.partition_no,r.job_id,r.job_epoch,r.effect_key)=(i.home,i.job,i.epoch,i.effect_key)
  AND r.binding->>'scopeDigest'=i.scope_digest
  AND r.binding->'source'->'native'->'proof'->>'sourceSealDigest'=i.source_seal_digest
RETURNING transaction_id`;

function ownerApplicationStatements() {
  return memoizedValue(ownerApplicationStatements, () =>
    new Map<string, readonly [number, number, number]>([
      [receivingLookup.sql, [8, 8, 16384]],
      [receivingStatements.lookupGate, [1, 1, 128]],
      [receivingStatements.sameCommandApplied, [3, 3, 32]],
      [receivingStatements.insertApplied, [8, 8, 32]],
      [logicalBasis.sql, [12, 10, 256]],
      [nativeStepSQL, [10, 8, 128]],
    ]),
  );
}

function ownerApplicationFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  const statement = ownerApplicationStatements().get(sql) ?? accountPlacedIdentityCandidateWork(sql);
  if (!statement) return nativeSourceCustodyFootprint(sql, values);
  const [nativeRows, nativePoints, resultBytes] = statement;
  return {
    candidateKeys: 0,
    nativeRows,
    identityMetadataRows: 0,
    nativePoints,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(sql) + Buffer.byteLength(json(values)) + resultBytes,
    emptySeeks: nativePoints,
  };
}

const inHome = (id: string, home: number) => {
  const route = routeOf(id);
  return route !== null && partitionOf(route) === home;
};

function matchesForeignRecord(
  record: IdentityReceivingRecord | null,
  effect: IdentityReceivingEffect,
  foreign: ForeignLibraryReceivingSource,
): record is IdentityReceivingRecord {
  const { key } = foreign.seal;
  const identity = key.sourceIdentity;
  const home = effect.receipt.partition;
  return (
    !!record &&
    identity.scope === 'private_builtin' &&
    identity.incarnation === `${identity.collectionId}:everything` &&
    key.scope === 'collection-source' &&
    identity.accountId === record.owner &&
    identity.collectionId === builtinCollectionId(record.owner, { kind: 'everything' }) &&
    inHome(record.owner, home) &&
    inHome(identity.collectionId, home) &&
    partitionOf(identity.route) === home &&
    record.source.home === home &&
    record.source.receivingHome === home &&
    record.source.id === identity.collectionId &&
    record.source.scope === key.scope &&
    record.source.native.captureId === foreign.claim.sourceRegistration.captureId &&
    record.source.native.proof?.sourceSealDigest === foreignLibraryReceivingSealDigest(foreign.seal) &&
    equalLibraryIdentityValue(record.source.native.identity, identity) &&
    equalLibraryIdentityValue(record.job, key.job) &&
    record.original === effect.original &&
    record.effectKey === effect.effectKey
  );
}

/** Apply one accepted native foreign Source effect on its account owner. The returned
 * state never settles the job-home queue, removes the Source hold, or completes a role.
 */
export async function applyForeignLibraryIdentityNativeEffect(
  pool: Pool,
  effect: IdentityReceivingEffect,
  source: Source,
  foreign: ForeignLibraryReceivingSource,
): Promise<Result> {
  const { deadline } = source.context;
  const { work, run } = source;
  const home = effect.receipt.partition;
  const { key } = foreign.seal;
  if (
    home === identityJobPartition(effect.job) ||
    isPrepaidIdentitySourceConsumerMaintenance(pool) ||
    Date.now() >= deadline ||
    home !== partitionOf(key.sourceIdentity.route) ||
    !equalLibraryIdentityValue(effect.job, key.job)
  )
    return 'pending';
  bindLibraryIdentityDeadline(work, deadline);
  const queryOwner = <T>(action: Parameters<typeof libraryIdentityCommand<T>>[3]) =>
    libraryIdentityCommand(pool, work, home, action, ownerApplicationFootprint, run);
  try {
    const saved = await queryOwner<IdentityReceivingRecord | null>(async (tx) =>
      noEffect(await lookupIdentityReceivingEffect(tx, effect)),
    );
    if (!matchesForeignRecord(saved, effect, foreign)) return 'pending';
    if (saved.applied) return 'applied';
    const operation = await readLibraryIdentityEffectOperationWithWork(
      pool,
      key,
      {
        effectKey: effect.effectKey,
        disposition: saved.source.disposition,
        foreign,
      },
      work,
    );
    if (!operation || typeof operation !== 'object') return 'pending';
    const shape = operation as {
      phase?: unknown;
      job?: unknown;
      sourceIdentity?: unknown;
      scope?: unknown;
      disposition?: unknown;
      raw?: { driver?: unknown; storedSubjectId?: unknown; factId?: unknown };
      change?: { original?: unknown; previousTerminal?: unknown; terminal?: unknown };
      labelReference?: { kind?: unknown; assignmentId?: unknown };
    };
    const { raw, change, labelReference } = shape;
    const role = saved.source.native.proof!.role;
    const disposition = saved.source.disposition;
    const rawPhase = shape.phase === 'raw';
    const labelAbsence = labelReference?.kind === 'deleted-without-assignment';
    const labelUsesAssignmentId = labelReference?.kind === 'assignment';
    const original = effect.original;
    const factId = labelUsesAssignmentId ? labelReference.assignmentId : raw?.factId;
    const previousTerminal = change?.previousTerminal;
    const terminal = change?.terminal;
    if (
      raw?.driver !== role ||
      raw.storedSubjectId !== original ||
      change?.original !== original ||
      shape.disposition !== disposition ||
      shape.scope !== key.scope ||
      !equalLibraryIdentityValue(shape.job, key.job) ||
      !equalLibraryIdentityValue(shape.sourceIdentity, key.sourceIdentity) ||
      (!rawPhase && (shape.phase !== 'old-references' || (disposition !== 'OLD' && disposition !== 'handoff'))) ||
      (labelReference !== undefined && (role !== 'label' || !rawPhase || (!labelAbsence && !labelUsesAssignmentId))) ||
      (role === 'label' && rawPhase && labelReference === undefined) ||
      typeof factId !== 'string' ||
      routeOf(factId) === null ||
      (role !== 'entry' && !inHome(factId, home)) ||
      typeof previousTerminal !== 'string' ||
      routeOf(previousTerminal) === null ||
      typeof terminal !== 'string' ||
      routeOf(terminal) === null
    )
      return 'pending';
    const locator = { ...key, ...foreign.claim.sourceRegistration, deadline };
    const mapped = await readPendingLibraryMapping(pool, foreign.claim.pendingSourceClaim, locator, original, work);
    if (!mapped?.change || !equalLibraryIdentityValue(mapped.change, change)) return 'pending';
    if (!(await bounded(work, () => recheckPendingLibrarySourceClaim(pool, foreign.claim.pendingSourceClaim, locator))))
      return 'pending';

    return await queryOwner<Result>(async (tx) => {
      const record = await lookupIdentityReceivingEffect(tx, effect);
      if (!matchesForeignRecord(record, effect, foreign)) return noEffect('pending');
      if (record.applied) return noEffect('applied');
      if (
        record.scopeDigest !== saved.scopeDigest ||
        record.source.disposition !== disposition ||
        record.source.native.proof!.role !== role ||
        !(await verifyLibraryScopeEffectsSeal(tx, key, foreign.seal, foreign.claim)) ||
        !holdPendingLibraryMapping(tx, mapped.receipt, foreign.claim.pendingSourceClaim, locator, original)
      )
        return noEffect('pending');
      const plan = await readLibraryIdentityPlan(tx, key, true);
      if (
        !plan ||
        plan.state !== 'sealed' ||
        plan.scope_digest !== record.scopeDigest ||
        (disposition === 'handoff' && !plan.old_head)
      )
        return noEffect('pending');

      await registerLibraryOwnerIdentityScope(tx, effect, role);
      const {
        rows: [basis],
      } = await tx.query<{ ready_generation: string | null; working_generation: string }>(logicalBasis.sql, [
        key.sourceIdentity.route,
        record.source.id,
        record.owner,
        plan.generation,
        plan.old_head,
        rawPhase,
        original,
        rawPhase ? terminal : previousTerminal,
        libraryIdentityRoles.indexOf(role),
        factId,
        home,
        key.job.jobId,
        key.job.epoch.toString(),
        effect.effectKey,
        labelAbsence,
      ]);
      if (!basis) throw unavailable();
      // The exact predecessor retention or deleted assignment is an actual owner witness.
      // Every other selection updates only its own account's native candidate support.
      if (disposition !== 'handoff' && !labelAbsence) {
        const touched = await applyAccountPlacedIdentityCandidate(tx, {
          partition: home,
          owner: record.owner,
          canonical: disposition === 'OLD' ? previousTerminal : terminal,
          original,
          source: record.source.id,
          incarnation: record.source.incarnation,
          role,
          fact: factId,
          labelUsesAssignmentId,
          disposition,
          sourceScope: key.sourceIdentity.scope,
        });
        if (touched.state !== 'applied') throw unavailable();
      }
      const frontier = {
        after: [
          role,
          record.source.id,
          libraryIdentityPlanKey(key),
          original,
          disposition,
          basis.ready_generation,
          basis.working_generation,
        ],
        segment: 0,
      };
      await recordIdentityReceivingEffect(tx, effect, { frontier });
      const command = currentCommand(tx);
      registerCommandCallback(tx, async (transactionId) => {
        if (command.transactionId !== transactionId) throw unavailable();
        const { used } = work.receipt();
        const inserted = await tx.query(nativeStepSQL, [
          home,
          transactionId,
          key.job.jobId,
          key.job.epoch.toString(),
          effect.effectKey,
          record.scopeDigest,
          foreignLibraryReceivingSealDigest(foreign.seal),
          json({
            rows: used.nativeRows,
            points: used.nativePoints,
            statements: used.statements,
            bytes: used.bytes,
            engineRequests: 0,
          }),
        ]);
        if (inserted.rowCount !== 1) throw unavailable();
      });
      return {
        value: 'applied',
        events: [
          {
            type: IDENTITY_EPOCH_ADMITTED,
            data: {
              partition: identityJobPartition(key.job),
              jobId: key.job.jobId,
              epoch: key.job.epoch.toString(),
            },
          },
        ],
      };
    });
  } catch (error) {
    if (
      error instanceof IdentityEpochStoreError &&
      (error.code === 'identity_epoch_unavailable' || error.code === 'identity_effect_stale')
    )
      return 'pending';
    throw error;
  }
}

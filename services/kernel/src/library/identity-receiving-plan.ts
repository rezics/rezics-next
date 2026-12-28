import type { Pool } from 'pg';
import {
  advanceNativePlan,
  currentForeignLibraryIdentityPlan,
  currentLibraryIdentityPlan,
  digestLibraryIdentityValue as digest,
  equalLibraryIdentityValue,
  libraryIdentityCommand,
  readLibraryIdentityPlan,
  validateLibraryIdentityPlanKey,
} from './identity-native-planner.ts';
import { noEffect } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf } from '../route/route.ts';
import { identityJobPartition } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { recheckPendingLibrarySourceClaim } from '../semantic/identity-pending-library-source.ts';
import type { IdentityReceivingDisposition } from '../semantic/identity-receiving-effects-types.ts';
import { isPrepaidIdentitySourceConsumerMaintenance } from '../semantic/identity-source-consumer-maintenance.ts';
import { NativeCollectionWork } from './collection-native-work.ts';
import { libraryIdentitySQL } from './identity-native-planner-statements.ts';
import type {
  ForeignLibraryReceivingSource,
  LibraryIdentityPlanInput,
  LibraryIdentityPlanResult,
} from './identity-native-planner-types.ts';
import {
  bindLibraryIdentityDeadline,
  bounded,
  deadlineOf,
  withLibraryIdentityWork,
} from './identity-native-planner-work.ts';
import type { LibraryScopeEffectsKey } from './identity-scope-effects.ts';
import sealRead from './identity-scope-effects-seal.sql';
import type { NativeSourceFrontier } from './native-source-custody.ts';

export type { ForeignLibraryPlanClaim, ForeignLibraryReceivingSource } from './identity-native-planner-types.ts';

/** Exact sealed manifest operation; callers cannot supply or rewrite the raw owner fact. */
export async function readLibraryIdentityEffectOperationWithWork(
  pool: Pool,
  key: LibraryScopeEffectsKey,
  locator: Readonly<{
    effectKey: string;
    disposition: IdentityReceivingDisposition;
    captureFrontier?: NativeSourceFrontier;
    foreign?: ForeignLibraryReceivingSource;
  }>,
  work: NativeCollectionWork,
): Promise<unknown | null> {
  const source = key.sourceIdentity;
  validateLibraryIdentityPlanKey(key);
  if (source.scope === 'public_output') return null;
  const home = partitionOf(source.route);
  const foreign = identityJobPartition(key.job) !== home;
  const proof = locator.foreign;
  if (foreign !== !!proof) return null;
  if (proof) {
    if (
      isPrepaidIdentitySourceConsumerMaintenance(pool) ||
      !equalLibraryIdentityValue({ job: key.job, scope: key.scope, sourceIdentity: source }, proof.seal.key)
    )
      return null;
    const deadline = deadlineOf(work);
    const current = await withLibraryIdentityWork(pool, work, () =>
      bounded(work, () =>
        recheckPendingLibrarySourceClaim(pool, proof.claim.pendingSourceClaim, {
          ...proof.claim.sourceRegistration,
          job: key.job,
          scope: key.scope,
          sourceIdentity: source,
          deadline,
        }),
      ),
    );
    if (!current) return null;
  }
  return libraryIdentityCommand(pool, work, home, async (tx) => {
    const plan = await readLibraryIdentityPlan(tx, key, true);
    if (!plan || plan.state !== 'sealed') return noEffect(null);
    if (proof) {
      if (
        !(await currentForeignLibraryIdentityPlan(tx, key, plan, work, proof.claim)) ||
        plan.generation !== proof.seal.generation ||
        plan.version !== proof.seal.version ||
        !equalLibraryIdentityValue(plan.frontier, proof.seal.frontier)
      )
        return noEffect(null);
      const [receipt] = (await tx.query(sealRead.sql, [source.route, source.collectionId, plan.plan_key])).rows;
      if (!receipt || !equalLibraryIdentityValue(receipt, proof.seal.receipt)) return noEffect(null);
    } else if (!(await currentLibraryIdentityPlan(tx, key, plan, work))) return noEffect(null);
    if (
      locator.captureFrontier &&
      (!equalLibraryIdentityValue(plan.capture_frontier, locator.captureFrontier) ||
        (!proof && (await tx.query(sealRead.sql, [source.route, source.collectionId, plan.plan_key])).rowCount !== 1))
    )
      return noEffect(null);
    const operation = (
      await tx.query<{ operation: unknown }>(libraryIdentitySQL.readEffect, [
        source.route,
        source.collectionId,
        plan.plan_key,
        locator.effectKey,
        locator.disposition,
      ])
    ).rows[0]?.operation;
    if (proof && (!operation || `library-native:${digest(operation)}` !== locator.effectKey)) return noEffect(null);
    return noEffect(operation ?? null);
  });
}

export async function advanceLibraryIdentityNativePlan(
  pool: Pool,
  input: LibraryIdentityPlanInput,
): Promise<LibraryIdentityPlanResult> {
  if (isPrepaidIdentitySourceConsumerMaintenance(pool))
    throw new TypeError('Selected Library original cannot fund independent planning');
  const work = bindLibraryIdentityDeadline(new NativeCollectionWork(input.allowance, input.deadline), input.deadline);
  try {
    return await withLibraryIdentityWork(pool, work, () => advanceNativePlan(pool, input, work));
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'dependency_unavailable')
      return { status: 'unavailable', work: work.receipt() };
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => work.receipt(), configurable: true });
    throw error;
  }
}

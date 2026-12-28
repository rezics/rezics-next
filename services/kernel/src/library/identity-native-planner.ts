import { ProblemError } from '../http/problem-error.ts';
import { libraryIdentitySQL } from './identity-native-planner-statements.ts';
import { libraryIdentityLabelReferenceEncoding } from './identity-native-planner-types.ts';
import { createHash, randomUUID } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool, QueryResultRow } from 'pg';
import { shareAccount } from './access-port.ts';
import { deadlineClient } from './access-port.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import {
  currentCommand,
  currentCommandResources,
  withCompiledCommandControls,
  withSingleCommandAttempt,
  noEffect,
  registerCommandCallback,
  runCommand,
  type CommandTransaction,
} from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { withConnection } from '../database/pool.ts';
import { IdentityEpochStoreError } from '../semantic/contract/identity-errors.ts';
import { recordIdentityEpochNativeCommit } from '../semantic/identity-adapters/native-commit.ts';
import { pageLibraryIdentityEpochChanges, readIdentityMapping } from '../semantic/identity-adapters/read.ts';
import { withReadTransaction } from '../semantic/read.ts';
import {
  recheckPendingLibrarySourceClaim,
  retainPendingLibrarySourceClaim,
} from '../semantic/identity-pending-library-source.ts';
import {
  holdPendingLibraryMapping,
  readPendingLibraryMapping,
  type PendingLibraryMappingReceipt,
} from '../semantic/identity-pending-library-mapping.ts';
import {
  isPrepaidIdentitySourceConsumerMaintenance,
  withIdentitySourceNoEffectCommand,
} from '../semantic/identity-source-consumer-maintenance.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import {
  identityJobPartition,
  serializeIdentityValue as json,
  type IdentityChange,
  type IdentityFrontier,
  type IdentityJobRef,
} from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type {
  IdentityReceivingDisposition,
  IdentityReceivingSelection,
} from '../semantic/identity-receiving-effects-types.ts';
import { instrumentNativeCollectionWork, NativeCollectionWork } from './collection-native-work.ts';
import {
  createNativeLibrarySourceCustodyWithWork,
  readNativeIdentitySourceBasis,
  validateNativeIdentitySource,
  type NativeSourceFrontier,
} from './native-source-custody.ts';
import {
  readNativeCollectionMetadataWithWork,
  readNativeCollectionRawPageWithWork,
} from './collection-source-native.ts';
import { readOwnerNativeFactPage, type OwnerNativeFactDriver } from './owner-index.ts';
import { finishOwnerWinnerGroup, readOwnerWinnerFoldPage, type OwnerWinnerFold } from './identity-owner-winner-fold.ts';
import { bindOwnerWinnerSeal, type OwnerWinnerSeal } from './identity-owner-winner-seal.ts';
import type { CanonicalBasis, CanonicalRawKey } from './canonical-source-store.ts';
import type { WorkAllowance, WorkDimensions, WorkReceipt } from './contract/work-dimensions.ts';
import type { LibraryScopeEffectsKey } from './identity-scope-effects.ts';
import type {
  ForeignLibraryPlanClaim,
  ForeignLibraryReceivingSource,
  LibraryIdentityPlan,
  LibraryIdentityPlanInput,
  LibraryIdentityPlanResult,
  LibraryIdentityPlannedOriginal,
} from './identity-native-planner-types.ts';
import { libraryIdentityBoundedPlanSQL, libraryIdentityBoundedJobSQL } from './identity-native-planner-projection.ts';
import currentRead from './identity-native-planner-current.sql';
import sealRead from './identity-scope-effects-seal.sql';
import {
  libraryIdentityFootprint,
  withLibraryIdentityWork,
  libraryIdentityWorkFor,
  allowance as remainingAllowance,
  deadlineOf,
  bounded,
  bindLibraryIdentityDeadline,
  bindLibraryIdentityPrepaidWork,
  consumeLibraryIdentitySelectedCall,
} from './identity-native-planner-work.ts';

export type { LibraryIdentityPlanInput, LibraryIdentityPlanResult } from './identity-native-planner-types.ts';
const drivers = ['member', 'entry', 'label', 'session', 'copy', 'output'] as const;
const stale = (detail: string) => new IdentityEpochStoreError('identity_effect_stale', detail);
const digest = (value: unknown) =>
  createHash('sha256')
    .update(canonicalize(JSON.parse(json(value)))!)
    .digest('hex');
export { digest as digestLibraryIdentityValue };
export const libraryIdentityPlanKey = (key: LibraryScopeEffectsKey) =>
  digest({ job: key.job, sourceIdentity: key.sourceIdentity, scope: key.scope });
export const equalLibraryIdentityValue = (a: unknown, b: unknown) =>
  canonicalize(JSON.parse(json(a))) === canonicalize(JSON.parse(json(b)));
export function validateLibraryIdentityPlanKey(key: LibraryScopeEffectsKey): void {
  const s = key.sourceIdentity;
  if (s.scope !== 'public_output') validateNativeIdentitySource(s);
  if (
    routeOf(s.collectionId) !== s.route ||
    (s.scope !== 'public_output' && routeOf(s.accountId) === null) ||
    routeOf(key.job.jobId) === null ||
    typeof key.job.epoch !== 'bigint' ||
    key.job.epoch <= 0n ||
    key.job.epoch > 9223372036854775807n ||
    !key.scope ||
    Buffer.byteLength(key.scope) > 256 ||
    Buffer.byteLength(json(s)) > 2048
  )
    throw new TypeError('Invalid native Library identity plan locator');
}
export function libraryIdentityPlanFrontier(
  plan: Pick<
    LibraryIdentityPlan,
    'capture_id' | 'generation' | 'driver' | 'after_subject' | 'after_fact' | 'version' | 'phase'
  >,
): IdentityFrontier {
  return {
    after: [
      plan.capture_id,
      plan.generation,
      plan.driver,
      plan.after_subject,
      plan.after_fact,
      plan.version,
      plan.phase,
    ],
    segment: 0,
  };
}
export function libraryIdentityPlanEffects(
  key: LibraryScopeEffectsKey,
  plan: LibraryIdentityPlan,
  item: LibraryIdentityPlannedOriginal,
): readonly { selection: IdentityReceivingSelection; operation: unknown }[] {
  const source = key.sourceIdentity;
  if (source.scope === 'public_output') throw stale('Public output native identity planning is unavailable');
  if (!item.change) return [];
  const dispositions: IdentityReceivingDisposition[] = plan.phase === 'raw' ? ['OLD', 'NEW', 'first-apply'] : ['OLD'];
  if (plan.old_head || plan.old_state) dispositions.push('handoff');
  return dispositions.map((disposition) => {
    const operation = {
      job: key.job,
      sourceIdentity: key.sourceIdentity,
      scope: key.scope,
      generation: plan.generation,
      phase: plan.phase,
      captureId: plan.capture_id,
      collectionFence: plan.collection_fence,
      accountFence: plan.account_fence,
      raw: item.key,
      ...(item.labelReference ? { labelReference: item.labelReference } : {}),
      change: item.change,
      oldHead: plan.old_head,
      oldState: plan.old_state,
      disposition,
    };
    return {
      operation,
      selection: {
        job: key.job,
        original: item.change!.original,
        effectKey: `library-native:${digest(operation)}`,
        owner: source.accountId,
        sourceId: key.sourceIdentity.collectionId,
        scope: key.scope,
        disposition,
        capture: { identity: key.sourceIdentity, frontier: plan.capture_frontier },
      },
    };
  });
}

/** Exact primary-key read. Hash is a hint; always compare the complete retained identity. */
export async function readLibraryIdentityPlan(
  tx: CommandTransaction,
  key: LibraryScopeEffectsKey,
  lock = false,
): Promise<LibraryIdentityPlan | null> {
  const row = (
    await tx.query<LibraryIdentityPlan & { projection_valid: boolean }>(
      libraryIdentityBoundedPlanSQL().replace(/;\s*$/, lock ? ' FOR UPDATE' : ''),
      [key.sourceIdentity.route, key.sourceIdentity.collectionId, libraryIdentityPlanKey(key)],
    )
  ).rows[0];
  if (!row) return null;
  if (
    !row.projection_valid ||
    !row.capture_frontier ||
    !Number.isSafeInteger(row.capture_frontier.version) ||
    row.capture_frontier.version < 0 ||
    row.capture_frontier.version > 2147483647 ||
    typeof row.capture_frontier.scanned !== 'string' ||
    !/^(0|[1-9][0-9]{0,18})$/.test(row.capture_frontier.scanned) ||
    BigInt(row.capture_frontier.scanned) > 9223372036854775807n
  )
    throw stale('Invalid native Library plan projection');
  if (
    !equalLibraryIdentityValue(row.source_identity, key.sourceIdentity) ||
    row.job_id !== key.job.jobId ||
    BigInt(row.job_epoch) !== key.job.epoch ||
    row.scope !== key.scope
  )
    throw stale('Native Source plan key collision');
  return row;
}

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
async function query<R extends QueryResultRow>(tx: CommandTransaction, sql: string, values: unknown[]): Promise<R[]> {
  return (await tx.query<R>(sql, values)).rows;
}

async function canAdvanceRegisteredSource(tx: CommandTransaction, input: LibraryIdentityPlanInput): Promise<boolean> {
  const registration = input.sourceRegistration;
  if (!registration) return true;
  return (
    (
      await tx.query(libraryIdentitySQL.pendingSource, [
        identityJobPartition(input.job),
        registration.key,
        input.scope,
        registration.registration,
        input.job.jobId,
        input.job.epoch.toString(),
        registration.captureId,
        json({ kind: 'library', identity: input.sourceIdentity }),
      ])
    ).rowCount === 1
  );
}

/** No foreign client survives into this function. Owner, capture and control all resolve on this native client. */
export async function currentLibraryIdentityPlan(
  tx: CommandTransaction,
  key: LibraryScopeEffectsKey,
  plan: LibraryIdentityPlan,
  ledger: NativeCollectionWork,
): Promise<boolean> {
  if (
    key.sourceIdentity.scope === 'public_output' ||
    currentCommand(tx).partition !== partitionOf(key.sourceIdentity.route) ||
    identityJobPartition(key.job) !== currentCommand(tx).partition
  )
    return false;
  const source = key.sourceIdentity;
  const current = await tx.query(currentRead.sql, [
    source.route,
    source.collectionId,
    plan.capture_id,
    routeOf(source.accountId),
    source.accountId,
    source.ownerEpoch,
    source.incarnation,
    source.generation,
    source.scope,
    source.receivingEpoch,
    source.effectKey,
    plan.collection_fence,
    plan.account_fence,
    plan.capture_frontier.version,
    plan.capture_frontier.scanned,
  ]);
  if (current.rowCount !== 1 || plan.capture_frontier.driver !== 'done') return false;
  // Account-backed explicit output has its own native publication/commit/fence proof.
  if (source.scope === 'active_explicit_output') {
    const basis = await readNativeIdentitySourceBasis(
      tx,
      source,
      {
        allowance: remainingAllowance(ledger),
        deadline: currentCommandResources(tx).deadline,
        captureId: plan.capture_id,
      },
      ledger,
    );
    if (
      basis.status !== 'current' ||
      !basis.complete ||
      !equalLibraryIdentityValue(basis.frontier, plan.capture_frontier)
    )
      return false;
  }
  const job = (
    await query<{ transaction_id: string; scope_digest: string; writer_fence: unknown }>(
      tx,
      libraryIdentityBoundedJobSQL(),
      [currentCommand(tx).partition, key.job.jobId, key.job.epoch.toString()],
    )
  )[0];
  return (
    !!job &&
    job.transaction_id === plan.job_transaction_id &&
    job.scope_digest === plan.scope_digest &&
    equalLibraryIdentityValue(job.writer_fence, plan.job_writer_fence)
  );
}
/** A foreign Source command compares its own registered pending claim and RAW capture.
 * The released job copy must have been rechecked before entering this command.
 */
export async function currentForeignLibraryIdentityPlan(
  tx: CommandTransaction,
  key: LibraryScopeEffectsKey,
  plan: LibraryIdentityPlan,
  ledger: NativeCollectionWork,
  claim: ForeignLibraryPlanClaim,
): Promise<boolean> {
  const source = key.sourceIdentity;
  const home = currentCommand(tx).partition;
  if (
    source.scope !== 'private_builtin' ||
    source.incarnation !== `${source.collectionId}:everything` ||
    home !== partitionOf(source.route) ||
    home === identityJobPartition(key.job) ||
    claim.sourceRegistration.captureId !== plan.capture_id
  )
    return false;
  const deadline = currentCommandResources(tx).deadline;
  const basis = await readNativeIdentitySourceBasis(
    tx,
    source,
    { allowance: remainingAllowance(ledger), deadline, captureId: plan.capture_id },
    ledger,
  );
  if (
    basis.status !== 'current' ||
    !basis.complete ||
    basis.collectionFence !== plan.collection_fence ||
    basis.accountFence !== plan.account_fence ||
    !equalLibraryIdentityValue(basis.frontier, plan.capture_frontier)
  )
    return false;
  const held = await retainPendingLibrarySourceClaim(tx, claim.pendingSourceClaim, {
    ...claim.sourceRegistration,
    job: key.job,
    sourceIdentity: source,
    scope: key.scope,
    deadline,
    canRetain: false,
    basis: { frontier: basis.frontier, collectionFence: basis.collectionFence, accountFence: basis.accountFence },
  });
  return (
    held.status === 'current' &&
    held.transaction_id === plan.job_transaction_id &&
    held.scope_digest === plan.scope_digest &&
    equalLibraryIdentityValue(held.writer_fence, plan.job_writer_fence)
  );
}

type ForeignReadback = {
  state: 'replaying' | 'matched' | 'mismatch';
  frontier: IdentityFrontier;
  ownerWinner?: ForeignOwnerWinner;
};

type ForeignOwnerWinner =
  | { state: 'projecting'; fold: OwnerWinnerFold }
  | { state: 'verifying'; expected: string; fold?: OwnerWinnerFold }
  | OwnerWinnerSeal;

function firstLibraryIdentityPhase(
  oldHead: LibraryIdentityPlan['old_head'],
  oldState: LibraryIdentityPlan['old_state'],
): LibraryIdentityPlan['phase'] {
  if (oldHead) return 'old-references';
  if (oldState?.readyGeneration) return 'old-ready';
  return oldState?.workingGeneration ? 'old-working' : 'raw';
}

/** Reopen the original version-zero traversal; retained OLD phases are part of its digest. */
function replayForeignIdentityPlan(
  plan: LibraryIdentityPlan,
  readback: ForeignReadback | null,
): LibraryIdentityPlan | null {
  if (!readback) {
    const phase = firstLibraryIdentityPhase(plan.old_head, plan.old_state);
    const first: LibraryIdentityPlan = {
      ...plan,
      phase,
      driver: phase === 'raw' ? 'entry' : 'member',
      after_subject: null,
      after_fact: null,
      version: '0',
    };
    return { ...first, frontier: libraryIdentityPlanFrontier(first) };
  }
  if (readback.state !== 'replaying') return null;
  const { frontier } = readback;
  const values = frontier?.after;
  if (!Array.isArray(values) || values.length !== 8 || frontier.segment !== 0) return null;
  const [capture, generation, driver, subject, fact, version, phase, evidence] = values;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if (
    capture !== plan.capture_id ||
    generation !== plan.generation ||
    typeof driver !== 'string' ||
    !drivers.includes(driver as CanonicalRawKey['driver']) ||
    (subject === null
      ? fact !== null
      : typeof subject !== 'string' || !uuid.test(subject) || typeof fact !== 'string' || !uuid.test(fact)) ||
    typeof version !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(version) ||
    BigInt(version) >= BigInt(plan.version) ||
    (phase !== 'old-references' && phase !== 'old-ready' && phase !== 'old-working' && phase !== 'raw') ||
    typeof evidence !== 'string' ||
    !/^[0-9a-f]{64}$/.test(evidence)
  )
    return null;
  return {
    ...plan,
    driver: driver as CanonicalRawKey['driver'],
    phase,
    version,
    frontier,
    after_subject: subject as string | null,
    after_fact: fact as string | null,
  };
}

async function readForeignReadback(tx: CommandTransaction, plan: LibraryIdentityPlan) {
  return (
    await tx.query<{ foreign_readback: ForeignReadback | null }>(libraryIdentitySQL.foreignReadback, [
      plan.route,
      plan.collection_id,
      plan.plan_key,
    ])
  ).rows[0];
}

/** The RAW pass has already rechecked mapping and reference placement for every key.
 * Reduce its distinct originals on the Source home, then make a separate owner truth
 * pass before adding the winner digest to this new seal. Existing seals stay immutable. */
async function advanceForeignOwnerWinner(
  tx: CommandTransaction,
  key: LibraryScopeEffectsKey,
  expectedPlan: LibraryIdentityPlan,
  prior: ForeignReadback,
  work: NativeCollectionWork,
  claim: ForeignLibraryPlanClaim,
): Promise<ReturnType<typeof noEffect<'pending' | 'sealed'>>> {
  const source = key.sourceIdentity;
  const plan = await readLibraryIdentityPlan(tx, key, true);
  const rawDigest = plan?.frontier.after[7];
  if (
    source.scope !== 'private_builtin' ||
    work.available('candidateKeys') < 1 ||
    !plan ||
    plan.state !== 'building' ||
    plan.version !== expectedPlan.version ||
    !equalLibraryIdentityValue(plan.frontier, prior.frontier) ||
    typeof rawDigest !== 'string' ||
    !/^[0-9a-f]{64}$/.test(rawDigest) ||
    !(await currentForeignLibraryIdentityPlan(tx, key, plan, work, claim))
  )
    return noEffect('pending');
  const current = (await readForeignReadback(tx, plan))?.foreign_readback;
  if (!current || !equalLibraryIdentityValue(current, prior)) return noEffect('pending');
  const winner = current.ownerWinner;
  if (winner?.state === 'matched' || (winner?.fold && winner.fold.generation !== plan.generation))
    return noEffect('pending');

  const verifying = winner?.state === 'verifying';
  const page = await readOwnerWinnerFoldPage(tx, {
    route: source.route,
    collectionId: source.collectionId,
    generation: plan.generation,
    accountId: source.accountId,
    previous: winner?.fold,
    verify: verifying,
    rawMatched: true,
  });
  if (page === 'unavailable') return noEffect('pending');
  let next: ForeignReadback;
  if (page !== 'eof') {
    next = {
      ...current,
      ownerWinner: verifying
        ? { state: 'verifying', expected: winner.expected, fold: page }
        : { state: 'projecting', fold: page },
    };
  } else {
    const folded = winner?.fold
      ? finishOwnerWinnerGroup(winner.fold)
      : digest([plan.generation, 'authoritative-empty-owner-winner']);
    if (!verifying) {
      next = { ...current, ownerWinner: { state: 'verifying', expected: folded } };
    } else if (winner.expected !== folded) {
      next = { ...current, state: 'mismatch' };
    } else {
      const ownerWinner: OwnerWinnerSeal = { state: 'matched', version: 1, rawDigest, digest: folded };
      const frontier = {
        ...current.frontier,
        after: [...current.frontier.after.slice(0, 7), bindOwnerWinnerSeal(ownerWinner)],
      };
      next = { state: 'matched', frontier, ownerWinner };
    }
  }
  const saved = await tx.query(libraryIdentitySQL.saveForeignReadback, [
    source.route,
    source.collectionId,
    plan.plan_key,
    plan.version,
    json(next),
    json(current),
  ]);
  if (saved.rowCount !== 1) throw stale('Native foreign winner readback was replaced');
  if (next.ownerWinner?.state !== 'matched') return { value: 'pending', events: [event(key.job)] };

  recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
  registerCommandCallback(tx, async (transactionId) => {
    const sealed = await tx.query(libraryIdentitySQL.insertSeal, [
      source.route,
      source.collectionId,
      plan.plan_key,
      plan.generation,
      plan.version,
      json(next.frontier),
      json(plan.capture_frontier),
      transactionId,
    ]);
    const planSeal = await tx.query(libraryIdentitySQL.sealPlan, [
      source.route,
      source.collectionId,
      plan.plan_key,
      transactionId,
      plan.version,
    ]);
    if (sealed.rowCount !== 1 || planSeal.rowCount !== 1)
      throw stale('Native foreign Source winner seal changed before commit');
  });
  return { value: 'sealed', events: [event(key.job)] };
}

function event(job: IdentityJobRef) {
  return {
    type: IDENTITY_EPOCH_ADMITTED,
    data: {
      partition: identityJobPartition(job),
      jobId: job.jobId,
      epoch: job.epoch.toString(),
    },
  };
}
/** Framework statements, Source locks, callbacks, outbox and receipts consume the same reservation. */
export async function libraryIdentityCommand<T>(
  pool: Pool,
  ledger: NativeCollectionWork,
  partition: number,
  operation: (tx: CommandTransaction) => Promise<ReturnType<typeof noEffect<T>>>,
  ordinaryFootprint?: (sql: string, values: readonly unknown[]) => WorkDimensions | undefined,
  ordinaryRun: typeof runCommand = runCommand,
): Promise<T> {
  if (isPrepaidIdentitySourceConsumerMaintenance(pool)) {
    if (ordinaryFootprint) throw new TypeError('Selected Library work requires its installed footprint');
    bindLibraryIdentityPrepaidWork(pool, ledger, deadlineOf(ledger));
  }
  return withLibraryIdentityWork(pool, ledger, async () => {
    if (isPrepaidIdentitySourceConsumerMaintenance(pool)) {
      // Source binds Core's real lifetime to the private original and reserves
      // its disjoint controls. Only Library body SQL belongs to this partition.
      const result = await withIdentitySourceNoEffectCommand(pool, deadlineOf(ledger), () =>
        withSingleCommandAttempt(() =>
          runCommand(pool, { maintenance: true, partition, deadline: deadlineOf(ledger) }, (tx) =>
            libraryIdentityWorkFor(tx, ledger, () =>
              instrumentNativeCollectionWork(
                pool,
                ledger,
                (sql, values) => libraryIdentityFootprint(sql, values, ledger),
                () => operation(tx),
                tx,
              ),
            ),
          ),
        ),
      );
      return result.value;
    }
    const result = await instrumentNativeCollectionWork(
      pool,
      ledger,
      (sql, values) => libraryIdentityFootprint(sql, values, ledger) ?? ordinaryFootprint?.(sql, values),
      () =>
        withCompiledCommandControls(pool, () =>
          withSingleCommandAttempt(() =>
            ordinaryRun(pool, { maintenance: true, partition, deadline: deadlineOf(ledger) }, async (tx) => {
              return libraryIdentityWorkFor(tx, ledger, () => operation(tx));
            }),
          ),
        ),
    );
    return result.value;
  });
}

/** Resolve pending mappings only through the admitted job's immutable native input-generation transform.
 * The predecessor is an indexed seek, not an ordinary pending=>self mapping or a history walk.
 */
async function plannedOriginal(
  pool: Pool,
  job: IdentityJobRef,
  key: CanonicalRawKey,
  ledger: NativeCollectionWork,
): Promise<LibraryIdentityPlannedOriginal | null> {
  const n = BigInt(`0x${key.storedSubjectId.replaceAll('-', '')}`) - 1n;
  const hex = n.toString(16).padStart(32, '0');
  const after =
    n > 0n ? `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` : null;
  const page = await bounded(ledger, () =>
    withReadTransaction(pool, (tx) => pageLibraryIdentityEpochChanges(tx, job, after), deadlineOf(ledger)),
  );
  const change: IdentityChange | undefined = page.changes.find((item) => item.original === key.storedSubjectId);
  if (change) return { key, change, terminal: change.terminal, mappingEpoch: null };
  const mapping = await bounded(ledger, () =>
    withRequestDeadline(deadlineOf(ledger), () => readIdentityMapping(pool, key.storedSubjectId)),
  );
  return mapping.state === 'mapped'
    ? { key, change: null, terminal: mapping.terminal, mappingEpoch: mapping.epoch.toString() }
    : null;
}

/** Old ready/working evidence is traversed too: a removed raw fact may still have an OLD reference.
 * Both stores are existing Source-owned derived generations, never original fact mirrors.
 */
async function readRetainedIdentityReferences(
  pool: Pool,
  plan: LibraryIdentityPlan,
  limit: number,
  ledger: NativeCollectionWork,
) {
  const legacy = plan.phase !== 'old-references';
  const generation = !legacy
    ? plan.old_head
    : plan.phase === 'old-ready'
      ? plan.old_state?.readyGeneration
      : plan.old_state?.workingGeneration;
  const basis = plan.phase === 'old-ready' ? plan.old_state?.readyBasis : plan.old_state?.workingBasis;
  if (!generation || (legacy && !basis)) throw stale('Missing retained OLD Source generation');
  const rows = await bounded(ledger, () =>
    withConnection(
      pool,
      async (tx) =>
        (
          await deadlineClient(tx, deadlineOf(ledger)).query<{ storedSubjectId: string; factId: string }>(
            legacy ? libraryIdentitySQL.oldFacts : libraryIdentitySQL.oldReferences,
            legacy
              ? [
                  plan.route,
                  plan.collection_id,
                  generation,
                  plan.driver,
                  plan.after_subject ?? '00000000-0000-0000-0000-000000000000',
                  plan.after_fact ?? '00000000-0000-0000-0000-000000000000',
                  basis,
                  limit,
                ]
              : [
                  plan.route,
                  plan.collection_id,
                  generation,
                  drivers.indexOf(plan.driver as CanonicalRawKey['driver']),
                  plan.after_subject ?? '00000000-0000-0000-0000-000000000000',
                  plan.after_fact ?? '00000000-0000-0000-0000-000000000000',
                  limit,
                ],
          )
        ).rows,
    ),
  );
  const keys = rows.map((row) => ({ key: { driver: plan.driver as CanonicalRawKey['driver'], ...row } }));
  return { rows: keys, after: keys.at(-1)?.key ?? null, exhausted: rows.length < limit };
}

/** The sole native manifest producer. One RAW six-driver page, released mapping homes, then native final CAS.
 * A building derived generation never becomes a ready head or participant acknowledgement here.
 */
async function advanceNativePlan(
  pool: Pool,
  input: LibraryIdentityPlanInput,
  l: NativeCollectionWork,
): Promise<LibraryIdentityPlanResult> {
  validateLibraryIdentityPlanKey(input);
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100)
    throw new TypeError('Native identity plan limit must be 1..100');
  const result = (status: LibraryIdentityPlanResult['status']): LibraryIdentityPlanResult => ({
    status,
    work: l.receipt(),
  });
  const s = input.sourceIdentity;
  const home = partitionOf(s.route);
  const registeredCapture = input.sourceRegistration?.captureId;
  if (input.scope !== 'collection-source' || s.scope === 'public_output') return result('unavailable');
  if (registeredCapture && (s.scope !== 'private_builtin' || s.incarnation !== `${s.collectionId}:everything`))
    return result('unavailable');
  if (partitionOf(routeOf(s.accountId)!) !== home) return result('unavailable');
  const foreign = home !== identityJobPartition(input.job);
  const { sourceRegistration, pendingSourceClaim } = input;
  if (foreign && (!sourceRegistration || !pendingSourceClaim || input.limit !== 1)) return result('unavailable');
  const foreignClaim =
    foreign && sourceRegistration && pendingSourceClaim ? { sourceRegistration, pendingSourceClaim } : null;
  const foreignLocator =
    foreign && sourceRegistration && pendingSourceClaim
      ? {
          ...sourceRegistration,
          job: input.job,
          sourceIdentity: s,
          scope: input.scope,
          deadline: input.deadline,
        }
      : null;
  const holdForeignSource = (
    tx: CommandTransaction,
    source: Extract<Awaited<ReturnType<typeof readNativeIdentitySourceBasis>>, { status: 'current' }>,
    canRetain: boolean,
  ) =>
    retainPendingLibrarySourceClaim(tx, pendingSourceClaim!, {
      ...foreignLocator!,
      canRetain,
      basis: { frontier: source.frontier, collectionFence: source.collectionFence, accountFence: source.accountFence },
    });
  const recheckForeignSource = () =>
    bounded(l, () => recheckPendingLibrarySourceClaim(pool, pendingSourceClaim!, foreignLocator!));
  const initial = await readNativeCollectionMetadataWithWork(
    pool,
    s,
    {
      allowance: remainingAllowance(l),
      deadline: input.deadline,
    },
    l,
  );
  const native = initial.metadata;
  if (
    !native ||
    native.incarnation !== s.incarnation ||
    native.sourceGeneration !== s.generation ||
    native.curatorAccountId !== s.accountId ||
    native.authority !== (s.scope === 'active_explicit_output' ? 'activated_output' : s.scope) ||
    (s.scope === 'private_builtin' && !native.builtinKind)
  ) {
    // A rekey/birth/owner move can change metadata before capture lookup. Exclude this stale
    // retained episode from the pending prefix without deleting any private evidence.
    if (foreign) return result('unavailable');
    await libraryIdentityCommand(pool, l, home, async (tx) => {
      const prior = await readLibraryIdentityPlan(tx, input, true);
      if (prior?.state !== 'building') return noEffect(null);
      await tx.query(libraryIdentitySQL.invalidateKey, [s.route, s.collectionId, prior.plan_key]);
      return { value: null, events: [event(input.job)] };
    });
    return result('unavailable');
  }
  let initialBasis:
    | Extract<Awaited<ReturnType<typeof readNativeIdentitySourceBasis>>, { status: 'current' }>
    | undefined;
  // A foreign ticket already names its retained raw capture. Verify it once under the
  // Source account lock below, where the same transaction can retain the exact claim.
  // Only the same-home path can discover or open a capture before that command.
  if (!foreign) {
    const observedBasis = await libraryIdentityCommand(pool, l, home, async (tx) => {
      const prior = await readLibraryIdentityPlan(tx, input, true);
      if (registeredCapture && prior && prior.capture_id !== registeredCapture) return noEffect(null);
      const captureId = prior?.capture_id ?? registeredCapture;
      const basis = await readNativeIdentitySourceBasis(
        tx,
        s,
        {
          allowance: remainingAllowance(l),
          deadline: input.deadline,
          ...(captureId ? { captureId } : {}),
        },
        l,
      );
      if (basis.status !== 'current' && prior && prior.state !== 'invalidated') {
        await tx.query(libraryIdentitySQL.invalidateKey, [s.route, s.collectionId, prior.plan_key]);
        return { value: { basis, prior: true }, events: [event(input.job)] };
      }
      return noEffect({ basis, prior: !!prior });
    });
    if (!observedBasis) return result('unavailable');
    if (observedBasis.basis.status !== 'current') {
      if (observedBasis.prior || registeredCapture) return result('unavailable');
      const allowance = remainingAllowance(l);
      const started = await createNativeLibrarySourceCustodyWithWork(pool, l).capturePage({
        identity: s,
        frontier: null,
        limit: Math.min(input.limit, allowance.remaining.candidateKeys),
        allowance,
        deadline: input.deadline,
      });
      return result(started.status === 'pending' ? 'pending' : 'unavailable');
    }
    if (registeredCapture && !observedBasis.basis.complete) return result('unavailable');
    initialBasis = observedBasis.basis;
  }
  let retainedClaim = false;
  type ForeignWinner = { kind: 'winner'; prior: LibraryIdentityPlan; checkpoint: ForeignReadback };
  type SelectedPlan = LibraryIdentityPlan | ForeignWinner | null;
  const selected = await libraryIdentityCommand<SelectedPlan>(pool, l, home, async (tx) => {
    await shareAccount(tx, s.accountId);
    const prior = await readLibraryIdentityPlan(tx, input, true);
    if (registeredCapture && prior && prior.capture_id !== registeredCapture) return noEffect(null);
    if (foreignClaim && prior?.state === 'building' && prior.phase === 'raw' && prior.driver === 'done') {
      const checkpoint = (await readForeignReadback(tx, prior))?.foreign_readback;
      if (checkpoint?.state === 'matched') return noEffect({ kind: 'winner' as const, prior, checkpoint });
    }
    const captureId = prior?.capture_id ?? registeredCapture;
    const source = await readNativeIdentitySourceBasis(
      tx,
      s,
      {
        allowance: remainingAllowance(l),
        deadline: input.deadline,
        ...(captureId ? { captureId } : {}),
      },
      l,
    );
    if (source.status !== 'current') {
      if (!foreign && prior?.state === 'building') {
        await tx.query(libraryIdentitySQL.invalidateKeyInline, [s.route, s.collectionId, prior.plan_key]);
        return { value: null, events: [event(input.job)] };
      }
      return noEffect(null);
    }
    const released = foreign && source.complete ? await holdForeignSource(tx, source, true) : null;
    if (released?.status === 'retained') {
      retainedClaim = true;
      return { value: null, events: [event(input.job)] };
    }
    const job = foreign
      ? released?.status === 'current'
        ? released
        : null
      : (
          await query<{ transaction_id: string; scope_digest: string; writer_fence: unknown }>(
            tx,
            libraryIdentityBoundedJobSQL(),
            [home, input.job.jobId, input.job.epoch.toString()],
          )
        )[0];
    if (!job || !job.scope_digest) return noEffect(null);
    if (prior) {
      if (
        prior.state === 'invalidated' ||
        (foreign &&
          ((prior.state !== 'building' && prior.state !== 'sealed') ||
            prior.job_transaction_id !== job.transaction_id ||
            prior.scope_digest !== job.scope_digest ||
            !equalLibraryIdentityValue(prior.job_writer_fence, job.writer_fence)))
      )
        return noEffect(null);
      return noEffect(prior);
    }
    if (!foreign && !(await canAdvanceRegisteredSource(tx, input))) return noEffect(null);
    // Two retained native generations is the existing Source capacity; do not silently evict old custody.
    const retained = await query<{ generation: string; state: string; foreign_held: boolean }>(
      tx,
      libraryIdentitySQL.retainedGenerations,
      [s.route, s.collectionId],
    );
    if (retained.length === 2 || retained.some((row) => row.foreign_held || (foreign && row.state === 'working')))
      return noEffect(null);
    const heads = await query<{ generation: string }>(tx, libraryIdentitySQL.oldHead, [s.route, s.collectionId]);
    const states = await query<{ basis: NonNullable<LibraryIdentityPlan['old_state']> }>(
      tx,
      libraryIdentitySQL.oldState,
      [s.route, s.collectionId],
    );
    const generation = randomUUID();
    const labelReferenceEncoding =
      s.scope === 'private_builtin' && native.createdAt === null ? libraryIdentityLabelReferenceEncoding : undefined;
    const basis: CanonicalBasis & {
      labelReferenceEncoding?: typeof libraryIdentityLabelReferenceEncoding;
      identityPlan?: string;
    } = {
      digest: digest([
        libraryIdentityPlanKey(input),
        generation,
        source.frontier.captureId,
        job.transaction_id,
        ...(labelReferenceEncoding ? [labelReferenceEncoding] : []),
      ]),
      incarnation: s.incarnation,
      authority:
        s.scope === 'curated'
          ? { kind: 'curated' }
          : s.scope === 'active_explicit_output'
            ? { kind: 'activated_output', generation: s.outputGeneration }
            : { kind: 'private_builtin', curatorAccountId: s.accountId },
      sourceFence: digest([source.collectionFence, source.accountFence]),
      identity: { digest: job.scope_digest },
      meaning:
        s.scope === 'private_builtin'
          ? digest([native.builtinKind, native.releaseDigest, native.profileId, native.stateSetId, native.stateId])
          : null,
      ...(labelReferenceEncoding ? { labelReferenceEncoding } : {}),
      ...(foreign ? { identityPlan: libraryIdentityPlanKey(input) } : {}),
    };
    // Prior work is detached and retained, never deleted. A later query publication needs its independent protocol.
    const previousWorking = retained.find((row) => row.state === 'working');
    if (previousWorking)
      await tx.query(libraryIdentitySQL.invalidateGeneration, [s.route, s.collectionId, previousWorking.generation]);
    if (!foreign) await tx.query(libraryIdentitySQL.abandonWorking, [s.route, s.collectionId]);
    const oldHead = heads[0]?.generation ?? retained.find((row) => row.state === 'working')?.generation ?? null;
    const oldState = states[0]?.basis ?? null;
    const phase = firstLibraryIdentityPhase(oldHead, oldState);
    const driver =
      phase !== 'raw' || s.scope === 'curated' ? 'member' : s.scope === 'active_explicit_output' ? 'output' : 'entry';
    await tx.query(libraryIdentitySQL.insertGeneration, [
      s.route,
      s.collectionId,
      generation,
      json(basis),
      driver,
      native.createdAt === null ? s.accountId : null,
    ]);
    const frontier = libraryIdentityPlanFrontier({
      capture_id: source.frontier.captureId,
      generation,
      driver,
      after_subject: null,
      after_fact: null,
      version: '0',
      phase,
    });
    await tx.query(libraryIdentitySQL.insertPlan, [
      s.route,
      s.collectionId,
      libraryIdentityPlanKey(input),
      s.accountId,
      json(s),
      input.job.jobId,
      input.job.epoch.toString(),
      input.scope,
      generation,
      source.frontier.captureId,
      json(source.frontier),
      source.collectionFence,
      source.accountFence,
      job.transaction_id,
      job.scope_digest,
      driver,
      oldHead,
      oldState ? json(oldState) : null,
      json(frontier),
      phase,
      json(job.writer_fence),
    ]);
    return { value: await readLibraryIdentityPlan(tx, input), events: [event(input.job)] };
  });
  if (!selected) return result(retainedClaim ? 'pending' : 'unavailable');
  if ('kind' in selected) {
    if (!foreignClaim || !(await recheckForeignSource())) return result('pending');
    const { prior, checkpoint } = selected;
    return result(
      await libraryIdentityCommand(pool, l, home, (tx) =>
        advanceForeignOwnerWinner(tx, input, prior, checkpoint, l, foreignClaim),
      ),
    );
  }
  let plan: LibraryIdentityPlan | null = selected;
  if (plan.state === 'sealed') {
    if (foreign && !(await recheckForeignSource())) return result('pending');
    const current = await libraryIdentityCommand(pool, l, home, async (tx) =>
      noEffect(
        foreignClaim
          ? await currentForeignLibraryIdentityPlan(tx, input, plan!, l, foreignClaim)
          : await currentLibraryIdentityPlan(tx, input, plan!, l),
      ),
    );
    return result(current ? 'sealed' : 'pending');
  }
  const completedBuild = foreign && plan.phase === 'raw' && plan.driver === 'done' ? plan : null;
  let replayCheckpoint: ForeignReadback | null = null;
  if (completedBuild) {
    const progress = await libraryIdentityCommand(pool, l, home, async (tx) =>
      noEffect(await readForeignReadback(tx, completedBuild)),
    );
    if (!progress) return result('pending');
    replayCheckpoint = progress.foreign_readback;
    plan = replayForeignIdentityPlan(completedBuild, replayCheckpoint);
    if (!plan) return result('pending');
  }
  // A completed capture is actual all-family RAW coverage. Its immutable receipt, not EOF alone, is required.
  const current = await libraryIdentityCommand(pool, l, home, async (tx) => {
    const source = await readNativeIdentitySourceBasis(
      tx,
      s,
      {
        allowance: remainingAllowance(l),
        deadline: input.deadline,
        captureId: plan!.capture_id,
      },
      l,
    );
    if (source.status !== 'current' || !source.complete || source.frontier.captureId !== plan!.capture_id)
      return noEffect(null);
    if (source.collectionFence !== plan!.collection_fence || source.accountFence !== plan!.account_fence)
      return noEffect(null);
    // A prior building generation continues with its immutable key encoding.
    let projectLabelAssignments = false;
    if (plan!.phase === 'raw' && plan!.driver === 'label' && native.createdAt === null) {
      const [encoding] = await query<{ enabled: boolean }>(tx, libraryIdentitySQL.labelReferenceEncoding, [
        s.route,
        s.collectionId,
        plan!.generation,
      ]);
      if (!encoding) return noEffect(null);
      projectLabelAssignments = encoding.enabled;
    }
    if (!equalLibraryIdentityValue(source.frontier, plan!.capture_frontier)) {
      if (foreign || !(await canAdvanceRegisteredSource(tx, input))) return noEffect(null);
      await tx.query(libraryIdentitySQL.advanceCapture, [
        s.route,
        s.collectionId,
        plan!.plan_key,
        json(source.frontier),
      ]);
      plan = { ...plan!, capture_frontier: source.frontier };
      return { value: { projectLabelAssignments }, events: [event(input.job)] };
    }
    return noEffect({ projectLabelAssignments });
  });
  if (!current) {
    const basis = initialBasis;
    if (basis && !basis.complete) {
      const custody = createNativeLibrarySourceCustodyWithWork(pool, l);
      if (basis.frontier.driver === 'done') {
        const finished = await custody.finishCapture({
          identity: s,
          frontier: basis.frontier,
          allowance: remainingAllowance(l),
          deadline: input.deadline,
        });
        return result(finished.status === 'complete' ? 'pending' : 'unavailable');
      }
      const allowance = remainingAllowance(l);
      const captured = await custody.capturePage({
        identity: s,
        frontier: basis.frontier,
        limit: Math.min(input.limit, allowance.remaining.candidateKeys),
        allowance,
        deadline: input.deadline,
      });
      return result(captured.status === 'pending' ? 'pending' : 'unavailable');
    }
    return result('pending');
  }
  const observed = await readNativeCollectionMetadataWithWork(
    pool,
    s,
    {
      allowance: remainingAllowance(l),
      deadline: input.deadline,
    },
    l,
  );
  const metadata = observed.metadata;
  if (
    !metadata ||
    metadata.incarnation !== s.incarnation ||
    metadata.sourceGeneration !== s.generation ||
    metadata.curatorAccountId !== s.accountId ||
    metadata.authority !== (s.scope === 'active_explicit_output' ? 'activated_output' : s.scope)
  )
    return result('unavailable');
  const rawSequence: readonly CanonicalRawKey['driver'][] =
    s.scope === 'curated'
      ? ['member']
      : s.scope === 'active_explicit_output'
        ? ['output']
        : ['entry', 'label', 'session', 'copy'];
  const sequence: readonly CanonicalRawKey['driver'][] = plan.phase === 'raw' ? rawSequence : drivers;
  if (plan.driver !== 'done' && !sequence.includes(plan.driver))
    throw stale('Native Source driver disagrees with the actual source kind');
  if (plan.driver !== 'done' && remainingAllowance(l).remaining.candidateKeys < 1) return result('pending');
  const { projectLabelAssignments } = current;
  const page: Awaited<ReturnType<typeof readOwnerNativeFactPage>> | null =
    plan.driver === 'done'
      ? null
      : plan.phase !== 'raw'
        ? await readRetainedIdentityReferences(
            pool,
            plan,
            Math.min(input.limit, remainingAllowance(l).remaining.candidateKeys),
            l,
          )
        : metadata.authority === 'private_builtin'
          ? await bounded(l, () =>
              withConnection(pool, (client) =>
                readOwnerNativeFactPage(
                  deadlineClient(client, input.deadline),
                  s.accountId,
                  plan!.driver as OwnerNativeFactDriver,
                  plan!.after_subject && plan!.after_fact
                    ? {
                        driver: plan!.driver as OwnerNativeFactDriver,
                        storedSubjectId: plan!.after_subject,
                        factId: plan!.after_fact,
                      }
                    : null,
                  Math.min(input.limit, l.available('candidateKeys')),
                  projectLabelAssignments,
                ),
              ),
            )
          : await readNativeCollectionRawPageWithWork(
              pool,
              metadata,
              {
                driver: plan!.driver as CanonicalRawKey['driver'],
                after:
                  plan!.after_subject && plan!.after_fact
                    ? {
                        driver: plan!.driver as CanonicalRawKey['driver'],
                        storedSubjectId: plan!.after_subject,
                        factId: plan!.after_fact,
                      }
                    : null,
                limit: Math.min(input.limit, l.available('candidateKeys')),
                allowance: remainingAllowance(l),
                deadline: input.deadline,
              },
              l,
            );
  const staged: (LibraryIdentityPlannedOriginal & { receipt?: PendingLibraryMappingReceipt })[] = [];
  const originalPlans = new Map<string, LibraryIdentityPlannedOriginal>();
  for (const row of page?.rows ?? []) {
    const saved = originalPlans.get(row.key.storedSubjectId);
    const item = foreign
      ? await readPendingLibraryMapping(pool, pendingSourceClaim!, foreignLocator!, row.key.storedSubjectId, l).then(
          (mapping) => mapping && { key: row.key, ...mapping },
        )
      : saved
        ? { ...saved, key: row.key }
        : await plannedOriginal(pool, input.job, row.key, l);
    if (item) originalPlans.set(row.key.storedSubjectId, item);
    if (!item) return result('pending');
    // The current native local claim is compared again in the final Source transaction.
    if (!foreign && partitionOf(routeOf(item.key.storedSubjectId)!) !== home) return result('unavailable');
    if (projectLabelAssignments) {
      const assignment = row.assignment;
      if (!assignment) throw stale('W17 Label page lost its exact assignment projection');
      if (assignment.id === null && !assignment.deleted) return result('pending');
      staged.push({
        ...item,
        labelReference:
          assignment.id === null
            ? { kind: 'deleted-without-assignment' }
            : { kind: 'assignment', assignmentId: assignment.id },
      });
    } else {
      staged.push(item);
    }
  }
  if (foreign && !(await recheckForeignSource())) return result('pending');
  const status = await libraryIdentityCommand(pool, l, home, async (tx) => {
    await shareAccount(tx, s.accountId);
    const locked = await readLibraryIdentityPlan(tx, input, true);
    const expected = completedBuild ?? plan!;
    if (
      !locked ||
      locked.version !== expected.version ||
      locked.state !== 'building' ||
      locked.generation !== expected.generation ||
      !equalLibraryIdentityValue(locked.frontier, expected.frontier)
    )
      return noEffect('pending' as const);
    if (foreignClaim) {
      if (!(await currentForeignLibraryIdentityPlan(tx, input, locked, l, foreignClaim)))
        return noEffect('pending' as const);
    } else if (
      !(await canAdvanceRegisteredSource(tx, input)) ||
      !(await currentLibraryIdentityPlan(tx, input, locked, l))
    ) {
      return noEffect('pending' as const);
    }
    const traversal = completedBuild ? plan! : locked;
    const mappingEvidence: object[] = [];
    for (const item of staged) {
      if (foreign) {
        const held =
          item.receipt &&
          holdPendingLibraryMapping(tx, item.receipt, pendingSourceClaim!, foreignLocator!, item.key.storedSubjectId);
        if (
          !held ||
          held.mapping.terminal !== item.terminal ||
          held.mapping.mappingEpoch !== item.mappingEpoch ||
          !equalLibraryIdentityValue(held.mapping.change, item.change)
        )
          throw stale('Released native mapping receipt changed before Source plan commit');
        mappingEvidence.push({ key: item.key, mapping: held.mapping, observation: held.observation });
      } else {
        const gate = (
          await query<{ terminal: string; epoch: string; pending_job: string | null; pending_epoch: string | null }>(
            tx,
            libraryIdentitySQL.mappingClaim,
            [routeOf(item.key.storedSubjectId), item.key.storedSubjectId, home],
          )
        )[0];
        if (
          !gate ||
          (item.change
            ? gate.pending_job !== input.job.jobId || gate.pending_epoch !== input.job.epoch.toString()
            : gate.pending_job !== null || gate.terminal !== item.terminal || gate.epoch !== item.mappingEpoch)
        )
          throw stale('Native Source mapping or pending claim changed before plan commit');
      }
      // Enrollment and structural derived generation writes are one native commit; no callback can omit a row.
      for (const expected of libraryIdentityPlanEffects(input, traversal, item)) {
        const inserted =
          !completedBuild &&
          (await tx.query(libraryIdentitySQL.insertEffect, [
            s.route,
            s.collectionId,
            locked.plan_key,
            expected.selection.effectKey,
            expected.selection.disposition,
            item.key.storedSubjectId,
            json(expected.operation),
          ]));
        if (!inserted || !inserted.rowCount) {
          const row = (
            await query<{ operation: unknown }>(tx, libraryIdentitySQL.readEffect, [
              s.route,
              s.collectionId,
              locked.plan_key,
              expected.selection.effectKey,
              expected.selection.disposition,
            ])
          )[0];
          if (!row || !equalLibraryIdentityValue(row.operation, expected.operation)) {
            if (completedBuild) return noEffect('pending' as const);
            throw stale('Native effect key collision');
          }
        }
      }
      if (completedBuild) {
        const prefix = [s.route, s.collectionId, locked.generation, item.terminal, item.key.storedSubjectId];
        const proof =
          item.labelReference?.kind === 'deleted-without-assignment'
            ? await tx.query(libraryIdentitySQL.readForeignAbsence, [...prefix, item.key.factId])
            : traversal.phase === 'raw'
              ? await tx.query(libraryIdentitySQL.readForeignReference, [
                  ...prefix,
                  drivers.indexOf(item.key.driver),
                  item.labelReference?.assignmentId ?? item.key.factId,
                ])
              : null;
        if (proof && proof.rowCount !== 1) return noEffect('pending' as const);
      } else if (item.labelReference?.kind === 'deleted-without-assignment') {
        await tx.query(libraryIdentitySQL.insertLabelAbsence, [
          s.route,
          s.collectionId,
          locked.generation,
          item.terminal,
          item.key.storedSubjectId,
          item.key.factId,
        ]);
      } else if (traversal.phase === 'raw') {
        await tx.query(libraryIdentitySQL.insertReference, [
          s.route,
          s.collectionId,
          locked.generation,
          item.terminal,
          item.key.storedSubjectId,
          drivers.indexOf(item.key.driver),
          item.labelReference?.assignmentId ?? item.key.factId,
        ]);
      }
    }
    let driver = !page
      ? 'done'
      : page.exhausted
        ? (sequence[sequence.indexOf(traversal.driver as CanonicalRawKey['driver']) + 1] ?? 'done')
        : traversal.driver;
    let phase = traversal.phase;
    if (driver === 'done' && phase !== 'raw') {
      phase =
        phase === 'old-references' && traversal.old_state?.readyGeneration
          ? 'old-ready'
          : phase !== 'old-working' && traversal.old_state?.workingGeneration
            ? 'old-working'
            : 'raw';
      driver = phase === 'raw' ? rawSequence[0]! : 'member';
    }
    const next = {
      ...traversal,
      phase,
      driver,
      after_subject: !page || page.exhausted ? null : (page.after?.storedSubjectId ?? null),
      after_fact: !page || page.exhausted ? null : (page.after?.factId ?? null),
      version: (BigInt(traversal.version) + 1n).toString(),
    };
    const frontier = libraryIdentityPlanFrontier(next);
    const retainedFrontier = foreign
      ? {
          ...frontier,
          after: [
            ...frontier.after,
            digest([traversal.frontier.after[7] ?? null, traversal.phase, traversal.driver, mappingEvidence]),
          ],
        }
      : frontier;
    if (completedBuild) {
      const terminal = phase === 'raw' && driver === 'done';
      const matched = terminal && equalLibraryIdentityValue(retainedFrontier, completedBuild.frontier);
      const readback: ForeignReadback = {
        state: matched
          ? 'matched'
          : terminal || BigInt(next.version) >= BigInt(completedBuild.version)
            ? 'mismatch'
            : 'replaying',
        frontier: retainedFrontier,
      };
      const progress = await readForeignReadback(tx, locked);
      if (!progress || !equalLibraryIdentityValue(progress.foreign_readback, replayCheckpoint))
        return noEffect('pending' as const);
      const saved = await tx.query(libraryIdentitySQL.saveForeignReadback, [
        s.route,
        s.collectionId,
        locked.plan_key,
        locked.version,
        json(readback),
        replayCheckpoint ? json(replayCheckpoint) : null,
      ]);
      if (saved.rowCount !== 1) throw stale('Native foreign readback was replaced');
      return { value: 'pending' as const, events: [event(input.job)] };
    }
    const advanced = await tx.query(libraryIdentitySQL.advanceGeneration, [
      s.route,
      s.collectionId,
      locked.generation,
      driver,
      next.after_subject,
      next.after_fact,
      driver === 'done',
      locked.version,
    ]);
    if (advanced.rowCount !== 1) throw stale('Native identity derived generation was replaced');
    await tx.query(libraryIdentitySQL.advancePlan, [
      s.route,
      s.collectionId,
      locked.plan_key,
      driver,
      next.after_subject,
      next.after_fact,
      json(retainedFrontier),
      phase,
    ]);
    if (foreign) return { value: 'pending' as const, events: [event(input.job)] };
    if (driver === 'done') {
      // Detach only after all raw producers have enrolled their OLD/NEW/first-apply/handoff rows.
      // Presence selects the mutation; retained RAW coverage and the final fence establish completeness.
      await tx.query(libraryIdentitySQL.detachHead, [s.route, s.collectionId, locked.old_head, locked.plan_key]);
      await tx.query(libraryIdentitySQL.detachState, [s.route, s.collectionId, locked.plan_key]);
      // This is the final native writer/capture/current-job compare, after ALL required raw drivers and enrollment.
      if (!(await currentLibraryIdentityPlan(tx, input, next, l)))
        throw stale('Native Source changed at final plan fence');
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      registerCommandCallback(tx, async (transactionId) => {
        await tx.query(libraryIdentitySQL.insertSeal, [
          s.route,
          s.collectionId,
          locked.plan_key,
          locked.generation,
          next.version,
          json(frontier),
          json(locked.capture_frontier),
          transactionId,
        ]);
        await tx.query(libraryIdentitySQL.sealPlan, [
          s.route,
          s.collectionId,
          locked.plan_key,
          transactionId,
          next.version,
        ]);
        if (metadata.createdAt === null)
          await tx.query(libraryIdentitySQL.receiveScope, [
            home,
            input.job.jobId,
            input.job.epoch.toString(),
            s.route,
            s.collectionId,
            s.accountId,
            locked.plan_key,
            input.scope === 'collection-source' &&
              s.scope === 'private_builtin' &&
              s.incarnation === `${s.collectionId}:everything`,
          ]);
      });
    }
    return { value: driver === 'done' ? ('sealed' as const) : ('pending' as const), events: [event(input.job)] };
  });
  return result(status);
}

/** Fixed participant resumes only its exact job's native building prefix, sixteen routed index seeks. */
export async function nextLibraryIdentityNativePlan(
  pool: Pool,
  job: IdentityJobRef,
  input: { allowance: WorkAllowance; deadline: number },
): Promise<{ key: LibraryScopeEffectsKey | null; work: WorkReceipt }> {
  if (isPrepaidIdentitySourceConsumerMaintenance(pool))
    throw new TypeError('Selected Library original cannot fund independent discovery');
  const ledger = bindLibraryIdentityDeadline(new NativeCollectionWork(input.allowance, input.deadline), input.deadline);
  return withLibraryIdentityWork(pool, ledger, () => nextNativePlan(pool, job, input.deadline, ledger));
}

export async function nextLibraryIdentityNativePlanWithWork(
  pool: Pool,
  job: IdentityJobRef,
  input: { deadline: number },
  work: NativeCollectionWork,
): Promise<{ key: LibraryScopeEffectsKey | null; work: WorkReceipt }> {
  bindLibraryIdentityPrepaidWork(pool, work, input.deadline);
  consumeLibraryIdentitySelectedCall(pool, work, 'discovery');
  return withLibraryIdentityWork(pool, work, () => nextNativePlan(pool, job, input.deadline, work));
}
async function nextNativePlan(pool: Pool, job: IdentityJobRef, deadline: number, ledger: NativeCollectionWork) {
  const home = identityJobPartition(job);
  for (let route = home * 16; route < home * 16 + 16; route++) {
    const row = await bounded(ledger, () =>
      withConnection(
        pool,
        async (tx) =>
          (
            await deadlineClient(tx, deadline).query<{
              source_identity: LibraryScopeEffectsKey['sourceIdentity'];
              scope: string;
            }>(libraryIdentitySQL.nextPlan, [route, job.jobId, job.epoch.toString()])
          ).rows[0],
      ),
    );
    if (row) return { key: { job, sourceIdentity: row.source_identity, scope: row.scope }, work: ledger.receipt() };
  }
  return { key: null, work: ledger.receipt() };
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

/** Server-only continuation with a genuinely prepaid partition; no refill or second ledger. */
export async function advanceLibraryIdentityNativePlanWithWork(
  pool: Pool,
  input: Omit<LibraryIdentityPlanInput, 'allowance'>,
  work: NativeCollectionWork,
): Promise<LibraryIdentityPlanResult> {
  bindLibraryIdentityPrepaidWork(pool, work, input.deadline);
  consumeLibraryIdentitySelectedCall(pool, work, 'plannerSteps');
  try {
    return await withLibraryIdentityWork(pool, work, () =>
      advanceNativePlan(pool, { ...input, allowance: remainingAllowance(work) }, work),
    );
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'dependency_unavailable')
      return { status: 'unavailable', work: work.receipt() };
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => work.receipt(), configurable: true });
    throw error;
  }
}

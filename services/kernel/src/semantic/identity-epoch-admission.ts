import { retainFollowsProgress } from './selected-follows-checkpoint.ts';
import {
  recordPreparedIdentityPrearm,
  sealColocatedEmptyIdentityPrearm,
  stepIdentityEpochPrearm,
  receiveIdentityPrearmClaim,
  recordIdentityPrearmCancellation,
  stepIdentityPrearmCancellation,
  releaseIdentityPrearmHome,
} from './identity-epoch-prearm.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import prepare from './identity-epoch-admission-prepare.sql';
import pendingRelationReceivers from './identity-epoch-admission-relation-pending.sql';
import custodyPrepare from './identity-epoch-admission-custody-prepare.sql';
import { IDENTITY_EPOCH_PROGRESS } from './events.ts';
import {
  createIdentityBindingOperations,
  identityAdmissionSource,
  identityBindingAccountRoles,
  identityBindingData,
  identityBindingDigest,
  type IdentityReceiptBinding,
  type IdentityAdmissionSource,
} from './identity-adapters/identity-epoch-binding.ts';
import type { NativeIdentityAdmission, NativeIdentityCapabilities } from './identity-adapter-port.ts';
import { retainedIdentityReclaimJob, stepIdentityGenerationReclaim } from './identity-generation-reclaim.ts';
import { assertIdentityGenerationCapacity, assertIdentityTerminalGroupsOpen } from './identity-epoch-guards.ts';
import sourcePoints from './identity-epoch-read-sources.sql';
import publishedSource from './identity-epoch-admission-published-source.sql';
import handoff from './identity-epoch-admission-handoff.sql';
import inputs from './identity-epoch-admission-inputs.sql';
import holdSource from './identity-epoch-admission-hold-source.sql';
import { identityErasureRoles, bindSemanticProducerRoles } from './erasure-producer.ts';
import waiters from './identity-epoch-admission-waiters.sql';
import insertJob from './identity-epoch-admission-insert-job.sql';
import insertBases from './identity-epoch-admission-insert-bases.sql';
import acquire from './identity-epoch-admission-acquire.sql';
import close from './identity-epoch-admission-close.sql';
import record from './identity-epoch-admission-record.sql';
import receipt from './identity-epoch-admission-receipt.sql';
import job from './identity-epoch-admission-job.sql';
import lockJob from './identity-epoch-admission-lock-job.sql';
import plans from './identity-epoch-admission-plans.sql';
import sources from './identity-epoch-admission-sources.sql';
import custodyAcquire from './identity-epoch-admission-custody-acquire.sql';
import custodyClose from './identity-epoch-admission-custody-close.sql';
import promote from './identity-epoch-admission-promote.sql';
import cancel from './identity-epoch-admission-cancel.sql';
import finishClose from './identity-epoch-admission-finish-close.sql';
import validBases from './identity-epoch-admission-valid-bases.sql';
import selectControl from './identity-epoch-store-select-control-2.sql';
import selectGroups from './identity-epoch-store-select-group.sql';
import bootstrapHome from './identity-epoch-store-select-bootstrap-home.sql';
import type { Pool } from 'pg';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { CommandTransaction } from '../command/command.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readIdentityEpochCutover } from './identity-epoch-cutover.ts';
import { currentNativeIdentityBirths } from './identity-epoch-bootstrap-native-birth.ts';
import { IDENTITY_EPOCH_ADMITTED } from './events.ts';
import { IdentityEpochStoreError } from './contract/identity-errors.ts';
import { serializeIdentityValue as json } from './identity-core/index.ts';
import { nativeIdentityCapabilities } from './identity-adapter-bind.ts';
import { selectIdentityEpochRemainder } from './identity-adapters/identity-epoch-read.ts';
import { reserveSelectedFollowsIdentity } from './selected-follows-identity-admission.ts';
import type {
  IdentityIntent,
  IdentityJobRef,
  IdentityNativeReceipt,
  NativeStepWork,
} from './identity-adapters/identity-epoch-contract.ts';

export type {
  IdentityAdmissionInput,
  IdentityAdmissionAuthority,
} from './identity-adapters/identity-epoch-contract.ts';
import {
  commandAuthorityAt,
  identityEpochRemainderTerminal,
  identityHomeAvailable,
  identityJobPartition,
  identityReceiptKey,
  identityReceiptValue,
  type IdentityAdmissionInput,
  type IdentityAdmissionAuthority,
} from './identity-adapters/identity-epoch-contract.ts';
export { identityHomeAvailable };
export type IdentityAdmissionProgress = Readonly<{
  job: IdentityJobRef;
  state: 'preparing' | 'pending' | 'cancelling' | 'cancelled' | 'published';
  work: NativeStepWork;
}>;
type Work = { -readonly [K in keyof NativeStepWork]: NativeStepWork[K] };
const work = (): Work => ({ rows: 0, points: 0, statements: 0, bytes: 0, engineRequests: 0 });
const admissionByCapabilities = new WeakMap<NativeIdentityCapabilities, IdentityAdmissionOperations>();

export type IdentityAdmissionOperations = NativeIdentityAdmission &
  Readonly<{
    acquireHome(pool: Pool, ref: IdentityJobRef, home: number): Promise<void>;
    cancel(pool: Pool, ref: IdentityJobRef): Promise<void>;
    step(pool: Pool, ref: IdentityJobRef): Promise<IdentityAdmissionProgress>;
    wakeWaiters(pool: Pool, partition: number, after: string): Promise<void>;
  }>;

/** Admission, resume and replay operations closed over one capability set. */
export function createIdentityAdmissionOperations(
  capabilities: NativeIdentityCapabilities,
): IdentityAdmissionOperations {
  const cached = admissionByCapabilities.get(capabilities);
  if (cached) return cached;
  const bindingOps = createIdentityBindingOperations(capabilities);
  function cmd() {
    return capabilities.command;
  }

  async function measuredQuery(tx: CommandTransaction, sql: string, values: unknown[], measured?: Work) {
    const result = await tx.query(sql, values);
    if (measured) {
      measured.statements++;
      measured.points += result.rowCount ?? 0;
      measured.bytes += Buffer.byteLength(json(result.rows));
    }
    return result;
  }
  const unavailable = () =>
    new IdentityEpochStoreError(
      'identity_epoch_unavailable',
      'Native identity preparation is not current or local capacity is occupied',
    );
  async function prepareReceivingHome(
    tx: CommandTransaction,
    home: number,
    job: IdentityJobRef,
    scope: string,
    measured?: Work,
  ) {
    const pending = await measuredQuery(tx, pendingRelationReceivers.sql, [home, job.jobId], measured);
    if (pending.rowCount)
      throw new IdentityEpochStoreError('identity_epoch_unavailable', 'A local relation projection is publishing');
    await measuredQuery(tx, prepare.sql, [home, job.jobId, job.epoch.toString(), scope], measured);
  }
  const stale = () => new IdentityEpochStoreError('identity_effect_stale', 'Native identity preparation basis changed');
  const wake = (job: IdentityJobRef) => ({
    type: IDENTITY_EPOCH_ADMITTED,
    data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: identityJobPartition(job) },
  });
  function routed(id: string) {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Identity input must be a native routed ID');
    return route;
  }
  function idsOf(intent: IdentityIntent) {
    return [
      ...new Set(
        intent.kind === 'merge'
          ? [intent.redirected, intent.survivor]
          : intent.kind === 'repoint'
            ? [intent.original, intent.terminal]
            : [intent.original],
      ),
    ];
  }
  async function capture(pool: Pool, input: IdentityAdmissionInput): Promise<IdentityAdmissionSource[]> {
    const ids = idsOf(input.intent);
    const points = [];
    for (const home of [...new Set(ids.map((id) => partitionOf(routed(id))))]) {
      const local = ids.filter((id) => partitionOf(routed(id)) === home);
      const rows = await capabilities.read.withReadTransaction(pool, async (tx) => {
        const owner = await readPartition(tx, home);
        if (!owner || owner.writeState !== 'active') throw unavailable();
        const rows = (await tx.query(sourcePoints.sql, [local, local.map(routed)])).rows;
        if (rows.length !== local.length) throw unavailable();
        return rows.map((row) => {
          if (
            !row.original ||
            row.owner_epoch !== owner.epoch ||
            BigInt(row.dirty_revision) !== BigInt(row.captured_revision) ||
            (row.closure_state === 'active'
              ? row.closure_immediate !== (row.current_target ?? row.original)
              : row.closure_state !== 'legacy' || (row.current_target ?? row.original) !== row.control_group)
          )
            throw unavailable();
          return { ...row, source_owner_epoch: owner.epoch };
        });
      });
      points.push(...rows);
    }
    const result: IdentityAdmissionSource[] = [];
    for (const home of [...new Set(points.map((p) => p.control_partition))]) {
      const local = points.filter((p) => p.control_partition === home);
      const rows = await capabilities.read.withReadTransaction(pool, async (tx) => {
        const owner = await readPartition(tx, home);
        if (!owner || owner.writeState !== 'active') throw unavailable();
        const groups = (
          await tx.query(
            `SELECT partition_no,terminal,generation,version,observed_count,owner_epoch,ready,pending_job,closure_state
             FROM semantic.identity_epoch_group WHERE partition_no=$1 AND terminal=ANY($2::uuid[])`,
            [home, local.map((p) => p.control_group)],
          )
        ).rows.filter((g) => g.owner_epoch === owner.epoch);
        for (const group of groups)
          group.remainder_terminal = await selectIdentityEpochRemainder(tx, input.intent, group);
        return groups;
      });
      for (const point of local) {
        const group = rows.find((g) => g.terminal === point.control_group);
        if (!group || group.closure_state !== 'open') throw unavailable();
        if (group.pending_job)
          throw new IdentityEpochStoreError('identity_epoch_busy', 'An input group is already claimed');
        // Active mappings already passed the source, owner and dirty-head checks.
        if (!group.ready || point.closure_state !== 'active') {
          const sourceHome = partitionOf(point.route);
          const ready = await capabilities.read.withReadTransaction(pool, async (tx) => {
            if (group.ready && point.origin === 'creation') {
              const births = await currentNativeIdentityBirths(
                tx,
                sourceHome,
                [
                  {
                    route: point.route,
                    original: point.original,
                    source_revision: String(point.source_revision),
                    present: true,
                  },
                ],
                'admission',
              );
              if (births.has(point.original)) return true;
            }
            if (group.ready && point.closure_state === 'legacy' && point.origin === 'published') {
              const published = await tx.query(publishedSource.sql, [
                point.route,
                point.original,
                point.recorded_transaction_id,
                group.partition_no,
                group.terminal,
                group.generation,
              ]);
              if (published.rowCount === 1) return true;
            }
            return (
              (await readIdentityEpochCutover(tx)).state === 'ready' &&
              !!(await tx.query(bootstrapHome.sql, [sourceHome])).rows[0]?.sealed_generation
            );
          });
          if (!ready) throw unavailable();
        }
        result.push(
          identityAdmissionSource({
            ...group,
            input_original: point.original,
            source_route: point.route,
            source_revision: point.source_revision,
            source_transaction_id: point.recorded_transaction_id,
            source_owner_epoch: point.source_owner_epoch,
          }),
        );
      }
    }
    return result.sort((a, b) => a.input_original.localeCompare(b.input_original));
  }
  function fingerprint(rows: Awaited<ReturnType<typeof capture>>) {
    return canonicalize(
      rows.map((r) => [
        r.input_original,
        r.source_route,
        r.source_revision,
        r.source_transaction_id,
        r.source_owner_epoch,
        r.partition_no,
        r.terminal,
        r.generation,
        r.version,
        r.observed_count,
        r.owner_epoch,
        r.remainder_terminal ?? null,
      ]),
    );
  }

  /** Bind is a released native actor/account-home command, preceding any group-home transaction. */
  async function bindIdentityEpochReceipt(
    pool: Pool,
    authority: IdentityAdmissionAuthority,
    input: IdentityAdmissionInput,
  ): Promise<IdentityReceiptBinding> {
    const existing = await bindingOps.lookupIdentityBinding(pool, authority, input);
    let cancelled = false;
    if (existing) {
      const data = identityBindingData(existing);
      if (data.state === 'accepted') {
        cancelled = (await bindingOps.identityBindingJob(pool, data))?.state === 'cancelled';
        if (!cancelled) return existing;
      }
      if (data.state === 'pending' && (await bindingOps.identityBindingJob(pool, data))) {
        await bindingOps.acceptIdentityBinding(pool, authority, input, existing);
        return (await bindingOps.lookupIdentityBinding(pool, authority, input))!;
      }
    }
    await input.validateNewMerge?.();
    const first = await capture(pool, input),
      second = await capture(pool, input);
    if (fingerprint(first) !== fingerprint(second)) throw unavailable();
    const groups = [...new Map(second.map((r) => [r.terminal, r])).values()];
    const intent = input.intent;
    identityEpochRemainderTerminal(intent, second);
    const resulting =
      intent.kind === 'merge'
        ? groups.reduce((n, r) => n + BigInt(r.observed_count), 0n)
        : intent.kind === 'repoint'
          ? BigInt(second.find((r) => r.input_original === intent.terminal)!.observed_count) +
            (groups.length === 1 ? 0n : 1n)
          : 1n;
    if (resulting > 4096n)
      throw new IdentityEpochStoreError(
        'identity_group_overflow',
        'Resulting identity group exceeds 4096 complete originals',
      );
    const homes = [...new Set(groups.map((r) => r.partition_no))].sort((a, b) => a - b);
    const home = homes[0]!;
    for (const resourceHome of homes) {
      const predecessor = await retainedIdentityReclaimJob(pool, resourceHome);
      if (!predecessor) continue;
      await stepIdentityGenerationReclaim(pool, predecessor, true);
      break;
    }
    const state = await capabilities.read.withReadTransaction(
      pool,
      async (tx) =>
        (
          await tx.query(
            `SELECT c.*,EXISTS(SELECT 1 FROM semantic.identity_epoch_job j WHERE j.partition_no=c.partition_no AND j.state='cancelling') retained_preparation FROM semantic.identity_epoch_control c WHERE c.partition_no=$1`,
            [home],
          )
        ).rows[0],
    );
    if (!state || state.pending_job || state.prepare_job || state.retained_preparation) throw unavailable();
    const scope = createHash('sha256')
      .update(json([input.intent, fingerprint(second)]))
      .digest('hex');
    if (existing && (identityBindingData(existing).state === 'pending' || cancelled)) {
      const prior = identityBindingData(existing);
      if (!cancelled && prior.scope === scope && prior.job.epoch === BigInt(state.allocated_epoch) + 1n)
        return existing;
      if (!(await closeUnreservedBinding(pool, authority, input, existing))) {
        await bindingOps.acceptIdentityBinding(pool, authority, input, existing);
        return (await bindingOps.lookupIdentityBinding(pool, authority, input))!;
      }
    }
    return bindingOps.claimIdentityBinding(pool, authority, input, {
      home,
      epoch: BigInt(state.allocated_epoch) + 1n,
      scope,
      sources: second,
    });
  }

  /** Exact first-absence proof precedes retirement; every uncertain/planned home is irreversibly closed. */
  async function closeUnreservedBinding(
    pool: Pool,
    authority: IdentityAdmissionAuthority,
    input: IdentityAdmissionInput,
    binding: IdentityReceiptBinding,
  ) {
    const data = identityBindingData(binding);
    const first = await cmd().runCommand(pool, await commandAuthorityAt(authority, data.home), async (tx) => {
      await bindingOps.authorizeIdentityAdmission(tx, input.receipt, binding, input.intent);
      await tx.query(selectControl.sql, [data.home]);
      const existingJob = (await tx.query(job.sql, [data.home, data.job.jobId, data.job.epoch.toString()])).rows[0];
      if (existingJob) {
        if (existingJob.state !== 'cancelled') return cmd().noEffect(false);
        const unresolved = (
          await tx.query(
            `SELECT resource_home FROM semantic.identity_epoch_admission_plan
          WHERE partition_no=$1 AND job_id=$2 AND (closed_transaction_id IS NULL OR NOT released) LIMIT 1`,
            [data.home, data.job.jobId],
          )
        ).rows[0];
        if (unresolved) throw unavailable();
        return cmd().noEffect(true);
      }
      const duplicate = (await tx.query(receipt.sql, [data.home, data.job.jobId, data.job.epoch.toString(), 'closed']))
        .rows[0];
      if (duplicate) return cmd().noEffect(true);
      await tx.query(close.sql, [data.home, data.job.jobId, data.job.epoch.toString(), data.scope]);
      bindingOps.recordIdentityEpochNativeCommit(tx, 'admission');
      cmd().registerCommandCallback(tx, async (id) => {
        await tx.query(record.sql, [data.home, id, data.job.jobId, 'closed']);
      });
      return {
        value: true,
        events: [
          {
            type: IDENTITY_EPOCH_PROGRESS,
            data: { partition: cmd().currentCommand(tx).partition, generation: data.generation },
          },
        ],
      };
    });
    if (!first.value) return false;
    const receipts: IdentityNativeReceipt[] = [];
    for (const home of [...new Set(data.sources.map((s) => s.partition_no))].sort((a, b) => a - b)) {
      await deliverHome(pool, data.job, data.scope, home, 'closed', undefined, authority);
      const received = await receivingReceipt(pool, data.job, home, 'closed');
      if (!received) throw unavailable();
      receipts.push({
        partition: received.partition_no,
        transactionId: received.transaction_id,
        epoch: received.native_epoch,
        position: BigInt(received.native_position),
      });
    }
    await cmd().runCommand(pool, await commandAuthorityAt(authority, data.partition), async (tx) => {
      const current = await lookupLocalBinding(tx, input, binding);
      if (current.state !== 'pending' && current.state !== 'accepted') return cmd().noEffect(null);
      for (const r of receipts)
        await tx.query(
          `INSERT INTO semantic.identity_epoch_receipt_closure VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
          [data.partition, data.key, data.generation, r.partition, r.transactionId, r.epoch, r.position.toString()],
        );
      await tx.query(
        `UPDATE semantic.identity_epoch_receipt_binding SET state='not-applied' WHERE partition_no=$1 AND receipt_key=$2 AND generation=$3 AND state IN ('pending','accepted')`,
        [data.partition, data.key, data.generation],
      );
      return {
        value: null,
        events: [
          {
            type: IDENTITY_EPOCH_PROGRESS,
            data: { partition: cmd().currentCommand(tx).partition, generation: data.generation },
          },
        ],
      };
    });
    return true;
  }
  async function lookupLocalBinding(
    tx: CommandTransaction,
    input: IdentityAdmissionInput,
    binding: IdentityReceiptBinding,
  ) {
    await bindingOps.authorizeIdentityAdmission(tx, input.receipt, binding, input.intent);
    const data = identityBindingData(binding);
    if (cmd().currentCommand(tx).partition !== data.partition || data.digest !== identityBindingDigest(input))
      throw new (cmd().IdempotencyConflictError)(cmd().currentCommand(tx).partition);
    return data;
  }

  /** Ordinary merge only. Replay returns before this comparison. */
  async function guardIdentityAdmissionReviewedPerson(
    tx: CommandTransaction,
    input: IdentityAdmissionInput,
  ): Promise<void> {
    if (!input.reviewedPerson) return;
    await capabilities.reviewedPerson.guard(
      tx,
      input.reviewedPerson.expected,
      input.reviewedPerson.routeKey,
      input.reviewedPerson.release,
    );
  }

  /** The supplied proof was committed and verified before this command acquired its connection. */
  async function admitBoundIdentityEpoch(
    tx: CommandTransaction,
    input: IdentityAdmissionInput & { binding: IdentityReceiptBinding },
    immediate = false,
  ) {
    await bindingOps.authorizeIdentityAdmission(tx, input.receipt, input.binding, input.intent);
    const data = identityBindingData(input.binding),
      home = cmd().currentCommand(tx).partition;
    if (data.digest !== identityBindingDigest(input)) throw new (cmd().IdempotencyConflictError)(home);
    if (data.home !== home || data.state === 'not-applied') throw stale();
    if (data.state === 'accepted' && !immediate) return cmd().noEffect(data.job);
    const state = (await tx.query(selectControl.sql, [home])).rows[0];
    const prior = (await tx.query(job.sql, [home, data.job.jobId, data.job.epoch.toString()])).rows[0];
    if (prior) {
      if (immediate && prior.state !== 'pending' && prior.state !== 'published') throw unavailable();
      return cmd().noEffect(data.job);
    }
    const closed = (
      await tx.query(
        `SELECT state FROM semantic.identity_epoch_admission_attempt WHERE partition_no=$1 AND job_id=$2`,
        [home, data.job.jobId],
      )
    ).rows[0];
    if (closed?.state === 'closed') throw stale();
    const followsHold = await reserveSelectedFollowsIdentity(
      tx,
      input,
      data.sources,
      'bound',
    );
    await assertIdentityGenerationCapacity(tx, home, data.job.jobId);
    await guardIdentityAdmissionReviewedPerson(tx, input);
    const groups = [...new Map(data.sources.map((s) => [s.terminal, s])).values()];
    const localSources = data.sources
      .filter((s) => s.source_route >> 4 === home)
      .map((s) => ({
        original: s.input_original,
        route: s.source_route,
        control_partition: s.partition_no,
        terminal: s.terminal,
        source_revision: s.source_revision,
        source_transaction_id: s.source_transaction_id,
        source_owner_epoch: s.source_owner_epoch,
      }));
    for (const source of localSources)
      await tx.query(`SELECT original FROM semantic.identity_epoch_dirty WHERE route=$1 AND original=$2 FOR UPDATE`, [
        source.route,
        source.original,
      ]);
    if (
      localSources.length &&
      (await tx.query(holdSource.sql, [json(localSources), home])).rows.length !== localSources.length
    )
      throw stale();
    const locked = (
      await tx.query(selectGroups.sql, [home, groups.filter((g) => g.partition_no === home).map((g) => g.terminal)])
    ).rows;
    await assertIdentityTerminalGroupsOpen(
      tx,
      locked.map((g) => g.terminal),
    );
    if (locked.some((g) => g.pending_job))
      throw new IdentityEpochStoreError('identity_epoch_busy', 'An input group is already claimed');
    if (!state || state.pending_job || state.prepare_job || state.retained_preparation) throw unavailable();
    if (
      BigInt(state.allocated_epoch) + 1n !== data.job.epoch ||
      locked.length !== groups.filter((g) => g.partition_no === home).length ||
      locked.some(
        (g) =>
          !groups.some(
            (b) =>
              b.terminal === g.terminal &&
              b.generation === g.generation &&
              BigInt(b.version) === BigInt(g.version) &&
              b.owner_epoch === g.owner_epoch,
          ),
      )
    )
      throw stale();
    if (
      immediate &&
      (!groups.every((g) => g.partition_no === home) || !data.sources.every((s) => s.source_route >> 4 === home))
    )
      throw unavailable();
    const roles = identityBindingAccountRoles(input.binding);
    if (roles.length) bindSemanticProducerRoles(tx, roles);
    const remainderTerminal = identityEpochRemainderTerminal(input.intent, data.sources);
    bindingOps.recordIdentityEpochNativeCommit(tx, 'admission');
    cmd().registerCommandCallback(tx, async (transactionId) => {
      await tx.query(insertJob.sql, [
        home,
        data.job.jobId,
        data.job.epoch.toString(),
        json(input.intent),
        identityReceiptKey(input.receipt),
        json(identityReceiptValue(input.receipt)),
        data.scope,
        transactionId,
        remainderTerminal,
        followsHold,
      ]);
      await tx.query(insertBases.sql, [home, data.job.jobId, json(data.sources)]);
      await tx.query(handoff.sql, [
        home,
        data.job.jobId,
        data.job.epoch.toString(),
        data.scope,
        home,
        transactionId,
        json(
          groups
            .filter((g) => g.partition_no === home)
            .map((g) => ({
              terminal: g.terminal,
              generation: g.generation,
              basis_version: g.version,
              owner_epoch: g.owner_epoch,
            })),
        ),
      ]);
      await prepareReceivingHome(tx, home, data.job, data.scope);
      await tx.query(record.sql, [home, transactionId, data.job.jobId, 'prepared']);
      await recordPreparedIdentityPrearm(tx, data.job, data.scope, transactionId);
      if (
        immediate &&
        groups.every((g) => g.partition_no === home) &&
        data.sources.every((s) => s.source_route >> 4 === home)
      ) {
        const prepared = (await tx.query(receipt.sql, [home, data.job.jobId, data.job.epoch.toString(), 'prepared']))
          .rows[0];
        await tx.query(custodyPrepare.sql, [
          data.job.jobId,
          home,
          prepared.transaction_id,
          prepared.native_epoch,
          prepared.native_position,
          home,
        ]);
        await sealColocatedEmptyIdentityPrearm(tx, data.job, transactionId);
        await tx.query(acquire.sql, [home, data.job.jobId, data.job.epoch.toString(), data.scope]);
        await tx.query(record.sql, [home, transactionId, data.job.jobId, 'acquired']);
        const r = (await tx.query(receipt.sql, [home, data.job.jobId, data.job.epoch.toString(), 'acquired'])).rows[0];
        await tx.query(custodyAcquire.sql, [
          data.job.jobId,
          home,
          r.transaction_id,
          r.native_epoch,
          r.native_position,
          home,
        ]);
        await tx.query(promote.sql, [data.job.jobId, data.job.epoch.toString(), home]);
      }
    });
    return { value: data.job, events: [wake(data.job)] };
  }

  /** Coherent cap proof, binding-home claim, first ordered reservation, separate accepted publication. */
  async function prepareIdentityEpochAdmissionWithinDeadline(
    pool: Pool,
    authority: IdentityAdmissionAuthority,
    input: IdentityAdmissionInput,
  ): Promise<IdentityJobRef> {
    const binding = await bindIdentityEpochReceipt(pool, authority, input),
      data = identityBindingData(binding);
    if (data.state === 'accepted') return data.job;
    const admitted = await cmd().runCommand(pool, await commandAuthorityAt(authority, data.home), (tx) =>
      admitBoundIdentityEpoch(tx, { ...input, binding }),
    ).catch(retainFollowsProgress);
    await bindingOps.acceptIdentityBinding(pool, authority, input, binding);
    return admitted.value;
  }

  function prepareIdentityEpochAdmission(
    pool: Pool,
    authority: IdentityAdmissionAuthority,
    input: IdentityAdmissionInput,
  ): Promise<IdentityJobRef> {
    const deadline = Math.min(Date.now() + 5000, deadlineFor(5000), authority.deadline ?? Infinity);
    return withRequestDeadline(deadline, () =>
      prepareIdentityEpochAdmissionWithinDeadline(pool, { ...authority, deadline }, input),
    );
  }

  async function load(pool: Pool, ref: IdentityJobRef, measured?: Work) {
    return capabilities.read.withReadTransaction(pool, async (tx) => {
      const home = identityJobPartition(ref);
      const saved = (await measuredQuery(tx, job.sql, [home, ref.jobId, ref.epoch.toString()], measured)).rows[0];
      const owner = await readPartition(tx, home);
      if (measured) {
        measured.statements++;
        measured.points += owner ? 1 : 0;
      }
      if (!saved || !owner || owner.writeState !== 'active') throw unavailable();
      const planned = (await measuredQuery(tx, plans.sql, [home, ref.jobId], measured)).rows;
      const bases = (await measuredQuery(tx, sources.sql, [home, ref.jobId], measured)).rows;
      const retainedInputs = (await measuredQuery(tx, inputs.sql, [home, ref.jobId], measured)).rows;
      return { saved, planned, bases, inputs: retainedInputs };
    });
  }
  function translate(error: unknown): never {
    if (
      error instanceof Error &&
      ['identity_epoch_busy', 'identity_epoch_unavailable', 'identity_effect_stale'].includes(error.message)
    )
      throw new IdentityEpochStoreError(error.message, error.message);
    throw error;
  }
  async function receivingReceipt(
    pool: Pool,
    ref: IdentityJobRef,
    home: number,
    stage: 'prepared' | 'acquired' | 'closed',
    measured?: Work,
  ) {
    return capabilities.read.withReadTransaction(pool, async (tx) => {
      const saved = (await measuredQuery(tx, receipt.sql, [home, ref.jobId, ref.epoch.toString(), stage], measured))
        .rows[0];
      if (!saved) return null;
      if (
        saved.write_state !== 'active' ||
        saved.native_epoch !== saved.owner_epoch ||
        BigInt(saved.native_position) > BigInt(saved.owner_position)
      )
        throw unavailable();
      return saved;
    });
  }

  async function deliverHome(
    pool: Pool,
    ref: IdentityJobRef,
    scope: string,
    home: number,
    stage: 'prepared' | 'acquired' | 'closed',
    measured?: Work,
    authority?: IdentityAdmissionAuthority,
  ) {
    const command =
      authority === undefined
        ? { maintenance: true as const, partition: home }
        : await commandAuthorityAt(authority, home);
    const roles = await identityErasureRoles(pool, ref.jobId);
    try {
      if (stage === 'prepared') {
        const retained = await load(pool, ref, measured);
        if (retained.saved.scope_digest !== scope || !retained.planned.some((p) => p.resource_home === home))
          throw stale();
        const source = await capabilities.read.withReadTransaction(
          pool,
          async (tx) =>
            (
              await tx.query(
                `SELECT c.transaction_id FROM semantic.identity_epoch_job j JOIN semantic.identity_epoch_native_commit c ON (c.partition_no,c.transaction_id)=(j.partition_no,j.recorded_transaction_id) AND c.purpose='admission' JOIN core.partition p ON p.partition_no=j.partition_no AND p.epoch=c.epoch AND p.position>=c.position AND p.write_state='active' WHERE j.partition_no=$1 AND j.job_id=$2 AND j.epoch=$3`,
                [identityJobPartition(ref), ref.jobId, ref.epoch.toString()],
              )
            ).rows[0],
        );
        if (!source) throw unavailable();
        await cmd().runCommand(pool, command, async (tx) => {
          const duplicate = (
            await tx.query(
              `SELECT job_id FROM semantic.identity_epoch_admission_handoff WHERE partition_no=$1 AND job_id=$2`,
              [home, ref.jobId],
            )
          ).rows[0];
          if (duplicate) return cmd().noEffect(null);
          await tx.query(handoff.sql, [
            home,
            ref.jobId,
            ref.epoch.toString(),
            scope,
            identityJobPartition(ref),
            source.transaction_id,
            json(retained.inputs.filter((i) => i.control_partition === home)),
          ]);
          return {
            value: null,
            events: [
              {
                type: IDENTITY_EPOCH_PROGRESS,
                data: { partition: cmd().currentCommand(tx).partition, generation: ref.epoch.toString() },
              },
            ],
          };
        });
      }
      await cmd().runCommand(pool, command, async (tx) => {
        await measuredQuery(tx, selectControl.sql, [home], measured);
        // Acquire always checks the irreversible local fence, even after an earlier successful receipt.
        if (stage === 'prepared') {
          await assertIdentityGenerationCapacity(tx, home, ref.jobId);
          await prepareReceivingHome(tx, home, ref, scope, measured);
        } else if (stage === 'acquired') {
          await measuredQuery(tx, acquire.sql, [home, ref.jobId, ref.epoch.toString(), scope], measured);
        }
        const duplicate = (
          await measuredQuery(tx, receipt.sql, [home, ref.jobId, ref.epoch.toString(), stage], measured)
        ).rows[0];
        if (duplicate) return cmd().noEffect(null);
        bindSemanticProducerRoles(tx, roles);
        if (stage === 'closed')
          await measuredQuery(tx, close.sql, [home, ref.jobId, ref.epoch.toString(), scope], measured);
        bindingOps.recordIdentityEpochNativeCommit(tx, 'admission');
        cmd().registerCommandCallback(tx, async (transactionId) => {
          const recorded = await measuredQuery(tx, record.sql, [home, transactionId, ref.jobId, stage], measured);
          if (recorded.rowCount !== 1) throw stale();
          if (stage === 'prepared') await recordPreparedIdentityPrearm(tx, ref, scope, transactionId);
        });
        return { value: null, events: [wake(ref)] };
      });
    } catch (error) {
      translate(error);
    }
  }

  /** Receiving-home RPC used by recovery. A lost response never allocates a replacement attempt. */
  async function acquireIdentityEpochAdmissionHome(pool: Pool, ref: IdentityJobRef, home: number): Promise<void> {
    const { saved, planned } = await load(pool, ref);
    if (!planned.some((p) => p.resource_home === home)) throw stale();
    // Disposition is finally enforced by the receiving fence, including first-absence cancellation.
    if (saved.state !== 'preparing') throw stale();
    if (saved.prearm_phase === 'prearm-open') {
      await deliverHome(pool, ref, saved.scope_digest, home, 'prepared');
    } else {
      await receiveIdentityPrearmClaim(pool, ref, home);
      await deliverHome(pool, ref, saved.scope_digest, home, 'acquired');
    }
  }

  /** Job-home CAS chooses cancellation. It does not release any slot or claim by itself. */
  async function cancelIdentityEpochAdmission(pool: Pool, ref: IdentityJobRef): Promise<void> {
    await cmd().runCommand(pool, { maintenance: true, partition: identityJobPartition(ref) }, async (tx) => {
      const saved = (await tx.query(lockJob.sql, [identityJobPartition(ref), ref.jobId, ref.epoch.toString()])).rows[0];
      if (!saved) throw unavailable();
      if (saved.state === 'cancelling' || saved.state === 'cancelled') return cmd().noEffect(null);
      if (saved.state !== 'preparing') throw stale();
      await tx.query(cancel.sql, [ref.jobId, ref.epoch.toString(), identityJobPartition(ref)]);
      recordIdentityPrearmCancellation(tx, ref);
      return { value: null, events: [wake(ref)] };
    });
  }

  /** Released source validation installs native local writer obligations before job-home custody. */
  async function validateSources(
    pool: Pool,
    ref: IdentityJobRef,
    saved: { scope_digest: string },
    bases: readonly Record<string, unknown>[],
    measured: Work,
  ) {
    const home = identityJobPartition(ref);
    for (const base of bases) {
      const sourceHome = Number(base.route) >> 4;
      const active = await capabilities.read.withReadTransaction(
        pool,
        async (tx) => await readPartition(tx, sourceHome),
      );
      if (!active || active.writeState !== 'active' || active.epoch !== base.source_owner_epoch) return false;
      const held = await cmd().runCommand(pool, { maintenance: true, partition: sourceHome }, async (tx) => {
        await measuredQuery(
          tx,
          `SELECT original FROM semantic.identity_epoch_dirty WHERE route=$1 AND original=$2 FOR UPDATE`,
          [base.route, base.original],
          measured,
        );
        const valid = (await measuredQuery(tx, holdSource.sql, [json([base]), sourceHome], measured)).rows;
        if (valid.length !== 1) return cmd().noEffect(false);
        const prior = (
          await measuredQuery(
            tx,
            `SELECT scope_digest,closed FROM semantic.identity_epoch_admission_source_hold WHERE partition_no=$1 AND job_id=$2 AND original=$3`,
            [sourceHome, ref.jobId, base.original],
            measured,
          )
        ).rows[0];
        if (prior) return cmd().noEffect(!prior.closed && prior.scope_digest === saved.scope_digest);
        bindingOps.recordIdentityEpochNativeCommit(tx, 'admission');
        cmd().registerCommandCallback(tx, async (id) => {
          await measuredQuery(
            tx,
            `INSERT INTO semantic.identity_epoch_admission_source_hold(partition_no,job_id,job_epoch,original,route,scope_digest,basis,transaction_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              sourceHome,
              ref.jobId,
              ref.epoch.toString(),
              base.original,
              base.route,
              saved.scope_digest,
              json(base),
              id,
            ],
            measured,
          );
        });
        return {
          value: true,
          events: [
            {
              type: IDENTITY_EPOCH_PROGRESS,
              data: { partition: cmd().currentCommand(tx).partition, generation: ref.epoch.toString() },
            },
          ],
        };
      });
      if (!held.value) return false;
      const received = await capabilities.read.withReadTransaction(
        pool,
        async (tx) =>
          (
            await measuredQuery(
              tx,
              `SELECT h.transaction_id,c.epoch,c.position FROM semantic.identity_epoch_admission_source_hold h JOIN semantic.identity_epoch_native_commit c ON (c.partition_no,c.transaction_id)=(h.partition_no,h.transaction_id) AND c.purpose='admission' AND c.xmin=h.xmin JOIN core.partition p ON p.partition_no=h.partition_no AND p.epoch=c.epoch AND p.position>=c.position AND p.write_state='active' WHERE h.partition_no=$1 AND h.job_id=$2 AND h.original=$3 AND NOT h.closed AND h.scope_digest=$4`,
              [sourceHome, ref.jobId, base.original, saved.scope_digest],
              measured,
            )
          ).rows[0],
      );
      if (!received) return false;
      await cmd().runCommand(pool, { maintenance: true, partition: home }, async (tx) => {
        const prior = (
          await measuredQuery(
            tx,
            `SELECT original FROM semantic.identity_epoch_admission_validation WHERE partition_no=$1 AND job_id=$2 AND original=$3`,
            [home, ref.jobId, base.original],
            measured,
          )
        ).rows[0];
        if (prior) return cmd().noEffect(null);
        await measuredQuery(
          tx,
          `INSERT INTO semantic.identity_epoch_admission_validation VALUES($1,$2,$3,$4,$5,$6,$7)`,
          [home, ref.jobId, base.original, sourceHome, received.transaction_id, received.epoch, received.position],
          measured,
        );
        return {
          value: null,
          events: [
            {
              type: IDENTITY_EPOCH_PROGRESS,
              data: { partition: cmd().currentCommand(tx).partition, generation: ref.epoch.toString() },
            },
          ],
        };
      });
    }
    // Receiving owner/generation evidence is independently anchored at each actual group home.
    for (const controlHome of [...new Set(bases.map((b) => Number(b.control_partition)))]) {
      const valid = await capabilities.read.withReadTransaction(pool, async (tx) => {
        const owner = await readPartition(tx, controlHome);
        if (!owner || owner.writeState !== 'active') return false;
        const groups = (
          await measuredQuery(
            tx,
            `SELECT g.*,b.job_id AS prepare_job,b.job_epoch AS prepare_epoch FROM semantic.identity_epoch_group g
             JOIN semantic.identity_epoch_prearm_bridge b USING(partition_no,generation)
             WHERE g.partition_no=$1 AND g.terminal=ANY($2::uuid[])`,
            [controlHome, bases.filter((b) => b.control_partition === controlHome).map((b) => b.terminal)],
            measured,
          )
        ).rows;
        return bases
          .filter((b) => b.control_partition === controlHome)
          .every((b) =>
            groups.some(
              (g) =>
                g.terminal === b.terminal &&
                g.generation === b.generation &&
                BigInt(g.version) === BigInt(String(b.basis_version)) &&
                g.owner_epoch === owner.epoch &&
                g.owner_epoch === b.owner_epoch &&
                g.prepare_job === ref.jobId &&
                BigInt(g.prepare_epoch) === ref.epoch,
            ),
          );
      });
      if (!valid) return false;
    }
    return true;
  }
  async function releaseSourceHolds(pool: Pool, ref: IdentityJobRef, bases: readonly Record<string, unknown>[]) {
    for (const home of [...new Set(bases.map((b) => Number(b.route) >> 4))]) {
      await cmd().runCommand(pool, { maintenance: true, partition: home }, async (tx) => {
        const changed = await tx.query(
          `UPDATE semantic.identity_epoch_admission_source_hold SET closed=true WHERE partition_no=$1 AND job_id=$2 AND job_epoch=$3 AND NOT closed RETURNING original`,
          [home, ref.jobId, ref.epoch.toString()],
        );
        return changed.rowCount
          ? {
              value: null,
              events: [
                {
                  type: IDENTITY_EPOCH_PROGRESS,
                  data: { partition: cmd().currentCommand(tx).partition, generation: ref.epoch.toString() },
                },
              ],
            }
          : cmd().noEffect(null);
      });
    }
  }

  /** One planned home per call. Uncertain delivery is reconciled from its immutable real native receipt. */
  async function stepIdentityEpochAdmissionWithinDeadline(
    pool: Pool,
    ref: IdentityJobRef,
  ): Promise<IdentityAdmissionProgress> {
    const measured = work();
    const query = (tx: CommandTransaction, sql: string, values: unknown[]) => measuredQuery(tx, sql, values, measured);
    const { saved, planned, bases } = await load(pool, ref, measured);
    if (saved.state === 'published') {
      await releaseSourceHolds(pool, ref, bases);
      // Publication releases every planned home; each release is its own committed command at that home.
      for (const home of planned) {
        if (!home.released) await releaseIdentityPrearmHome(pool, ref, home.resource_home, measured);
      }
      return { job: ref, state: saved.state, work: measured };
    }
    if (!['preparing', 'cancelling'].includes(saved.state)) return { job: ref, state: saved.state, work: measured };
    const closing = saved.state === 'cancelling';
    const preparing = !closing && planned.some((p) => !p.prepared_transaction_id);
    const stage = closing ? 'closed' : preparing ? 'prepared' : 'acquired';
    // PREPARE all ordered homes, validate/hold original Sources, then establish native scope custody.
    if (!closing && !preparing && saved.prearm_phase === 'prearm-open') {
      const retained = await capabilities.read.withReadTransaction(
        pool,
        async (tx) =>
          (await measuredQuery(tx, validBases.sql, [ref.jobId, identityJobPartition(ref)], measured)).rows.length,
      );
      if (retained !== bases.length) {
        if (!(await validateSources(pool, ref, saved, bases, measured))) {
          await cancelIdentityEpochAdmission(pool, ref);
          return { job: ref, state: 'cancelling', work: measured };
        }
        // A real wake commits with source-validation custody; no fanout is hidden in this step.
        measured.rows += 1;
        return { job: ref, state: saved.state, work: measured };
      }
      try {
        await stepIdentityEpochPrearm(pool, ref, measured);
      } catch (error) {
        if (!(error instanceof IdentityEpochStoreError) || error.code !== 'identity_effect_stale') throw error;
        await cancelIdentityEpochAdmission(pool, ref);
        return { job: ref, state: 'cancelling', work: measured };
      }
      // A committed prearm page or phase is progress; the coordinator treats a step without rows as stalled.
      measured.rows += 1;
      return { job: ref, state: saved.state, work: measured };
    }
    const next = planned.find((p) =>
      closing ? !p.closed_transaction_id : preparing ? !p.prepared_transaction_id : !p.acquired_transaction_id,
    );
    if (next) {
      let received = await receivingReceipt(pool, ref, next.resource_home, stage, measured);
      if (!received) {
        if (stage === 'acquired') await receiveIdentityPrearmClaim(pool, ref, next.resource_home, measured);
        await deliverHome(pool, ref, saved.scope_digest, next.resource_home, stage, measured);
        received = await receivingReceipt(pool, ref, next.resource_home, stage, measured);
      }
      if (!received || received.scope_digest !== saved.scope_digest) throw stale();
      await cmd().runCommand(pool, { maintenance: true, partition: identityJobPartition(ref) }, async (tx) => {
        const current = (await query(tx, lockJob.sql, [identityJobPartition(ref), ref.jobId, ref.epoch.toString()]))
          .rows[0];
        if (!current || current.state !== saved.state || current.scope_digest !== received.scope_digest) throw stale();
        const recorded = await query(tx, (closing ? custodyClose : preparing ? custodyPrepare : custodyAcquire).sql, [
          ref.jobId,
          next.resource_home,
          received.transaction_id,
          received.native_epoch,
          received.native_position,
          identityJobPartition(ref),
        ]);
        if (recorded.rowCount !== 1) throw stale();
        // A committed custody record is one row of progress, independent of its point and byte accounting.
        measured.rows += 1;
        if (stage === 'acquired')
          await query(
            tx,
            `UPDATE semantic.identity_epoch_job SET prearm_phase='claiming'
          WHERE partition_no=$1 AND job_id=$2 AND state='preparing' AND prearm_phase='prearm-sealed'`,
            [identityJobPartition(ref), ref.jobId],
          );
        return { value: null, events: [wake(ref)] };
      });
      return { job: ref, state: saved.state, work: measured };
    }
    if (closing) {
      if ((await stepIdentityPrearmCancellation(pool, ref, measured)) !== 'closed')
        return { job: ref, state: saved.state, work: measured };
      await releaseSourceHolds(pool, ref, bases);
      const releasing = planned.find((p) => !p.released);
      if (releasing) {
        await releaseIdentityPrearmHome(pool, ref, releasing.resource_home, measured);
        return { job: ref, state: saved.state, work: measured };
      }
    }
    // Finish-close only CAS-cancels the job. Cancelled input and source rows stay for
    // Lifecycle inverse removal; this command has no editorial write-basis of its own.
    const finalized = await cmd().runCommand<IdentityAdmissionProgress['state']>(
      pool,
      { maintenance: true, partition: identityJobPartition(ref) },
      async (tx) => {
        const current = (await query(tx, lockJob.sql, [identityJobPartition(ref), ref.jobId, ref.epoch.toString()]))
          .rows[0];
        if (!current) throw unavailable();
        if (current.state !== saved.state) return cmd().noEffect(current.state);
        const changed = await query(tx, (closing ? finishClose : promote).sql, [
          ref.jobId,
          ref.epoch.toString(),
          identityJobPartition(ref),
        ]);
        if (changed.rowCount !== 1) throw stale();
        return { value: closing ? 'cancelled' : 'pending', events: [wake(ref)] };
      },
    );
    return { job: ref, state: finalized.value, work: measured };
  }

  function stepIdentityEpochAdmission(pool: Pool, ref: IdentityJobRef): Promise<IdentityAdmissionProgress> {
    return withRequestDeadline(Math.min(Date.now() + 5000, deadlineFor(5000)), () =>
      stepIdentityEpochAdmissionWithinDeadline(pool, ref),
    );
  }

  /** Native release wakes retained waiters through the existing bounded outbox/effect runner. No new queue or timer. */
  async function wakeIdentityEpochAdmissionWaiters(pool: Pool, partition: number, after: string): Promise<void> {
    await cmd().runCommand(pool, { maintenance: true, partition }, async (tx) => {
      const pending = (await tx.query(waiters.sql, [partition, after])).rows;
      if (!pending.length) return cmd().noEffect(null);
      return {
        value: null,
        events: [
          ...pending.map((p) => wake({ jobId: p.job_id, epoch: BigInt(p.epoch) })),
          ...(pending.length === 100 ? [identityHomeAvailable(partition, pending[99]!.job_id)] : []),
        ],
      };
    });
  }

  const operations = Object.freeze({
    prepareAdmission: prepareIdentityEpochAdmission,
    bindReceipt: bindIdentityEpochReceipt,
    admitBound: admitBoundIdentityEpoch,
    guardReviewedPerson: guardIdentityAdmissionReviewedPerson,
    identityHomeAvailable,
    acquireHome: acquireIdentityEpochAdmissionHome,
    cancel: cancelIdentityEpochAdmission,
    step: stepIdentityEpochAdmission,
    wakeWaiters: wakeIdentityEpochAdmissionWaiters,
  });
  admissionByCapabilities.set(capabilities, operations);
  return operations;
}

function defaultAdmission() {
  return createIdentityAdmissionOperations(nativeIdentityCapabilities());
}

export async function bindIdentityEpochReceipt(
  pool: Pool,
  authority: IdentityAdmissionAuthority,
  input: IdentityAdmissionInput,
): Promise<IdentityReceiptBinding> {
  return defaultAdmission().bindReceipt(pool, authority, input);
}
export async function guardIdentityAdmissionReviewedPerson(
  tx: CommandTransaction,
  input: IdentityAdmissionInput,
): Promise<void> {
  return defaultAdmission().guardReviewedPerson(tx, input);
}
export async function admitBoundIdentityEpoch(
  tx: CommandTransaction,
  input: IdentityAdmissionInput & { binding: IdentityReceiptBinding },
  immediate = false,
) {
  return defaultAdmission().admitBound(tx, input, immediate);
}
export function prepareIdentityEpochAdmission(
  pool: Pool,
  authority: IdentityAdmissionAuthority,
  input: IdentityAdmissionInput,
): Promise<IdentityJobRef> {
  return defaultAdmission().prepareAdmission(pool, authority, input);
}
export async function acquireIdentityEpochAdmissionHome(pool: Pool, ref: IdentityJobRef, home: number): Promise<void> {
  return defaultAdmission().acquireHome(pool, ref, home);
}
export async function cancelIdentityEpochAdmission(pool: Pool, ref: IdentityJobRef): Promise<void> {
  return defaultAdmission().cancel(pool, ref);
}
export function stepIdentityEpochAdmission(pool: Pool, ref: IdentityJobRef): Promise<IdentityAdmissionProgress> {
  return defaultAdmission().step(pool, ref);
}
export async function wakeIdentityEpochAdmissionWaiters(pool: Pool, partition: number, after: string): Promise<void> {
  return defaultAdmission().wakeWaiters(pool, partition, after);
}

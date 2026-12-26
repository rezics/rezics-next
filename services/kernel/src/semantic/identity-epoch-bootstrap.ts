import { memoizedValue } from '../memoized.ts';
import {
  stepIdentityTerminalClosure,
  retireIdentityTerminalPage,
  recoverIdentityTerminalClosure,
  advanceIdentityTerminalClosures,
} from './identity-terminal-closure.ts';
import { reserveIdentityTerminalClosure } from './identity-epoch-mapping.ts';
import { runIdentityTerminalCommand } from './identity-terminal-closure-command.ts';
import {
  currentNativeIdentityBirths,
  type NativeIdentityBirthProofWork,
} from './identity-epoch-bootstrap-native-birth.ts';
import { currentNativeIdentitySourceImages } from './identity-epoch-bootstrap-native-source.ts';
import selectFrontier from './identity-epoch-bootstrap-select-frontier.sql';
import takeClosures from './identity-epoch-bootstrap-take-closures.sql';
import receivingBasis from './identity-epoch-bootstrap-basis.sql';
import saveBasis from './identity-epoch-bootstrap-save-basis.sql';
import bootstrapSelectBootstrapTopology from './identity-epoch-bootstrap-select-bootstrap-topology.sql';
import bootstrapInventory from './identity-epoch-bootstrap-inventory.sql';
import bootstrapSelectBootstrapPage from './identity-epoch-bootstrap-select-bootstrap-page.sql';
import bootstrapSelectBootstrapRow from './identity-epoch-bootstrap-select-bootstrap-row.sql';
import bootstrapInsertBootstrapHome from './identity-epoch-bootstrap-insert-bootstrap-home.sql';
import bootstrapSelectBootstrapHome from './identity-epoch-bootstrap-select-bootstrap-home.sql';
import bootstrapSelectBootstrapPage2 from './identity-epoch-bootstrap-select-bootstrap-page-2.sql';
import bootstrapSelectDirty from './identity-epoch-bootstrap-select-dirty.sql';
import bootstrapUpdateBootstrapHome from './identity-epoch-bootstrap-update-bootstrap-home.sql';
import bootstrapInsertBootstrapPage from './identity-epoch-bootstrap-insert-bootstrap-page.sql';
import bootstrapInsertBootstrapRow from './identity-epoch-bootstrap-insert-bootstrap-row.sql';
import bootstrapSelectBootstrapCustody from './identity-epoch-bootstrap-select-bootstrap-custody.sql';
import bootstrapSelectControl from './identity-epoch-bootstrap-select-control.sql';
import bootstrapInsertGroup from './identity-epoch-bootstrap-insert-group.sql';
import bootstrapSelectOriginal from './identity-epoch-bootstrap-select-original.sql';
import bootstrapUpdateOriginal from './identity-epoch-bootstrap-update-original.sql';
import bootstrapUpdateGroup from './identity-epoch-bootstrap-update-group.sql';
import bootstrapInsertOriginal from './identity-epoch-bootstrap-insert-original.sql';
import bootstrapUpdateGroup2 from './identity-epoch-bootstrap-update-group-2.sql';
import bootstrapWithLegacyMember from './identity-epoch-bootstrap-with-legacy-member.sql';
import bootstrapInsertBootstrapCustody from './identity-epoch-bootstrap-insert-bootstrap-custody.sql';
import bootstrapSelectBootstrapPage3 from './identity-epoch-bootstrap-select-bootstrap-page-3.sql';
import bootstrapSelectBootstrapHome2 from './identity-epoch-bootstrap-select-bootstrap-home-2.sql';
import bootstrapUpdateDirty from './identity-epoch-bootstrap-update-dirty.sql';
import bootstrapUpdateMemberDirty from './identity-epoch-bootstrap-update-member-dirty.sql';
import bootstrapUpdateBootstrapPage from './identity-epoch-bootstrap-update-bootstrap-page.sql';
import bootstrapDeleteBootstrapRow from './identity-epoch-bootstrap-delete-bootstrap-row.sql';
import bootstrapUpdateBootstrapHome2 from './identity-epoch-bootstrap-update-bootstrap-home-2.sql';
import bootstrapSelectBootstrapTopology2 from './identity-epoch-bootstrap-select-bootstrap-topology-2.sql';
import bootstrapSelectBootstrapHome3 from './identity-epoch-bootstrap-select-bootstrap-home-3.sql';
import bootstrapSelectBootstrapTopology3 from './identity-epoch-bootstrap-select-bootstrap-topology-3.sql';
import bootstrapInsertTopologyCustody from './identity-epoch-bootstrap-insert-topology-custody.sql';
import bootstrapUpdateBootstrapTopology from './identity-epoch-bootstrap-update-bootstrap-topology.sql';
import { bootstrapFrontierHasPendingWork } from './identity-epoch-bootstrap-frontier.ts';
import closeHome from './identity-epoch-bootstrap-close-home.sql';
import closureReceipt from './identity-epoch-bootstrap-closure-receipt.sql';
import advanceCursor from './identity-epoch-bootstrap-advance-cursor.sql';
import installGate from './identity-epoch-bootstrap-install-gate.sql';
import type { Pool, PoolClient } from 'pg';
import {
  CommandUnavailableError,
  isUnconfirmedCommandCommit,
  noEffect,
  registerCommandCallback,
  runCommand,
  withSingleCommandAttempt,
  type CommandTransaction,
} from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withReadTransaction } from './read.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { IdentityEpochStoreError } from './contract/identity-errors.ts';
import { recordIdentityEpochNativeCommit } from './identity-adapters/native-commit.ts';
import { IDENTITY_EPOCH_BOOTSTRAP, IDENTITY_EPOCH_PROGRESS, IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED } from './events.ts';
import type { IdentityNativeReceipt, NativeStepWork } from './identity-adapters/identity-epoch-contract.ts';
import subjects from './identity-epoch-bootstrap-subjects.sql';
import members from './identity-epoch-bootstrap-members.sql';
import dirty from './identity-epoch-bootstrap-dirty.sql';
import memberDirty from './identity-epoch-bootstrap-member-dirty.sql';
import exportEmpty from './identity-epoch-bootstrap-export-empty.sql';
import receiveEmpty from './identity-epoch-bootstrap-receive-empty.sql';
import receiveBirths from './identity-epoch-bootstrap-receive-births.sql';
import ackEmpty from './identity-epoch-bootstrap-ack-empty.sql';

function singleBootstrapCommand(): typeof runCommand {
  return memoizedValue(singleBootstrapCommand, () => runIdentityTerminalCommand);
}

const NIL = '00000000-0000-0000-0000-000000000000';
type Phase = 'subjects' | 'members' | 'dirty' | 'member-dirty';
type Row = {
  route: number;
  original: string;
  terminal: string;
  source_revision: string;
  present: boolean;
  closure_enrollment?: string;
  closure_complete?: boolean;
  previous_partition?: number | null;
  previous_terminal?: string | null;
};
type Page = { generation: bigint; phase: Phase; caughtUp: boolean; native: IdentityNativeReceipt; rows: Row[] };
export type IdentityEpochBootstrapProgress = Readonly<{
  partition: number;
  generation: bigint;
  state: 'more' | 'caught-up';
  native: IdentityNativeReceipt;
  work: NativeStepWork;
}>;
export const identityBootstrapWake = (partition: number, generation: bigint) => ({
  type: IDENTITY_EPOCH_BOOTSTRAP,
  data: { partition, generation: generation.toString() },
});
const fail = () =>
  new IdentityEpochStoreError('identity_epoch_unavailable', 'Bootstrap owner or native custody unavailable');

type BootstrapFrontier = Readonly<{
  startPartition: number | null;
  endPartition: number | null;
  homes: number;
}>;
type BootstrapOperation = Readonly<{
  partition: number;
  frontier: BootstrapFrontier;
  phase: string | (() => string);
  operation: string;
}>;
type BootstrapContinuation = Readonly<{
  remaining: number;
  nextPartition: number | null;
  repairPartition: number | null;
  scheduled: boolean;
}>;

const reportedBootstrapFailures = new WeakSet<object>();

function bootstrapFrontier(partitions: readonly number[]): BootstrapFrontier {
  return {
    startPartition: partitions[0] ?? null,
    endPartition: partitions.at(-1) ?? null,
    homes: partitions.length,
  };
}

function bootstrapCause(error: unknown): string {
  if (error instanceof CommandUnavailableError) return `command:${error.reason}`;
  if (error instanceof IdentityEpochStoreError) return `identity:${error.code}`;
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Za-z0-9_]{1,32}$/.test(code)) return `native:${code}`;
  }
  if (error instanceof Error && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(error.name)) return `error:${error.name}`;
  return 'error:unknown';
}

/** Retain only a deployed guard identity, never PostgreSQL's SQL text or argument context. */
function bootstrapNativeContext(error: unknown): { nativeFunction?: string; nativeLine?: number } {
  if (typeof error !== 'object' || error === null || !('where' in error) || typeof error.where !== 'string') return {};
  const context =
    /\bfunction ((?:semantic|core|access|editorial)\.[a-z_][a-z0-9_]{0,95})\([^\n]*?\) line ([1-9][0-9]{0,5}) at\b/.exec(
      error.where.slice(0, 4096),
    );
  const nativeFunction = context?.[1];
  const nativeLine = context?.[2];
  return nativeFunction && nativeLine ? { nativeFunction, nativeLine: Number(nativeLine) } : {};
}

function reportBootstrapFailure(operation: BootstrapOperation, error: unknown): void {
  if (typeof error === 'object' && error !== null) {
    if (reportedBootstrapFailures.has(error)) return;
    reportedBootstrapFailures.add(error);
  }
  console.error(
    JSON.stringify({
      event: 'semantic.identity_epoch.bootstrap.failure',
      worker: 'semantic.identity_epoch_bootstrap',
      pid: process.pid,
      partition: operation.partition,
      frontier: operation.frontier,
      phase: typeof operation.phase === 'function' ? operation.phase() : operation.phase,
      operation: operation.operation,
      cause: bootstrapCause(error),
      ...bootstrapNativeContext(error),
    }),
  );
}

async function bootstrapOperation<T>(operation: BootstrapOperation, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof CommandUnavailableError && error.reason === 'contention'))
      reportBootstrapFailure(operation, error);
    throw error;
  }
}

function reportBootstrapProgress(input: {
  frontier: BootstrapFrontier;
  selected: number;
  closed: number;
  contention: number;
  deferred: number;
  continuation: BootstrapContinuation;
}): void {
  console.info(
    JSON.stringify({
      event: 'semantic.identity_epoch.bootstrap.progress',
      worker: 'semantic.identity_epoch_bootstrap',
      pid: process.pid,
      phase: 'topology-frontier',
      operation: 'bounded-batch-committed',
      partition: 0,
      frontier: input.frontier,
      selected: input.selected,
      closed: input.closed,
      contention: input.contention,
      deferred: input.deferred,
      remaining: input.continuation.remaining,
      nextPartition: input.continuation.nextPartition,
      repairPartition: input.continuation.repairPartition,
      continuation: input.continuation.scheduled ? 'scheduled' : 'idle',
      ...(input.contention ? { cause: 'command:contention' } : {}),
    }),
  );
}

/** Topology is closed by the native scheduler, including empty homes. No caller readiness setter. */
export async function readIdentityEpochCutover(tx: CommandTransaction) {
  const owner = await readPartition(tx, 0);
  const row = (await tx.query(bootstrapSelectBootstrapTopology.sql)).rows[0];
  const installation = (await tx.query('SELECT valid FROM semantic.read_identity_epoch_installation()')).rows[0] as
    | { valid: boolean }
    | undefined;
  const cut = (await tx.query('SELECT 1 FROM semantic.identity_epoch_installation_cut WHERE partition_no=0 LIMIT 1'))
    .rowCount;
  const interrupted = (cut ?? 0) > 0 && installation?.valid !== true;
  return {
    state:
      owner?.writeState === 'active' && row?.remaining === 0 && !interrupted
        ? ('ready' as const)
        : ('blocked' as const),
  };
}

async function readPage(pool: Pool, partition: number): Promise<Page | null> {
  return withReadTransaction(pool, async (tx) => {
    const owner = await readPartition(tx, partition);
    if (!owner || owner.writeState !== 'active') throw fail();
    const page = (await tx.query(bootstrapSelectBootstrapPage.sql, [partition])).rows[0];
    if (!page) return null;
    if (page.epoch !== owner.epoch || BigInt(page.position) > owner.position) throw fail();
    const rows = (await tx.query(bootstrapSelectBootstrapRow.sql, [partition, page.transaction_id])).rows as Row[];
    return {
      generation: BigInt(page.generation),
      phase: page.phase,
      caughtUp: page.caught_up,
      native: { partition, epoch: page.epoch, position: BigInt(page.position), transactionId: page.transaction_id },
      rows,
    };
  });
}

/** A retained source export, receiving native custody, then a separate source ACK of captured heads only. */
export async function stepIdentityEpochBootstrap(
  pool: Pool,
  partition: number,
): Promise<IdentityEpochBootstrapProgress> {
  return stepBootstrapHome(pool, partition, false);
}

/** This is a receiving command against a committed export, never an exemption from source ACK. */
async function receiveRestoredBirths(pool: Pool, page: Page, work: NativeIdentityBirthProofWork) {
  const { partition, epoch, transactionId, position } = page.native;
  const rows = page.rows.filter((row) => !row.closure_complete);
  if (
    !rows.some(
      (row) =>
        row.present &&
        row.source_revision === '1' &&
        row.original === row.terminal &&
        row.previous_partition === partition &&
        row.previous_terminal === row.original,
    )
  )
    return rows;
  const result = await singleBootstrapCommand()<string[]>(pool, { maintenance: true, partition }, async (tx) => {
    work.statements++;
    const received = await nativeSourceQuery(
      tx,
      receiveBirths,
      {
        partition_no: partition,
        transaction_id: transactionId,
        generation: page.generation,
        owner_epoch: epoch,
        source_position: position,
      },
      { name: 'semantic_bootstrap_receive_births' },
    );
    if (!received.length) return noEffect([]);
    work.points += received.length;
    work.bytes += Buffer.byteLength(JSON.stringify(received));
    recordIdentityEpochNativeCommit(tx, 'bootstrap');
    return {
      value: received,
      events: [{ ...identityBootstrapWake(partition, page.generation), type: IDENTITY_EPOCH_PROGRESS }],
    };
  });
  const done = new Set(result.value);
  return rows.filter((row) => !done.has(row.original));
}

async function stepBootstrapHome(
  pool: Pool,
  partition: number,
  schedule: boolean,
): Promise<IdentityEpochBootstrapProgress> {
  if (!Number.isInteger(partition) || partition < 0 || partition > 4095) throw new RangeError('Invalid bootstrap home');
  const frontier = bootstrapFrontier([partition]);
  await bootstrapOperation(
    { partition, frontier, phase: 'source-home-recovery', operation: 'recover-terminal-closure' },
    () => recoverIdentityTerminalClosure(pool, partition),
  );
  await bootstrapOperation(
    { partition, frontier, phase: 'source-home-recovery', operation: 'advance-terminal-closures' },
    () => advanceIdentityTerminalClosures(pool, partition),
  );
  const work = { rows: 0, points: 0, statements: 0, bytes: 0, engineRequests: 0 };
  const query = async (tx: CommandTransaction, sql: string, values: unknown[] = []) => {
    work.statements++;
    const result = await tx.query(sql, values);
    work.points += result.rowCount ?? 0;
    return result;
  };
  let page = await bootstrapOperation(
    { partition, frontier, phase: 'source-export', operation: 'read-retained-source-page' },
    () => readPage(pool, partition),
  );
  work.statements += page ? 3 : 2;
  if (!page) {
    let reportedPhase = 'select-source-owner';
    const exported = await bootstrapOperation(
      { partition, frontier, phase: () => reportedPhase, operation: 'commit-source-export-page' },
      () =>
        singleBootstrapCommand()<Omit<Page, 'native'> | null>(pool, { maintenance: true, partition }, async (tx) => {
          await query(tx, bootstrapInsertBootstrapHome.sql, [partition, partition * 16 - 1, NIL]);
          const saved = (await query(tx, bootstrapSelectBootstrapHome.sql, [partition])).rows[0];
          const owner = await readPartition(tx, partition);
          if (!saved || !owner || owner.epoch !== saved.owner_epoch || owner.writeState !== 'active') throw fail();
          const pending = (await query(tx, bootstrapSelectBootstrapPage2.sql, [partition])).rowCount;
          if (pending) return noEffect(null);
          let phase = saved.phase as Phase;
          reportedPhase = phase;
          const args = {
            first_route: partition * 16,
            last_route: partition * 16 + 15,
            after_route: saved.after_route,
            after_original: saved.after_original,
            after_member: saved.after_member,
          };
          let rows: Row[] = [];
          for (;;) {
            work.statements++;
            rows =
              phase === 'subjects'
                ? await subjects.run(tx, args)
                : phase === 'members'
                  ? await members.run(tx, args)
                  : phase === 'dirty'
                    ? await dirty.run(tx, args)
                    : await memberDirty.run(tx, args);
            if (rows.length || phase === 'member-dirty') break;
            phase = phase === 'subjects' ? 'members' : phase === 'members' ? 'dirty' : 'member-dirty';
            reportedPhase = phase;
            args.after_route = partition * 16 - 1;
            args.after_original = NIL;
            args.after_member = NIL;
          }
          work.rows = rows.length;
          work.bytes = Buffer.byteLength(JSON.stringify(rows));
          const last = rows.at(-1);
          const next: Phase =
            rows.length === 100
              ? phase
              : phase === 'subjects'
                ? 'members'
                : phase === 'members'
                  ? 'dirty'
                  : phase === 'dirty'
                    ? 'member-dirty'
                    : 'dirty';
          const caughtUp =
            phase === 'member-dirty' &&
            rows.length === 0 &&
            !(await query(tx, bootstrapSelectDirty.sql, [partition * 16, partition * 16 + 15])).rowCount;
          const generation = BigInt(saved.generation) + 1n;
          await query(tx, bootstrapUpdateBootstrapHome.sql, [
            partition,
            next,
            next === phase && last ? last.route : partition * 16 - 1,
            next === phase && last ? (phase === 'members' ? last.terminal : last.original) : NIL,
            next === phase && last && phase === 'members' ? last.original : NIL,
            generation.toString(),
          ]);
          // Advance using the full selected page before excluding already-native births.
          // This preserves the bounded keyset even when every selected row is proven native.
          if ((phase === 'subjects' || phase === 'dirty') && rows.length) {
            const nativeBirths = await currentNativeIdentityBirths(tx, partition, rows, 'bootstrap', work);
            rows = rows.filter((row) => !nativeBirths.has(row.original));
            const nativeImages = await currentNativeIdentitySourceImages(tx, partition, rows, work);
            rows = rows.filter((row) => !nativeImages.has(row.original));
          }
          recordIdentityEpochNativeCommit(tx, 'bootstrap');
          registerCommandCallback(tx, async (transactionId) => {
            const allocation = rows.length
              ? await reserveIdentityTerminalClosure(tx, transactionId, rows[0]!.terminal, rows.length)
              : null;
            await tx.query("SELECT set_config('semantic.erasure_native_transaction',$1,true)", [transactionId]);
            await query(tx, bootstrapInsertBootstrapPage.sql, [
              partition,
              transactionId,
              generation.toString(),
              phase,
              caughtUp,
            ]);
            if (allocation) {
              await tx.query(
                `UPDATE semantic.identity_epoch_bootstrap_page SET closure_page_reservation=$3
            WHERE partition_no=$1 AND transaction_id=$2`,
                [partition, transactionId, allocation],
              );
            }
            await query(tx, bootstrapInsertBootstrapRow.sql, [partition, transactionId, JSON.stringify(rows)]);
          });
          return {
            value: { generation, phase, caughtUp, rows },
            events: [{ ...identityBootstrapWake(partition, generation), type: IDENTITY_EPOCH_PROGRESS }],
          };
        }),
    );
    page = exported.value
      ? {
          ...exported.value,
          native: {
            partition: exported.partition,
            epoch: exported.epoch,
            position: exported.position,
            transactionId: exported.transactionId,
          },
        }
      : await bootstrapOperation(
          { partition, frontier, phase: 'source-export-recovery', operation: 'reread-retained-source-page' },
          () => readPage(pool, partition),
        );
    if (!page) throw fail();
  } else {
    work.rows = page.rows.length;
    work.bytes = Buffer.byteLength(JSON.stringify(page.rows));
  }
  const retained = page;
  const identityPage = retained.phase === 'subjects' || retained.phase === 'dirty';
  if (identityPage)
    await bootstrapOperation(
      { partition, frontier, phase: retained.phase, operation: 'step-terminal-directory-closure' },
      async () => {
        const remaining = await receiveRestoredBirths(pool, retained, work);
        if (remaining.length) await stepIdentityTerminalClosure(pool, retained.native, remaining, work);
      },
    );
  const mappingEpochs = new Map<string, string>();
  const withdrawals = new Map<number, Row[]>();
  for (const row of identityPage ? [] : retained.rows) {
    if (
      row.previous_partition != null &&
      row.previous_terminal &&
      (!row.present || row.previous_terminal !== row.terminal)
    )
      withdrawals.set(row.previous_partition, [...(withdrawals.get(row.previous_partition) ?? []), row]);
  }
  // Every old home commits withdrawal custody before any new home can add this export.
  // The retained source page survives uncertainty at either side of the handoff.
  for (const [destination, rows] of withdrawals) {
    await bootstrapOperation(
      {
        partition: destination,
        frontier: bootstrapFrontier([partition, destination].sort((a, b) => a - b)),
        phase: retained.phase,
        operation: 'commit-withdrawal-custody',
      },
      () =>
        singleBootstrapCommand()(pool, { maintenance: true, partition: destination }, async (tx) => {
          await query(tx, bootstrapSelectControl.sql, [destination]);
          const duplicate = (
            await query(tx, bootstrapSelectBootstrapCustody.sql, [
              destination,
              partition,
              retained.generation.toString(),
              'withdraw',
            ])
          ).rows[0];
          if (duplicate) {
            if (duplicate.native_transaction_id !== retained.native.transactionId) throw fail();
            return noEffect(null);
          }
          for (const row of rows) {
            const previous = (await query(tx, bootstrapSelectOriginal.sql, [destination, row.original])).rows[0];
            if (!previous) continue;
            if (previous.pending_job || previous.terminal !== row.previous_terminal) throw fail();
            await query(tx, bootstrapUpdateOriginal.sql, [previous.generation, row.original, destination]);
            await query(tx, bootstrapUpdateGroup.sql, [previous.terminal, destination]);
          }
          await query(tx, bootstrapInsertBootstrapCustody.sql, [
            destination,
            partition,
            retained.generation.toString(),
            retained.native.transactionId,
            retained.native.epoch,
            retained.native.position.toString(),
            'withdraw',
          ]);
          return {
            value: null,
            events: [{ ...identityBootstrapWake(partition, retained.generation), type: IDENTITY_EPOCH_PROGRESS }],
          };
        }),
    );
  }
  // Each receiving group home is visited independently. Source clients have already been released.
  const homes = new Map<number, Row[]>();
  for (const row of identityPage ? [] : retained.rows) {
    const destination = partitionOf(routeOf(row.terminal)!);
    homes.set(destination, [...(homes.get(destination) ?? []), row]);
  }
  // Empty exports still require real receiving custody, never a count-only closure.
  if (!homes.size && !identityPage) homes.set(partition, []);
  for (const [destination, rows] of homes) {
    await bootstrapOperation(
      {
        partition: destination,
        frontier: bootstrapFrontier([partition, destination].sort((a, b) => a - b)),
        phase: retained.phase,
        operation: 'commit-receiving-custody-and-basis',
      },
      () =>
        singleBootstrapCommand()(pool, { maintenance: true, partition: destination }, async (tx, { transactionId }) => {
          const duplicate = (
            await query(tx, bootstrapSelectBootstrapCustody.sql, [
              destination,
              partition,
              retained.generation.toString(),
              'add',
            ])
          ).rows[0];
          if (duplicate && duplicate.native_transaction_id !== retained.native.transactionId) throw fail();
          const existingBasis = (
            await query(tx, receivingBasis.sql, [
              destination,
              partition,
              retained.generation.toString(),
              retained.native.transactionId,
              JSON.stringify(rows),
            ])
          ).rows[0];
          if (existingBasis) return noEffect(null);

          // Serialize receiving first absence under the actual native home fence.
          await query(tx, bootstrapSelectControl.sql, [destination]);
          const owner = await readPartition(tx, destination);
          if (!owner || owner.writeState !== 'active') throw fail();
          if (retained.phase === 'subjects' || retained.phase === 'dirty') {
            for (const row of rows) {
              if (!row.present) continue;
              const header = (await query(tx, bootstrapInsertGroup.sql, [destination, row.terminal, owner.epoch]))
                .rows[0];
              if (header.pending_job || header.owner_epoch !== owner.epoch) throw fail();
              const previous = (await query(tx, bootstrapSelectOriginal.sql, [destination, row.original])).rows[0];
              if (previous?.pending_job) throw fail();
              if (previous && previous.terminal !== row.terminal) {
                await query(tx, bootstrapUpdateOriginal.sql, [previous.generation, row.original, destination]);
                await query(tx, bootstrapUpdateGroup.sql, [previous.terminal, destination]);
              }
              const changed = !previous || previous.terminal !== row.terminal || !row.present;
              await query(tx, bootstrapInsertOriginal.sql, [
                destination,
                header.generation,
                row.original,
                row.terminal,
                partition,
                retained.generation.toString(),
                row.present,
              ]);
              if (changed)
                await query(tx, bootstrapUpdateGroup2.sql, [
                  row.terminal,
                  row.present ? 1 : previous ? -1 : 0,
                  destination,
                ]);
              if (
                (await query(tx, installGate.sql, [destination, row.terminal, row.original, transactionId]))
                  .rowCount !== 1
              )
                throw fail();
            }
          } else {
            await query(tx, bootstrapWithLegacyMember.sql, [
              JSON.stringify(rows),
              destination,
              partition,
              retained.generation.toString(),
            ]);
          }
          await query(tx, bootstrapInsertBootstrapCustody.sql, [
            destination,
            partition,
            retained.generation.toString(),
            retained.native.transactionId,
            retained.native.epoch,
            retained.native.position.toString(),
            'add',
          ]);
          recordIdentityEpochNativeCommit(tx, 'bootstrap');
          registerCommandCallback(tx, async (transactionId) => {
            if (
              (
                await query(tx, saveBasis.sql, [
                  destination,
                  partition,
                  retained.generation.toString(),
                  retained.native.transactionId,
                  transactionId,
                ])
              ).rowCount !== 1
            )
              throw fail();
          });
          return {
            value: null,
            events: [{ ...identityBootstrapWake(partition, retained.generation), type: IDENTITY_EPOCH_PROGRESS }],
          };
        }),
    );
    const basis = await bootstrapOperation(
      {
        partition: destination,
        frontier: bootstrapFrontier([partition, destination].sort((a, b) => a - b)),
        phase: retained.phase,
        operation: 'read-committed-receiving-basis',
      },
      () =>
        withReadTransaction(
          pool,
          async (tx) =>
            (
              await query(tx, receivingBasis.sql, [
                destination,
                partition,
                retained.generation.toString(),
                retained.native.transactionId,
                JSON.stringify(rows),
              ])
            ).rows[0],
        ),
    );
    if (!basis) throw fail();
    for (const entry of basis.mapping) mappingEpochs.set(entry.original, entry.epoch);
  }
  // Receiving custody committed before this source transaction. Only captured h is acknowledged; h+1 survives.
  const acknowledged = await bootstrapOperation(
    { partition, frontier, phase: retained.phase, operation: 'commit-captured-source-ack' },
    () =>
      singleBootstrapCommand()(pool, { maintenance: true, partition }, async (tx, { transactionId }) => {
        await tx.query("SELECT set_config('semantic.erasure_native_transaction',$1,true)", [transactionId]);
        const saved = (await query(tx, bootstrapSelectBootstrapPage3.sql, [partition, retained.native.transactionId]))
          .rows[0];
        if (saved?.acknowledged) {
          const home = (await query(tx, bootstrapSelectBootstrapHome2.sql, [partition])).rows[0];
          return noEffect(home?.sealed_generation !== null);
        }
        const owner = await readPartition(tx, partition);
        if (!owner || owner.writeState !== 'active' || owner.epoch !== retained.native.epoch) throw fail();
        if (
          identityPage &&
          (
            await tx.query(
              `SELECT 1 FROM semantic.identity_epoch_bootstrap_row
      WHERE partition_no=$1 AND transaction_id=$2 AND NOT closure_complete AND NOT EXISTS(SELECT 1 FROM semantic.identity_epoch_mapping m
        WHERE m.route=identity_epoch_bootstrap_row.route AND m.original=identity_epoch_bootstrap_row.original
          AND m.source_revision=identity_epoch_bootstrap_row.source_revision
          AND m.owner_epoch=$3 AND m.closure_state IN ('exporting','installed','active')) LIMIT 1`,
              [partition, retained.native.transactionId, retained.native.epoch],
            )
          ).rowCount
        )
          throw fail();
        const data = JSON.stringify(
          retained.rows.map((row) => {
            const mapping_epoch = mappingEpochs.get(row.original);
            if (
              !identityPage &&
              row.present &&
              (retained.phase === 'subjects' || retained.phase === 'dirty') &&
              !mapping_epoch
            )
              throw fail();
            return { ...row, mapping_epoch };
          }),
        );
        if (retained.phase === 'subjects' || retained.phase === 'dirty') {
          // The directory handshake installed and acknowledged the exact terminal.
          // Reapplying the historical one-hop payload here would erase that proof.
          const disposed = (
            await tx.query(
              `SELECT route,original,source_revision FROM semantic.identity_epoch_bootstrap_row
        WHERE partition_no=$1 AND transaction_id=$2 AND closure_complete ORDER BY route,original LIMIT 100`,
              [partition, retained.native.transactionId],
            )
          ).rows;
          await query(tx, bootstrapUpdateDirty.sql, [JSON.stringify(disposed)]);
        } else {
          await query(tx, bootstrapUpdateMemberDirty.sql, [data]);
        }
        await query(tx, bootstrapUpdateBootstrapPage.sql, [partition, retained.native.transactionId]);
        await query(tx, bootstrapDeleteBootstrapRow.sql, [partition, retained.native.transactionId]);
        await retireIdentityTerminalPage(tx, retained.native, retained.rows.length);
        let sealed = false;
        if (retained.caughtUp) {
          recordIdentityEpochNativeCommit(tx, 'bootstrap');
          const closed = await query(tx, bootstrapUpdateBootstrapHome2.sql, [
            partition,
            retained.generation.toString(),
            partition * 16,
            partition * 16 + 15,
          ]);
          sealed = closed.rowCount === 1;
          if (sealed)
            registerCommandCallback(tx, async (transactionId) => {
              const receipt = await query(tx, closeHome.sql, [partition, transactionId]);
              if (receipt.rowCount !== 1) throw fail();
            });
        }
        return {
          value: sealed,
          events: [
            schedule
              ? { type: IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED, data: { partition } }
              : { ...identityBootstrapWake(partition, retained.generation), type: IDENTITY_EPOCH_PROGRESS },
          ],
        };
      }),
  );
  return {
    partition,
    generation: retained.generation,
    state: acknowledged.value ? 'caught-up' : 'more',
    native: retained.native,
    work,
  };
}

/** The default worker and native fixtures call this same bounded topology scheduler. */
export async function stepIdentityEpochBootstrapWork(
  pool: Pool,
  schedule = true,
): Promise<IdentityEpochBootstrapProgress | null> {
  // Select and advance under one native topology-home lock, before releasing it for source work.
  // Parallel bounded workers therefore visit distinct frontier slots without foreign SQL or owner guesses.
  const repairFrontier = bootstrapFrontier([]);
  const repairPoint = await bootstrapOperation(
    {
      partition: 0,
      frontier: repairFrontier,
      phase: 'repair-frontier',
      operation: 'read-next-dirty-or-unfinished-home',
    },
    () =>
      withReadTransaction(pool, async (tx) => {
        const next = (await tx.query(bootstrapSelectBootstrapTopology2.sql)).rows[0];
        if (next?.remaining !== 0) return null;
        return (
          (await tx.query(bootstrapSelectBootstrapHome3.sql, [next.repair_partition])).rows[0]?.partition_no ?? null
        );
      }),
  );
  const selected = await bootstrapOperation(
    {
      partition: 0,
      frontier: repairFrontier,
      phase: 'repair-frontier',
      operation: 'reserve-next-native-home',
    },
    () =>
      singleBootstrapCommand()<number | null>(pool, { maintenance: true, partition: 0 }, async (tx) => {
        await tx.query(bootstrapSelectBootstrapTopology3.sql);
        const next = (await tx.query(bootstrapSelectBootstrapTopology2.sql)).rows[0];
        if (!next) return noEffect(null);
        if (next.remaining === 0 && repairPoint === null) return noEffect(null);
        const partition = next.remaining === 0 ? repairPoint! : next.next_partition;
        await tx.query(advanceCursor.sql, [(partition + 1) % 4096]);
        return {
          value: partition,
          events: schedule
            ? [{ type: IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED, data: { partition } }]
            : [
                {
                  type: IDENTITY_EPOCH_PROGRESS,
                  data: { partition, generation: ((await readPartition(tx, 0))!.position + 1n).toString() },
                },
              ],
        };
      }),
  );
  const partition = selected.value;
  if (partition === null) return null;
  const frontier = bootstrapFrontier([partition]);
  const progress = await bootstrapOperation(
    { partition, frontier, phase: 'home', operation: 'step-retained-source-home' },
    () => stepIdentityEpochBootstrap(pool, partition),
  );
  const evidence = await bootstrapOperation(
    { partition, frontier, phase: 'topology-custody', operation: 'read-committed-home-closure' },
    () =>
      withConnection(pool, async (tx) => {
        const owner = await readPartition(tx, partition);
        const home = (await tx.query(closureReceipt.sql, [partition])).rows[0];
        return owner?.writeState === 'active' &&
          owner.epoch === home?.sealed_epoch &&
          BigInt(home.sealed_position) <= owner.position
          ? home
          : null;
      }),
  );
  await bootstrapOperation(
    { partition: 0, frontier, phase: 'topology-custody', operation: 'commit-native-home-closure' },
    () =>
      singleBootstrapCommand()(pool, { maintenance: true, partition: 0 }, async (tx) => {
        const state = (await tx.query(bootstrapSelectBootstrapTopology3.sql)).rows[0];
        if (state.remaining === 0)
          return {
            value: null,
            events: [{ ...identityBootstrapWake(partition, progress.generation), type: IDENTITY_EPOCH_PROGRESS }],
          };
        // Concurrent scheduler deliveries may have advanced the cursor, but receipt custody is idempotent per source.
        // A raced delivery cannot close a different source or decrement remaining twice.
        const inserted = evidence
          ? (
              await tx.query(bootstrapInsertTopologyCustody.sql, [
                partition,
                evidence.sealed_generation,
                evidence.sealed_epoch,
                evidence.sealed_transaction_id,
                evidence.sealed_position,
              ])
            ).rowCount
          : 0;
        await tx.query(bootstrapUpdateBootstrapTopology.sql, [partition, inserted]);
        return {
          value: null,
          events: [{ ...identityBootstrapWake(partition, progress.generation), type: IDENTITY_EPOCH_PROGRESS }],
        };
      }),
  );
  return progress;
}

type TopologyClosure = {
  source_partition: number;
  source_generation: string;
  source_epoch: number;
  source_transaction_id: string;
  source_position: string;
};

async function readBootstrapClosure(pool: Pool, partition: number): Promise<TopologyClosure | null> {
  return withReadTransaction(pool, async (tx) => {
    const owner = await readPartition(tx, partition);
    const home = (await tx.query(closureReceipt.sql, [partition])).rows[0];
    return owner?.writeState === 'active' &&
      owner.epoch === home?.sealed_epoch &&
      BigInt(home.sealed_position) <= owner.position
      ? {
          source_partition: partition,
          source_generation: home.sealed_generation,
          source_epoch: home.sealed_epoch,
          source_transaction_id: home.sealed_transaction_id,
          source_position: home.sealed_position,
        }
      : null;
  });
}

/** One durable scheduler handoff follows a bounded batch only while native topology or repair work remains. */
async function scheduleBootstrapContinuation(pool: Pool): Promise<BootstrapContinuation> {
  const outcome = await bootstrapOperation(
    {
      partition: 0,
      frontier: bootstrapFrontier([]),
      phase: 'continuation',
      operation: 'read-pending-frontier-and-schedule',
    },
    () =>
      singleBootstrapCommand()<BootstrapContinuation>(pool, { maintenance: true, partition: 0 }, async (tx) => {
        await tx.query(bootstrapSelectBootstrapTopology3.sql);
        const state = (await tx.query(bootstrapSelectBootstrapTopology2.sql)).rows[0];
        if (!state) throw fail();
        const remaining = state.remaining as number;
        const nextPartition = (state.next_partition as number | null) ?? null;
        const repairCursor = (state.repair_partition as number | null) ?? null;
        const repairPartition =
          remaining === 0 && repairCursor !== null
            ? ((await tx.query(bootstrapSelectBootstrapHome3.sql, [repairCursor])).rows[0]?.partition_no ?? null)
            : null;
        const partition = remaining > 0 ? nextPartition : repairPartition;
        const more = remaining > 0 || repairPartition !== null;
        if (!more) return noEffect({ remaining, nextPartition, repairPartition, scheduled: false });
        if (partition === null) throw fail();
        return {
          value: { remaining, nextPartition, repairPartition, scheduled: true },
          events: [{ type: IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED, data: { partition } }],
        };
      }),
  );
  return outcome.value;
}

/** The installation cut, unfinished homes and dirty sources must all be clear. */
export async function identityBootstrapIdle(client: PoolClient): Promise<boolean> {
  const state = (await client.query<{ remaining: number; repair_partition: number | null }>(bootstrapInventory.sql))
    .rows[0];
  if (!state) throw fail();
  return !(await bootstrapFrontierHasPendingWork(state.remaining, async () => state.repair_partition));
}

// Populated homes write the same inventory and receipt indexes. Concurrent
// serializable scans here repeatedly abort each other, even for different keys.
// Wait before opening a transaction. Empty-home probes and user reads stay independent.
const bootstrapWriters = new WeakMap<Pool, Promise<void>>();

async function schedulePopulatedHome<T>(pool: Pool, run: () => Promise<T>): Promise<T> {
  const previous = bootstrapWriters.get(pool);
  const turn = Promise.withResolvers<void>();
  bootstrapWriters.set(pool, turn.promise);
  try {
    if (previous) await previous;
    return await withSingleCommandAttempt(run);
  } finally {
    if (bootstrapWriters.get(pool) === turn.promise) bootstrapWriters.delete(pool);
    turn.resolve();
  }
}

/** One effect claims at most 100 local topology slots, then releases the topology connection.
 * Every selected home still executes its actual retained export/receiving/source-ACK protocol.
 * Selection and custody are amortized over the bounded frontier, never over foreign source rows.
 */
export async function runIdentityEpochBootstrapBatch(pool: Pool): Promise<void> {
  // The worker and the admission relay must agree about both frontiers at one cut.
  const idle = await bootstrapOperation(
    {
      partition: 0,
      frontier: bootstrapFrontier([]),
      phase: 'topology-frontier',
      operation: 'read-pending-native-work',
    },
    () => withReadTransaction(pool, identityBootstrapIdle),
  );
  if (idle) return;

  const fullFrontier = { startPartition: 0, endPartition: 4095, homes: 4096 } as const;
  const selected = await bootstrapOperation(
    {
      partition: 0,
      frontier: fullFrontier,
      phase: 'topology-frontier',
      operation: 'select-and-reserve-bounded-batch',
    },
    () =>
      singleBootstrapCommand()<number[]>(pool, { maintenance: true, partition: 0 }, async (tx) => {
        const state = (await tx.query(bootstrapSelectBootstrapTopology3.sql)).rows[0];
        if (!state || state.remaining === 0) return noEffect([]);
        const homes = (await tx.query(selectFrontier.sql, [state.next_partition])).rows.map(
          (row) => row.source_partition,
        );
        if (!homes.length) return noEffect([]);
        await tx.query(advanceCursor.sql, [(homes.at(-1)! + 1) % 4096]);
        return {
          value: homes,
          events: [
            {
              type: IDENTITY_EPOCH_PROGRESS,
              data: {
                partition: 0,
                generation: ((await readPartition(tx, 0))!.position + 1n).toString(),
              },
            },
          ],
        };
      }),
  );
  let contention = 0;
  let deferred = 0;
  // Never infer success from a lost commit reply. A later pass reads the
  // retained page or the actual closure receipt before taking custody.
  function deferHome(error: unknown): boolean {
    if (error instanceof CommandUnavailableError && error.reason === 'contention') contention++;
    else if (
      isUnconfirmedCommandCommit(error) ||
      (error instanceof CommandUnavailableError && (error.reason === 'deadline' || error.reason === 'overloaded'))
    )
      deferred++;
    else return false;
    return true;
  }
  if (!selected.value.length) {
    // A contended repair head may still be first on the next lookup. Release it to a fresh turn.
    let completed = 0;
    for (let issued = 0; issued < 100; issued++) {
      try {
        const progress = await bootstrapOperation(
          {
            partition: 0,
            frontier: bootstrapFrontier([]),
            phase: 'repair-frontier',
            operation: 'select-and-step-native-home',
          },
          () => schedulePopulatedHome(pool, () => stepIdentityEpochBootstrapWork(pool, false)),
        );
        if (!progress) break;
        if (progress.state === 'caught-up') completed++;
      } catch (error) {
        if (!deferHome(error)) throw error;
        break;
      }
    }
    const continuation = await scheduleBootstrapContinuation(pool);
    reportBootstrapProgress({
      frontier: bootstrapFrontier([]),
      selected: 0,
      closed: completed,
      contention,
      deferred,
      continuation,
    });
    return;
  }
  const frontier = bootstrapFrontier(selected.value);
  const closures: TopologyClosure[] = [];
  let issued = 0;
  // Finish all outstanding commands before releasing this worker's connection pool.
  const pipelines = await Promise.allSettled(
    Array.from({ length: 8 }, async () => {
      while (issued < selected.value.length) {
        const index = issued++;
        const partition = selected.value[index]!;
        try {
          const empty = await closeInitialEmptyHome(pool, partition, false);
          if (empty?.sealed) {
            closures.push({
              source_partition: partition,
              source_generation: '1',
              source_epoch: empty.epoch,
              source_transaction_id: empty.transactionId,
              source_position: empty.position.toString(),
            });
            continue;
          }
          const retained = await bootstrapOperation(
            {
              partition,
              frontier: bootstrapFrontier([partition]),
              phase: 'topology-custody',
              operation: 'read-existing-home-closure',
            },
            () => readBootstrapClosure(pool, partition),
          );
          if (retained) {
            closures.push(retained);
            continue;
          }
          if (empty) continue;
          const progress = await bootstrapOperation(
            {
              partition,
              frontier: bootstrapFrontier([partition]),
              phase: 'selected-home',
              operation: 'run-retained-export-receive-ack',
            },
            () => schedulePopulatedHome(pool, () => stepBootstrapHome(pool, partition, false)),
          );
          if (progress.state !== 'caught-up') continue;
          const evidence = await bootstrapOperation(
            {
              partition,
              frontier: bootstrapFrontier([partition]),
              phase: 'topology-custody',
              operation: 'read-committed-home-closure',
            },
            () => readBootstrapClosure(pool, partition),
          );
          if (evidence) closures.push(evidence);
        } catch (error) {
          if (!deferHome(error)) {
            issued = selected.value.length;
            throw error;
          }
        }
      }
    }),
  );
  for (const result of pipelines) if (result.status === 'rejected') throw result.reason;
  if (closures.length)
    await bootstrapOperation(
      {
        partition: 0,
        frontier,
        phase: 'topology-custody',
        operation: 'commit-closed-source-frontier',
      },
      () =>
        singleBootstrapCommand()(pool, { maintenance: true, partition: 0 }, async (tx) => {
          await tx.query(bootstrapSelectBootstrapTopology3.sql);
          await tx.query(takeClosures.sql, [JSON.stringify(closures)]);
          return {
            value: null,
            events: [
              {
                type: IDENTITY_EPOCH_PROGRESS,
                data: {
                  partition: 0,
                  generation: ((await readPartition(tx, 0))!.position + 1n).toString(),
                },
              },
            ],
          };
        }),
    );
  const continuation = await scheduleBootstrapContinuation(pool);
  reportBootstrapProgress({
    frontier,
    selected: selected.value.length,
    closed: closures.length,
    contention,
    deferred,
    continuation,
  });
}

/** The empty case keeps all three native commits, page, receiving custody/basis and source
 * closure. Only SQL round trips inside each home are fused. Any interrupted stage falls
 * back to the existing retained-page recovery path, including exact owner/head checks.
 */
async function closeInitialEmptyHome(pool: Pool, partition: number, schedule: boolean) {
  const frontier = bootstrapFrontier([partition]);
  const exported = await bootstrapOperation(
    { partition, frontier, phase: 'empty-home-export', operation: 'commit-native-empty-export' },
    () =>
      singleBootstrapCommand()(pool, { maintenance: true, partition }, async (tx, { transactionId }) => {
        const applied = (await tx.query(exportEmpty.sql, [partition, transactionId])).rows[0]?.applied;
        if (!applied) return noEffect(false);
        return { value: true, events: [{ ...identityBootstrapWake(partition, 1n), type: IDENTITY_EPOCH_PROGRESS }] };
      }),
  );
  if (!exported.value) return null;
  // These locators are actual committed outcomes, not input supplied by a caller.
  const received = await bootstrapOperation(
    { partition, frontier, phase: 'empty-home-receiving', operation: 'commit-native-empty-receipt' },
    () =>
      singleBootstrapCommand()(pool, { maintenance: true, partition }, async (tx, { transactionId }) => {
        const applied = (
          await tx.query(receiveEmpty.sql, [
            partition,
            exported.transactionId,
            exported.epoch,
            exported.position.toString(),
            transactionId,
          ])
        ).rows[0]?.applied;
        if (!applied) return noEffect(false);
        return { value: true, events: [{ ...identityBootstrapWake(partition, 1n), type: IDENTITY_EPOCH_PROGRESS }] };
      }),
  );
  if (!received.value) return null;
  const acknowledged = await bootstrapOperation(
    { partition, frontier, phase: 'empty-home-acknowledgement', operation: 'commit-native-empty-source-ack' },
    () =>
      singleBootstrapCommand()(pool, { maintenance: true, partition }, async (tx, { transactionId }) => {
        const result = (
          await tx.query(ackEmpty.sql, [
            partition,
            exported.transactionId,
            received.transactionId,
            received.epoch,
            received.position.toString(),
            transactionId,
          ])
        ).rows[0];
        if (!result?.applied) return noEffect({ applied: false, sealed: false });
        return {
          value: { applied: true, sealed: result.sealed === true },
          events: [
            schedule
              ? { type: IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED, data: { partition } }
              : { ...identityBootstrapWake(partition, 1n), type: IDENTITY_EPOCH_PROGRESS },
          ],
        };
      }),
  );
  return acknowledged.value.applied ? { ...acknowledged, sealed: acknowledged.value.sealed } : null;
}

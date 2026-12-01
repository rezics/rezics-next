import type { Pool, PoolClient } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import { ProblemError } from '../http/problem-error.ts';
import { noEffect, registerCommandCallback } from '../command/command.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityFrontier, IdentityJobRef, IdentityNativeReceipt } from '../semantic/identity-epoch-contract.ts';
import type { IdentitySourceConsumerMaintenanceContext } from '../semantic/identity-source-consumer-maintenance.ts';
import type { IdentityScopeKey } from '../semantic/identity-scope-types.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { currentReadSnapshot, withReadTransaction } from '../semantic/read.ts';
import { libraryAdmittedDirectorySQL, libraryAdmittedDirectoryStep } from './identity-admitted-directory-statements.ts';
import { instrumentNativeCollectionWork, type NativeCollectionWork } from './collection-native-work.ts';
import { digestLibraryIdentityValue, libraryIdentityCommand } from './identity-native-planner.ts';
import { libraryIdentityBoundedJobSQL } from './identity-native-planner-projection.ts';
import { deadlineOf, libraryIdentityFootprint } from './identity-native-planner-work.ts';
import { consumeForeignLibraryAdmissionTicket, type ConsumedTicketPrefix } from './identity-foreign-consumed-ticket.ts';
import consumedPrefix from './identity-epoch-foreign-consumed-prefix.sql';
import ticketOperands from './identity-epoch-foreign-ticket-operands.sql';

type Input = {
  terminal: string;
  generation: string;
  basis_version: string;
  control_partition: number;
  owner_epoch: number;
  prearm_sequence: string;
  prearm_transaction_id: string;
  prearm_epoch: number;
  prearm_position: string;
};
type Cursor = {
  segment: number;
  sequence: bigint;
  pages: bigint;
  tickets: bigint;
  digest: string | null;
};
type DirectoryProgress =
  | 'progress'
  | 'complete'
  | 'idle'
  | 'blocked'
  | 'ticket-progress'
  | 'ticket-pending'
  | 'tickets-closed';
type ReleasedSelection = {
  input: Input;
  inputDigest: string;
  previousDigest: string | null;
  sequence: string;
  scopeDigest: string;
  jobTransactionId: string;
  seal: { partition: number; transactionId: string; epoch: number; position: string };
};
type DirectoryPage = {
  empty: boolean;
  disposition_transaction_id: string;
  disposition_epoch: number;
  disposition_position: string;
  digest: string;
};
type ReleasedPage = DirectoryPage & { page_id: string; source_receipt: Record<string, unknown> | null };
type CopiedPage = DirectoryPage & { copy_transaction_id: string };
type ReleasedEvidence = { selection: ReleasedSelection; page: ReleasedPage };
type ReleasedTicketOperands = Readonly<{
  scope: IdentityScopeKey;
  registration: string;
  capture_id: string;
  transaction_id: string;
  source_partition: number;
  source_owner_epoch: number;
}>;
const digest = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const decimal = (value: unknown): value is string => typeof value === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(value);

function resume(frontier: IdentityFrontier | null, inputDigest: string, end: readonly bigint[]): Cursor | null {
  if (frontier === null) return { segment: 0, sequence: 0n, pages: 0n, tickets: 0n, digest: null };
  const { after, segment } = frontier;
  if (
    !Array.isArray(after) ||
    (after.length !== 7 && after.length !== 8) ||
    !Number.isInteger(segment) ||
    segment < 0 ||
    segment > end.length ||
    (after.length === 8 && (segment !== end.length || !digest(after[7])))
  )
    return null;
  const [kind, retainedInput, sequenceText, pagesText, ticketsText, savedDigest, lastCopy] = after;
  if (
    kind !== libraryAdmittedDirectoryStep ||
    retainedInput !== inputDigest ||
    !decimal(sequenceText) ||
    !decimal(pagesText) ||
    !decimal(ticketsText) ||
    !digest(savedDigest) ||
    !digest(lastCopy)
  )
    return null;
  const sequence = BigInt(sequenceText);
  const pages = BigInt(pagesText);
  const tickets = BigInt(ticketsText);
  if (
    (segment === end.length ? sequence !== 0n : sequence >= end[segment]!) ||
    pages === 0n ||
    pages !== end.slice(0, segment).reduce((total, value) => total + value, sequence) ||
    tickets !== pages - BigInt(segment)
  )
    return null;
  return { segment, sequence, pages, tickets, digest: savedDigest };
}

function exactInputEnd(page: DirectoryPage, input: Input): boolean {
  return (
    page.empty &&
    page.disposition_transaction_id === input.prearm_transaction_id &&
    page.disposition_epoch === input.prearm_epoch &&
    page.disposition_position === input.prearm_position
  );
}

/** One committed copied page under the installed W17 admission. The terminal cursor is
 * directory inventory only; the independent Source/owner/receiving producers must still close its tickets.
 */
export async function advanceLibraryAdmittedDirectory(
  pool: Pool,
  job: IdentityJobRef,
  work: NativeCollectionWork,
  context?: IdentitySourceConsumerMaintenanceContext,
): Promise<DirectoryProgress> {
  const home = identityJobPartition(job);
  const key = [home, job.jobId, job.epoch.toString()];
  const run = <T>(body: Parameters<typeof libraryIdentityCommand<T>>[3]) =>
    libraryIdentityCommand(pool, work, home, body, context ? ticketDirectoryFootprint : undefined);
  const advance = (released?: readonly ReleasedEvidence[]) =>
    run<DirectoryProgress | ReleasedSelection[] | { consume: ReleasedSelection }>(async (tx) => {
      const [saved] = (
        await tx.query<{ frontier: IdentityFrontier | null; proven: boolean }>(
          libraryAdmittedDirectorySQL.checkpoint,
          key,
        )
      ).rows;
      if (!saved?.proven) return noEffect('blocked');
      const { rows: inputs } = await tx.query<Input>(libraryAdmittedDirectorySQL.inputs, key.slice(0, 2));
      if (inputs.length < 1 || inputs.length > 2 || inputs.some((input) => !decimal(input.prearm_sequence)))
        return noEffect('blocked');
      const mixedHomes = inputs.some((input) => input.control_partition !== home);
      const [admission] = (
        await tx.query<{
          transaction_id: string;
          scope_digest: string;
          seal?: ReleasedSelection['seal'];
        }>(mixedHomes ? libraryAdmittedDirectorySQL.jobSeal : libraryIdentityBoundedJobSQL(), key)
      ).rows;
      if (!admission || !digest(admission.scope_digest)) return noEffect('blocked');
      const end = inputs.map((input) => BigInt(input.prearm_sequence));
      if (end.some((sequence) => sequence < 1n)) return noEffect('blocked');
      if (saved.frontier === null && end.every((sequence) => sequence === 1n)) return noEffect('idle');
      const inputDigest = digestLibraryIdentityValue([
        job,
        admission.transaction_id,
        admission.scope_digest,
        inputs,
        ...(mixedHomes ? [admission.seal] : []),
      ]);
      const current = resume(saved.frontier, inputDigest, end);
      if (!current) return noEffect('blocked');
      if (current.segment === inputs.length) {
        if (!context || !mixedHomes) return noEffect('complete');
        if (!saved.frontier || saved.frontier.after.length !== 8) return noEffect('ticket-pending');
        for (const candidate of inputs) {
          const expected = BigInt(candidate.prearm_sequence) - 1n;
          const last = (await tx.query<ConsumedTicketPrefix>(consumedPrefix.sql, [...key, candidate.generation]))
            .rows[0];
          if (last && (!last.proven || !decimal(last.sequence))) return noEffect('ticket-pending');
          const seen = BigInt(last?.sequence ?? '0');
          if (seen > expected) return noEffect('ticket-pending');
          if (seen === expected) continue;
          const sealed = admission.seal;
          if (!sealed) return noEffect('ticket-pending');
          return noEffect({
            consume: {
              input: candidate,
              inputDigest,
              previousDigest: current.digest,
              sequence: (seen + 1n).toString(),
              scopeDigest: admission.scope_digest,
              jobTransactionId: admission.transaction_id,
              seal: sealed,
            },
          });
        }
        return noEffect('tickets-closed');
      }
      const input = inputs[current.segment]!;
      const nextSequence = current.sequence + 1n;
      const final = nextSequence === end[current.segment];
      let page: CopiedPage | undefined;
      let verifiedInputEnds: string | undefined;
      if (mixedHomes) {
        const { seal } = admission;
        if (!seal) return noEffect('blocked');
        const selection = (input: Input, sequence: string): ReleasedSelection => ({
          input,
          inputDigest,
          previousDigest: current.digest,
          sequence,
          scopeDigest: admission.scope_digest,
          jobTransactionId: admission.transaction_id,
          seal,
        });
        const closing = final && current.segment + 1 === inputs.length;
        const selected = closing
          ? inputs.map((input) => selection(input, input.prearm_sequence))
          : [selection(input, nextSequence.toString())];
        if (!released) return noEffect(selected);
        if (
          !isDeepStrictEqual(
            selected,
            released.map((value) => value.selection),
          )
        )
          return noEffect('blocked');
        const inputEndCopies: CopiedPage[] = [];
        for (const { selection, page: source } of released) {
          const { input } = selection;
          if (!digest(source.digest) || (closing && !exactInputEnd(source, input))) return noEffect('blocked');
          const [copy] = (
            await tx.query<{ copy_transaction_id: string }>(libraryAdmittedDirectorySQL.copy, [
              home,
              job.jobId,
              input.generation,
              selection.sequence,
              input.control_partition,
              source.page_id,
              source.empty,
              json({
                partition: input.control_partition,
                transactionId: source.disposition_transaction_id,
                epoch: source.disposition_epoch,
                position: source.disposition_position,
              }),
              source.source_receipt === null ? null : json(source.source_receipt),
            ])
          ).rows;
          if (!copy) return noEffect('blocked');
          page = {
            ...source,
            copy_transaction_id: copy.copy_transaction_id,
            digest: digestLibraryIdentityValue([source.digest, copy.copy_transaction_id]),
          };
          if (closing) inputEndCopies.push(page);
        }
        if (closing) verifiedInputEnds = digestLibraryIdentityValue([inputDigest, inputEndCopies]);
      } else {
        [page] = (
          await tx.query<CopiedPage>(libraryAdmittedDirectorySQL.page, [
            home,
            job.jobId,
            input.generation,
            nextSequence.toString(),
            input.terminal,
          ])
        ).rows;
      }
      if (!page || !digest(page.digest) || page.empty !== final || (final && !exactInputEnd(page, input)))
        return noEffect('blocked');

      const frontier: IdentityFrontier = {
        segment: final ? current.segment + 1 : current.segment,
        after: [
          libraryAdmittedDirectoryStep,
          inputDigest,
          final ? '0' : nextSequence.toString(),
          (current.pages + 1n).toString(),
          (current.tickets + (final ? 0n : 1n)).toString(),
          digestLibraryIdentityValue([current.digest, page.digest]),
          digestLibraryIdentityValue({
            generation: input.generation,
            sequence: nextSequence.toString(),
            transactionId: page.copy_transaction_id,
          }),
          ...(verifiedInputEnds ? [verifiedInputEnds] : []),
        ],
      };
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      registerCommandCallback(tx, async (id) => {
        const { used } = work.receipt();
        const inserted = await tx.query(libraryAdmittedDirectorySQL.insert, [
          home,
          id,
          job.jobId,
          job.epoch.toString(),
          admission.scope_digest,
          json(frontier),
          json({
            rows: used.nativeRows,
            points: used.nativePoints,
            statements: used.statements,
            bytes: used.bytes,
            engineRequests: 0,
          }),
        ]);
        if (inserted.rowCount !== 1) throw new ProblemError('dependency_unavailable');
      });
      return {
        value: 'progress',
        events: [
          { type: IDENTITY_EPOCH_ADMITTED, data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home } },
        ],
      };
    });

  const selected = await advance();
  if (typeof selected === 'string') return selected;
  if (currentReadSnapshot(pool)) return 'blocked';
  if ('consume' in selected)
    return context ? consumeNextTicket(pool, job, selected.consume, work, context) : 'ticket-pending';
  // Release the job command and each input snapshot in order. The closing turn
  // reopens at most two EOFs and compares the same cursor and exact copies at the job home.
  const released = await instrumentNativeCollectionWork(
    pool,
    work,
    (sql, values) => libraryIdentityFootprint(sql, values, work),
    async () => {
      const observed: ReleasedEvidence[] = [];
      for (const selection of selected) {
        const page = await withReadTransaction(
          pool,
          (tx) => readReleasedDirectoryPage(tx, job, home, selection),
          deadlineOf(work),
        );
        if (!page || !digest(page.digest)) return null;
        observed.push({ selection, page });
      }
      return observed;
    },
  );
  if (!released) return 'blocked';
  const result = await advance(released);
  return typeof result === 'string' ? result : 'blocked';
}

async function readReleasedDirectoryPage(
  tx: PoolClient,
  job: IdentityJobRef,
  home: number,
  selection: ReleasedSelection,
): Promise<ReleasedPage | undefined> {
  const { input } = selection;
  return (
    await tx.query<ReleasedPage>(libraryAdmittedDirectorySQL.releasedPage, [
      input.control_partition,
      job.jobId,
      job.epoch.toString(),
      selection.scopeDigest,
      home,
      selection.jobTransactionId,
      json(selection.seal),
      input.generation,
      input.terminal,
      input.basis_version,
      input.owner_epoch,
      input.prearm_sequence,
      input.prearm_transaction_id,
      input.prearm_epoch,
      input.prearm_position,
      selection.sequence,
    ])
  ).rows[0];
}

function ticketDirectoryFootprint(sql: string, values: readonly unknown[]) {
  const resultBytes = sql === consumedPrefix.sql ? 128 : sql === ticketOperands.sql ? 4352 : null;
  if (resultBytes === null) return undefined;
  const points = sql === consumedPrefix.sql ? 3 : 1;
  return {
    candidateKeys: 0,
    identityMetadataRows: sql === ticketOperands.sql ? 1 : 0,
    nativeRows: points,
    nativePoints: points,
    witnessKeys: 0,
    statements: 1,
    bytes: Buffer.byteLength(sql) + Buffer.byteLength(json(values)) + resultBytes,
    emptySeeks: points,
  };
}

async function consumeNextTicket(
  pool: Pool,
  job: IdentityJobRef,
  selection: ReleasedSelection,
  work: NativeCollectionWork,
  context: IdentitySourceConsumerMaintenanceContext,
): Promise<DirectoryProgress> {
  const { input } = selection;
  const home = identityJobPartition(job);
  // Page and operands share one released directory snapshot. The job-home
  // consumer independently matches the immutable copy and Source preparation.
  const released = await instrumentNativeCollectionWork(
    pool,
    work,
    (sql, values) => ticketDirectoryFootprint(sql, values) ?? libraryIdentityFootprint(sql, values, work),
    () =>
      withReadTransaction(
        pool,
        async (tx) => {
          const page = await readReleasedDirectoryPage(tx, job, home, selection);
          if (!page || page.empty || !digest(page.digest) || !page.source_receipt) return null;
          const operands = (
            await tx.query<ReleasedTicketOperands>(ticketOperands.sql, [
              input.control_partition,
              job.jobId,
              input.generation,
              selection.sequence,
              page.page_id,
            ])
          ).rows[0];
          return operands ? { page, operands } : null;
        },
        context.deadline,
      ),
  );
  if (!released) return 'ticket-pending';
  const { page, operands } = released;
  const { scope, registration, capture_id: captureId } = operands;
  const prepared = page.source_receipt;
  if (
    scope?.source?.kind !== 'library' ||
    scope.scopeId !== 'collection-source' ||
    scope.source.identity.scope !== 'private_builtin' ||
    operands.source_partition === home ||
    !prepared ||
    prepared.partition !== operands.source_partition ||
    prepared.epoch !== operands.source_owner_epoch ||
    typeof prepared.transactionId !== 'string' ||
    typeof prepared.position !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(prepared.position)
  )
    return 'ticket-pending';
  const native: IdentityNativeReceipt = {
    partition: operands.source_partition,
    epoch: operands.source_owner_epoch,
    transactionId: prepared.transactionId,
    position: BigInt(prepared.position),
  };
  const consumed = await consumeForeignLibraryAdmissionTicket(
    pool,
    {
      job,
      sourceIdentity: scope.source.identity,
      scope: scope.scopeId,
      registration,
      captureId,
      preparation: { pageId: page.page_id, native },
      generation: input.generation,
      sequence: selection.sequence,
      directoryDisposition: {
        partition: input.control_partition,
        epoch: page.disposition_epoch,
        position: BigInt(page.disposition_position),
        transactionId: page.disposition_transaction_id,
      },
      directoryTransactionId: operands.transaction_id,
      context,
    },
    work,
  );
  return consumed ? 'ticket-progress' : 'ticket-pending';
}

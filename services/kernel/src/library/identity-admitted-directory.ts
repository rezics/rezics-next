import type { Pool } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import { ProblemError } from '../http/problem-error.ts';
import { noEffect, registerCommandCallback } from '../command/command.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityFrontier, IdentityJobRef } from '../semantic/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { currentReadSnapshot, withReadTransaction } from '../semantic/read.ts';
import { libraryAdmittedDirectorySQL, libraryAdmittedDirectoryStep } from './identity-admitted-directory-statements.ts';
import { instrumentNativeCollectionWork, type NativeCollectionWork } from './collection-native-work.ts';
import { digestLibraryIdentityValue, libraryIdentityCommand } from './identity-native-planner.ts';
import { libraryIdentityBoundedJobSQL } from './identity-native-planner-projection.ts';
import { deadlineOf, libraryIdentityFootprint } from './identity-native-planner-work.ts';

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
type DirectoryProgress = 'progress' | 'complete' | 'idle' | 'blocked';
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
const digest = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const decimal = (value: unknown): value is string => typeof value === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(value);

function resume(frontier: IdentityFrontier | null, inputDigest: string, end: readonly bigint[]): Cursor | null {
  if (frontier === null) return { segment: 0, sequence: 0n, pages: 0n, tickets: 0n, digest: null };
  const { after, segment } = frontier;
  if (!Array.isArray(after) || after.length !== 7 || !Number.isInteger(segment) || segment < 0 || segment > end.length)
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

/** One committed copied page under the installed W17 admission. The terminal cursor is
 * directory inventory only; the independent Source/owner/receiving producers must still close its tickets.
 */
export async function advanceLibraryAdmittedDirectory(
  pool: Pool,
  job: IdentityJobRef,
  work: NativeCollectionWork,
): Promise<DirectoryProgress> {
  const home = identityJobPartition(job);
  const key = [home, job.jobId, job.epoch.toString()];
  const advance = (released?: { selection: ReleasedSelection; page: ReleasedPage }) =>
    libraryIdentityCommand<DirectoryProgress | ReleasedSelection>(pool, work, home, async (tx) => {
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
      if (current.segment === inputs.length) return noEffect('complete');
      const input = inputs[current.segment]!;
      const nextSequence = current.sequence + 1n;
      const final = nextSequence === end[current.segment];
      let page: CopiedPage | undefined;
      if (mixedHomes) {
        if (!admission.seal) return noEffect('blocked');
        const selection = {
          input,
          inputDigest,
          previousDigest: current.digest,
          sequence: nextSequence.toString(),
          scopeDigest: admission.scope_digest,
          jobTransactionId: admission.transaction_id,
          seal: admission.seal,
        };
        if (!released) return noEffect(selection);
        if (!isDeepStrictEqual(selection, released.selection)) return noEffect('blocked');
        const source = released.page;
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
        if (copy) {
          page = {
            ...source,
            copy_transaction_id: copy.copy_transaction_id,
            digest: digestLibraryIdentityValue([source.digest, copy.copy_transaction_id]),
          };
        }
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
      if (
        !page ||
        !digest(page.digest) ||
        page.empty !== final ||
        (final &&
          (page.disposition_transaction_id !== input.prearm_transaction_id ||
            page.disposition_epoch !== input.prearm_epoch ||
            page.disposition_position !== input.prearm_position))
      )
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

  const selection = await advance();
  if (typeof selection === 'string') return selection;
  if (currentReadSnapshot(pool)) return 'blocked';
  const { input } = selection;
  // Release the job command before reading the input owner. The second job command
  // compares the entire selected cursor and the independently committed native copy.
  const page = await instrumentNativeCollectionWork(
    pool,
    work,
    (sql, values) => libraryIdentityFootprint(sql, values, work),
    () =>
      withReadTransaction(
        pool,
        async (tx) =>
          (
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
          ).rows[0],
        deadlineOf(work),
      ),
  );
  if (!page || !digest(page.digest)) return 'blocked';
  const result = await advance({ selection, page });
  return typeof result === 'string' ? result : 'blocked';
}

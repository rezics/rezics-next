import type { Pool } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import { noEffect, registerCommandCallback } from '../command/command.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityFrontier, IdentityJobRef } from '../semantic/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { libraryAdmittedDirectorySQL, libraryAdmittedDirectoryStep } from './identity-admitted-directory-statements.ts';
import type { NativeCollectionWork } from './collection-native-work.ts';
import { digestLibraryIdentityValue, libraryIdentityCommand } from './identity-native-planner.ts';
import { libraryIdentityBoundedJobSQL } from './identity-native-planner-projection.ts';

type Input = {
  terminal: string;
  generation: string;
  control_partition: number;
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

/** One committed copied page under the installed same-home W17 admission. The terminal cursor is
 * directory inventory only; the independent Source/owner/receiving producers must still close its tickets.
 */
export function advanceLibraryAdmittedDirectory(
  pool: Pool,
  job: IdentityJobRef,
  work: NativeCollectionWork,
): Promise<DirectoryProgress> {
  const home = identityJobPartition(job);
  const key = [home, job.jobId, job.epoch.toString()];
  return libraryIdentityCommand<DirectoryProgress>(pool, work, home, async (tx) => {
    const [saved] = (
      await tx.query<{ frontier: IdentityFrontier | null; proven: boolean }>(
        libraryAdmittedDirectorySQL.checkpoint,
        key,
      )
    ).rows;
    if (!saved?.proven) return noEffect('blocked');
    const [admission] = (
      await tx.query<{ transaction_id: string; scope_digest: string }>(libraryIdentityBoundedJobSQL(), key)
    ).rows;
    if (!admission || !digest(admission.scope_digest)) return noEffect('blocked');
    const { rows: inputs } = await tx.query<Input>(libraryAdmittedDirectorySQL.inputs, key.slice(0, 2));
    if (
      inputs.length < 1 ||
      inputs.length > 2 ||
      inputs.some((input) => input.control_partition !== home || !decimal(input.prearm_sequence))
    )
      return noEffect('blocked');
    const end = inputs.map((input) => BigInt(input.prearm_sequence));
    if (end.some((sequence) => sequence < 1n)) return noEffect('blocked');
    if (saved.frontier === null && end.every((sequence) => sequence === 1n)) return noEffect('idle');
    const inputDigest = digestLibraryIdentityValue([job, admission.transaction_id, admission.scope_digest, inputs]);
    const current = resume(saved.frontier, inputDigest, end);
    if (!current) return noEffect('blocked');
    if (current.segment === inputs.length) return noEffect('complete');
    const input = inputs[current.segment]!;
    const nextSequence = current.sequence + 1n;
    const final = nextSequence === end[current.segment];
    const [page] = (
      await tx.query<{
        empty: boolean;
        copy_transaction_id: string;
        disposition_transaction_id: string;
        disposition_epoch: number;
        disposition_position: string;
        digest: string;
      }>(libraryAdmittedDirectorySQL.page, [home, job.jobId, input.generation, nextSequence.toString(), input.terminal])
    ).rows;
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
}

import type { Pool } from 'pg';
import { classifyUnavailability } from '../access/unavailable.ts';
import { currentCommand, noEffect } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import {
  holdCommittedIdentityScopeReceipt,
  type IdentityScopeCommittedEvidence,
} from '../semantic/identity-scope-committed-receipt.ts';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
  type IdentitySourceConsumerMaintenanceContext,
} from '../semantic/identity-source-consumer-maintenance.ts';
import { builtinCollectionId } from './builtin-identity.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import find from './identity-foreign-source-writer-guard-find.sql';
import install from './identity-foreign-source-writer-guard-install.sql';
import { digestLibraryIdentityValue, libraryIdentityCommand } from './identity-native-planner.ts';
import { bindLibraryIdentityPrepaidWork } from './identity-native-planner-work.ts';
import { readLibraryWriterRound, type LibraryWriterRoundLocator } from './identity-directory-writer-round.ts';

type Result = { state: 'retained' } | { state: 'observed'; native: IdentityNativeReceipt };
type Row = Omit<IdentityNativeReceipt, 'position'> & { position: string };

function guardFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  if (sql !== find.sql && sql !== install.sql) return undefined;
  const points = sql === install.sql ? 5 : 4;
  return {
    candidateKeys: 0,
    identityMetadataRows: 0,
    nativeRows: points,
    nativePoints: points,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(sql) + Buffer.byteLength(json(values)) + 256,
    emptySeeks: points,
  };
}

function writerGuardSource(evidence: IdentityScopeCommittedEvidence) {
  const { key, captureId } = evidence.locator.expected;
  const { completion, registration } = evidence.locator;
  if (key.source.kind !== 'library' || completion.kind !== 'repair' || key.scopeId !== 'collection-source') return null;
  const source = key.source.identity;
  if (
    source.scope !== 'private_builtin' ||
    source.incarnation !== `${source.collectionId}:everything` ||
    source.collectionId !== builtinCollectionId(source.accountId, { kind: 'everything' })
  )
    return null;
  const accountRoute = routeOf(source.accountId);
  const home = partitionOf(source.route);
  const job = completion.receiving.job;
  if (accountRoute === null || partitionOf(accountRoute) !== home || identityJobPartition(job) === home) return null;
  return {
    source,
    home,
    job,
    captureId,
    registration,
    proof: digestLibraryIdentityValue(evidence),
    writerKeys: [source.route, source.collectionId, accountRoute, source.accountId],
  };
}

function guardReceipt(row: Row | undefined, evidence: IdentityScopeCommittedEvidence, home: number) {
  if (
    !row ||
    row.epoch !== evidence.native.epoch ||
    row.partition !== home ||
    BigInt(row.position) <= evidence.native.position
  )
    return null;
  return { ...row, position: BigInt(row.position) };
}

/** Reopen the committed guard for the same recently resolved Source receipt. */
export async function readForeignLibrarySourceWriterGuard(
  pool: Pool,
  evidence: IdentityScopeCommittedEvidence,
  context: IdentitySourceConsumerMaintenanceContext,
): Promise<IdentityNativeReceipt | null> {
  const bound = writerGuardSource(evidence);
  const work = identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, context.deadline);
  if (!bound || !work || isPrepaidIdentitySourceConsumerMaintenance(pool)) return null;
  const { home, writerKeys, proof } = bound;
  bindLibraryIdentityPrepaidWork(pool, work, context.deadline);
  return libraryIdentityCommand(
    pool,
    work,
    home,
    async (tx) => {
      const { rows } = await tx.query<Row>(find.sql, [...writerKeys, proof]);
      return noEffect(rows.length === 1 ? guardReceipt(rows[0], evidence, home) : null);
    },
    guardFootprint,
  );
}

/** Prepare exact writer custody on the private logical Everything Source home.
 * A newly retained guard is not a receipt until an independent turn observes its native commit.
 * The coordinator may only call this once it can resolve terminal release for the job and owner.
 */
export async function prepareForeignLibrarySourceWriterGuard(
  pool: Pool,
  supplied: IdentityScopeCommittedEvidence,
  context: IdentitySourceConsumerMaintenanceContext,
  suppliedRound: LibraryWriterRoundLocator,
): Promise<Result | null> {
  const evidence = structuredClone(supplied);
  const round = structuredClone(suppliedRound);
  const bound = writerGuardSource(evidence);
  const work = identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, context.deadline);
  if (!bound || !work || isPrepaidIdentitySourceConsumerMaintenance(pool)) return null;
  const { home, job, captureId, registration, proof: sourceProof, writerKeys } = bound;
  if (round.job.jobId !== job.jobId || round.job.epoch !== job.epoch) return null;
  bindLibraryIdentityPrepaidWork(pool, work, context.deadline);
  try {
    const active = await readLibraryWriterRound(pool, round, work);
    if (active?.state !== 'active' || active.sourceProof !== sourceProof) return null;
    const { roundId, ticketDigest } = round;
    const proof = digestLibraryIdentityValue({ sourceProof, roundId, ticketDigest });
    return await libraryIdentityCommand<Result | null>(
      pool,
      work,
      home,
      async (tx) => {
        const held = await holdCommittedIdentityScopeReceipt(tx, pool, { evidence, context });
        if (held.status !== 'held') return noEffect(null);
        const saved = await tx.query<Row>(find.sql, [...writerKeys, proof]);
        const [prior] = saved.rows;
        if (saved.rows.length !== 0) {
          const native = saved.rows.length === 1 ? guardReceipt(prior, evidence, home) : null;
          return noEffect(native ? { state: 'observed', native } : null);
        }
        const transactionId = currentCommand(tx).transactionId;
        const binding = json({
          job,
          captureId,
          registration,
          sourceGeneration: evidence.sourceGeneration,
          sourceReady: evidence.native,
          sealDigest: evidence.sealDigest,
          roundId,
          ticketDigest,
          proof,
          transactionId,
        });
        const installed = await tx.query(install.sql, [...writerKeys, binding]);
        if (installed.rowCount === 0) return noEffect(null);
        if (installed.rowCount !== 2) throw new Error('Incomplete foreign Library Source writer guard');
        recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
        return {
          value: { state: 'retained' },
          events: [
            {
              type: IDENTITY_EPOCH_ADMITTED,
              data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: identityJobPartition(job) },
            },
          ],
        };
      },
      guardFootprint,
    );
  } catch (error) {
    if (work.failure || classifyUnavailability(error)) return null;
    throw error;
  }
}

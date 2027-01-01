import type { ResourceReader } from '../resource/reader.ts';
import { PERSONAL_AGENT_CLIENT_ID } from '@rezics/auth-contract';
import { readableMemberTargets } from './member-target.ts';
import { memoizedValue } from '../memoized.ts';
import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { Compile } from 'typebox/compile';
import {
  admitGroup,
  readAccount,
  commandAccessContext,
  captureDurableInitiator,
  durableInitiatorCommitment,
} from './access-port.ts';
import { admitEntryAttempt } from './entry-lifecycle.ts';
import type { DurableInitiatorReader, DurableInitiatorRecord } from '../access/durable-initiator.ts';
import { GrantDeniedError } from '../access/contract/errors.ts';
import {
  authoritativeTimeValue,
  currentCommandReceipt,
  mintReadTime,
  releaseOperationalTime,
  principalCommandIdentity,
  noEffect,
  type CommandOutcome,
  type CommandTransaction,
} from '../command/command.ts';
import { nativeReceiptKeyCandidates } from '../command/receipt-key.ts';
import type { KernelClock } from '../clock.ts';
import { withConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from '../request/access-check.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { deadlineFor } from '../request/deadline.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { bulkAdmissionSchema } from './bulk-schemas.ts';
import { BULK_ADMISSION_BODY_BYTES, BULK_MAX_SELECTION_IDS } from './bulk-limits.ts';
import {
  captureLibraryRemovalTargets,
  explicitLibraryRemoval,
  resolveLibraryRemovalSubjects,
} from './collection-bulk-entry-admission.ts';
import {
  captureCollectionBulkOccurrences,
  captureCollectionBulkOccurrencesForSubjects,
  explicitCollectionOccurrenceRemoval,
} from './collection-bulk-occurrence-admission.ts';
import type {
  BulkAdmission,
  BulkCounters,
  BulkReason,
  OperationResult,
  OutcomeQuery,
  TargetState,
} from './bulk-contract.ts';
import {
  captureCollectionBulkAddTargets,
  explicitCollectionBulkAdd,
  prepareCollectionBulkAddAdmission,
} from './collection-bulk-add-admission.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { LibraryNotFoundError, requireRoute } from './collection-command-work.ts';
import {
  confirmCollectionBulk,
  isBulkVisibility,
  previewCollectionBulk,
  readCollectionBulk,
  type CollectionBulkKey,
  type CollectionBulkIntent,
  type CollectionBulkOperation,
  type CollectionBulkTarget,
} from './collection-bulk-store.ts';
import { pageBulkOutcomes } from './bulk-outcome-page.ts';
import { createCollectionReads } from './collection-reads.ts';
import { resolveSubject } from './subject-anchor.ts';
import creationReceipt from './collection-publication-episode-receipt.sql';
import { captureCollectionBulkSource } from './collection-bulk-capture.ts';
import { preparePairedBulkDisclosure } from './collection-bulk-disclosure.ts';

export const BULK_PREVIEW_COMMAND = 'library.collectionBulk.preview';
export const BULK_CONFIRMED_EVENT = 'com.rezics.library.bulk.confirmed.v1';
export const BULK_CHANGED_EVENT = 'com.rezics.library.bulk.changed.v1';
type CollectionBulkReads = Pick<ReturnType<typeof createCollectionReads>, 'readCollection' | 'readMembers'>;
export type CollectionBulkDependencies = {
  readResources?: ResourceReader;
  pool: Pool;
  access: Access;
  tokens: KeyRing;
  clock: KernelClock;
  reads?: CollectionBulkReads;
};
export type CollectionBulkInput = { route: number; operationId: string };
export const bulkHash = (value: unknown) => createHash('sha256').update(canonicalize(value)!).digest('hex');
function validator() {
  return memoizedValue(validator, () => Compile(bulkAdmissionSchema));
}

/** Validate the entire command before canonicalization or any source read. */
export function explicitBulkStatus(
  input: BulkAdmission,
  options: { allowEmptyQueryCapture?: boolean } = {},
): Extract<BulkAdmission, { action: 'set_status' }> & {
  selection: Extract<BulkAdmission['selection'], { kind: 'explicit' }>;
} {
  if (Buffer.byteLength(JSON.stringify(input)) > BULK_ADMISSION_BODY_BYTES)
    throw new RangeError('Bulk command exceeds 64 KiB');
  const emptyQueryCapture =
    options.allowEmptyQueryCapture === true &&
    input.action === 'set_status' &&
    input.selection.kind === 'explicit' &&
    input.selection.targets.length === 0;
  const validationInput: BulkAdmission = emptyQueryCapture
    ? { ...input, selection: { kind: 'explicit', targets: [{ subjectId: '00000000-0000-0000-0000-000000000000' }] } }
    : input;
  if (!validator().Check(validationInput)) throw new TypeError('Invalid bulk selection');
  if (input.action !== 'set_status' || input.selection.kind !== 'explicit')
    throw new ProblemError('dependency_unavailable');
  const targets = [...new Set(input.selection.targets.map((target) => target.subjectId.toLowerCase()))];
  if ((!targets.length && !options.allowEmptyQueryCapture) || targets.length > BULK_MAX_SELECTION_IDS)
    throw new RangeError('Select 1 to 1,000 subjects');
  return { ...input, selection: { kind: 'explicit', targets: targets.map((subjectId) => ({ subjectId })) } };
}
export function bulkOwner(actor: Actor, action: string): AccountActor {
  if (actor.kind !== 'account' || routeOf(actor.accountId) === null || !actor.scopes.includes(action))
    throw new GrantDeniedError();
  return actor;
}
export function bulkKey(owner: AccountActor, operationId: string): CollectionBulkKey {
  const route = requireRoute(owner.accountId);
  if (requireRoute(operationId) !== route) throw new LibraryNotFoundError();
  return { route, accountId: owner.accountId, operationId };
}
/** The only original initiator reader. Verify the sole manifest and exact creation receipt,
 * including its native write basis, before returning any authority record. */
export const readCollectionBulkInitiator: DurableInitiatorReader = async (client, anchor, time) => {
  authoritativeTimeValue(time);
  if (anchor.kind !== BULK_PREVIEW_COMMAND || anchor.sourceId !== anchor.id || routeOf(anchor.id) !== anchor.route)
    return null;
  const found = await client.query<{
    accountId: string;
    request: CollectionBulkOperation['request'];
    initiator: DurableInitiatorRecord;
    sourceDigest: string;
    receipt: { key: string; digest: string };
    count: number;
  }>(
    `SELECT account_id AS "accountId",request,initiator,source_digest AS "sourceDigest",
      creation_receipt AS receipt,target_count AS count FROM library.bulk_operation WHERE route=$1 AND operation_id=$2`,
    [anchor.route, anchor.id],
  );
  const row = found.rows[0];
  if (!row) return null;
  const record = row.initiator;
  try {
    if (
      canonicalize(record.operation) !== canonicalize(anchor) ||
      record.initiatorAccountId !== row.accountId ||
      record.actor.accountId !== row.accountId ||
      record.creation.target.id !== row.accountId ||
      record.creation.target.route !== anchor.route ||
      record.creation.commandKind !== BULK_PREVIEW_COMMAND
    )
      return null;
    const manifest = await client.query<{ target: unknown; transactionId: string; sourceDigest: string }>(
      `SELECT target,created_transaction_id AS "transactionId",source_digest AS "sourceDigest"
       FROM library.bulk_target WHERE route=$1 AND operation_id=$2 AND account_id=$3 ORDER BY ordinal LIMIT 1001`,
      [anchor.route, anchor.id, row.accountId],
    );
    if (
      manifest.rows.length !== row.count ||
      manifest.rows.some(
        (target) => target.transactionId !== record.recordedTransactionId || target.sourceDigest !== row.sourceDigest,
      )
    )
      return null;
    const targets = manifest.rows.map((target) => target.target);
    const source = { operation: anchor, accountId: row.accountId, request: row.request, targets };
    if (
      bulkHash(source) !== record.sourceDigest ||
      bulkHash({
        request: row.request,
        targets,
        initiator: record,
        creationReceipt: {
          partition: partitionOf(anchor.route),
          principalKind: 'account',
          principalId: row.accountId,
          commandKind: BULK_PREVIEW_COMMAND,
          key: row.receipt.key,
          digest: row.receipt.digest,
        },
      }) !== row.sourceDigest
    )
      return null;
    const receipt = (
      await client.query<{ transactionId: string; digest: string; commitment: string }>(creationReceipt.sql, [
        partitionOf(anchor.route),
        row.accountId,
        BULK_PREVIEW_COMMAND,
        nativeReceiptKeyCandidates(client, BULK_PREVIEW_COMMAND, row.accountId, record.creation.idempotencyKey),
        row.receipt.key,
      ])
    ).rows[0];
    if (
      !receipt ||
      receipt.transactionId !== record.recordedTransactionId ||
      receipt.digest !== record.creation.requestDigest ||
      receipt.digest !== row.receipt.digest ||
      receipt.commitment !== durableInitiatorCommitment(record)
    )
      return null;
    return record;
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
};

export async function collectionBulkView(tx: CommandTransaction, key: CollectionBulkKey): Promise<OperationResult> {
  const operation = await readCollectionBulk(tx, key);
  if (!operation) throw new LibraryNotFoundError();
  const header = (
    await tx.query<{ admittedAt: string; confirmedAt: string | null }>(
      `SELECT admitted_at::text AS "admittedAt",confirmed_at::text AS "confirmedAt" FROM library.bulk_operation
      WHERE route=$1 AND operation_id=$2 AND account_id=$3`,
      [key.route, key.operationId, key.accountId],
    )
  ).rows[0]!;
  const rows = await tx.query<{ state: TargetState; reason: BulkReason | null; n: number }>(
    `SELECT state,reason,count(*)::integer AS n FROM library.bulk_target WHERE route=$1 AND operation_id=$2
      AND account_id=$3 GROUP BY state,reason`,
    [key.route, key.operationId, key.accountId],
  );
  const source = operation.request.selection.kind === 'query' ? operation.request.selection.capture : null;
  const removesOccurrences = operation.request.action === 'remove_from_collection';
  const occurrenceSelection = removesOccurrences && operation.request.selection.kind === 'occurrences';
  const counts: BulkCounters = {
    scannedCandidates: source?.scannedCandidates ?? (occurrenceSelection ? 0 : operation.targetCount),
    selectedSubjects: source?.selectedSubjects ?? (occurrenceSelection ? 0 : operation.targetCount),
    scannedOccurrences: removesOccurrences ? operation.targetCount : 0,
    capturedOccurrences: removesOccurrences ? operation.targetCount : 0,
    targets: operation.targetCount,
    pending: 0,
    reconciling: 0,
    applied: 0,
    no_effect: 0,
    conflict: 0,
    denied: 0,
    failed: 0,
    cancelled: 0,
  };
  for (const row of rows.rows)
    if (Object.hasOwn(counts, row.state)) {
      const totals = counts as unknown as Record<string, number>;
      totals[row.state] = (totals[row.state] ?? 0) + row.n;
    }
  const stopReason = rows.rows.find(
    (row) => row.reason === 'authority_lost' || row.reason === 'cancel_requested' || row.reason === 'execution_expired',
  )?.reason;
  const reconcilingReason = rows.rows.find((row) => row.state === 'reconciling')?.reason ?? null;
  const cancelled =
    operation.phase === 'completed' && (counts.pending > 0 || counts.reconciling > 0 || counts.cancelled > 0);
  return {
    operation: {
      id: key.operationId,
      route: key.route,
      action: operation.request.action,
      selectionKind: operation.request.selection.kind,
      state: operation.request.action === 'set_status' ? operation.request.state : null,
      collectionId: 'collectionId' in operation.request ? operation.request.collectionId : null,
      ...('collectionId' in operation.request && { destinationVisibility: operation.request.destinationVisibility }),
      selectionSource: source,
      phase:
        counts.reconciling > 0
          ? 'reconciling'
          : cancelled && stopReason === 'execution_expired'
            ? 'expired'
            : stopReason === 'authority_lost'
              ? 'stopped'
              : cancelled
                ? 'cancelled'
                : operation.phase === 'completed' && counts.conflict + counts.denied + counts.failed > 0
                  ? 'completed_with_errors'
                  : operation.phase,
      selectionComplete: true,
      occurrencesComplete: true,
      cancelRequested: cancelled,
      counts,
      summary:
        counts.pending + counts.reconciling === 0 && operation.phase !== 'preview'
          ? {
              changed: counts.applied,
              unchanged: counts.no_effect,
              failed: counts.conflict + counts.denied + counts.failed + counts.cancelled,
            }
          : null,
      admittedAt: header.admittedAt,
      targetBoundAt: header.admittedAt,
      expiresAt: operation.expiresAt,
      resultsExpireAt: operation.resultsExpireAt,
      finishedAt: null,
      reason:
        reconcilingReason ??
        (stopReason === 'authority_lost' || stopReason === 'execution_expired' || stopReason === 'cancel_requested'
          ? stopReason
          : cancelled
            ? 'cancel_requested'
            : null),
    },
  };
}

export function createCollectionBulkOperations(deps: CollectionBulkDependencies) {
  const { pool, access, clock, tokens } = deps;
  const runner = createLibraryCommandRunner({ pool, access, clock });
  // A receipt can outlive its public operation. Exact retries skip the fresh body,
  // so enforce the same disclosure cutoff before returning the original view.
  function retained<T extends CommandOutcome<OperationResult>>(result: T): T {
    if (result.replayed && !(Date.parse(result.value?.operation?.resultsExpireAt) > clock().getTime()))
      throw new LibraryNotFoundError();
    return result;
  }
  async function read<T>(
    actor: Actor,
    operationId: string,
    body: (tx: CommandTransaction, key: CollectionBulkKey, operation: CollectionBulkOperation) => Promise<T>,
    observed?: CollectionBulkOperation,
  ) {
    const owner = bulkOwner(actor, 'library_entry:list'),
      key = bulkKey(owner, operationId);
    await admitGroup({
      pool,
      access: () => access,
      actor: owner,
      group: 'personal_library',
      clientAction: 'library_entry:list',
      deadline: deadlineFor(5000),
      clock,
    });
    const extra =
      observed && owner.clientId === PERSONAL_AGENT_CLIENT_ID
        ? await preparePairedBulkDisclosure(deps, owner, observed.request, deadlineFor(5000))
        : [];
    const check = await accessCheck(
      access,
      owner,
      'library_entry:list',
      { route: key.route, id: owner.accountId },
      { pool, deadline: deadlineFor(5000) },
    );
    return withConnection(pool, async (tx) => {
      await tx.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const time = await mintReadTime(tx, clock);
      try {
        const current = await readAccount(tx, key.route, key.accountId);
        if (
          !current ||
          current.kind !== 'actor' ||
          current.state !== 'active' ||
          current.fenced ||
          current.minimumAuthnEpoch > BigInt(owner.authnEpoch) ||
          !(await check(tx, time))
        )
          throw new GrantDeniedError();
        for (const allowed of extra) if (!(await allowed(tx, time))) throw new GrantDeniedError();
        const operation = await readCollectionBulk(tx, key);
        if (!operation || !(Date.parse(operation.resultsExpireAt) > Date.parse(authoritativeTimeValue(time))))
          throw new LibraryNotFoundError();
        if (
          observed &&
          (operation.sourceDigest !== observed.sourceDigest || !isDeepStrictEqual(operation.request, observed.request))
        )
          throw new GrantDeniedError();
        const result = await body(tx, key, operation);
        await tx.query('COMMIT');
        return result;
      } catch (error) {
        await tx.query('ROLLBACK');
        throw error;
      } finally {
        releaseOperationalTime(time);
      }
    });
  }
  return {
    async preview(actor: Actor, input: BulkAdmission, requestKey: string) {
      const querySelection = input.selection.kind === 'query' ? input.selection : null;
      if (querySelection) {
        if (Buffer.byteLength(JSON.stringify(input)) > BULK_ADMISSION_BODY_BYTES)
          throw new RangeError('Bulk command exceeds 64 KiB');
        if (!validator().Check(input)) throw new TypeError('Invalid bulk selection');
      }
      const parsed: BulkAdmission = querySelection
        ? {
            ...input,
            ...(input.action === 'add_to_collection' || input.action === 'remove_from_collection'
              ? { collectionId: input.collectionId.toLowerCase() }
              : {}),
            selection: { ...querySelection, sourceId: querySelection.sourceId.toLowerCase() },
          }
        : input.action === 'remove_from_library'
          ? explicitLibraryRemoval(input)
          : input.action === 'add_to_collection'
            ? explicitCollectionBulkAdd(input)
            : input.action === 'remove_from_collection'
              ? explicitCollectionOccurrenceRemoval(input)
              : explicitBulkStatus(input);
      const action = parsed.action === 'remove_from_library' ? 'library_entry:delete' : 'library_entry:update';
      const owner = bulkOwner(actor, action);
      const route = requireRoute(owner.accountId),
        operationId = newId(route);
      const requestDigest = bulkHash([principalCommandIdentity(owner), BULK_PREVIEW_COMMAND, input]);
      return runner.ownAccountPrepared(
        owner,
        {
          action,
          kind: BULK_PREVIEW_COMMAND,
          requestKey,
          input,
          async prepare(attempt) {
            const context = commandAccessContext({ pool, deadline: deadlineFor(5000) }, attempt);
            await admitEntryAttempt(deps, owner, action, attempt, context.deadline);
            const capture = await captureDurableInitiator(context, owner);
            const captured = querySelection
              ? deps.reads
                ? await captureCollectionBulkSource(deps.reads, owner, querySelection, context.deadline)
                : (() => {
                    throw new ProblemError('dependency_unavailable');
                  })()
              : null;
            const materialized: BulkAdmission = captured
              ? {
                  ...parsed,
                  selection: { kind: 'explicit', targets: captured.subjects },
                }
              : parsed;
            const executable: BulkAdmission =
              captured && parsed.action === 'remove_from_collection'
                ? parsed
                : captured
                  ? parsed.action === 'remove_from_library'
                    ? explicitLibraryRemoval(materialized, { allowEmptyQueryCapture: true })
                    : parsed.action === 'add_to_collection'
                      ? explicitCollectionBulkAdd(materialized, { allowEmptyQueryCapture: true })
                      : explicitBulkStatus(materialized, { allowEmptyQueryCapture: true })
                  : parsed;
            const base = { capture, selectionSource: captured?.source ?? null };
            if (executable.action === 'remove_from_collection') {
              const input = executable;
              try {
                const destination = captured
                  ? await captureCollectionBulkOccurrencesForSubjects(
                      deps,
                      owner,
                      executable.collectionId,
                      captured.subjects.map(({ subjectId }) => subjectId),
                      attempt,
                      context.deadline,
                      captured.source.id === executable.collectionId ? captured.source.revision : undefined,
                    )
                  : await captureCollectionBulkOccurrences(
                      deps,
                      owner,
                      explicitCollectionOccurrenceRemoval(executable),
                      attempt,
                      context.deadline,
                    );
                return { ...base, kind: 'remove_from_collection' as const, input, ...destination };
              } catch (error) {
                return {
                  ...base,
                  kind: 'remove_from_collection' as const,
                  input,
                  targets: [] as CollectionBulkTarget[],
                  error,
                };
              }
            }
            if (executable.action === 'remove_from_library') {
              if (executable.selection.kind !== 'explicit') throw new ProblemError('dependency_unavailable');
              const input = explicitLibraryRemoval(executable);
              try {
                const resolved = await resolveLibraryRemovalSubjects(deps, owner, input, attempt.time, context);
                return { ...base, kind: 'remove_from_library' as const, input, resolved };
              } catch (error) {
                return {
                  ...base,
                  kind: 'remove_from_library' as const,
                  input,
                  resolved: [] as { subjectId: string; requestedSubjectId: string | null }[],
                  error,
                };
              }
            }
            if (executable.action === 'add_to_collection') {
              if (executable.selection.kind !== 'explicit') throw new ProblemError('dependency_unavailable');
              const input = explicitCollectionBulkAdd(executable);
              try {
                const destination = await prepareCollectionBulkAddAdmission(deps, owner, input, attempt.time, context);
                return { ...base, kind: 'add_to_collection' as const, input, ...destination };
              } catch (error) {
                return {
                  ...base,
                  kind: 'add_to_collection' as const,
                  input,
                  resolved: [] as { subjectId: string; requestedSubjectId: string | null }[],
                  error,
                };
              }
            }
            const resolved: { subjectId: string; requestedSubjectId: string | null }[] = [];
            const seen = new Set<string>();
            try {
              if (executable.selection.kind !== 'explicit') throw new ProblemError('dependency_unavailable');
              for (const target of executable.selection.targets) {
                const subject = await resolveSubject(deps, owner, target.subjectId, attempt.time, context);
                if (!subject) throw new LibraryNotFoundError();
                if (!seen.has(subject.subjectId)) {
                  seen.add(subject.subjectId);
                  resolved.push(subject);
                }
              }
            } catch (error) {
              return {
                ...base,
                kind: 'set_status' as const,
                input: explicitBulkStatus(executable),
                resolved,
                error,
              };
            }
            return { ...base, kind: 'set_status' as const, input: explicitBulkStatus(executable), resolved };
          },
        },
        async (tx, command, prepared) => {
          if ('error' in prepared) throw prepared.error;
          const targets: CollectionBulkTarget[] = await (async () => {
            switch (prepared.kind) {
              case 'remove_from_collection':
                return prepared.targets;
              case 'remove_from_library': {
                const targets = await captureLibraryRemovalTargets(tx, owner, prepared.resolved);
                const expected = prepared.input.selection.expectedEntriesDigest;
                if (expected !== undefined) {
                  // Compare in the manifest transaction. A replacement or redirect cannot become a reviewed row.
                  const entries = targets.map((target) => {
                    if (target.kind !== 'subject' || target.expected.kind !== 'present')
                      throw new ProblemError('conflict');
                    return [target.subjectId, target.expected.revision, target.expected.incarnation];
                  });
                  if (entries.length !== prepared.input.selection.targets.length || bulkHash(entries) !== expected)
                    throw new ProblemError('conflict');
                }
                return targets;
              }
              case 'add_to_collection':
                return captureCollectionBulkAddTargets(
                  tx,
                  route,
                  owner.accountId,
                  prepared.input.collectionId,
                  prepared.resolved,
                );
              case 'set_status': {
                const rows = await tx.query<{ subjectId: string; incarnation: string | null; revision: number }>(
                  `SELECT subject_id AS "subjectId",incarnation_id AS incarnation,revision FROM library.entry
                  WHERE route=$1 AND account_id=$2 AND subject_id=ANY($3::uuid[]) ORDER BY subject_id`,
                  [route, owner.accountId, prepared.resolved.map((subject) => subject.subjectId)],
                );
                const entries = new Map(rows.rows.map((entry) => [entry.subjectId, entry]));
                return prepared.resolved.map((subject): CollectionBulkTarget => {
                  const entry = entries.get(subject.subjectId);
                  if (entry && !entry.incarnation) throw new ProblemError('dependency_unavailable');
                  return {
                    kind: 'subject',
                    ...subject,
                    expected: entry
                      ? {
                          kind: 'present',
                          incarnation: entry.incarnation!,
                          admissionSequence: '0',
                          revision: entry.revision,
                        }
                      : { kind: 'absent', slotGeneration: '0' },
                  };
                });
              }
            }
          })();
          const selection: CollectionBulkIntent['selection'] = prepared.selectionSource
            ? {
                kind: 'query',
                sourceId: prepared.selectionSource.id,
                ...(prepared.selectionSource.filter === null ? {} : { filter: prepared.selectionSource.filter }),
                ...(prepared.selectionSource.sort === null ? {} : { sort: prepared.selectionSource.sort }),
                capture: prepared.selectionSource,
              }
            : {
                kind:
                  prepared.input.action === 'remove_from_collection' && prepared.input.selection.kind === 'occurrences'
                    ? 'occurrences'
                    : 'explicit',
              };
          const request: CollectionBulkIntent =
            prepared.kind === 'set_status'
              ? { action: prepared.kind, state: prepared.input.state, selection }
              : prepared.kind === 'add_to_collection' || prepared.kind === 'remove_from_collection'
                ? {
                    action: prepared.kind,
                    collectionId: prepared.input.collectionId,
                    destinationVisibility: prepared.destinationVisibility,
                    selection,
                  }
                : { action: prepared.kind, selection };
          const operation = { route, id: operationId, kind: BULK_PREVIEW_COMMAND, sourceId: operationId };
          const record: DurableInitiatorRecord = {
            operation,
            actor: structuredClone(owner),
            initiatorAccountId: owner.accountId,
            recordedTransactionId: command.transactionId,
            ...prepared.capture,
            sourceDigest: bulkHash({
              operation,
              accountId: owner.accountId,
              request,
              targets: targets.map((target, ordinal) => ({ ...target, operationId, ordinal: String(ordinal) })),
            }),
            creation: {
              commandKind: BULK_PREVIEW_COMMAND,
              idempotencyKey: requestKey,
              requestDigest,
              target: { route, id: owner.accountId },
            },
          };
          const receipt = currentCommandReceipt(tx);
          const key = { route, accountId: owner.accountId, operationId };
          await previewCollectionBulk(tx, {
            ...key,
            request,
            targets,
            initiator: record,
            creationReceipt: {
              partition: partitionOf(route),
              principalKind: 'account',
              principalId: owner.accountId,
              commandKind: BULK_PREVIEW_COMMAND,
              key: receipt.storageKey,
              digest: requestDigest,
            },
            transactionId: command.transactionId,
            now: authoritativeTimeValue(command.time),
          });
          return {
            value: { ...(await collectionBulkView(tx, key)), durableInitiator: durableInitiatorCommitment(record) },
            events: [{ type: BULK_CHANGED_EVENT, subject: owner.accountId, data: { operationId } }],
          };
        },
      ).then(retained);
    },
    async get(actor: Actor, operationId: string) {
      const observed =
        actor.kind === 'account' && actor.clientId === PERSONAL_AGENT_CLIENT_ID
          ? await read(actor, operationId, async (_tx, _key, operation) => operation)
          : undefined;
      return read(actor, operationId, collectionBulkView, observed);
    },
    async outcomes(actor: Actor, operationId: string, query: OutcomeQuery) {
      const result = await read(actor, operationId, async (tx, key, operation) => {
        const binding = { operation: 'library.bulk.outcomes', parameters: { ...key, state: query.state ?? null } };
        let after: string | null = null;
        if (query.cursor !== undefined) {
          if (query.cursor.length > 4096) throw new TypeError('Invalid bulk cursor');
          const cursor = decodeCursor(tokens, binding, query.cursor);
          if (
            !cursor.ok ||
            cursor.epoch !== 1 ||
            cursor.after.length !== 1 ||
            typeof cursor.after[0] !== 'string' ||
            !/^(0|[1-9][0-9]*)$/.test(cursor.after[0]) ||
            Number(cursor.after[0]) >= 1000
          )
            throw new TypeError('Invalid bulk cursor');
          after = cursor.after[0];
        }
        const page = await pageBulkOutcomes(tx, {
          ...key,
          after,
          limit: query.limit ?? 20,
          state: query.state ?? null,
          operation,
        });
        return {
          outcomes: page.outcomes,
          next: page.nextAfter === null ? null : encodeCursor(tokens, binding, { epoch: 1, after: [page.nextAfter] }),
          operation,
        };
      });
      // Release the source snapshot before checking foreign resource homes. A page is
      // disclosed only while every returned target and the operation remain readable.
      const resources = result.outcomes
        .filter((outcome) => outcome.subjectId === null)
        .map((outcome) => outcome.target);
      if (resources.length) {
        const readable = await readableMemberTargets(deps, actor, resources, deadlineFor(5000));
        if (readable.length !== resources.length || !readable.every(Boolean)) throw new GrantDeniedError();
      }
      for (const outcome of result.outcomes) {
        if (outcome.subjectId === null) continue;
        const subject = await resolveSubject(deps, actor, outcome.subjectId);
        if (!subject || subject.subjectId !== outcome.subjectId) throw new GrantDeniedError();
      }
      if (
        'collectionId' in result.operation.request &&
        actor.kind === 'account' &&
        actor.clientId !== PERSONAL_AGENT_CLIENT_ID
      ) {
        bulkOwner(actor, 'collection:read');
        await createCollectionReads(deps).readCollection(actor, result.operation.request.collectionId);
      }
      return read(actor, operationId, async () => ({ outcomes: result.outcomes, next: result.next }), result.operation);
    },
    async confirm(actor: Actor, operationId: string, requestKey: string) {
      const owner = bulkOwner(actor, 'library_entry:update'),
        key = bulkKey(owner, operationId);
      return runner.ownAccountPrepared(
        owner,
        {
          action: 'library_entry:update',
          kind: 'library.collectionBulk.confirm',
          requestKey,
          input: { operationId },
          prepare: (attempt) => admitEntryAttempt(deps, owner, 'library_entry:update', attempt, deadlineFor(5000)),
        },
        async (tx, command) => {
          const operation = await readCollectionBulk(tx, key);
          if (!operation || !(Date.parse(operation.resultsExpireAt) > Date.parse(authoritativeTimeValue(command.time))))
            throw new LibraryNotFoundError();
          if (
            operation.phase === 'preview' &&
            Date.parse(operation.expiresAt) <= Date.parse(authoritativeTimeValue(command.time))
          )
            throw new TypeError('Bulk preview expired; preview again');
          // Confirm only the captured audience. No command or retry may rebind an operation to a new one.
          const request = operation.request;
          if (
            operation.phase === 'preview' &&
            (request.action === 'add_to_collection' || request.action === 'remove_from_collection') &&
            !isBulkVisibility(request.destinationVisibility)
          )
            throw new ProblemError('conflict');
          const changed = await confirmCollectionBulk(tx, { ...key, now: authoritativeTimeValue(command.time) });
          const value = await collectionBulkView(tx, key);
          return changed
            ? { value, events: [{ type: BULK_CONFIRMED_EVENT, subject: owner.accountId, data: { operationId } }] }
            : noEffect(value);
        },
      ).then(retained);
    },
    async cancel(actor: Actor, operationId: string, requestKey: string) {
      const owner = bulkOwner(actor, 'library_entry:update'),
        key = bulkKey(owner, operationId);
      return runner.ownAccountPrepared(
        owner,
        {
          action: 'library_entry:update',
          kind: 'library.collectionBulk.cancel',
          requestKey,
          input: { operationId },
          prepare: (attempt) => admitEntryAttempt(deps, owner, 'library_entry:update', attempt, deadlineFor(5000)),
        },
        async (tx, command) => {
          const operation = await readCollectionBulk(tx, key);
          if (!operation || !(Date.parse(operation.resultsExpireAt) > Date.parse(authoritativeTimeValue(command.time))))
            throw new LibraryNotFoundError();
          // This is the same root lock as target effects. Completed-with-pending is a durable stop marker.
          const changed = await tx.query(
            `UPDATE library.bulk_operation SET phase='completed' WHERE route=$1 AND operation_id=$2
            AND account_id=$3 AND phase IN ('preview','applying') RETURNING operation_id`,
            [key.route, operationId, key.accountId],
          );
          const value = await collectionBulkView(tx, key);
          return changed.rowCount
            ? { value, events: [{ type: BULK_CONFIRMED_EVENT, subject: owner.accountId, data: { operationId } }] }
            : noEffect(value);
        },
      ).then(retained);
    },
  };
}

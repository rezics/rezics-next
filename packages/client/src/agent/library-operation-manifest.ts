import { isCatalogueTarget, isCollectionTarget } from '@rezics/operations/resource';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { Kernel } from '../index.ts';
import { closed, id, result, type AgentContext } from './runtime.ts';
import {
  checkPage,
  cursor,
  initialRevision,
  invalid,
  readCollection,
  requireOperation,
  reviewAgain,
  revision,
  visibility,
} from './collection-common.ts';

type Routes = Kernel['~Routes']['v1']['libraryOperations'];
type Native = Routes[':operationId'];
export type Admission = Routes['post']['body'];
export type Operation = Native['get']['response'][200]['operation'];
type OutcomePage = Native['outcomes']['get']['response'][200];
type Outcome = OutcomePage['outcomes'][number];

export const maxTargets = 1000;
const pageSize = 20;
const phases = [
  'preview',
  'queued',
  'discovering',
  'expanding',
  'applying',
  'reconciling',
  'completed',
  'completed_with_errors',
  'cancelled',
  'stopped',
  'expired',
] as const;
const states = ['pending', 'reconciling', 'applied', 'no_effect', 'conflict', 'denied', 'failed', 'cancelled'] as const;
const failures = ['conflict', 'denied', 'failed', 'cancelled'] as const;
const actions = ['set_status', 'add_to_collection', 'remove_from_collection', 'remove_from_library'] as const;
const kinds = ['explicit', 'occurrences', 'query'] as const;
export const stateId = t.String({ pattern: '^[a-z][a-z0-9_.-]{0,63}$' });
const digest = t.String({ pattern: '^[a-f0-9]{64}$' });
const count = t.Integer({ minimum: 0, maximum: maxTargets });
export const outcomeSelection = t.Object(
  {
    operationId: id,
    cursor: t.Optional(cursor),
    limit: t.Optional(t.Integer({ minimum: 1, maximum: pageSize })),
    state: t.Optional(t.Enum(states)),
  },
  closed,
);
const exclusions = t.Array(id, { minItems: 1, maxItems: maxTargets, uniqueItems: true });
export const revise = t.Union([
  t.Object({ keepTargets: t.Literal(true) }, closed),
  t.Object({ excludeMemberIds: exclusions }, closed),
  t.Object({ excludeSubjectIds: exclusions }, closed),
  t.Object(
    { retryStates: t.Array(t.Enum(failures), { minItems: 1, maxItems: failures.length, uniqueItems: true }) },
    closed,
  ),
]);

// Native identity fixes the manifest, including exact IDs when the selection has no source digest.
// The destination audience is sealed by the operation. The observed parent revision is review context.
export const review = t.Object(
  {
    operationId: id,
    action: t.Enum(actions),
    selectionKind: t.Enum(kinds),
    targets: count,
    mayAffectPublicEntries: t.Optional(t.Literal(true)),
    state: t.Union([stateId, t.Null()]),
    sourceDigest: t.Union([digest, t.Null()]),
    destination: t.Union([t.Null(), t.Object({ collectionId: id, revision, visibility }, closed)]),
  },
  closed,
);

export function validOperation(op: Operation, operationId: string): boolean {
  if (
    !op ||
    !Value.Check(id, op.id) ||
    op.id !== operationId ||
    !actions.includes(op.action) ||
    !kinds.includes(op.selectionKind) ||
    !phases.includes(op.phase) ||
    op.selectionComplete !== true ||
    op.occurrencesComplete !== true ||
    typeof op.cancelRequested !== 'boolean' ||
    !Value.Check(count, op.counts?.targets) ||
    !states.every((key) => Value.Check(count, op.counts[key])) ||
    states.reduce((total, key) => total + op.counts[key], 0) !== op.counts.targets
  )
    return false;
  if (op.action === 'set_status' ? !Value.Check(stateId, op.state) : op.state !== null) return false;
  const collection = op.action === 'add_to_collection' || op.action === 'remove_from_collection';
  if (
    collection
      ? !Value.Check(id, op.collectionId) || !Value.Check(visibility, op.destinationVisibility)
      : op.collectionId !== null || op.destinationVisibility !== undefined
  )
    return false;
  if (op.action === 'remove_from_collection' && op.counts.capturedOccurrences !== op.counts.targets) return false;
  if (op.selectionKind === 'query') {
    const source = op.selectionSource;
    return (
      !!source &&
      Value.Check(id, source.id) &&
      Value.Check(initialRevision, source.revision) &&
      Value.Check(digest, source.sourceDigest) &&
      source.sort === 'id' &&
      Value.Check(visibility, source.exposure) &&
      (source.membershipKind === 'curated' || source.membershipKind === 'dynamic') &&
      Number.isSafeInteger(source.scannedCandidates) &&
      source.scannedCandidates >= 0 &&
      source.scannedCandidates <= 10_000 &&
      Value.Check(count, source.selectedSubjects) &&
      source.selectedSubjects === op.counts.selectedSubjects &&
      source.scannedCandidates === op.counts.scannedCandidates &&
      (source.filter === null || typeof source.filter === 'string')
    );
  }
  return (
    op.selectionSource === null && (op.action === 'remove_from_collection') === (op.selectionKind === 'occurrences')
  );
}

export async function getOperation(context: AgentContext, operationId: string) {
  requireOperation(context, 'library_operation.get');
  const { operation } = result(await context.kernel().libraryOperations({ operationId }).get());
  if (!validOperation(operation, operationId))
    reviewAgain('Invalid operation identity, destination visibility, counts or selection.');
  return operation;
}

export async function destinationOf(context: AgentContext, collectionId: string) {
  const list = await readCollection(context, collectionId);
  if (list.membershipKind !== 'curated' || !Value.Check(revision, list.revision))
    reviewAgain('Choose an active curated Collection.');
  return { collectionId, revision: list.revision, visibility: list.visibility };
}

type Destination = Static<typeof review>['destination'];

export function sameDestination(operation: Operation, destination: Destination) {
  return (
    operation.collectionId === (destination?.collectionId ?? null) &&
    operation.destinationVisibility === destination?.visibility
  );
}

export function reviewResult(operation: Operation, destination: Destination) {
  if (!sameDestination(operation, destination))
    return {
      operation,
      review: null,
      destinationChanged: true,
      observedDestination: destination,
      recovery: {
        code: 'destination_changed',
        next: 'review_state',
        message:
          'Review the destination again. Use library_operation_repreview with keepTargets:true to keep the exact selection.',
      },
    };
  return { operation, review: reviewOf(operation, destination) };
}

export function reviewOf(op: Operation, destination: Destination) {
  return {
    operationId: op.id,
    action: op.action,
    selectionKind: op.selectionKind,
    targets: op.counts.targets,
    state: op.state,
    sourceDigest: op.selectionSource?.sourceDigest ?? null,
    destination,
    ...(!op.collectionId && op.counts.targets > 0 && { mayAffectPublicEntries: true as const }),
  };
}

function validateRow(row: Outcome, operation: Operation) {
  const member = operation.action === 'remove_from_collection';
  const personal = operation.action === 'remove_from_library';
  if (
    !row ||
    !states.includes(row.state) ||
    !isCollectionTarget(row.target) ||
    (member ? !Value.Check(id, row.memberId) : row.memberId !== null) ||
    (!member && !isCatalogueTarget(row.target)) ||
    row.subjectId !== (isCatalogueTarget(row.target) ? row.target.id : null)
  )
    reviewAgain('Invalid target identity on the operation page.');
  const evidence = row.deletion ?? row.memberDeletion;
  if (
    evidence &&
    (row.state !== 'applied' ||
      row.reason !== null ||
      row.resultingMemberId !== null ||
      !Value.Check(id, evidence.deletionId) ||
      !Value.Check(revision, evidence.revision) ||
      (row.deletion && (!personal || row.memberDeletion || !Number.isFinite(Date.parse(row.deletion.restoreUntil)))) ||
      (row.memberDeletion && (!member || !Number.isFinite(Date.parse(row.memberDeletion.purgeAfter)))))
  )
    reviewAgain('Invalid deletion evidence. Read the original operation again.');
}

export async function outcomePage(
  context: AgentContext,
  operation: Operation,
  query: Native['outcomes']['get']['query'],
) {
  requireOperation(context, 'library_operation.outcomes');
  const data = result(await context.kernel().libraryOperations({ operationId: operation.id }).outcomes.get({ query }));
  checkPage(data.outcomes, data.next, query);
  let previous = -1;
  for (const row of data.outcomes) {
    validateRow(row, operation);
    const n = Number(row.ordinal);
    if (
      !Number.isSafeInteger(n) ||
      n <= previous ||
      n >= operation.counts.targets ||
      String(n) !== row.ordinal ||
      (query.state && row.state !== query.state)
    )
      reviewAgain('Unexpected target ordinal or outcome state.');
    previous = n;
  }
  return data;
}

/** Only the sealed manifest can supply exclusions. Never re-evaluate a source, even on retry.
 * The native unfiltered seek returns twenty effects per page with contiguous zero-based ordinals.
 * Discard a partial walk on failure. A replay starts from the same retained operation.
 */
export async function replacement(
  context: AgentContext,
  operation: Operation,
  selection: Static<typeof revise>,
): Promise<Admission> {
  const member = operation.action === 'remove_from_collection';
  const retry = 'retryStates' in selection;
  if (retry) {
    if (
      !operation.summary ||
      operation.counts.pending ||
      operation.counts.reconciling ||
      !['completed_with_errors', 'cancelled', 'expired', 'stopped'].includes(operation.phase)
    )
      reviewAgain('Wait for terminal outcomes before requesting a retry preview.');
  } else {
    if (operation.phase !== 'preview' || operation.cancelRequested)
      reviewAgain('Replacing a selection requires an unconfirmed preview.');
    if ('keepTargets' in selection) {
      if (!operation.collectionId) invalid('Only a Collection preview has a destination audience.');
    } else if (member !== 'excludeMemberIds' in selection)
      invalid('Exclude member IDs for occurrence removals and exact Subject IDs for the other actions.');
  }
  const exclude = new Set(
    retry || 'keepTargets' in selection
      ? []
      : 'excludeMemberIds' in selection
        ? selection.excludeMemberIds
        : selection.excludeSubjectIds,
  );
  const seen = new Set<string>();
  const keep: string[] = [];
  const remaining = { ...operation.counts };
  let cursor: string | null = null;
  for (let index = 0; index < maxTargets / pageSize; index++) {
    const page: OutcomePage = await outcomePage(context, operation, {
      limit: pageSize,
      ...(cursor !== null && { cursor }),
    });
    for (const row of page.outcomes) {
      const key = member ? row.memberId : row.subjectId;
      remaining[row.state]--;
      if (
        !key ||
        seen.has(key) ||
        row.ordinal !== String(seen.size) ||
        (!retry && row.state !== 'pending') ||
        remaining[row.state] < 0
      )
        reviewAgain('The operation changed or a target is missing. Review the original operation.');
      seen.add(key);
      if (retry ? selection.retryStates.some((state) => row.state === state) : !exclude.delete(key)) keep.push(key);
    }
    cursor = page.next;
    if (!cursor) break;
  }
  if (cursor !== null || seen.size !== operation.counts.targets)
    reviewAgain('Incomplete operation. No replacement preview was sent.');
  if (exclude.size) invalid('A requested exclusion is outside the reviewed operation.');
  if (!keep.length) invalid('No targets remain. Do not confirm the original operation.');
  const current = await getOperation(context, operation.id);
  if (
    current.phase !== operation.phase ||
    current.cancelRequested !== operation.cancelRequested ||
    !Value.Equal(reviewOf(current, null), reviewOf(operation, null)) ||
    current.collectionId !== operation.collectionId ||
    current.destinationVisibility !== operation.destinationVisibility ||
    !Value.Equal(current.counts, operation.counts)
  )
    reviewAgain('The original operation changed during review.');
  const explicit = { kind: 'explicit' as const, targets: keep.map((subjectId) => ({ subjectId })) };
  switch (operation.action) {
    case 'set_status':
      return { action: operation.action, state: operation.state!, selection: explicit };
    case 'remove_from_library':
      return { action: operation.action, selection: explicit };
    case 'add_to_collection':
      return { action: operation.action, collectionId: operation.collectionId!, selection: explicit };
    case 'remove_from_collection':
      return {
        action: operation.action,
        collectionId: operation.collectionId!,
        selection: { kind: 'occurrences', memberIds: keep },
      };
  }
}

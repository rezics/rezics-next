import type { Release } from '@rezics/definitions';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { closed, command, id, result, tool, type AgentContext } from './runtime.ts';
import {
  audience,
  condition,
  deletion,
  filter,
  invalid,
  preparing,
  requireGrant,
  reviewAgain,
  reviewed,
  uncertain,
} from './collection-common.ts';
import {
  destinationOf,
  getOperation,
  maxTargets,
  outcomePage,
  outcomeSelection,
  replacement,
  review,
  reviewOf,
  reviewResult,
  revise,
  sameDestination,
  stateId,
  validOperation,
  type Admission,
  type Operation,
} from './library-operation-manifest.ts';

const explicit = t.Object(
  {
    kind: t.Literal('explicit'),
    targets: t.Array(t.Object({ subjectId: id }, closed), { minItems: 1, maxItems: maxTargets }),
  },
  closed,
);
const occurrences = t.Object(
  {
    kind: t.Literal('occurrences'),
    memberIds: t.Array(id, { minItems: 1, maxItems: maxTargets, uniqueItems: true }),
  },
  closed,
);
const source = { kind: t.Literal('query'), sourceId: id, sort: t.Optional(t.Literal('id')) };
const query = t.Union([t.Object({ ...source, filter }, closed), t.Object({ ...source, all: t.Literal(true) }, closed)]);
const subjects = t.Union([explicit, query]);
const change = t.Union([
  t.Object({ action: t.Literal('set_status'), state: stateId, selection: subjects }, closed),
  t.Object({ action: t.Literal('add_to_collection'), collectionId: id, selection: subjects }, closed),
  t.Object({ action: t.Literal('remove_from_library'), selection: subjects }, closed),
  t.Object(
    { action: t.Literal('remove_from_collection'), collectionId: id, selection: t.Union([occurrences, query]) },
    closed,
  ),
]);

function admission(change: Static<typeof change>): Admission {
  const input = change.selection;
  if (input.kind === 'query') {
    const selection = {
      kind: 'query' as const,
      sourceId: input.sourceId,
      sort: 'id' as const,
      ...('filter' in input && { filter: JSON.stringify(condition(input.filter)) }),
    };
    return { ...change, selection };
  }
  if (change.action === 'remove_from_collection') {
    if (input.kind !== 'occurrences') invalid('Select exact member IDs.');
    return { ...change, selection: input };
  }
  if (input.kind !== 'explicit') invalid('Choose exact Subject IDs.');
  return { ...change, selection: input };
}

function matchesPreview(op: Operation, body: Admission) {
  if (
    op.phase !== 'preview' ||
    op.counts.pending !== op.counts.targets ||
    op.selectionKind !== body.selection.kind ||
    op.action !== body.action ||
    op.state !== ('state' in body ? body.state : null) ||
    op.collectionId !== ('collectionId' in body ? body.collectionId : null)
  )
    return false;
  const selection = body.selection;
  if (selection.kind === 'occurrences') return op.counts.targets === selection.memberIds.length;
  if (selection.kind === 'explicit') return op.counts.targets >= 1 && op.counts.targets <= selection.targets.length;
  const source = op.selectionSource;
  if (!source || source.id !== selection.sourceId || source.sort !== 'id') return false;
  if (selection.filter === undefined) return source.filter === null;
  try {
    return source.filter !== null && Value.Equal(JSON.parse(source.filter), JSON.parse(selection.filter));
  } catch {
    return false;
  }
}

async function preview(context: AgentContext, body: Admission, key: string) {
  if (new TextEncoder().encode(JSON.stringify(body)).length > 64 * 1024)
    invalid('The native command exceeds 64 KiB. Narrow the selection explicitly.');
  const destination = 'collectionId' in body ? await destinationOf(context, body.collectionId) : null;
  const response = await context.kernel().libraryOperations.post(body, command(key));
  const data = result<NonNullable<typeof response.data>>(response);
  if (response.status === 202 && 'preparing' in data && data.preparing === true)
    return preparing(response.response.headers);
  if (
    response.status !== 201 ||
    !('operation' in data) ||
    !data.operation ||
    !validOperation(data.operation, data.operation.id) ||
    !matchesPreview(data.operation, body)
  )
    uncertain();
  return reviewResult(data.operation, destination);
}

const profiles = t.Object(
  {
    typeId: t.Optional(t.String({ minLength: 1, maxLength: 2048 })),
    releaseDigest: t.Optional(t.String({ pattern: '^sha256:[a-f0-9]{64}$' })),
    offset: t.Optional(t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
  },
  closed,
);

async function choices(context: AgentContext, { typeId, releaseDigest, offset = 0 }: Static<typeof profiles>) {
  if (offset && (!releaseDigest || typeId)) invalid('Continue the same release directory with its digest.');
  const definitions = context.kernel().definitions;
  const { digest } = result(await definitions.active.get());
  if (!/^sha256:[a-f0-9]{64}$/.test(digest) || (releaseDigest && digest !== releaseDigest))
    reviewAgain('The active definitions changed. Start again at the first profile.');
  const current = result(await definitions.releases({ digest }).get());
  const { types, libraryProfiles }: Partial<Release> = current.release;
  if (current.digest !== digest || !types || (typeId && !Object.hasOwn(types, typeId)))
    reviewAgain('The requested Type or release is unavailable.');
  const ids = typeId ? [typeId] : Object.keys(types).sort();
  const items = ids.slice(offset, offset + 20).flatMap((typeId) => {
    const profileId = types[typeId]?.library?.profileId;
    if (!profileId) return [];
    if (!libraryProfiles || !Object.hasOwn(libraryProfiles, profileId) || libraryProfiles[profileId]?.id !== profileId)
      reviewAgain('Missing Library profile in the active release.');
    const { entryStateSet } = libraryProfiles[profileId]!;
    return [{ typeId, profileId, entryStateSet: entryStateSet ?? null }];
  });
  return { releaseDigest: digest, items, nextOffset: offset + 20 < ids.length ? offset + 20 : null };
}

export function operationTools(context: AgentContext) {
  const endpoint = (operationId: string) => context.kernel().libraryOperations({ operationId });
  return [
    tool(
      'library_operation_states',
      'Find exact state IDs, roles and labels from the current Library profiles. Pick a Type or continue through every Type using releaseDigest and nextOffset as offset even when items is empty.',
      profiles,
      (input) => choices(context, input),
      { access: 'read', operations: ['definitions.read_active', 'definitions.read_release'] },
    ),
    tool(
      'library_operation_preview',
      'Freeze a private review without executing it. Use canonical Subject targets, exact memberIds for removal, or a complete query with filter or all:true. Query removal expands matching Subjects to every occurrence in the destination. Confirming nonempty status changes or personal removals requires publish because existing audiences can be public. Retry preparation with the same key and change. Review counts and outcomes before confirmation.',
      t.Object({ key: id, change }, closed),
      ({ key, change }) => preview(context, admission(change), key),
      {
        access: 'draft',
        operations: ['collection.get', 'library_operation.preview'],
        anyOf: ['library_operation.preview'],
      },
    ),
    tool(
      'library_operation_get',
      'Resume a private operation. Inspect phase, exact source and destination IDs, counts and both deadlines. For an unconfirmed operation request forReview to inspect the current destination and recover review. A changed destination returns review:null and needs a new preview.',
      t.Object({ operationId: id, forReview: t.Optional(t.Boolean()) }, closed),
      async ({ operationId, forReview }) => {
        const operation = await getOperation(context, operationId);
        if (!forReview || operation.phase !== 'preview') return { operation };
        const destination = operation.collectionId ? await destinationOf(context, operation.collectionId) : null;
        return reviewResult(operation, destination);
      },
      { access: 'private', operations: ['library_operation.get', 'collection.get'], anyOf: ['library_operation.get'] },
    ),
    tool(
      'library_operation_outcomes',
      'Read one page of the frozen review or current outcomes. Follow next even when empty. Retain ordinal, target, memberId, state and reason. Use only applied deletion or memberDeletion evidence for an explicit restore.',
      outcomeSelection,
      async ({ operationId, ...query }) => {
        const operation = await getOperation(context, operationId);
        const page = await outcomePage(context, operation, query);
        return { operation, ...page };
      },
      { access: 'private', operations: ['library_operation.get', 'library_operation.outcomes'] },
    ),
    tool(
      'library_operation_repreview',
      'Preview the same Collection targets under the current audience with keepTargets:true, exclude reviewed member or Subject IDs, or retry named terminal failures. Reads the complete original manifest in order, up to 1,000 targets. Leaves the old operation intact. Review the new ID and counts separately.',
      t.Object({ operationId: id, key: id, selection: revise }, closed),
      async ({ operationId, key, selection }) => {
        const original = await getOperation(context, operationId);
        const body = await replacement(context, original, selection);
        return { previousOperationId: operationId, ...(await preview(context, body, key)) };
      },
      {
        access: 'draft',
        operations: [
          'library_operation.get',
          'library_operation.outcomes',
          'collection.get',
          'library_operation.preview',
        ],
        anyOf: ['library_operation.preview'],
      },
    ),
    tool(
      'library_operation_confirm',
      'Only after approving this exact operation, audience and target count, pass its unchanged review and a new key. Removals also require discard access and removalConfirmed. Shared lists and reviews with mayAffectPublicEntries require publish access. Later destination visibility changes cause target conflicts. Inspect outcomes after dispatch.',
      t.Object({ ...reviewed, review, removalConfirmed: t.Optional(t.Literal(true)) }, closed),
      async ({ review, key, removalConfirmed }) => {
        const { operationId } = review;
        const operation = await getOperation(context, operationId);
        if (operation.action === 'remove_from_library' || operation.action === 'remove_from_collection') {
          requireGrant(context, 'discard');
          if (!removalConfirmed) invalid('Confirm the exact removal and native target count separately.');
        }
        if (
          !sameDestination(operation, review.destination) ||
          !Value.Equal(reviewOf(operation, review.destination), review)
        )
          reviewAgain('The selected operation does not match the approved review.');
        if (operation.phase !== 'preview') return { operation, dispatched: false };
        if (operation.cancelRequested || operation.counts.pending !== review.targets)
          reviewAgain('Check current progress before confirming.');
        // Native entry CAS preserves the previous audience. The manifest does not disclose it.
        if (review.mayAffectPublicEntries) requireGrant(context, 'publish');
        if (review.destination) {
          audience(context, review.destination.visibility);
          const current = await destinationOf(context, review.destination.collectionId);
          if (!sameDestination(operation, current) || current.revision < review.destination.revision)
            reviewAgain('The destination changed. Review its audience and preview the exact targets again.');
        }
        const receipt = result(await endpoint(operationId).$confirm.post({}, command(key)));
        if (
          !validOperation(receipt.operation, operationId) ||
          !sameDestination(receipt.operation, review.destination) ||
          !Value.Equal(reviewOf(receipt.operation, review.destination), review)
        )
          uncertain();
        return { ...receipt, dispatched: true };
      },
      {
        access: 'draft',
        operations: ['library_operation.get', 'collection.get', 'library_operation.confirm'],
        anyOf: ['library_operation.confirm'],
      },
      'replace',
    ),
    tool(
      'library_operation_cancel',
      'Confirm cancellation of one preview or remaining work. Completed effects stay in place. Read progress through reconciliation and inspect each result.',
      t.Object({ ...reviewed, operationId: id }, closed),
      async ({ operationId, key }) => {
        const receipt = result(await endpoint(operationId).$cancel.post({}, command(key)));
        if (!validOperation(receipt.operation, operationId)) uncertain();
        return receipt;
      },
      { access: 'draft', operations: ['library_operation.cancel'] },
      'replace',
    ),
    tool(
      'library_operation_restore_entry',
      'After a confirmed personal removal, restore one exact Subject using its applied deletion evidence. Restore can republish the original status. The original deletion revision and deadline still apply. For an occurrence use collection_member_restore.',
      t.Object({ ...reviewed, subjectId: id, ...deletion }, closed),
      async ({ subjectId, key, deletionId, revision }) => {
        const { libraryEntry } = result(
          await context.kernel().libraryEntries({ subjectId }).$restore.post({ deletionId, revision }, command(key)),
        );
        if (
          libraryEntry.subjectId !== subjectId ||
          libraryEntry.revision !== revision + 1 ||
          (libraryEntry.audience !== 'public' && libraryEntry.audience !== 'private')
        )
          uncertain();
        return { libraryEntry };
      },
      { access: 'publish', operations: ['library_entry.restore'] },
    ),
  ];
}

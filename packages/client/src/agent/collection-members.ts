import {
  COLLECTION_TARGET_FAMILIES,
  isCatalogueTarget,
  isCollectionTarget,
  sameResource,
  type CollectionMembership,
  type CollectionTarget,
} from '@rezics/operations/resource';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { AgentError, closed, command, id, language, result, tool, type AgentContext } from './runtime.ts';
import {
  audience,
  checkAudience,
  checkPage,
  condition,
  deletion,
  deletionReceipt,
  destination,
  filter,
  initialRevision,
  invalid,
  note,
  page,
  preparing,
  reviewAgain,
  reviewed,
  revision,
  targetList,
  uncertain,
  visibility,
} from './collection-common.ts';

const target = t.Union([
  t.Object({ family: t.Literal('subject'), id, subjectOwner: t.Literal('library') }, closed),
  t.Object({ family: t.Enum(COLLECTION_TARGET_FAMILIES), id }, closed),
]);
const after = t.Union([id, t.Null()], {
  description: 'Preceding member ID in the destination. Null puts the occurrence first. Omit for last where allowed.',
});
const member = { collectionId: id, memberId: id };
const edit = { ...targetList, memberId: id, revision, ...reviewed };
const editSize = Object.keys(edit).length + 1;
const batch = {
  ...targetList,
  revision,
  memberIds: t.Array(id, { minItems: 1, maxItems: 100, uniqueItems: true }),
  ...reviewed,
};
const guarded = (key: string, revision: number) => ({
  headers: { ...command(key).headers, 'if-match': JSON.stringify(String(revision)) },
});

function memberReceipt<T extends { member: CollectionMembership }>(
  response: { status: number; data: T | null; response: Response },
  collectionId: string,
  expected: { memberId?: string; target?: CollectionTarget; previous?: number },
) {
  const data = result(response);
  const row = data.member;
  if (
    !row ||
    !Value.Check(id, row.id) ||
    (expected.memberId && row.id !== expected.memberId) ||
    (expected.target && !sameResource(row.target, expected.target))
  )
    uncertain();
  const header = response.response.headers.get('Library-Collection-Revision');
  const value = Number(header);
  if (
    expected.previous !== undefined &&
    (!Value.Check(revision, value) || String(value) !== header || value <= expected.previous)
  )
    uncertain();
  return { collectionId, ...data, ...(expected.previous === undefined ? {} : { collectionRevision: value }) };
}

function checkIdentities(rows: readonly { id: string }[], ids: readonly string[]) {
  const returned = new Set(rows.map((row) => row.id));
  if (rows.length !== ids.length || !ids.every((id) => returned.has(id))) uncertain();
}

const memberPage = t.Object(
  {
    collectionId: id,
    ...page,
    filter: t.Optional(filter),
    sort: t.Optional(t.Union([t.Literal('id'), t.Literal('distance')])),
    readingFrom: t.Optional(t.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' })),
    view: t.Optional(t.Union([t.Literal('BASIC'), t.Literal('FULL')])),
    language: t.Optional(language),
  },
  closed,
);
const sharedOccurrence = t.Object({ ...member, ownerManagement: t.Optional(t.Boolean()) }, closed);

export async function readMemberPage(
  context: AgentContext,
  { collectionId, filter, language, ...query }: Static<typeof memberPage>,
  review?: { revision: number; until: number },
) {
  if (query.readingFrom && (filter || query.sort)) invalid('Reading dates exclude filter and sort.');
  const response = await context
    .kernel()
    .collections({ collectionId })
    .members.get({
      query: {
        ...query,
        ...(review && { reviewRevision: review.revision, reviewUntil: review.until }),
        ...(filter && { filter: JSON.stringify(condition(filter)) }),
      },
      ...(language && { headers: { 'accept-language': language } }),
    });
  const data = result<NonNullable<typeof response.data>>(response);
  if (response.status === 202 && 'preparing' in data && data.preparing === true)
    return { collectionId, ...preparing(response.response.headers) };
  if (response.status !== 200 || !('members' in data)) reviewAgain('Invalid Members response.');
  checkPage(data.members, data.next, query);
  const ids = new Set<string>();
  for (const row of data.members) {
    if ('kind' in row && row.kind === 'dynamic') {
      if (!Value.Check(id, row.subjectId)) reviewAgain('Missing dynamic Subject.');
    } else {
      if (
        !('id' in row) ||
        !Value.Check(id, row.id) ||
        ids.has(row.id) ||
        (row.target !== null && !isCollectionTarget(row.target))
      )
        reviewAgain('Invalid Collection occurrence.');
      ids.add(row.id);
    }
  }
  return { collectionId, ...data };
}

export async function readOccurrence(
  context: AgentContext,
  { collectionId, memberId, ...query }: Static<typeof sharedOccurrence>,
) {
  const data = result(await context.kernel().collections({ collectionId }).members({ memberId }).get({ query }));
  if (data.collection.id !== collectionId || data.member.id !== memberId) reviewAgain('Unexpected occurrence.');
  return data;
}

export function memberTools(context: AgentContext) {
  const members = (collectionId: string) => context.kernel().collections({ collectionId }).members;
  const occurrence = (collectionId: string, memberId: string) => members(collectionId)({ memberId });
  const applicationInput = t.Object({ ...targetList, memberId: id, appliedSubjectId: id, ...reviewed }, closed);
  async function associate(
    { collectionId, memberId, appliedSubjectId, expectedVisibility, key }: Static<typeof applicationInput>,
    present: boolean,
  ) {
    await checkAudience(context, collectionId, expectedVisibility);
    const endpoint = occurrence(collectionId, memberId).applications({ appliedSubjectId });
    const data = result(
      present ? await endpoint.put(undefined, command(key)) : await endpoint.delete(undefined, command(key)),
    );
    if (data.appliedSubjectId !== appliedSubjectId || data.present !== present) uncertain();
    return { collectionId, memberId, ...data };
  }
  const tools = [
    tool(
      'collection_member_list',
      'Read one ordered page. Omit sort and filter for manual order and repeated occurrences. A filter is a native predicate. FULL includes personal facts. Retry preparation unchanged and follow next even after empty pages.',
      memberPage,
      (input) => readMemberPage(context, input),
      { access: 'private', operations: ['collection_member.list'] },
    ),
    tool(
      'collection_member_get',
      'Read one exact occurrence by the parent and member IDs. Use ownerManagement for the owner’s private step or omit it to inspect a shared entry.',
      sharedOccurrence,
      (input) => readOccurrence(context, input),
      { access: 'private', operations: ['collection_member.shared_get'] },
    ),
    tool(
      'collection_member_context',
      'Locate an exact shared occurrence and nearby entries after a reorder. The returned window is only the neighborhood of anchorMemberId.',
      t.Object(member, closed),
      async ({ collectionId, memberId }) => {
        const data = result(await occurrence(collectionId, memberId).context.get());
        if (
          data.collection.id !== collectionId ||
          data.anchorMemberId !== memberId ||
          !data.members.some((row) => row.id === memberId)
        )
          reviewAgain('Unexpected shared anchor.');
        return data;
      },
      { access: 'private', operations: ['collection_member.shared_context_get'] },
    ),
    tool(
      'collection_member_create',
      'Add one reviewed occurrence, including a repeat. Keep the exact target family, owner and ID. Supply revision for a private catalogue Subject guard. Otherwise expectedVisibility guards ordinary additions. Shared lists require publish access.',
      t.Object(
        {
          ...targetList,
          ...reviewed,
          target,
          note: t.Optional(note),
          destination: t.Optional(destination),
          after: t.Optional(after),
          revision: t.Optional(revision),
        },
        closed,
      ),
      async ({ collectionId, expectedVisibility, key, confirmed: _, revision, ...body }) => {
        audience(context, expectedVisibility);
        if (!isCollectionTarget(body.target) || (body.destination && !isCatalogueTarget(body.target)))
          invalid('Use the exact native resource locator and chapter destinations only on catalogue Subjects.');
        if (revision !== undefined && (expectedVisibility !== 'private' || !isCatalogueTarget(body.target)))
          invalid('The revision guard is for a private catalogue Subject addition.');
        const response =
          revision === undefined
            ? await members(collectionId).post({ ...body, expectedVisibility }, command(key))
            : await members(collectionId).post(body, guarded(key, revision));
        return memberReceipt(response, collectionId, {
          target: body.target,
          ...(revision !== undefined && { previous: revision }),
        });
      },
      { access: 'draft', operations: ['collection_member.create'] },
    ),
    tool(
      'collection_member_update',
      'Update either the reviewed note or the chapter destination. Send only the field to change. Null clears it. Use the parent revision. Shared lists require publish access.',
      t.Object(
        { ...edit, note: t.Optional(note), destination: t.Optional(t.Union([destination, t.Null()])) },
        { ...closed, minProperties: editSize, maxProperties: editSize },
      ),
      async ({ collectionId, memberId, key, confirmed: _, revision, expectedVisibility, ...body }) => {
        const patch =
          body.destination !== undefined
            ? { destination: body.destination }
            : body.note !== undefined
              ? { note: body.note }
              : invalid('Choose one note or destination to change.');
        await checkAudience(context, collectionId, expectedVisibility);
        const response = await occurrence(collectionId, memberId).patch(patch, guarded(key, revision));
        return memberReceipt(response, collectionId, {
          memberId,
          ...(body.destination !== undefined && { previous: revision }),
        });
      },
      { access: 'draft', operations: ['collection.get', 'collection_member.update'] },
      'replace',
    ),
    tool(
      'collection_member_move',
      'Move this occurrence within its list under the reviewed parent revision. After names the exact anchor even on another page. Omit after for last and use null for first. Shared lists require publish access.',
      t.Object({ ...edit, after: t.Optional(after) }, closed),
      async ({ collectionId, memberId, key, confirmed: _, revision, expectedVisibility, ...body }) => {
        if (memberId === body.after) invalid('Choose an anchor other than the moved occurrence.');
        await checkAudience(context, collectionId, expectedVisibility);
        const response = await occurrence(collectionId, memberId).$move.post(body, guarded(key, revision));
        return memberReceipt(response, collectionId, { memberId, previous: revision });
      },
      { access: 'draft', operations: ['collection.get', 'collection_member.move'] },
      'replace',
    ),
    tool(
      'collection_member_transfer',
      'Move exact IDs atomically to another curated list in source order. Review both parent revisions, audiences and the destination anchor. Private reading marks are cleared. Shared lists require publish access.',
      t.Object(
        {
          ...batch,
          destinationCollectionId: id,
          destinationRevision: revision,
          destinationVisibility: visibility,
          after,
        },
        closed,
      ),
      async ({ collectionId, key, confirmed: _, expectedVisibility, destinationVisibility, ...body }) => {
        if (collectionId === body.destinationCollectionId || (body.after && body.memberIds.includes(body.after)))
          invalid('Choose another Collection and an anchor from that destination.');
        await checkAudience(context, collectionId, expectedVisibility);
        await checkAudience(context, body.destinationCollectionId, destinationVisibility);
        const data = result(await members(collectionId).$move.post(body, command(key)));
        if (
          data.source.id !== collectionId ||
          data.destination.id !== body.destinationCollectionId ||
          data.source.revision <= body.revision ||
          data.destination.revision <= body.destinationRevision
        )
          uncertain();
        checkIdentities(data.members, body.memberIds);
        return data;
      },
      { access: 'draft', operations: ['collection.get', 'collection_member.transfer'] },
      'replace',
    ),
    tool(
      'collection_member_delete',
      'Remove only this occurrence and its note after confirmation. Keep the returned deletion identity and revision for restore. Shared lists require publish access.',
      t.Object(edit, closed),
      async ({ collectionId, memberId, expectedVisibility, key, revision }) => {
        await checkAudience(context, collectionId, expectedVisibility);
        const response = await occurrence(collectionId, memberId).delete(undefined, {
          query: { revision },
          ...command(key),
        });
        return { collectionId, memberId, ...deletionReceipt(response, true) };
      },
      { access: 'discard', operations: ['collection.get', 'collection_member.delete'] },
    ),
    tool(
      'collection_member_batch_remove',
      'Remove 1–100 reviewed member IDs and their notes atomically. Keep each receipt. Use library_operation_preview for a larger or filtered removal with per-target results. Shared lists require publish access.',
      t.Object(batch, closed),
      async ({ collectionId, expectedVisibility, key, confirmed: _, ...body }) => {
        await checkAudience(context, collectionId, expectedVisibility);
        const data = result(await members(collectionId).$batchRemove.post(body, command(key)));
        if (
          data.collection.id !== collectionId ||
          data.collection.revision <= body.revision ||
          data.removed.some((row) => !Value.Check(id, row.deletionId) || !Value.Check(revision, row.revision))
        )
          uncertain();
        checkIdentities(
          data.removed.map(({ memberId }) => ({ id: memberId })),
          body.memberIds,
        );
        return data;
      },
      { access: 'discard', operations: ['collection.get', 'collection_member.batch_remove'] },
    ),
    tool(
      'collection_member_restore',
      'Restore the exact reviewed member and note with its original deletionId and deletion revision. Confirm the current audience. Native expiry or an occupied position can prevent restoration.',
      t.Object({ ...targetList, memberId: id, ...deletion, ...reviewed }, closed),
      async ({ collectionId, expectedVisibility, memberId, deletionId, revision, key }) => {
        await checkAudience(context, collectionId, expectedVisibility);
        const response = await occurrence(collectionId, memberId).$restore.post({ deletionId, revision }, command(key));
        return memberReceipt(response, collectionId, { memberId });
      },
      { access: 'draft', operations: ['collection.get', 'collection_member.restore'] },
    ),
    tool(
      'collection_member_application_list',
      'Read the visible Subject associations on one curated occurrence.',
      t.Object(member, closed),
      async ({ collectionId, memberId }) => ({
        collectionId,
        memberId,
        ...result(await occurrence(collectionId, memberId).applications.get()),
      }),
      { access: 'private', operations: ['collection_member.application_list'] },
    ),
    tool(
      'collection_member_application_members',
      'Read one ordered page of occurrences with this applied Subject. Keep the same ID and follow next even after empty pages.',
      t.Object({ collectionId: id, appliedSubjectId: id, ...page }, closed),
      async ({ collectionId, appliedSubjectId, ...query }) => {
        const data = result(
          await context
            .kernel()
            .collections({ collectionId })
            .applications({ appliedSubjectId })
            .members.get({ query }),
        );
        checkPage(data.members, data.next, query);
        return { collectionId, appliedSubjectId, ...data };
      },
      { access: 'private', operations: ['collection_member.application_members'] },
    ),
    tool(
      'collection_member_application_put',
      'Associate one reviewed Subject with this exact occurrence. A shared list needs publish access.',
      applicationInput,
      (input) => associate(input, true),
      { access: 'draft', operations: ['collection.get', 'collection_member.application_put'] },
    ),
    tool(
      'collection_member_application_delete',
      'Remove one reviewed association. Preserve the occurrence and its other associations. A shared list needs publish access.',
      applicationInput,
      (input) => associate(input, false),
      { access: 'discard', operations: ['collection.get', 'collection_member.application_delete'] },
    ),
  ];
  // The private marker branch of the shared PATCH also checks read authority.
  if (!context.canUseAction('collection_member.update', 'collection:read')) return tools;
  return [
    ...tools,
    tool(
      'collection_member_reading',
      'After confirmation change one private reading step. Pass the list and reading revisions. Only done on the current step can continue at a different unmarked member. Leaves reading history untouched.',
      t.Object(
        {
          ...member,
          ...reviewed,
          revision,
          readingRevision: initialRevision,
          choice: t.Union([t.Literal('done'), t.Literal('skip'), t.Literal('current'), t.Literal('clear')]),
          continueAtMemberId: t.Optional(id),
        },
        closed,
      ),
      async ({ collectionId, memberId, key, confirmed: _, revision, ...body }) => {
        if (body.continueAtMemberId && (body.choice !== 'done' || body.continueAtMemberId === memberId))
          invalid('Continue at a different member when finishing the current step.');
        const data = result(await occurrence(collectionId, memberId).patch(body, guarded(key, revision)));
        if (data.member.id !== memberId || !data.reading || data.reading.revision <= body.readingRevision)
          throw new AgentError('Check the current reading marker and step before retrying the original command.');
        return { collectionId, ...data };
      },
      { access: 'draft', operations: ['collection_member.update'] },
      'replace',
    ),
  ];
}

import { COLLECTION_CAPABILITIES } from '@rezics/definitions/contract';
import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import { parseGeoSearchCriteria } from '@rezics/geo-contract';
import { COLLECTION_PLAN_LIMIT, readingPlacement } from '@rezics/operations/resource';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { closed, command, id, language, result, tool, type AgentContext, type AgentTool } from './runtime.ts';
import {
  audience,
  checkAudience,
  checkPage,
  condition,
  cursor,
  deletion,
  deletionReceipt,
  destination,
  filter,
  initialRevision,
  invalid,
  note,
  page,
  readCollection,
  reviewAgain,
  reviewed,
  revision,
  targetList,
  uncertain,
  visibility,
} from './collection-common.ts';
import { memberTools } from './collection-members.ts';
import { historyTools } from './collection-history.ts';
import { operationTools } from './library-operations.ts';

const title = t.String({ minLength: 1, maxLength: 200, pattern: '^[^\\u0000]*$' });
const description = (maxLength: number) =>
  t.Optional(t.Union([t.String({ maxLength, pattern: '^[^\\u0000]*$' }), t.Null()]));
const capabilities = t.Optional(
  t.Array(t.Enum(COLLECTION_CAPABILITIES), { uniqueItems: true, maxItems: COLLECTION_CAPABILITIES.length }),
);
const presentation = {
  presentationKind: t.Optional(t.Union([t.String({ minLength: 1, maxLength: 128 }), t.Null()])),
  coverMediaId: t.Optional(t.Union([id, t.Null()])),
};
const introduction = t.Object(
  {
    description: t.Optional(
      t.Union([
        t.Unsafe<DocumentSnapshot>({
          type: 'object',
          description: 'Reviewed REZICS text document snapshot with stable block IDs.',
        }),
        t.Null(),
      ]),
    ),
    about: t.Optional(t.Union([t.Object({ postId: id, revisionId: id, language }, closed), t.Null()])),
  },
  { ...closed, minProperties: 1 },
);
const patch = t.Object(
  {
    title: t.Optional(title),
    description: description(2000),
    ...presentation,
    capabilities,
    introduction: t.Optional(introduction),
    visibility: t.Optional(visibility),
  },
  { ...closed, minProperties: 1 },
);
const rule = t.Object(
  {
    source: t.Object({ kind: t.Union([t.Literal('owner'), t.Literal('catalogue')]) }, closed),
    filter: t.Optional(filter),
    geo: t.Optional(t.Object({ window: t.Object({}, { additionalProperties: true }) }, closed)),
    sort: t.Union([t.Literal('id'), t.Literal('distance')]),
  },
  closed,
);
const stop = { subjectId: id, destination };
const stops = { minItems: 1, maxItems: COLLECTION_PLAN_LIMIT };
const copySelection = {
  sourceRevision: revision,
  memberIds: t.Array(id, { minItems: 1, maxItems: 10, uniqueItems: true }),
};
const curated = { title, description: description(250), capabilities };
const privateList = { ...curated, visibility: t.Literal('private') };
const newLists = [
  t.Object({ ...curated, visibility, ...presentation }, closed),
  t.Object(
    { title, description: description(2000), visibility, ...presentation, membershipKind: t.Literal('dynamic'), rule },
    closed,
  ),
  t.Object({ ...privateList, plan: t.Array(t.Object({ ...stop, note: t.Optional(note) }, closed), stops) }, closed),
] as const;
const createList = t.Union([...newLists]);
const createListOrCopy = t.Union([
  ...newLists,
  t.Object(
    {
      ...privateList,
      copy: t.Object(
        {
          ...copySelection,
          sourceCollectionId: id,
          previewSha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
          notes: t.Optional(
            t.Array(
              t.Object({ memberId: id, note: t.String({ minLength: 1, maxLength: 1000, pattern: '\\S' }) }, closed),
              { minItems: 1, maxItems: 10 },
            ),
          ),
        },
        closed,
      ),
    },
    closed,
  ),
]);
const shared = t.Union([t.Literal('unlisted'), t.Literal('public')]);

function checkedRule(input: Static<typeof rule>, audience: Static<typeof visibility>) {
  const filter = input.filter && condition(input.filter);
  if (!filter && !input.geo) invalid('Choose a filter or a geographic window.');
  if (input.geo && (input.source.kind !== 'catalogue' || audience !== 'private'))
    invalid('A geographic rule requires the private catalogue source.');
  let geo;
  try {
    geo = input.geo && parseGeoSearchCriteria(input.geo);
  } catch {
    invalid('Invalid geographic window.');
  }
  if (input.sort === 'distance' && geo?.window.kind !== 'radius') invalid('Distance order requires a radius.');
  return { source: input.source, sort: input.sort, ...(filter && { filter }), ...(geo && { geo }) };
}

export function collectionsTools(context: AgentContext): AgentTool[] {
  const list = (collectionId: string) => context.kernel().collections({ collectionId });
  const canCopy = context.canUseAction('collection.create', 'collection:read');
  return [
    tool(
      'collection_list',
      'Find the bound account’s manual and dynamic lists, optionally by title prefix or destination Type. In-use State profiles need a Library read. Continue with next as cursor, including after empty pages. Choose by ID and visibility.',
      t.Object(
        { ...page, title: t.Optional(title), destinationType: t.Optional(t.String({ minLength: 1, maxLength: 128 })) },
        closed,
      ),
      async (query) => {
        const curatorAccountId = context.account();
        const data = result(
          await context.kernel().collections.get({ query: { ...query, curatorAccountId, ownerManagement: true } }),
        );
        if (data.ownerManagement !== 'owner' || data.ownerAccountId !== curatorAccountId)
          reviewAgain('The directory does not identify the bound account.');
        checkPage(data.collections, data.next, query);
        return data;
      },
      { access: 'private', operations: ['collection.list'] },
    ),
    tool(
      'collection_get',
      'Check one readable list, its audience, membership kind and revision. Set ownerManagement for private controls. For a copied list use reviewCopy and follow reviewCursor from copiedFrom.review.next.',
      t.Object(
        {
          collectionId: id,
          ownerManagement: t.Optional(t.Boolean()),
          reviewCopy: t.Optional(t.Boolean()),
          reviewCursor: t.Optional(cursor),
        },
        closed,
      ),
      async ({ collectionId, ...query }) => {
        if (query.reviewCursor && !query.reviewCopy) invalid('Use reviewCopy with a review cursor.');
        return { collection: await readCollection(context, collectionId, query) };
      },
      { access: 'private', operations: ['collection.get'] },
    ),
    tool(
      'collection_plan_preview',
      'Check 1–13 ordered chapter locations, including repeats. Review each disclosed destination before creating a private plan. Keep the original locators and notes separate from display fields.',
      t.Object({ plan: t.Array(t.Object(stop, closed), stops) }, closed),
      async (body) => {
        const data = result(await context.kernel().collections['plan-preview'].post(body));
        if (
          data.members.length !== body.plan.length ||
          data.members.some(({ subjectId, destination }, i) => {
            const requested = body.plan[i];
            if (!requested || requested.subjectId !== subjectId) return true;
            if (destination.state === 'unavailable') return false;
            return (
              readingPlacement(requested.destination) !== readingPlacement(destination) ||
              (!destination.originUnavailable &&
                !Value.Equal(requested.destination.origin ?? null, destination.origin ?? null))
            );
          })
        )
          reviewAgain('The chapter selection changed.');
        return data;
      },
      { access: 'private', operations: ['collection.plan_preview'] },
    ),
    tool(
      'collection_copy_preview',
      'Review up to ten exact public placements for a new private list. Keep sourceRevision, previewSha256 and memberIds in the returned source order. Supply only the reader’s own notes when copying.',
      t.Object({ sourceCollectionId: id, ...copySelection }, closed),
      async ({ sourceCollectionId, ...body }) => {
        const data = result(await list(sourceCollectionId)['copy-preview'].post(body));
        if (
          data.source.id !== sourceCollectionId ||
          data.source.revision !== body.sourceRevision ||
          data.members.length !== body.memberIds.length ||
          !body.memberIds.every((id) => data.members.some((row) => row.id === id))
        )
          reviewAgain('Unexpected public copy selection.');
        return data;
      },
      { access: 'private', operations: ['collection.copy_preview'] },
    ),
    tool(
      'collection_create',
      'Create a reviewed curated list, private plan or dynamic Collection with an explicit rule source. Choose private unless sharing is authorized. Shared creation requires publish access. A saved query can still be preparing.' +
        (canCopy ? ' Use copy for a reviewed selection from a public list.' : ''),
      t.Object({ ...reviewed, change: canCopy ? createListOrCopy : createList }, closed),
      async ({ key, change }) => {
        audience(context, change.visibility);
        const body = 'rule' in change ? { ...change, rule: checkedRule(change.rule, change.visibility) } : change;
        const data = result(await context.kernel().collections.post(body, command(key)));
        const row = data.collection;
        if (
          !Value.Check(id, row.id) ||
          row.curatorAccountId !== context.account() ||
          row.visibility !== body.visibility ||
          row.membershipKind !== ('rule' in change ? 'dynamic' : 'curated')
        )
          uncertain();
        return data;
      },
      { access: 'draft', operations: ['collection.create'] },
    ),
    tool(
      'collection_update',
      'Patch only reviewed fields at the current revision. Use allowedVisibilityActions for audience changes. Changing or editing a shared audience requires publish access. Review every visible entry before sharing.',
      t.Object({ ...reviewed, ...targetList, revision: initialRevision, patch }, closed),
      async ({ collectionId, key, revision, expectedVisibility, patch }) => {
        const description = patch.introduction?.description;
        if (description && (!checkDocument(description) || description.profile !== 'text'))
          invalid('Use a valid text introduction.');
        const current = await checkAudience(
          context,
          collectionId,
          expectedVisibility,
          patch.visibility ? { visibility: patch.visibility, revision } : undefined,
        );
        if (current.membershipKind === 'curated' && patch.description && Array.from(patch.description).length > 250)
          invalid('A curated summary can have at most 250 characters.');
        const data = result(await list(collectionId).patch({ revision, ...patch }, { query: {}, ...command(key) }));
        if (
          data.collection.id !== collectionId ||
          data.collection.visibility !== (patch.visibility ?? expectedVisibility)
        )
          uncertain();
        return data;
      },
      { access: 'draft', operations: ['collection.get', 'collection.update'] },
      'replace',
    ),
    tool(
      'collection_delete',
      'After confirming the exact list and revision, move it to Trash. Shared lists require publish access. Retain both deletion fields with the Collection ID for restore.',
      t.Object({ ...reviewed, ...targetList, revision }, closed),
      async ({ collectionId, expectedVisibility, revision, key }) => {
        await checkAudience(context, collectionId, expectedVisibility);
        const response = await list(collectionId).delete(undefined, { query: { revision }, ...command(key) });
        return { collectionId, ...deletionReceipt(response, false) };
      },
      { access: 'discard', operations: ['collection.get', 'collection.delete'] },
    ),
    tool(
      'collection_restore',
      'After confirming the retained audience, restore a deleted list under its exact deletion identity and revision. This can republish the previous contents.',
      t.Object({ ...reviewed, collectionId: id, ...deletion }, closed),
      async ({ collectionId, deletionId, revision, key }) => {
        const data = result(await list(collectionId).$restore.post({ deletionId, revision }, command(key)));
        if (data.collection.id !== collectionId) uncertain();
        return data;
      },
      { access: 'publish', operations: ['collection.restore'] },
    ),
    tool(
      'collection_rule_labels',
      'Find a private label ID for an owner filter. Use q for the name prefix and next as cursor.',
      t.Object({ ...page, q: t.Optional(t.String({ minLength: 1, maxLength: 200 })) }, closed),
      async (query) => {
        const data = result(await context.kernel().libraryLabels.get({ query }));
        checkPage(data.labels, data.next, query);
        return data;
      },
      { access: 'private', operations: ['library_label.list'] },
    ),
    tool(
      'collection_rule_get',
      'Read a saved rule privately. Keep source, predicate, order, release, source generation and both revisions. Use collectionRevision for edits.',
      t.Object({ collectionId: id }, closed),
      async ({ collectionId }) => {
        const { rule } = result(await list(collectionId).rule.get());
        if (
          !Value.Check(revision, rule.collectionRevision) ||
          !Value.Check(initialRevision, rule.revision) ||
          !rule.releaseDigest ||
          !rule.sourceGeneration ||
          !rule.source
        )
          reviewAgain('Incomplete saved rule.');
        return { collectionId, rule };
      },
      { access: 'private', operations: ['collection_rule.get'] },
    ),
    tool(
      'collection_rule_update',
      'After review replace the full dynamic rule at collectionRevision. Keep the intended source explicit. This admits current definitions and invalidates previous results. Shared lists require publish access.',
      t.Object({ ...reviewed, ...targetList, collectionRevision: revision, rule }, closed),
      async ({ collectionId, expectedVisibility, key, collectionRevision, rule }) => {
        const body = { revision: collectionRevision, ...checkedRule(rule, expectedVisibility) };
        await checkAudience(context, collectionId, expectedVisibility);
        const data = result(await list(collectionId).rule.put(body, command(key)));
        if (data.collection.id !== collectionId || data.collection.membershipKind !== 'dynamic') uncertain();
        return data;
      },
      { access: 'draft', operations: ['collection.get', 'collection_rule.update'] },
      'replace',
    ),
    tool(
      'collection_publish_query',
      'Publish a reviewed complete dynamic query to the named audience. Private rule details stay private. Poll collection_publication_get using the returned id until complete or refused.',
      t.Object({ ...reviewed, collectionId: id, revision: initialRevision, visibility: shared }, closed),
      async ({ collectionId, key, confirmed: _, ...body }) => {
        const data = result(await list(collectionId).$publish.post(body, command(key)));
        if (data.collectionId !== collectionId || data.visibility !== body.visibility || !Value.Check(id, data.id))
          uncertain();
        return data;
      },
      { access: 'publish', operations: ['collection.publish_query'] },
    ),
    tool(
      'collection_publication_get',
      'Read the named query publication. Only complete with a generation establishes the selected output. Check staging and awaiting_activation again later.',
      t.Object({ collectionId: id, publicationId: id }, closed),
      async ({ publicationId, collectionId }) => {
        const data = result(await context.kernel().collectionPublications({ id: publicationId }).get());
        if (data.id !== publicationId || data.collectionId !== collectionId) reviewAgain('Unexpected publication.');
        return data;
      },
      { access: 'private', operations: ['collection_publication.get'] },
    ),
    tool(
      'collection_publish_selected',
      'Publish the exact reviewed Subject IDs and make this dynamic Collection public. An empty array clears the public output. Use collection_publish_query for all matches.',
      t.Object(
        {
          ...reviewed,
          collectionId: id,
          visibility: t.Literal('public'),
          revision,
          subjectIds: t.Array(id, { maxItems: 100, uniqueItems: true }),
        },
        closed,
      ),
      async ({ collectionId, revision, subjectIds, key }) => {
        const data = result(await list(collectionId).$publishSelected.post({ revision, subjectIds }, command(key)));
        if (
          data.collection.id !== collectionId ||
          data.collection.visibility !== 'public' ||
          data.collection.revision !== revision + 1 ||
          data.publication.itemCount !== subjectIds.length ||
          data.publication.state !== 'complete'
        )
          uncertain();
        return data;
      },
      { access: 'publish', operations: ['collection.publish_selected'] },
    ),
    ...historyTools(context),
    ...memberTools(context),
    ...operationTools(context),
  ];
}

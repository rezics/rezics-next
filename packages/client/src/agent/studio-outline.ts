import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { hostedOccurrenceId, validManuscriptOrder } from '../hosted-book.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';
import {
  chapterFor,
  checkedPage,
  conditional,
  cursor,
  hostedId,
  nullableId,
  pageQuery,
  requireReceipt,
  requireSelection,
  sameRoute,
  target,
  title,
} from './studio-contract.ts';

const revision = {
  catalogueId: hostedId,
  kind: t.Union([t.Literal('structure'), t.Literal('publication')]),
  revisionId: hostedId,
};
const point = { ...revision, occurrenceId: hostedId };
const change = { catalogueId: hostedId, expectedRevisionId: hostedId, key: id };
const location = { parentId: nullableId, beforeOccurrenceId: nullableId };
const role = t.Union([t.Literal('main'), t.Literal('bonus')]);
const placement = t.Union([
  t.Object({ kind: t.Literal('part') }, closed),
  t.Object({ kind: t.Literal('chapter'), target, chapterRole: t.Optional(role) }, closed),
]);
const receipt = t.Object({ catalogueId: hostedId, revisionId: hostedId }, closed);

function checkedChange(
  response: { status: number; data: { catalogueId: string; revisionId: string } | null },
  catalogueId: string,
  expectedRevisionId?: string,
) {
  const saved = result(response);
  requireReceipt(
    response.status === 200 &&
      Value.Check(receipt, saved) &&
      saved.catalogueId === catalogueId &&
      saved.revisionId !== expectedRevisionId &&
      sameRoute(catalogueId, saved.revisionId),
  );
  return saved;
}

type Selection = { catalogueId: string; kind: string; revisionId: string };
function exact(row: Selection & { sourceRevisionId: string | null }, selection: Selection) {
  return (
    row.catalogueId === selection.catalogueId &&
    row.revisionId === selection.revisionId &&
    row.kind === selection.kind &&
    (row.kind === 'structure' ? row.sourceRevisionId === null : Value.Check(hostedId, row.sourceRevisionId))
  );
}

const orderRow = t.Object(
  {
    occurrenceId: hostedId,
    ordinal: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    title,
    canSwapNext: t.Boolean(),
  },
  closed,
);

const etag = t.String({ pattern: '^"[\\x21\\x23-\\x7e]{1,2048}"$' });

export function studioOutlineTools(context: AgentContext) {
  const book = (id: string) => context.kernel().hostedCatalogues({ id });
  const order = (catalogueId: string) => context.kernel().manuscripts({ catalogueId }).order;
  return [
    tool(
      'studio_history',
      'Page private outline and release history for this Book. Use each revision’s own kind and revisionId with studio_outline.',
      t.Object({ catalogueId: hostedId, cursor }, closed),
      async ({ catalogueId, cursor }) => {
        const page = checkedPage(result(await book(catalogueId).history.get({ query: pageQuery(cursor) })), cursor);
        requireSelection(
          page.catalogueId === catalogueId && page.items.every((row) => row.catalogueId === catalogueId),
        );
        return page;
      },
      { access: 'private', operations: ['hosted_catalogue.history'] },
    ),
    tool(
      'studio_outline',
      'Page one exact private structure or publication in outline order. Parts, unavailable positions and repeated chapter uses have distinct occurrence IDs. Preserve the selection with every cursor.',
      t.Object({ ...revision, cursor }, closed),
      async ({ catalogueId, kind, revisionId, cursor }) => {
        const response = await book(catalogueId).outline.get({ query: { kind, revisionId, ...pageQuery(cursor) } });
        const page = checkedPage(result(response), cursor);
        requireSelection(
          exact(page, { catalogueId, kind, revisionId }) &&
            page.items.every(
              (row) => row.availability === 'unavailable' || row.kind === 'part' || chapterFor(catalogueId, row.target),
            ),
        );
        return page;
      },
      { access: 'private', operations: ['hosted_catalogue.outline'] },
    ),
    tool(
      'studio_placement',
      'Read back one occurrence at an exact outline or release revision. Check its parent, sibling position and saved version without fetching a chapter body.',
      t.Object(point, closed),
      async (selection) => {
        const { catalogueId, occurrenceId, kind, revisionId } = selection;
        const value = result(
          await book(catalogueId).occurrences({ occurrenceId }).metadata.get({ query: { kind, revisionId } }),
        );
        const row = value.occurrence;
        requireSelection(
          exact(value, selection) &&
            row.occurrenceId === occurrenceId &&
            (row.availability === 'unavailable' || row.kind === 'part' || chapterFor(catalogueId, row.target)),
        );
        return value;
      },
      { access: 'private', operations: ['hosted_catalogue.resolve_metadata'] },
    ),
    tool(
      'studio_languages',
      'Inspect one page of attached languages on this exact placement. Releasing it includes every attached language.',
      t.Object({ ...point, cursor }, closed),
      async ({ catalogueId, kind, revisionId, occurrenceId, cursor }) => {
        const response = await book(catalogueId)
          .occurrences({ occurrenceId })
          .languages.get({
            query: { kind, revisionId, ...pageQuery(cursor) },
          });
        const page = checkedPage(result(response), cursor);
        requireSelection(
          exact(page, { catalogueId, kind, revisionId }) &&
            page.occurrenceId === occurrenceId &&
            page.items.every((row) => chapterFor(catalogueId, row.target)),
        );
        return page;
      },
      { access: 'private', operations: ['hosted_catalogue.occurrence_languages'] },
    ),
    tool(
      'studio_insert',
      'Place a Part or the exact receipt of a chapter in this private outline. Use null for the root parent or the end of the sibling list. Reusing a document creates another occurrence.',
      t.Object({ ...change, ...location, title, placement }, closed),
      async ({ catalogueId, key, ...input }) => {
        const body = structuredClone(input);
        if (body.placement.kind === 'chapter') requireSelection(chapterFor(catalogueId, body.placement.target));
        const occurrenceId = await hostedOccurrenceId(catalogueId, key);
        const response = await book(catalogueId).$insertDraftPoint.post({ ...body, occurrenceId }, command(key));
        return { ...checkedChange(response, catalogueId, body.expectedRevisionId), occurrenceId };
      },
      { access: 'draft', operations: ['hosted_catalogue.insert_draft_point'] },
    ),
    tool(
      'studio_update',
      'Change the title or exact saved version of just this occurrence in the private outline. Use null target for a Part. Omit chapterRole to keep it or send null to clear it.',
      t.Object(
        {
          ...change,
          occurrenceId: hostedId,
          title,
          target: t.Union([target, t.Null()]),
          chapterRole: t.Optional(t.Union([role, t.Null()])),
        },
        closed,
      ),
      async ({ catalogueId, key, ...body }) => {
        requireSelection(body.target ? chapterFor(catalogueId, body.target) : body.chapterRole === undefined);
        const response = await book(catalogueId).$updateDraftPoint.post(body, command(key));
        return checkedChange(response, catalogueId, body.expectedRevisionId);
      },
      { access: 'draft', operations: ['hosted_catalogue.update_draft_point'] },
      'replace',
    ),
    tool(
      'studio_move',
      'Move one occurrence and its subtree in an author’s private outline. Name the destination parent and sibling to insert before, or null for root and end respectively.',
      t.Object({ ...change, occurrenceId: hostedId, ...location }, closed),
      async ({ catalogueId, key, ...body }) => {
        if (body.occurrenceId === body.parentId || body.occurrenceId === body.beforeOccurrenceId)
          throw new AgentError('An occurrence cannot be its own parent or anchor.');
        const response = await book(catalogueId).$moveDraftPoint.post(body, command(key));
        return checkedChange(response, catalogueId, body.expectedRevisionId);
      },
      { access: 'draft', operations: ['hosted_catalogue.move_draft_point'] },
    ),
    tool(
      'studio_remove',
      'After confirmation detach one occurrence and all its descendants from the private outline. Saved documents and existing releases remain.',
      t.Object({ ...change, occurrenceId: hostedId, removeConfirmed: t.Literal(true) }, closed),
      async ({ catalogueId, expectedRevisionId, occurrenceId, key }) => {
        const response = await book(catalogueId).$removeDraftPoint.post(
          { expectedRevisionId, occurrenceId },
          command(key),
        );
        return checkedChange(response, catalogueId, expectedRevisionId);
      },
      { access: 'draft', operations: ['hosted_catalogue.remove_draft_point'] },
      'replace',
    ),
    tool(
      'studio_order',
      'As an assigned order editor read adjacent private chapter labels only. Keep the returned ETag for a swap. Continue with cursor or start at focus after a swap.',
      t.Object({ catalogueId: hostedId, cursor, focus: t.Optional(hostedId) }, closed),
      async ({ catalogueId, cursor, focus }) => {
        if (cursor && focus) throw new AgentError('Use either a continuation or a focused occurrence.');
        const response = await order(catalogueId).get({ query: cursor ? { cursor } : focus ? { focus } : {} });
        const page = checkedPage(result(response), cursor);
        const tag = new Headers(response.headers).get('etag');
        requireSelection(
          page.catalogueId === catalogueId &&
            sameRoute(catalogueId, page.revisionId) &&
            Value.Check(etag, tag) &&
            page.items.every((row) => Value.Check(orderRow, row) && sameRoute(catalogueId, row.occurrenceId)) &&
            (!focus || (page.items[0]?.occurrenceId === focus && page.items[0].canSwapNext)) &&
            validManuscriptOrder(page.items),
        );
        return { catalogueId, revisionId: page.revisionId, items: page.items, nextCursor: page.nextCursor, etag: tag };
      },
      { access: 'private', operations: ['manuscript.get_order'] },
    ),
    tool(
      'studio_swap',
      'As an assigned order editor swap the reviewed adjacent pair in its current order. Only the first row may select its next neighbor with canSwapNext. Return to studio_order with the second ID as focus.',
      t.Object(
        { catalogueId: hostedId, firstOccurrenceId: hostedId, secondOccurrenceId: hostedId, etag, key: id },
        closed,
      ),
      async ({ catalogueId, key, etag, firstOccurrenceId, secondOccurrenceId }) => {
        requireSelection(firstOccurrenceId !== secondOccurrenceId);
        const response = await order(catalogueId).put(
          { firstOccurrenceId, secondOccurrenceId },
          conditional(key, etag),
        );
        return checkedChange(response, catalogueId);
      },
      { access: 'draft', operations: ['manuscript.reorder_chapters'] },
    ),
  ];
}

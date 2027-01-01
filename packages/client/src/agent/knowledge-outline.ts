import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { changed, checkNext, cursor, invalid, metadata, notebook, nullableId, uncertain } from './knowledge-read.ts';
import { closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const title = t.String({ pattern: '\\S', minLength: 1, maxLength: 256 });
const notebookPage = { notebookId: id, cursor };

export function outlineTools(context: AgentContext) {
  return [
    tool(
      'knowledge_notebooks',
      'List owned notebooks, optionally filtered by Subject. To find saved pages linked to this Subject across all owned notebooks and levels, provide subjectId and view documents. Pass each document’s notebookId, documentId and revisionId as expectedHeadRevisionId to knowledge_draft. Continue with the same view, Subject and next as cursor even on empty pages.',
      t.Object({ subjectId: t.Optional(id), view: t.Optional(t.Literal('documents')), cursor }, closed),
      async (query) => {
        if (query.view && !query.subjectId) invalid('Choose a Subject for linked pages.');
        const notebooks = context.kernel().accounts({ accountId: context.account() }).knowledge.notebooks;
        const page = result(await notebooks.get({ query: { limit: 20, ...query } }));
        checkNext(page.next, query.cursor);
        if (
          query.view === 'documents' &&
          (page.notebooks.length ||
            !Array.isArray(page.documents) ||
            page.documents.length > 20 ||
            page.documents.some(
              (row) =>
                !Value.Check(id, row.notebookId) ||
                !Value.Check(id, row.documentId) ||
                !Value.Check(id, row.placementId) ||
                !Value.Check(id, row.revisionId),
            ))
        )
          changed('Unexpected linked pages. Review the Subject again.');
        return page;
      },
      { access: 'private', operations: ['knowledge_notebook.owned_list'] },
    ),
    tool(
      'knowledge_notebook',
      'Check one owned notebook’s title, Subject, metadataRevisionId and current unshared status. Use knowledge_outline for its structureRevisionId. Review again if the audience changes.',
      t.Object({ notebookId: id }, closed),
      ({ notebookId }) => metadata(context, notebookId),
      { access: 'private', operations: ['knowledge_notebook.metadata'] },
    ),
    tool(
      'knowledge_outline',
      'List immediate children, optionally by appliedSubjectId. Omit parentPlacementId for the root. Use revisionId from knowledge_structure_history for historical placement order with currently visible titles. Use titlePrefix alone to search all levels today. Follow next as cursor with identical filters even on empty pages.',
      t.Object(
        {
          ...notebookPage,
          parentPlacementId: t.Optional(id),
          appliedSubjectId: t.Optional(id),
          revisionId: t.Optional(id),
          titlePrefix: t.Optional(t.String({ pattern: '\\S', minLength: 1, maxLength: 512 })),
        },
        closed,
      ),
      async ({ notebookId, ...query }) => {
        const { parentPlacementId, appliedSubjectId, revisionId, titlePrefix } = query;
        if (titlePrefix && (parentPlacementId || appliedSubjectId || revisionId))
          invalid('Search titles separately from branch, Subject or historical filters.');
        if (revisionId && appliedSubjectId) invalid('Historical outlines do not accept a Subject filter.');
        const page = result(await notebook(context, notebookId).outline.get({ query: { limit: 20, ...query } }));
        if (
          page.notebookId !== notebookId ||
          page.parentPlacementId !== (parentPlacementId ?? null) ||
          !Value.Check(id, page.structureRevisionId) ||
          (revisionId
            ? !('revisionNumber' in page) || page.structureRevisionId !== revisionId
            : 'revisionNumber' in page) ||
          (titlePrefix
            ? !('titlePrefix' in page) ||
              page.titlePrefix !== titlePrefix.trim() ||
              !Value.Check(id, page.titleRevisionId)
            : 'titlePrefix' in page) ||
          page.placements.length > 20 ||
          page.placements.some(
            (row) =>
              !Value.Check(id, row.placementId) ||
              !Value.Check(id, row.documentId) ||
              (!titlePrefix && row.parentPlacementId !== page.parentPlacementId),
          )
        )
          changed('The outline differs from the reviewed notebook, branch or structure revision.');
        checkNext(page.next, query.cursor);
        return page;
      },
      { access: 'private', operations: ['knowledge_notebook.outline'] },
    ),
    tool(
      'knowledge_search',
      'Find literal text in the saved heads of one owned notebook. A result identifies one matching revision. Pass its revisionId as expectedHeadRevisionId to knowledge_draft. Keep passing next as cursor with the same q even when items is empty.',
      t.Object({ ...notebookPage, q: t.String({ pattern: '\\S', minLength: 1, maxLength: 256 }) }, closed),
      async ({ notebookId, ...input }) => {
        const page = result(await notebook(context, notebookId).documents.$search.post(input));
        if (page.notebookId !== notebookId || !Value.Check(id, page.structureRevisionId))
          changed('Unexpected notebook search result.');
        checkNext(page.next, input.cursor);
        return page;
      },
      { access: 'private', operations: ['knowledge_notebook.search'] },
    ),
    tool(
      'knowledge_structure_history',
      'Page through notebook structure changes. For a revision with historyAvailable, pass its structureRevisionId as revisionId to knowledge_outline. Compare placements by ID across branches. Continue with next as cursor.',
      t.Object(notebookPage, closed),
      async ({ notebookId, ...query }) => {
        const page = result(await notebook(context, notebookId).history.get({ query: { limit: 20, ...query } }));
        if (page.notebookId !== notebookId || page.revisions.some((row) => !Value.Check(id, row.structureRevisionId)))
          changed('Unexpected notebook structure history.');
        checkNext(page.next, query.cursor);
        return page;
      },
      { access: 'private', operations: ['knowledge_notebook.structure_history'] },
    ),
    tool(
      'knowledge_create_notebook',
      'Create a private notebook on an existing public Subject. Check knowledge_notebooks first. Retry an uncertain write only with the same key and payload.',
      t.Object({ key: id, subjectId: id, title }, closed),
      async ({ key, ...input }) => {
        const receipt = result(await context.kernel().knowledge.notebooks.post(input, command(key)));
        if (!Value.Check(id, receipt.notebookId) || !Value.Check(id, receipt.structureRevisionId))
          uncertain('Notebook creation');
        return receipt;
      },
      { access: 'draft', operations: ['knowledge_notebook.create'] },
    ),
    tool(
      'knowledge_rename_notebook',
      'Rename one owned notebook after confirming its audience and title. Use its metadataRevisionId from knowledge_notebook and refresh that read after receipt.',
      t.Object(
        { key: id, notebookId: id, title, expectedMetadataRevisionId: id, renameConfirmed: t.Literal(true) },
        closed,
      ),
      async ({ key, notebookId, title, expectedMetadataRevisionId }) => {
        const receipt = result(
          await context
            .kernel()
            .knowledge.notebooks({ id: notebookId })
            .$rename.post({ title, expectedMetadataRevisionId }, command(key)),
        );
        if (receipt.notebookId !== notebookId || !Value.Check(id, receipt.metadataRevisionId)) uncertain('Rename');
        return receipt;
      },
      { access: 'draft', operations: ['knowledge_notebook.rename'] },
      'replace',
    ),
    tool(
      'knowledge_move',
      'Move one reviewed placement and its descendants within the same notebook. Confirm the source, audience, destination and ordering at one current structure revision. Use null parent for root and null beforePlacementId to append. Read the destination outline after receipt.',
      t.Object(
        {
          key: id,
          notebookId: id,
          placementId: id,
          expectedStructureRevisionId: id,
          destinationParentPlacementId: nullableId,
          beforePlacementId: nullableId,
          moveConfirmed: t.Literal(true),
        },
        closed,
      ),
      async ({
        key,
        notebookId,
        placementId,
        expectedStructureRevisionId,
        destinationParentPlacementId,
        beforePlacementId,
      }) => {
        if (placementId === destinationParentPlacementId || placementId === beforePlacementId)
          invalid('Choose a different destination parent and sibling from the moving placement.');
        const receipt = result(
          await context
            .kernel()
            .knowledge.notebooks({ id: notebookId })
            .placements({ placementId })
            .$move.post({ expectedStructureRevisionId, destinationParentPlacementId, beforePlacementId }, command(key)),
        );
        if (
          receipt.notebookId !== notebookId ||
          receipt.placementId !== placementId ||
          !Value.Check(id, receipt.structureRevisionId)
        )
          uncertain('Placement move');
        return receipt;
      },
      { access: 'draft', operations: ['knowledge_notebook.move_placement'] },
      'replace',
    ),
  ];
}

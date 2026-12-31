import { Type as t } from 'typebox';
import { closed, id, result, tool, type AgentContext } from './runtime.ts';
import { checkPage, cursor, reviewAgain } from './collection-common.ts';

const page = t.Object(
  {
    collectionId: id,
    limit: t.Optional(t.Integer({ minimum: 1, maximum: 50 })),
    cursor: t.Optional(cursor),
  },
  closed,
);

export function historyTools(context: AgentContext) {
  const list = (collectionId: string) => context.kernel().collections({ collectionId });
  function checkOwner(
    collectionId: string,
    history: {
      collectionId: string;
      basis: { viewerAccountId: string; curatorAccountId: string };
    },
  ) {
    const account = context.account();
    if (
      history.collectionId !== collectionId ||
      history.basis.viewerAccountId !== account ||
      history.basis.curatorAccountId !== account
    )
      reviewAgain('Unexpected history owner.');
  }
  return [
    tool(
      'collection_metadata_history',
      'Page through retained metadata edits as the curator. Inspect coverage before drawing conclusions. Follow next to older changes.',
      page,
      async ({ collectionId, limit = 20, ...query }) => {
        const history = result(await list(collectionId)['metadata-history'].get({ query: { limit, ...query } }));
        checkOwner(collectionId, history);
        checkPage(history.items, history.next, { limit, ...query });
        return history;
      },
      { access: 'private', operations: ['collection.metadata_history_list'] },
    ),
    tool(
      'collection_metadata_change',
      'Compare the before and after fields for a selected metadata revision. Unavailable evidence stays unknown. This read cannot reapply a version.',
      t.Object({ collectionId: id, revision: t.Integer({ minimum: 2, maximum: Number.MAX_SAFE_INTEGER }) }, closed),
      async ({ collectionId, revision }) => {
        const history = result(await list(collectionId)['metadata-history']({ revision }).get());
        checkOwner(collectionId, history);
        if (history.revision !== revision) reviewAgain('Unexpected metadata revision.');
        return history;
      },
      { access: 'private', operations: ['collection.metadata_history_change'] },
    ),
    tool(
      'collection_structure_history',
      'Review retained placement and note changes by occurrenceId, including transfers and removals. Follow next and retain opaque change addresses for comparison. Earlier history can be unknown.',
      page,
      async ({ collectionId, limit = 20, ...query }) => {
        const history = result(await list(collectionId)['structure-history'].get({ query: { limit, ...query } }));
        if (history.collectionId !== collectionId) reviewAgain('Unexpected Collection history.');
        checkPage(history.changes, history.next, { limit, ...query });
        return history;
      },
      { access: 'private', operations: ['collection.structure_history_list'] },
    ),
    tool(
      'collection_structure_compare',
      'Compare one or two retained change addresses on the same list. If retired, refresh history and choose again.',
      t.Object(
        { collectionId: id, addresses: t.Array(cursor, { minItems: 1, maxItems: 2, uniqueItems: true }) },
        closed,
      ),
      async ({ collectionId, addresses }) => {
        const data = result(await list(collectionId)['structure-history'].compare.get({ query: { addresses } }));
        return { collectionId, ...data };
      },
      { access: 'private', operations: ['collection.structure_history_compare'] },
    ),
  ];
}

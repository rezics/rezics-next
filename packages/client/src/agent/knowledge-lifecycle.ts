import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { address, changed, checkNext, cursor, notebook, owned, uncertain } from './knowledge-read.ts';
import { closed, command, id, result, tool, type AgentContext } from './runtime.ts';

// These are native decimal strings. Neither generation nor progress is a JavaScript counter.
const counter = t.String({ pattern: '^(?:0|[1-9][0-9]{0,18})$' });
const basis = { ...address, key: id, expectedStructureRevisionId: id, expectedGeneration: counter };
const status = t.Object(
  {
    ...address,
    structureRevisionId: id,
    generation: counter,
    state: t.Union([t.Literal('active'), t.Literal('trashed')]),
    restoreUntil: t.Union([t.String(), t.Null()]),
    restoreProgress: t.Union([t.Object({ processedDocuments: counter, pendingPlacements: counter }, closed), t.Null()]),
  },
  closed,
);
const receipt = t.Object(
  { ...status.properties, complete: t.Boolean(), reason: t.Union([t.Literal('restoring'), t.Null()]) },
  closed,
);

function matches(value: Static<typeof status>, notebookId: string, documentId: string) {
  return (
    value.notebookId === notebookId &&
    value.documentId === documentId &&
    (value.state === 'active'
      ? value.restoreUntil === null && value.restoreProgress === null
      : value.restoreUntil !== null && Number.isFinite(Date.parse(value.restoreUntil)))
  );
}

const change = t.Object(basis, closed);
async function apply(
  context: AgentContext,
  action: 'trash' | 'restore',
  { key, documentId, notebookId, expectedStructureRevisionId, expectedGeneration }: Static<typeof change>,
) {
  const document = context.kernel().knowledge.documents({ id: documentId });
  const body = { expectedStructureRevisionId, expectedGeneration };
  const response =
    action === 'trash'
      ? await document.$trash.post(body, command(key))
      : await document.$restore.post(body, command(key));
  const value = result(response);
  if (
    !Value.Check(receipt, value) ||
    !matches(value, notebookId, documentId) ||
    value.structureRevisionId !== expectedStructureRevisionId ||
    (value.complete
      ? value.reason !== null ||
        value.restoreProgress !== null ||
        value.state !== (action === 'trash' ? 'trashed' : 'active') ||
        value.generation === expectedGeneration
      : action !== 'restore' || value.state !== 'trashed' || value.reason !== 'restoring' || !value.restoreProgress)
  )
    uncertain('Knowledge lifecycle');
  return value;
}

export function lifecycleTools(context: AgentContext) {
  return [
    tool(
      'knowledge_trash_list',
      'List recoverable document roots in one owned notebook. Optionally filter titles with q. Continue with next as cursor even after an empty page. Read knowledge_lifecycle before restoring.',
      t.Object(
        { notebookId: id, q: t.Optional(t.String({ pattern: '\\S', minLength: 1, maxLength: 128 })), cursor },
        closed,
      ),
      async ({ notebookId, ...query }) => {
        const page = result(await notebook(context, notebookId).trash.get({ query: { limit: 20, ...query } }));
        checkNext(page.next, query.cursor);
        return page;
      },
      { access: 'private', operations: ['knowledge_notebook.trash_list'] },
    ),
    tool(
      'knowledge_lifecycle',
      'Check current state, structureRevisionId, generation, restoreUntil and restoreProgress for an owned document. While a subtree is restoring inspect this read again later. Reopen an active document with knowledge_draft.',
      t.Object(address, closed),
      async ({ notebookId, documentId }) => {
        const value = result(await owned(context, notebookId, documentId).lifecycle.get());
        if (!Value.Check(status, value) || !matches(value, notebookId, documentId))
          changed('Unexpected Knowledge lifecycle selection or progress.');
        return value;
      },
      { access: 'private', operations: ['knowledge_document.lifecycle'] },
    ),
    tool(
      'knowledge_trash',
      'After explicit approval move a reviewed document and its subtree to Trash, closing public access. Use the current structure and generation from knowledge_lifecycle. Restoration will not republish.',
      t.Object({ ...basis, trashConfirmed: t.Literal(true) }, closed),
      (input) => apply(context, 'trash', input),
      { access: 'discard', operations: ['knowledge_document.trash'] },
    ),
    tool(
      'knowledge_restore',
      'Restore a reviewed Trash root and eligible descendants into the original notebook before restoreUntil, without republication. Confirm the current audience and use the structure and generation from knowledge_lifecycle. If complete is false, follow progress with that read. Retry a lost reply with the identical key and input.',
      t.Object({ ...basis, restoreConfirmed: t.Literal(true) }, closed),
      (input) => apply(context, 'restore', input),
      { access: 'draft', operations: ['knowledge_document.restore'] },
    ),
  ];
}

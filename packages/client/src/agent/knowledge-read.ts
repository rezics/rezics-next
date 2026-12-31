import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { localId, selectedBlock, sha256, unpackKnowledge } from './knowledge-document.ts';
import { AgentError, closed, id, result, tool, type AgentContext } from './runtime.ts';

const continuation = t.String({ minLength: 1, maxLength: 4096 });
export const cursor = t.Optional(continuation);
export const nullableId = t.Union([id, t.Null()]);
export const address = { notebookId: id, documentId: id };
export const unsharedDestination = t.Object(
  { notebookId: id, placementId: id, structureRevisionId: id, metadataRevisionId: id },
  closed,
);

export function invalid(message: string): never {
  throw new AgentError(message, { code: 'invalid_arguments', next: 'inspect_schema' });
}

export function changed(message: string): never {
  throw new AgentError(message, { code: 'selection_changed', next: 'restart_selection' });
}

export function uncertain(operation: string): never {
  throw new AgentError(operation + ' receipt uncertain. Reconcile or retry with the original key and input.', {
    code: 'invalid_receipt',
    next: 'reconcile',
  });
}

export function checkNext(next: string | null, previous?: string) {
  if (next !== null && (!Value.Check(continuation, next) || next === previous))
    changed('Invalid Knowledge continuation. Restart this selection.');
}

export function notebook(context: AgentContext, notebookId: string) {
  return context.kernel().accounts({ accountId: context.account() }).knowledge.notebooks({ notebookId });
}

export function owned(context: AgentContext, notebookId: string, documentId: string) {
  return notebook(context, notebookId).documents({ documentId });
}

export async function metadata(context: AgentContext, notebookId: string) {
  const value = result(await notebook(context, notebookId).get());
  if (
    value.notebookId !== notebookId ||
    !Value.Check(id, value.metadataRevisionId) ||
    !Value.Check(id, value.subjectId) ||
    typeof value.title !== 'string' ||
    !value.title.trim() ||
    typeof value.unshared !== 'boolean'
  )
    changed('Unexpected Knowledge notebook or audience.');
  return value;
}

export async function readDraft(context: AgentContext, notebookId: string, documentId: string, revisionId?: string) {
  const { document } = result(
    await owned(context, notebookId, documentId).get({ query: revisionId ? { revisionId } : {} }),
  );
  if (
    document.notebookId !== notebookId ||
    !Value.Check(nullableId, document.publicationId) ||
    !Value.Check(id, document.placement?.placementId) ||
    !Value.Check(id, document.placement?.structureRevisionId)
  )
    changed('Unexpected Knowledge notebook, placement or publication.');
  return unpackKnowledge(document, documentId, revisionId);
}

export async function readPublic(context: AgentContext, documentId: string, revisionId?: string) {
  const { document } = result(
    await context
      .kernel()
      .knowledge.documents({ id: documentId })
      .get({ query: revisionId ? { revisionId } : {} }),
  );
  if (
    'notebookId' in document ||
    'placement' in document ||
    document.provenance?.representation === 'authoring' ||
    !Value.Check(id, document.publicationId) ||
    !Value.Check(sha256, document.sourceSha256) ||
    !Value.Check(sha256, document.projectionSha256)
  )
    throw new AgentError('Invalid public Knowledge selection.');
  return unpackKnowledge(document, documentId, revisionId);
}

export function checkPublication(
  document: Awaited<ReturnType<typeof readPublic>>,
  expected: { publicationId: string; sha256: string; projectionSha256?: string },
) {
  if (
    document.publicationId !== expected.publicationId ||
    document.sourceSha256 !== expected.sha256 ||
    (expected.projectionSha256 !== undefined && document.projectionSha256 !== expected.projectionSha256)
  )
    changed('The selected Knowledge publication, source digest or disclosure changed. Review the selection again.');
}

export function readTools(context: AgentContext) {
  return [
    tool(
      'knowledge_get',
      'Read the live public document or a saved public revision. For an exact discovery result include revisionId, publicationId and sha256 together. Pin projectionSha256 to recheck disclosure. Use blockId for one exact passage. Use document.sourceSha256 for citations and document.projectionSha256 for a reviewed copy.',
      t.Object(
        {
          documentId: id,
          revisionId: t.Optional(id),
          publicationId: t.Optional(id),
          sha256: t.Optional(sha256),
          projectionSha256: t.Optional(sha256),
          blockId: t.Optional(localId),
        },
        closed,
      ),
      async ({ documentId, revisionId, publicationId, sha256: digest, projectionSha256, blockId }) => {
        if ((publicationId || digest || projectionSha256 || blockId) && !(revisionId && publicationId && digest))
          invalid('Include revisionId, publicationId and sha256 together for an exact publication.');
        const document = await readPublic(context, documentId, revisionId);
        if (publicationId && digest)
          checkPublication(document, { publicationId, sha256: digest, ...(projectionSha256 && { projectionSha256 }) });
        return { document, ...(blockId && { block: selectedBlock(document.body, blockId) }) };
      },
      { access: 'read', operations: ['knowledge_document.public_read'] },
    ),
    tool(
      'knowledge_draft',
      'Read an owned document. Supply revisionId for history or expectedHeadRevisionId to check a current search or backlink result. Include sha256 to verify its body digest or blockId to locate a passage. Read the current head and placement before editing or publication review.',
      t.Object(
        {
          ...address,
          revisionId: t.Optional(id),
          expectedHeadRevisionId: t.Optional(id),
          sha256: t.Optional(sha256),
          blockId: t.Optional(localId),
        },
        closed,
      ),
      async ({ notebookId, documentId, revisionId, expectedHeadRevisionId, sha256: digest, blockId }) => {
        if (revisionId && expectedHeadRevisionId) invalid('Choose a historical revision or a current head check.');
        if (blockId && !(revisionId || expectedHeadRevisionId)) invalid('Pin the revision before selecting a passage.');
        const document = await readDraft(context, notebookId, documentId, revisionId);
        if (
          (expectedHeadRevisionId && document.revisionId !== expectedHeadRevisionId) ||
          (digest && document.sha256 !== digest)
        )
          changed('Knowledge head or digest changed. Review the source again.');
        return { document, ...(blockId && { block: selectedBlock(document.body, blockId) }) };
      },
      { access: 'private', operations: ['knowledge_document.private_read'] },
    ),
    tool(
      'knowledge_history',
      'List saved document revisions newest first. Continue with next as cursor. Keep revisionId and sha256 together for comparison or exact backlinks. savedBy describes the whole revision.',
      t.Object({ ...address, cursor }, closed),
      async ({ notebookId, documentId, ...query }) => {
        const page = result(
          await owned(context, notebookId, documentId).history.get({ query: { limit: 20, ...query } }),
        );
        if (
          page.documentId !== documentId ||
          page.revisions.length > 20 ||
          page.revisions.some((row) => !Value.Check(id, row.revisionId) || !Value.Check(sha256, row.sha256))
        )
          changed('Unexpected Knowledge revision history.');
        checkNext(page.next, query.cursor);
        return page;
      },
      { access: 'private', operations: ['knowledge_document.history'] },
    ),
    tool(
      'knowledge_compare',
      'Compare two different saved revisions of one owned document in the requested order. Use both IDs and digests from history or a checked draft. Returns both verified bodies, metadata and native references under current access.',
      t.Object(
        { ...address, leftRevisionId: id, leftSha256: sha256, rightRevisionId: id, rightSha256: sha256 },
        closed,
      ),
      async ({ notebookId, documentId, leftSha256, rightSha256, ...query }) => {
        if (query.leftRevisionId === query.rightRevisionId) invalid('Choose two different document revisions.');
        const pair = result(await owned(context, notebookId, documentId).compare.get({ query }));
        if (pair.documentId !== documentId || pair.left.sha256 !== leftSha256 || pair.right.sha256 !== rightSha256)
          changed('The comparison differs from the selected document or revision digests.');
        const left = await unpackKnowledge(pair.left, documentId, query.leftRevisionId);
        const right = await unpackKnowledge(pair.right, documentId, query.rightRevisionId);
        return { notebookId, documentId, left, right };
      },
      { access: 'private', operations: ['knowledge_document.compare'] },
    ),
  ];
}
